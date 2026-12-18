// Jamais de nom de promoteur ni de commercialisateur sur les pages (décision d'Alex du 25/11/2026) : ni dans les noms de programme.
// nettoyerNom(nom, promoteurDuProgramme) retire du NOM seulement le mot du promoteur, le reste est gardé. Le slug (adresse de la page) n'est pas touché ici.
// Liste : promoteurs et commercialisateurs de la base au 18/12/2026, sans les noms qui sont aussi des mots courants ou des noms de lieu
// (Nexus, Trianon, Palladio, Iter, Atome, Corem, Odea, Diagonale, Philia, Telamon, Erisma, Equilis, Kareg, Omli, Gambetta…) :
// ceux-là ne sont retirés que si c'est le promoteur du programme lui-même (publier.js).
const NOMS = ['Les Nouveaux Constructeurs', 'Nexity', 'Bouygues Immobilier', 'Marignan', 'iSelection', 'Cogedim', 'Kaufman & Broad', 'Kaufman et Broad', 'Pichet',
  'Eiffage Immobilier', 'NACA Immobilier', 'Green City Immobilier', 'Emerige', 'Primavefa', 'MDH Promotion', 'Vinci Immobilier', 'Quartus', 'Groupe Legendre',
  'Pierre Promotion', 'Inovefa', 'Demathieu Bard Immobilier', 'BNP Paribas Immobilier', 'LP Promotion', 'Enoma Partners', 'Crédit Agricole Immobilier',
  'Edouard Denis', 'Accueil Immobilier', 'Infineo', 'GBI Promotion', 'European Homes', 'Rooj by GA', 'Histoire & Patrimoine', 'LogiH', 'Valurbain',
  'Bati Paris', 'Saint-Agne Immobilier', 'Pi-R-Phi', 'Groupe Duval', 'Novaxia', 'Polycités', 'Pierre Etoile', 'Wagram Résidences', 'Urbatys', 'Sofaprom',
  'Brownfields Immobilier', 'Valority', 'Concilio Immobilier', 'Proderim', 'Fayat Immobilier', 'CD Link', 'Paris Ouest Promotion', 'Birdy Promotion',
  'Edificimmo', 'Profimob', 'Promessens', 'Foncière Siba', 'Covaprom', 'Urbadequate', 'Vestack', 'Acapace', 'Wemo', 'Altarea', 'Sogeprom', 'Linkcity'];
const esc = s => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const RE = n => new RegExp('(^|[^\\p{L}\\p{N}])' + esc(n).replace(/\\ /g, '\\s+') + '(?![\\p{L}\\p{N}])', 'giu');
function nettoyerNom(nom, promoteur) {
  const avant = String(nom == null ? '' : nom);
  let s = avant;
  const liste = NOMS.slice(); const p = String(promoteur || '').trim(); if (p.length >= 3) liste.push(p);
  liste.sort((a, b) => b.length - a.length);
  for (const n of liste) s = s.replace(RE(n), (m, av) => av);
  if (s === avant) return avant; // rien à retirer : le nom n'est pas touché (pas de remise en forme)
  s = s.replace(/\(\s*\)/g, ' ').replace(/^[\s\-–—:,]+|[\s\-–—:,]+$/g, '').replace(/\s{2,}/g, ' ').replace(/\s+([,.;])/g, '$1').trim();
  s = s.replace(/^[a-zà-ÿ]/, c => c.toUpperCase());
  return s.replace(/[^\p{L}]/gu, '').length >= 4 ? s : avant; // si le nom ne tient que par le mot du promoteur (« Le Trianon » de Trianon), on le garde tel quel : à trancher par Alex
}
module.exports = { nettoyerNom, NOMS };
