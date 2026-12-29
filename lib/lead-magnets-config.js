// Réglages de la page /lead-magnets/ (rapport des campagnes lead magnet LFP Bourse).
// Fichier propre à cette page : il ne change rien au dashboard acquisition (lib/config.js).
export default {
  name: 'LFP Bourse',
  subtitle: 'Rapport · Phase Lead Magnets',
  // Compte publicitaire Meta AM00-327 (Astra Media 0).
  accountId: 'act_1774086900625671',
  // Campagnes suivies : nom contenant ce texte, lancées à partir de cette date (AAAA-MM-JJ).
  // Un nouveau « LEAD MAGNET n°2 » apparaîtra donc tout seul.
  nameContains: 'LEAD MAGNET n°',
  since: '2026-12-16',
  // Événement Meta compté comme lead (leads site web).
  leadAction: 'offsite_conversion.fb_pixel_lead',
  // Libellés affichés pour chaque campagne (id Meta → titre, zone). Facultatif.
  labels: {
    '52664211696839': { title: 'Lead Magnet n°1 · 10 actions à éviter', zone: 'France + Suisse' },
  },
};
