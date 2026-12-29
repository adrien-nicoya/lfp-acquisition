// GET /api/lead-magnets?period=maximum|last_7d|yesterday|today
// Campagnes lead magnet LFP Bourse, en direct depuis l'API Meta.
// Fichier propre à la page /lead-magnets/ : n'utilise ni ne modifie le code du dashboard acquisition.
import cfg from '../lib/lead-magnets-config.js';

const env = process.env;
const VERSION = env.META_API_VERSION || 'v23.0';
const PERIODS = ['maximum', 'last_7d', 'yesterday', 'today'];
const num = v => Number(v) || 0;

async function graph(path, params) {
  let url = `https://graph.facebook.com/${VERSION}/${path}?` +
    new URLSearchParams({ ...params, access_token: env.META_ACCESS_TOKEN });
  const rows = [];
  while (url) {
    const j = await (await fetch(url)).json();
    if (j.error) throw new Error(j.error.message);
    rows.push(...(j.data || []));
    url = j.paging?.next || null;
  }
  return rows;
}

const leadsOf = row => num((row.actions || []).find(a => a.action_type === cfg.leadAction)?.value);

function metrics(row) {
  const spend = num(row.spend), impressions = num(row.impressions), clicks = num(row.inline_link_clicks), leads = leadsOf(row);
  return {
    spend, impressions, clicks, leads,
    ctr: impressions ? clicks / impressions : null,
    cpm: impressions ? spend / impressions * 1000 : null,
    cpl: leads ? spend / leads : null,
  };
}

const INSIGHT_FIELDS = 'spend,impressions,inline_link_clicks,reach,frequency,actions';
const WINNERS = 3;

// Visuel d'une créa : l'image d'origine pour un static, sinon une miniature 600 px (vidéo, etc.).
async function visual(cr) {
  if (!cr?.id) return null;
  if (cr.image_url) return cr.image_url;
  try {
    const url = `https://graph.facebook.com/${VERSION}/${cr.id}?` + new URLSearchParams({
      fields: 'thumbnail_url', thumbnail_width: '600', thumbnail_height: '600', access_token: env.META_ACCESS_TOKEN });
    const j = await (await fetch(url)).json();
    return j.thumbnail_url || cr.thumbnail_url || null;
  } catch {
    return cr.thumbnail_url || null;
  }
}

async function campaignReport(c, period) {
  const common = { date_preset: period, use_unified_attribution_setting: 'true', limit: '500' };
  const [tot, ads, adList, adsets] = await Promise.all([
    graph(`${c.id}/insights`, { ...common, fields: INSIGHT_FIELDS }),
    graph(`${c.id}/insights`, { ...common, level: 'ad', fields: 'ad_id,ad_name,spend,impressions,inline_link_clicks,actions' }),
    graph(`${c.id}/ads`, { fields: 'id,name,effective_status,creative{id,image_url,thumbnail_url}', limit: '500' }),
    c.daily_budget ? Promise.resolve([]) : graph(`${c.id}/adsets`, { fields: 'daily_budget,effective_status', limit: '500' }),
  ]);
  const status = Object.fromEntries(adList.map(a => [a.id, a.effective_status]));
  const creative = Object.fromEntries(adList.map(a => [a.id, a.creative || {}]));
  const t = tot[0] || {};
  const rows = ads.map(r => ({ id: r.ad_id, name: r.ad_name, status: status[r.ad_id] || null, ...metrics(r) }))
    .sort((a, b) => b.spend - a.spend);
  // Créas gagnantes : les 3 qui ont le plus de leads sur la période (à égalité, la plus grosse dépense).
  const winners = rows.filter(a => a.leads > 0)
    .sort((a, b) => b.leads - a.leads || b.spend - a.spend).slice(0, WINNERS);
  await Promise.all(winners.map(async w => { w.image = await visual(creative[w.id]); }));
  // Budget en centimes chez Meta. Budget de campagne, sinon somme des ensembles actifs.
  const budget = c.daily_budget ? num(c.daily_budget) / 100
    : adsets.filter(s => s.effective_status === 'ACTIVE').reduce((a, s) => a + num(s.daily_budget) / 100, 0) || null;
  const label = cfg.labels?.[c.id] || {};
  return {
    id: c.id,
    name: c.name,
    title: label.title || c.name.replace(/^NICOYA x LFP \| /i, ''),
    zone: label.zone || '',
    status: c.effective_status,
    startTime: c.start_time,
    dailyBudget: budget,
    reach: num(t.reach),
    frequency: t.frequency ? num(t.frequency) : null,
    ...metrics(t),
    ads: rows,
    winners,
    adsCount: adList.length,
  };
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const period = PERIODS.includes(req.query?.period) ? req.query.period : 'maximum';
  const base = { config: { name: cfg.name, subtitle: cfg.subtitle }, period, generatedAt: new Date().toISOString() };
  try {
    if (!env.META_ACCESS_TOKEN) throw new Error('META_ACCESS_TOKEN manquant');
    const all = await graph(`${cfg.accountId}/campaigns`, {
      fields: 'id,name,effective_status,start_time,daily_budget',
      filtering: JSON.stringify([{ field: 'name', operator: 'CONTAIN', value: cfg.nameContains }]),
      limit: '200',
    });
    const list = all.filter(c => (c.start_time || '').slice(0, 10) >= cfg.since)
      .sort((a, b) => (b.start_time || '').localeCompare(a.start_time || ''));
    const campaigns = await Promise.all(list.map(c => campaignReport(c, period)));
    const sum = k => campaigns.reduce((a, c) => a + c[k], 0);
    const spend = sum('spend'), impressions = sum('impressions'), clicks = sum('clicks'), leads = sum('leads');
    const activeBudget = campaigns.filter(c => c.status === 'ACTIVE').reduce((a, c) => a + (c.dailyBudget || 0), 0);
    const totals = {
      spend, impressions, clicks, leads,
      ctr: impressions ? clicks / impressions : null,
      cpm: impressions ? spend / impressions * 1000 : null,
      cpl: leads ? spend / leads : null,
      dailyBudget: activeBudget || null,
    };
    res.status(200).json({ ...base, totals, campaigns, errors: [] });
  } catch (e) {
    res.status(502).json({ ...base, totals: null, campaigns: [], errors: [e.message] });
  }
}
