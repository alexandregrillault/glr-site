#!/usr/bin/env node
// Fabrique les pages ville /neuf/<slug>/ à partir de neuf/donnees/<slug>.json (format v1).
// Usage : node neuf/fabriquer.js   (depuis la racine du dépôt ou d'ailleurs)
'use strict';
const fs = require('fs');
const path = require('path');
const { nettoyerNom } = require('./promoteurs.js'); // jamais un nom de promoteur dans un nom de programme

const ICI = __dirname;
const SITE = 'https://www.glrimmobilier.com';
// Où mène le bouton « Recevoir les plans et les prix » tant que l'espace client n'existe pas.
// Interrupteurs en attendant l'arbitrage d'Alex : false = le chiffre n'apparaît nulle part sur les pages.
const AFFICHER = { prixAPartirDe: false, prixM2: false };
// Prix des logements (décision d'Alex du 24/11/2026 : prix visibles sans compte, plans avec compte).
// Les prix ne sont JAMAIS écrits dans les pages ni dans le dépôt : la page les demande à l'ouverture
// à l'edge function ci-dessous (limite contre l'aspiration en masse). Fonction à créer par la session CRM.
// Empreinte des scripts communs : l'adresse des scripts change dès qu'un script change, donc la page et ses scripts changent toujours ensemble (cache de 10 minutes de GitHub Pages)
const VERSION_JS = require('crypto').createHash('sha1').update(['carte.js', 'carte-idf.js', 'immeuble3d.js', 'maquette.js', 'programme.js', 'visite3d.js'].map(n => fs.readFileSync(path.join(__dirname, n), 'utf8')).join('\n')).digest('hex').slice(0, 10);
const PRIX_URL = 'https://hydqfbxdtpmbuooexekp.supabase.co/functions/v1/neuf-prix';
// Adresse de base des perspectives des programmes (<base>/<clé>.webp, 960 × 640) pour la liste de l'accueil. Vide = pas d'image (endroit à décider avec Alex).
// Immeuble 3D et maquette automatique en haut de fiche : en SOMMEIL depuis le 18/12/2026 (Alex : « je veux pas que ça soit mis en ligne du tout »).
// true = comportement du 27/11 (immeuble de Plans 3D ou maquette, liste d'étages, scripts programme.js / three) ; false = aucune maquette, aucun immeuble, aucun de ces scripts.
const IMMEUBLE_3D = false;
const IMAGES_BASE = 'https://hydqfbxdtpmbuooexekp.supabase.co/storage/v1/object/public/perspectives/';
// Programmes qui ont une perspective dans l'espace public : clés publiques seulement, écrites par la session Pige et robots (neuf/donnees/perspectives.json,
// tableau de clés). Fichier absent ou vide = aucune photo : les pages restent telles qu'avant. Pas de photo = pas d'image inventée (Alex, 18/12/2026).
const PERSPECTIVES = (() => { try { const j = JSON.parse(fs.readFileSync(path.join(ICI, 'donnees', 'perspectives.json'), 'utf8')); return new Set((Array.isArray(j) ? j : []).filter(c => /^[0-9a-f]{12}$/.test(String(c)))); } catch (e) { return new Set(); } })();
// Coordonnées de Théophile (Alex ne veut pas être appelé : décision du 18/12/2026) ; celles d'Alex restent sur la carte des associés de l'accueil, les données structurées et les mentions légales.
const CONTACT = { tel: '+33611518553', telAffiche: '06 11 51 85 53', mail: 'trouyer@glrimmobilier.com' };

const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nb = n => n == null ? '' : Number(n).toLocaleString('fr-FR').replace(/ /g, ' ');
const euros = n => n == null ? '' : nb(Math.round(n)) + ' €';
// « Livré » : programme dont la date de livraison est passée (la base écrit « Livré » à la place de la date).
const dejaLivre = p => /^livr/i.test(String(p.livraison || ''));
// « à pied de Le Stade » → « à pied du Stade », « des Agnettes », « de l'Hôtel de Ville », « de Quatre Routes »
const deGare = g => String(g).replace(/^Le\s+/, 'du ').replace(/^Les\s+/, 'des ').replace(/^L['’]/, "de l'").replace(/^(?!du |des |de l')/, 'de ');
// Lignes de transport : la base écrit « Station (M13) », « Station (RER A) », « Station (ligne J) », « Station (T2) ».
// Couleurs officielles pour le métro et le RER ; Transilien et tram restent en bleu GLR (pas de couleur devinée).
const COUL_METRO = { '1': ['#FFCD00', '#161A1E'], '2': ['#003CA6'], '3': ['#837902'], '3bis': ['#6EC4E8', '#161A1E'], '4': ['#CF009E'], '5': ['#FF7E2E', '#161A1E'], '6': ['#6ECA97', '#161A1E'], '7': ['#FA9ABA', '#161A1E'], '8': ['#E19BDF', '#161A1E'], '9': ['#B6BD00', '#161A1E'], '10': ['#C9910D'], '11': ['#704B1C'], '12': ['#007852'], '13': ['#6EC4E8', '#161A1E'], '14': ['#62259D'] };
const COUL_RER = { A: ['#E2231A'], B: ['#5291CE'], C: ['#FFCE00', '#161A1E'], D: ['#00814F'], E: ['#C04191'] };
function transportDe(gare) {
  if (!gare) return null;
  const m = String(gare).match(/^(.*?)\s*\((M(\d+(?:bis)?)|T(\d+[ab]?)|RER ([A-E])|ligne ([A-Z]))\)\s*$/);
  if (!m) return { station: String(gare), ligne: null };
  let ligne, type, code, coul;
  if (m[3]) { type = 'Métro'; code = m[3]; coul = COUL_METRO[m[3]]; ligne = 'metro'; }
  else if (m[4]) { type = 'Tramway'; code = 'T' + m[4]; ligne = 'tram'; }
  else if (m[5]) { type = 'RER'; code = m[5]; coul = COUL_RER[m[5]]; ligne = 'rer'; }
  else { type = 'Train'; code = m[6]; ligne = 'train'; }
  return { station: m[1], ligne, type, code, coul };
}
const pastilleLigne = t => t && t.ligne ? `<span class="ligne ${t.ligne}" ${t.coul ? `style="background:${t.coul[0]};color:${t.coul[1] || '#fff'}"` : ''} role="img" aria-label="${esc(t.type + ' ' + t.code)}">${esc(t.code)}</span>` : '';
const pluriel = (n, un, plus) => n + ' ' + (n > 1 ? plus : un);
const dateFr = iso => { const [a, m, j] = iso.split('-').map(Number); return new Date(Date.UTC(a, m - 1, j)).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }); };

function verifier(d, fichier) {
  const manque = ['version', 'slug', 'ville', 'cp', 'dept', 'maj', 'chiffres', 'programmes'].filter(k => d[k] == null);
  if (manque.length) throw new Error(fichier + ' : champs manquants ' + manque.join(', '));
  if (d.version !== 1) throw new Error(fichier + ' : version ' + d.version + ' inconnue');
  if (!/^[a-z0-9-]+$/.test(d.slug)) throw new Error(fichier + ' : slug invalide');
  // Rien de confidentiel sur une page publique (dépôt public) : ni prix de lot, ni plan, ni commission (décision d'Alex du 24/11/2026 : listing sans prix, plans avec compte).
  const interdits = ['prix', 'prix_lot', 'lots', 'plan', 'plans', 'plan_url', 'plan_masse', 'commission', 'commission_pct', 'extranet', 'lat', 'lng'];
  const vus = JSON.stringify(d).match(new RegExp('"(' + interdits.join('|') + ')"', 'g'));
  if (vus) throw new Error(fichier + ' : champs interdits sur une page publique ' + [...new Set(vus)].join(', '));
  const permis = ['id', 'typo', 'pieces', 'surface', 'etage', 'exterieur', 'statut', 'v3d', 'p2d', 'numero'];
  for (const p of d.programmes) {
    if (p.rue != null) throw new Error(fichier + ' : ' + p.slug + ' : « rue » n\'est plus permis (plus de vue de la rue, décision du 30/11/2026)');
    for (const c of [p.position && p.position.latitude, p.position && p.position.longitude]) if (typeof c === 'number' && Math.abs(c * 1e3 - Math.round(c * 1e3)) > 1e-6) throw new Error(fichier + ' : ' + p.slug + ' : coordonnée à plus de 3 décimales');
    if (p.pm != null && p.pm !== true) throw new Error(fichier + ' : ' + p.slug + ' : pm doit valoir true ou être absent');
    if (!/^[a-z0-9-]+$/.test(p.slug || '')) throw new Error(fichier + ' : slug de programme invalide ' + p.slug);
    // Clés publiques seulement (substr(md5('glr-neuf:' || id), 1, 12)) : jamais l'identifiant interne de la pige
    const cle = x => /^[0-9a-f]{12}$/.test(String(x));
    if (!d.test && p.pige_id != null && !cle(p.pige_id)) throw new Error(fichier + ' : ' + p.slug + ' : pige_id doit être la clé publique de 12 caractères');
    if (!d.test && (p.logements || []).some(l => l.id != null && !cle(l.id))) throw new Error(fichier + ' : ' + p.slug + ' : id de logement doit être la clé publique de 12 caractères');
    for (const l of p.logements || []) {
      if (l.statut != null && !['libre', 'option'].includes(l.statut)) throw new Error(fichier + ' : ' + p.slug + ' : statut de logement inconnu ' + l.statut);
      if (l.p2d != null && l.p2d !== true) throw new Error(fichier + ' : ' + p.slug + ' : p2d doit valoir true ou être absent');
      if (l.v3d != null && l.v3d !== true) throw new Error(fichier + ' : ' + p.slug + ' : v3d doit valoir true ou être absent');
      const en_trop = Object.keys(l).filter(k => !permis.includes(k));
      if (en_trop.length) throw new Error(fichier + ' : ' + p.slug + ' : champs de logement non permis ' + en_trop.join(', '));
    }
  }
}

const CSS = `
/* Fondu enchaîné entre deux pages du site (de la carte à l'immeuble) : pas d'écran vide */
@view-transition{navigation:auto}
::view-transition-old(root),::view-transition-new(root){animation-duration:.7s;animation-timing-function:ease-in-out}
/* le cadre de la carte se transforme en cadre de l'immeuble (même élément d'une page à l'autre) */
#carte,#imm3d{view-transition-name:scene}
::view-transition-group(scene){animation-duration:.8s;animation-timing-function:cubic-bezier(.4,0,.2,1)}
::view-transition-old(scene),::view-transition-new(scene){animation-duration:.8s;height:100%;object-fit:cover}
@media (prefers-reduced-motion:reduce){::view-transition-group(*),::view-transition-old(*),::view-transition-new(*){animation:none!important}}

:root{color-scheme:light;--bleu:#005875;--laiton:#B0894C;--laiton-texte:#8A6A2F;--fond:#F4F0E8;--carte:#FBF8F1;--texte:#161A1E;--discret:#616B75;--trait:#D8D2C5;--teinte:#DCE7EC;
  --display:"Bodoni Moda","Didot","Times New Roman",serif;--body:"Archivo","Helvetica Neue",Arial,sans-serif}
*{box-sizing:border-box}
body{margin:0;background:var(--fond);color:var(--texte);font-family:var(--body);font-size:16px;line-height:1.6}
a{color:var(--bleu)}
.test{background:#FFF3CD;color:#5C4400;text-align:center;font-size:.85rem;padding:6px 16px;border-bottom:1px solid #E8D48A}
header{padding:18px 16px;border-bottom:1px solid var(--trait);display:flex;align-items:center;justify-content:space-between;gap:12px}
header img{display:block;height:48px;width:auto}
header .tel{font-size:.9rem;font-weight:600;text-decoration:none;white-space:nowrap}
main{max-width:1040px;margin:0 auto;padding:28px 16px 56px}
.fil{font-size:.82rem;color:var(--discret);margin:0 0 14px}
.fil a{color:var(--discret)}
h1{font-family:var(--display);font-weight:400;font-size:clamp(1.9rem,6vw,2.8rem);line-height:1.12;margin:0 0 .5rem}
.chapo{color:var(--discret);margin:0 0 1.4rem;max-width:720px}
.filet{width:56px;height:2px;background:var(--laiton);margin:0 0 1.2rem;border:0}
h2{font-family:var(--display);font-weight:500;font-size:1.45rem;margin:2.2rem 0 .9rem;scroll-margin-top:12px}
.chiffres{display:grid;grid-template-columns:repeat(2,1fr);gap:10px;margin:0 0 1rem}
.chiffre{background:var(--carte);border:1px solid var(--trait);border-radius:8px;padding:14px}
.chiffre b{display:block;font-family:var(--display);font-weight:500;font-size:1.7rem;color:var(--bleu);line-height:1.1}
.chiffre span{font-size:.85rem;color:var(--discret)}
.deux{display:grid;gap:12px}
.bloc{background:var(--carte);border:1px solid var(--trait);border-radius:8px;padding:16px}
.bloc h3{font-size:.8rem;letter-spacing:.12em;text-transform:uppercase;color:var(--laiton-texte);margin:0 0 .7rem;font-weight:600}
.barre{display:grid;grid-template-columns:44px 1fr 44px;align-items:center;gap:8px;font-size:.9rem;margin:6px 0}
.barre i{display:block;height:10px;border-radius:5px;background:var(--teinte);overflow:hidden}
.barre i s{display:block;height:100%;background:var(--bleu);text-decoration:none}
.barre em{font-style:normal;text-align:right;color:var(--discret)}
.guide p{margin:0 0 .8rem}
.guide ul{margin:0 0 .8rem;padding-left:1.1rem}
.filtres{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 14px}
.filtres button{font:inherit;font-size:.9rem;padding:8px 14px;border-radius:20px;border:1px solid var(--trait);background:var(--carte);color:var(--texte);cursor:pointer}
.filtres button[aria-pressed=true]{background:var(--bleu);border-color:var(--bleu);color:#fff}
.liste{display:grid;gap:12px}
.prog{background:var(--carte);border:1px solid var(--trait);border-radius:8px;padding:16px;display:flex;flex-direction:column;gap:8px}
.prog h3{font-family:var(--display);font-weight:500;font-size:1.25rem;margin:0;line-height:1.2}
.prog .qui{font-size:.88rem;color:var(--discret);margin:0}
.prog dl{display:grid;grid-template-columns:auto 1fr;gap:2px 12px;margin:0;font-size:.92rem}
.prog dt{color:var(--discret)}
.prog dd{margin:0}
.puces{display:flex;flex-wrap:wrap;gap:6px}
.puce{font-size:.8rem;padding:3px 9px;border-radius:12px;background:var(--teinte);color:var(--bleu);font-weight:600}
.puce.laiton{background:transparent;border:1px solid var(--laiton);color:var(--laiton-texte)}
.prog .bas{margin-top:auto;display:flex;align-items:baseline;justify-content:space-between;gap:8px;padding-top:8px;border-top:1px solid var(--trait)}
.prog .prix{font-weight:600}
.prog .prix small{display:block;font-weight:400;font-size:.78rem;color:var(--discret)}
.prog .dispo{font-size:.88rem;color:var(--bleu);font-weight:600;white-space:nowrap}
.vide{display:none;color:var(--discret);padding:12px 0}
.appel{background:var(--bleu);color:#fff;border-radius:10px;padding:22px 18px;margin:2.4rem 0 0}
.appel h2{color:#fff;margin:0 0 .5rem}
.appel p{margin:0 0 1rem;color:var(--teinte)}
.appel .boutons{display:flex;flex-wrap:wrap;gap:10px}
.appel a{display:inline-block;padding:12px 18px;border-radius:6px;font-weight:600;text-decoration:none}
.appel a.plein{background:#fff;color:var(--bleu)}
.appel a.creux{border:1px solid #fff;color:#fff}
.immeuble3d{position:relative;min-height:260px;background:var(--carte);border:1px solid var(--trait);border-radius:10px;overflow:hidden;display:flex;flex-direction:column;align-items:center;justify-content:center}
.immeuble3d iframe{display:block;width:100%;height:min(78vh,720px);border:0;background:var(--carte)}
.immeuble3d iframe:not([src]){display:none}
.immeuble3d .etat3d{margin:0 0 12px;padding:0 14px;text-align:center;color:var(--discret)}
.immeuble3d .charger3d{margin:10px 0;border:0;background:var(--bleu);color:#fff;border-radius:6px;padding:12px 18px;font:inherit;font-weight:600;cursor:pointer}
.immeuble3d.charge .charger3d,.immeuble3d.charge .etat3d{display:none}
[hidden]{display:none!important}
.onglets3d{display:flex;gap:8px;padding:10px;width:100%;box-sizing:border-box}
.onglets3d button{border:1px solid var(--bleu);background:#fff;color:var(--bleu);border-radius:6px;padding:8px 14px;font:inherit;font-weight:600;cursor:pointer}
.onglets3d button[aria-pressed=true]{background:var(--bleu);color:#fff}
.planbox{width:100%;max-height:78vh;overflow:auto;-webkit-overflow-scrolling:touch;background:#fff;text-align:center;padding:8px;box-sizing:border-box}
.pagesplan{display:flex;gap:10px;align-items:center;justify-content:center;flex-wrap:wrap;margin:0 0 8px}
.pagesplan button{border:1px solid var(--bleu);background:#fff;color:var(--bleu);border-radius:6px;padding:8px 12px;font:inherit;font-weight:600;cursor:pointer}
.pagesplan button:disabled{opacity:.4;cursor:default}
.planbox img{display:block;width:100%;height:auto;margin:0 auto}
.planbox img:not([src]){display:none}
.planbox .ouvrir-plan{display:inline-block;margin:14px;padding:12px 18px;border-radius:6px;background:var(--bleu);color:#fff;font-weight:600;text-decoration:none}
.volet td{padding:8px 0;max-width:0;width:100%;overflow:hidden;background:var(--teinte)}
table.lots tr.ouverte>td{background:var(--teinte)}
.volet3d{margin:0 8px;min-height:0;align-items:stretch;justify-content:flex-start;background:var(--carte)}
.volet3d .volet-barre{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 10px;flex-wrap:wrap}
.volet3d .onglets3d{padding:0;width:auto}
.volet3d .ferme3d{margin:0 0 0 auto}
.volet3d .etat3d{margin:14px 0}
.onglets-masse{padding:0 0 10px}
.immeuble.masse-on .colonne-imm>.vue:not(.vue-masse){display:none}
.colonne-imm>.vue.vue-masse{display:none;margin:0}
.immeuble.masse-on .colonne-imm>.vue.vue-masse{display:block}
.planbox img{cursor:zoom-in}
.vue-masse .volet3d{margin:0}
.volet3d iframe{height:clamp(480px,62vh,560px)}
@media(max-width:700px){.volet3d iframe{height:clamp(520px,62vh,640px)}}
.etat3d .reessayer{margin-left:6px;border:1px solid var(--bleu);background:#fff;color:var(--bleu);border-radius:6px;padding:6px 12px;font:inherit;font-weight:600;cursor:pointer}
.volet3d .planbox img{max-width:100%}
@media(max-width:700px){.volet3d{margin:0;border-radius:6px}.volet td{padding:6px 0}}
.immeuble3d .ferme3d{margin:10px 0;border:1px solid var(--bleu);background:#fff;color:var(--bleu);border-radius:6px;padding:8px 14px;font:inherit;font-weight:600;cursor:pointer}
button.bouton-plein{border:0;font:inherit;font-weight:600;cursor:pointer}
.lien-visite{display:block;margin:6px 0 0 auto;white-space:nowrap;padding:4px 10px;border:1px solid var(--bleu);border-radius:6px;background:#fff;color:var(--bleu);font:inherit;font-size:.85rem;font-weight:600;cursor:pointer}
table.lots td.plan{white-space:normal;text-align:right}
table.lots .prix-lot .tva small{display:block}
section.typo{overflow-x:auto}
@media(max-width:700px){table.lots{font-size:.86rem}table.lots th,table.lots td{padding:8px 6px}}
@media(max-width:480px){.lien-visite{white-space:normal;width:60px;line-height:1.15;padding:4px;font-size:.78rem;text-align:center}table.lots th,table.lots td{padding-left:4px;padding-right:4px}}
@media(max-width:400px){table.lots{font-size:.8rem}.lien-visite{width:54px;font-size:.74rem}}
.visite3d{margin:1.4rem 0;background:var(--carte);border:1px solid var(--trait);border-radius:10px;padding:14px}
.visite3d[hidden]{display:none}
.visite3d .entete3d{display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:10px}
.visite3d h2{margin:0;font-size:1.2rem}
.visite3d .ferme3d{border:1px solid var(--bleu);background:#fff;color:var(--bleu);border-radius:6px;padding:8px 14px;font:inherit;font-weight:600;cursor:pointer}
.visite3d .etat3d{margin:0 0 10px;color:var(--discret)}
.visite3d iframe{display:block;width:100%;height:min(78vh,720px);border:1px solid var(--trait);border-radius:8px;background:#fff}
.form3d[hidden],.ok3d[hidden]{display:none}
.ok3d button.plein{border:0;background:#fff;color:var(--bleu);border-radius:6px;padding:12px 18px;font:inherit;font-weight:600;cursor:pointer;margin-bottom:1rem}
.form3d{display:grid;gap:10px;margin:0 0 1rem;max-width:460px}
.form3d label{display:grid;gap:4px;color:var(--texte,#161A1E);font-weight:600}
.form3d input:not([type=checkbox]){padding:11px 12px;border:1px solid var(--trait);border-radius:6px;font:inherit;color:#161A1E;background:#fff}
.form3d .accord{display:flex;gap:10px;align-items:flex-start;font-weight:400;color:var(--discret)}
.form3d .accord input{margin-top:4px;flex:none}
.form3d .erreur3d{margin:0;color:#9B2C2C;font-weight:600;min-height:1.2em}
.form3d button.plein{justify-self:start;background:var(--bleu);color:#fff;border:0;border-radius:6px;padding:12px 18px;font:inherit;font-weight:600;cursor:pointer}
.carte{height:420px;border-radius:8px;border:1px solid var(--trait);margin:0 0 .6rem;z-index:0}
.carte-zone{position:relative}
.maplibregl-map{font-family:var(--body);border-radius:8px}
.maplibregl-ctrl-attrib{font-size:10px;background:rgba(251,248,241,.85)!important}
button.repere{padding:0;cursor:pointer;display:block}
button.repere.approx{background:#fff;border:3px dashed var(--bleu);box-sizing:border-box}
button.repere.approx.picking{border-color:var(--laiton)}
.fil-carte{display:flex;align-items:center;justify-content:space-between;gap:10px;margin:.5rem 0 0;font-size:.92rem;color:var(--discret);min-height:2.2em}
.boutons-carte{display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end}
.fil-carte b{color:var(--bleu);font-weight:600}
.fil-carte button{font:inherit;font-size:.85rem;background:transparent;border:1px solid var(--trait);border-radius:6px;padding:6px 10px;color:var(--texte);cursor:pointer;white-space:nowrap}
.etiquette-prog{background:#005875;color:#fff;font-family:var(--display);font-size:1rem;font-weight:500;padding:5px 12px;border-radius:6px;white-space:nowrap;box-shadow:0 3px 10px rgba(22,26,30,.25);animation:nait .5s cubic-bezier(.3,1.5,.5,1) 1.8s both;pointer-events:none}
.etiquette-prog::after{content:"";position:absolute;left:50%;top:100%;margin-left:-6px;border:6px solid transparent;border-top-color:#005875}
.num-dep{font-family:var(--body);font-weight:600;font-size:1.05rem;color:#6E7884;text-shadow:0 0 4px #fff,0 0 8px #fff;pointer-events:none}
button.repere.pop{animation:pop .55s cubic-bezier(.3,1.6,.5,1) both}
button.repere{overflow:visible} /* surtout pas de position ici : la carte place elle-même chaque repère */
button.repere.nait{animation:nait .7s cubic-bezier(.3,1.5,.5,1) .25s both}
button.repere.nait::after{content:"";position:absolute;left:50%;top:50%;width:14px;height:14px;margin:-7px 0 0 -7px;border-radius:50%;border:2px solid currentColor;color:var(--bleu);animation:onde 1.1s ease-out both;pointer-events:none}
button.repere.picking.nait::after{color:var(--laiton)}
@keyframes nait{from{scale:0;opacity:0}to{scale:1;opacity:1}}
@keyframes onde{from{scale:.4;opacity:.9}to{scale:4.5;opacity:0}}
.lieu{width:30px;height:30px;border-radius:50%;background:#fff;border:2px solid var(--trait);display:grid;place-items:center;box-shadow:0 2px 6px rgba(22,26,30,.2);animation:nait .5s cubic-bezier(.3,1.5,.5,1) both}
.lieu svg{width:17px;height:17px}
.lieu.petit{width:22px;height:22px;border-width:1.5px;box-shadow:0 1px 3px rgba(22,26,30,.18)}.lieu.petit svg{width:12px;height:12px}
.lieu .nom{position:absolute;left:100%;top:50%;translate:5px -50%;white-space:nowrap;font-family:var(--body);font-size:.72rem;font-weight:600;color:#005875;text-shadow:0 0 3px #fff,0 0 3px #fff,0 0 5px #fff;pointer-events:none}
.lieu.transport{color:#005875;border-color:#005875}.lieu.ecole{color:#8A6A2F;border-color:#B0894C}.lieu.commerce{color:#616B75;border-color:#9AA3AC}
.proches{list-style:none;margin:2px 0;padding:0;display:flex;flex-direction:column;gap:5px;font-size:.86rem;color:var(--texte)}
.proches li{line-height:1.45}.proches small{color:var(--discret)}
.lieu-mini{display:inline-grid;place-items:center;width:20px;height:20px;border-radius:50%;border:1.5px solid currentColor;margin-right:6px;vertical-align:-5px}
.lieu-mini svg{width:12px;height:12px}.lieu-mini.transport{color:#005875}.lieu-mini.ecole{color:#8A6A2F}.lieu-mini.commerce{color:#616B75}
@keyframes pop{from{scale:0;opacity:0}to{scale:1;opacity:1}}
button.repere:hover{scale:1.25;transition:scale .15s}
.panneau{position:static;margin:.6rem 0 0;background:var(--carte);border:1px solid var(--trait);border-top:3px solid var(--laiton);border-radius:8px;padding:12px 14px;display:flex;flex-direction:column;gap:6px}
.panneau[hidden]{display:none}
.panneau .titre{font-family:var(--display);font-weight:500;font-size:1.25rem;color:var(--bleu)}
.panneau .sous{font-size:.88rem;color:var(--discret)}
.panneau .heure{display:flex;align-items:center;gap:8px;font-size:.85rem;color:var(--discret)}
.panneau .heure input{flex:1;accent-color:#B0894C}
.panneau .heure output{min-width:70px;text-align:right;color:var(--laiton-texte);font-weight:600}
.panneau .actions{display:flex;flex-wrap:wrap;gap:8px;margin-top:2px}
.panneau a.voir{background:var(--bleu);color:#fff;padding:9px 14px;border-radius:6px;font-weight:600;text-decoration:none;font-size:.92rem}
.panneau button{font:inherit;font-size:.9rem;background:transparent;border:1px solid var(--trait);border-radius:6px;padding:8px 12px;color:var(--texte);cursor:pointer}
.recherche{position:relative;margin:0 0 14px}
.recherche label{display:block;font-size:.8rem;letter-spacing:.12em;text-transform:uppercase;color:var(--laiton-texte);font-weight:600;margin:0 0 6px}
.recherche input{width:100%;font:inherit;font-size:1.05rem;padding:13px 14px;border:1px solid var(--trait);border-radius:8px;background:#fff;color:var(--texte)}
.recherche input:focus{outline:2px solid var(--bleu);outline-offset:1px;border-color:var(--bleu)}
.propositions{position:absolute;left:0;right:0;top:100%;margin:4px 0 0;padding:4px;list-style:none;background:#fff;border:1px solid var(--trait);border-radius:8px;box-shadow:0 6px 18px rgba(22,26,30,.12);z-index:1000;display:none}
.propositions li{padding:10px 12px;border-radius:6px;cursor:pointer}
.propositions li small{color:var(--discret);margin-left:6px}
.propositions li[aria-selected=true],.propositions li:hover{background:var(--teinte)}
.carte.grande{height:520px}
@media (max-width:600px){.carte{height:460px}.carte.grande{height:480px}}
.resume{display:none;background:var(--carte);border:1px solid var(--trait);border-left:3px solid var(--laiton);border-radius:8px;padding:14px 16px;margin:0 0 1rem}
.resume b{font-family:var(--display);font-weight:500;font-size:1.35rem;color:var(--bleu)}
.resume p{margin:.3rem 0 .7rem;color:var(--discret)}
.resume a.bouton{display:inline-block;background:var(--bleu);color:#fff;padding:10px 16px;border-radius:6px;font-weight:600;text-decoration:none}
.resume.absente{border-left-color:var(--trait)}
.legende{display:flex;flex-wrap:wrap;gap:14px;font-size:.82rem;color:var(--discret);margin:0 0 1rem}
.legende i{display:inline-block;width:10px;height:10px;border-radius:50%;margin-right:5px;vertical-align:middle}
.repere{width:18px;height:18px;border-radius:50%;background:var(--bleu);border:3px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.35)}
.repere.picking{background:var(--laiton)}
.leaflet-popup-content{font-family:var(--body);font-size:.9rem;line-height:1.45}
.leaflet-popup-content b{font-family:var(--display);font-weight:500;font-size:1.05rem}
.leaflet-popup-content a.voir{display:inline-block;margin-top:6px;font-weight:600}
.typo{margin:0 0 12px;border:1px solid var(--trait);border-radius:10px;background:var(--carte);overflow:hidden}
.typo-tete{display:grid;grid-template-columns:1fr auto;gap:2px 14px;align-items:center;padding:14px 16px}
.typo h3{font-family:var(--display);font-weight:500;font-size:1.3rem;line-height:1.15;margin:0}
.typo-infos{grid-column:1;margin:0;color:var(--discret);font-size:.95rem}
.typo-infos b{color:var(--texte);font-weight:600}
.typo-voir{grid-row:1/3;grid-column:2;font:inherit;font-weight:600;min-height:44px;padding:0 16px;border-radius:6px;border:1px solid var(--bleu);background:transparent;color:var(--bleu);cursor:pointer}
.typo-voir[aria-expanded=true]{background:var(--bleu);color:#fff}
.typo-corps{border-top:1px solid var(--trait);overflow-x:auto}
.typo-corps[hidden]{display:none}
.typo-corps table.lots{border:0;border-radius:0}
@media(max-width:560px){.typo-tete{grid-template-columns:1fr;gap:6px}.typo-voir{grid-row:auto;grid-column:1;width:100%}}
table.lots{width:100%;border-collapse:collapse;background:var(--carte);border:1px solid var(--trait);border-radius:8px;overflow:hidden;font-size:.92rem}
table.lots th{text-align:left;font-weight:600;font-size:.78rem;letter-spacing:.06em;text-transform:uppercase;color:var(--laiton-texte);padding:9px 10px;border-bottom:1px solid var(--trait)}
table.lots td{padding:9px 10px;border-bottom:1px solid var(--trait)}
table.lots tr:last-child td{border-bottom:0}
table.lots td.plan{text-align:right;white-space:nowrap}
table.lots td.plan a{font-weight:600;text-decoration:none}
table.lots td.prix-lot{font-weight:600;white-space:nowrap}
table.lots td.prix-lot .tva{font-weight:600;color:var(--bleu)}
table.lots td.prix-lot small{font-weight:400;font-size:.72rem;color:var(--discret)}
@media (max-width:480px){table.lots{font-size:.86rem}table.lots th,table.lots td{padding:8px 5px}table.lots .long{display:none}table.lots th{font-size:.7rem;letter-spacing:.02em}}
@media (min-width:960px) and (max-width:1200px){table.lots{font-size:.86rem}table.lots th,table.lots td{padding:8px 6px}table.lots .long{display:none}table.lots th{font-size:.7rem;letter-spacing:.02em}}
.immeuble .scene{position:relative;background:linear-gradient(#FBF8F1,#F4F0E8);border:1px solid var(--trait);border-radius:8px;padding:8px;margin:0 0 .4rem;overflow:hidden}
.immeuble svg{display:block;width:100%;height:auto;max-height:520px}
.immeuble .lot{cursor:pointer;transition:opacity .2s}
.immeuble .lot.eteint{opacity:.18}
.immeuble .lot.actif polygon{stroke:#B0894C;stroke-width:2.5}
.fiche-lot{background:var(--carte);border:1px solid var(--trait);border-left:3px solid var(--laiton);border-radius:8px;padding:10px 14px;margin:.6rem 0 0;font-size:.92rem;color:var(--discret);min-height:3.2em}
.fiche-lot b{color:var(--bleu)}
.bulle{position:absolute;min-width:150px;background:#fff;border:1px solid var(--trait);border-top:3px solid var(--laiton);border-radius:6px;padding:8px 10px;font-size:.88rem;line-height:1.4;box-shadow:0 6px 18px rgba(22,26,30,.15);pointer-events:none}
.bulle b{color:var(--bleu)}
.bulle a{pointer-events:auto;font-weight:600}
tr.vise td{background:var(--teinte)}
.atouts{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:12px;margin:0 0 1.4rem}
.atout{background:var(--carte);border:1px solid var(--trait);border-radius:10px;padding:14px 16px}
.atout h3{font-size:.78rem;letter-spacing:.12em;text-transform:uppercase;color:var(--laiton-texte);margin:0 0 .6rem;font-weight:600}
.atout p{margin:0}.atout .gros{font-size:1.15rem;font-weight:600;color:var(--texte)}
.transport{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.transport span:not(.ligne){display:flex;flex-direction:column;line-height:1.3}.transport small{color:var(--discret);font-size:.82rem}
.transport em{font-style:normal;margin-left:auto;font-weight:600;color:var(--bleu);white-space:nowrap}
.ligne{display:inline-flex;align-items:center;justify-content:center;min-width:34px;height:34px;padding:0 6px;box-sizing:border-box;font-weight:700;font-size:.95rem;background:var(--bleu);color:#fff}
.ligne.metro{border-radius:50%}.ligne.rer{border-radius:6px;min-width:38px}.ligne.train{border-radius:6px}.ligne.tram{border-radius:6px;background:#fff;color:var(--bleu);border:2px solid var(--bleu)}
.liste-atouts{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:8px}
.liste-atouts li{line-height:1.35}.liste-atouts small{display:block;color:var(--discret);font-size:.85rem}
.selection{background:var(--carte);border:1px solid var(--bleu);border-left-width:5px;border-radius:10px;padding:14px 16px;margin:0 0 1rem}
.selection h2{margin:0 0 .5rem;font-size:1.15rem;color:var(--bleu)}.selection h2 span{font-family:inherit;font-size:.9rem;font-weight:600;color:var(--discret)}
.sel-vide{margin:0;color:var(--discret);font-size:.95rem}
.sel-liste{list-style:none;margin:0 0 .8rem;padding:0;display:flex;flex-direction:column;gap:10px}
.sel-liste li{display:flex;flex-wrap:wrap;align-items:center;gap:4px 12px;padding:8px 0;border-top:1px solid var(--trait)}.sel-liste li:first-child{border-top:0}
.sel-liste .qui{font-weight:700;color:var(--bleu)}.sel-liste .qui small{font-weight:500;color:var(--discret);margin-left:6px}
.sel-liste .num{font-weight:700;border:1px solid var(--laiton);color:var(--laiton-texte);border-radius:6px;padding:1px 8px;font-size:.88rem}
.sel-liste .px{display:flex;flex-wrap:wrap;gap:6px;width:100%}.sel-liste .px span{background:var(--teinte);border-radius:16px;padding:2px 10px;font-weight:600;font-size:.88rem;white-space:nowrap}.sel-liste .px small{font-weight:400;color:var(--discret)}
.sel-liste .retirer{margin-left:auto;background:none;border:0;color:var(--discret);text-decoration:underline;font:inherit;font-size:.88rem;cursor:pointer;padding:4px}
.sel-parler{border:0;background:var(--bleu);color:#fff;border-radius:6px;padding:12px 18px;font:inherit;font-weight:600;cursor:pointer}
.sel-ok{margin:.6rem 0 0;font-weight:600;color:var(--bleu)}
.actions-lot{display:flex;flex-direction:column;align-items:flex-end;gap:6px}.actions-lot .lien-visite{margin:0}
.lien-selection{white-space:normal;padding:4px 10px;border:1px solid var(--bleu);border-radius:6px;background:var(--bleu);color:#fff;font:inherit;font-size:.82rem;font-weight:600;cursor:pointer;line-height:1.15}
.lien-selection[aria-pressed=true]{background:var(--teinte);color:var(--bleu)}
@media(max-width:480px){.lien-selection{width:62px;padding:4px 2px;font-size:.7rem;text-align:center}.actions-lot .lien-visite{width:62px}.actions-lot{align-items:stretch}}
.barre-sel{position:fixed;left:0;right:0;bottom:0;z-index:30;padding:10px 16px;background:var(--carte);border-top:1px solid var(--trait);box-shadow:0 -4px 14px rgba(22,26,30,.1)}
.barre-sel[hidden]{display:none}
.barre-sel button{width:100%;border:0;background:var(--bleu);color:#fff;border-radius:6px;padding:12px;font:inherit;font-weight:600;cursor:pointer}
@media(min-width:960px){.barre-sel{display:none!important}}
tr.choisi td{background:var(--teinte)}
tr.choisi td:first-child{box-shadow:inset 5px 0 0 var(--bleu);font-weight:700}
.legende-typo{display:flex;flex-wrap:wrap;gap:12px;font-size:.8rem;color:var(--discret);margin:0 0 .4rem}
.legende-typo i{display:inline-block;width:12px;height:12px;border-radius:2px;margin-right:5px;vertical-align:middle}
.page-prog{max-width:1240px}
.hero{display:flex;align-items:flex-end;justify-content:space-between;gap:20px;flex-wrap:wrap;margin:0 0 1.2rem}
.hero .sur{font-size:.8rem;letter-spacing:.14em;text-transform:uppercase;color:var(--laiton-texte);font-weight:600;margin:0 0 .5rem}
.hero .chapo{margin:0 0 .9rem}
.contact-bas{margin:2rem 0 0;color:var(--discret)}
.prog .meta{margin:0;font-size:.92rem;color:var(--discret)}
.autres,.en-chiffres{margin:1.2rem 0 0;border:1px solid var(--trait);border-radius:8px;background:var(--carte)}
.autres>summary,.en-chiffres>summary{cursor:pointer;padding:14px 16px;font-weight:600;color:var(--bleu)}
.autres[open]>.liste,.en-chiffres[open]>.chiffres,.en-chiffres[open]>.deux,.en-chiffres[open]>.guide{margin:0 14px 14px}
.en-chiffres[open]>.deux,.en-chiffres[open]>.guide{margin-top:10px}
.contact-bas p{margin:0}
.acces-hote{margin:10px 0 0}
.acces-hote:empty{display:none}
.acces{background:var(--carte);border:1px solid var(--trait);border-radius:10px;padding:16px 16px 14px}
.acces h3{margin:0 0 .4rem;font-size:1.15rem}
.acces .acces-sous{margin:0 0 .9rem;color:var(--discret)}
.acces .acces-contact{margin:.2rem 0 0;font-size:.9rem;color:var(--discret)}
.volet .acces{margin:0 8px}
.volet3d .volet-barre .ferme3d{margin:0 0 0 auto}
.volet-lot{margin:0;padding:2px 12px 10px;font-weight:600;color:var(--bleu);line-height:1.45}
.volet-actions:empty{display:none}
.astuce-plan{display:none;margin:6px 0 0;font-size:.82rem;color:var(--discret)}
@media(max-width:700px){.astuce-plan{display:block}.volet .acces{margin:0}}
.immeuble .vue .note.consigne{margin:.5rem 0 0;font-size:.9rem}
.bouton-plein{background:var(--bleu);color:#fff;padding:11px 18px;border-radius:6px;font-weight:600;text-decoration:none}
.retour-carte{font-weight:600;font-size:.92rem;text-decoration:none;border:1px solid var(--trait);border-radius:6px;padding:10px 14px;background:var(--carte)}
.reperes{display:grid;grid-template-columns:repeat(2,1fr);gap:10px;margin:0 0 1.6rem}
.repere-cle{background:var(--carte);border:1px solid var(--trait);border-radius:8px;padding:13px 14px}
.repere-cle b{display:block;font-family:var(--display);font-weight:500;font-size:1.45rem;color:var(--bleu);line-height:1.15}
.repere-cle span{font-size:.84rem;color:var(--discret)}
.titre-listes{font-family:var(--display);font-weight:500;font-size:1.35rem;margin:0 0 .7rem}
.immeuble .listes .typo h3{font-size:1.02rem}
.immeuble .listes{margin-top:1.4rem}
.immeuble .vue{background:var(--carte);border:1px solid var(--trait);border-radius:10px;padding:12px}
.onglets{display:flex;gap:4px;border-bottom:1px solid var(--trait);margin:0 0 12px}
.onglets button{font:inherit;font-weight:600;font-size:.95rem;padding:9px 14px;border:0;border-bottom:3px solid transparent;background:transparent;color:var(--discret);cursor:pointer;margin-bottom:-1px}
.onglets button[aria-selected=true]{color:var(--bleu);border-bottom-color:var(--laiton)}
.plan-cadre{display:grid;grid-template-columns:auto 1fr;gap:10px;align-items:stretch}
.etages{display:flex;flex-direction:column;gap:4px}
.etages button{font:inherit;font-size:.82rem;font-weight:600;min-width:58px;padding:6px 8px;border:1px solid var(--trait);border-radius:6px;background:#fff;color:var(--texte);cursor:pointer;display:flex;justify-content:space-between;gap:8px;align-items:center}
.etages button small{font-weight:600;color:var(--bleu);background:var(--teinte);border-radius:9px;padding:0 6px;font-size:.74rem}
.etages button.vide{color:var(--discret)}.etages button.vide small{background:transparent;color:var(--discret)}
.etages button.tout{justify-content:center;margin-bottom:4px;border-color:var(--laiton);color:var(--laiton-texte)}
.etages button[aria-pressed=true]{background:var(--bleu);border-color:var(--bleu);color:#fff}
.etages button[aria-pressed=true] small{background:rgba(255,255,255,.22);color:#fff}
.plan-dessin{min-width:0}
.etage-titre{margin:0 0 6px;font-size:.88rem;color:var(--discret)}
#plan{display:block;width:100%;height:auto;border-radius:8px;border:1px solid var(--trait)}
#plan[hidden],#imm3d[hidden],.vues[hidden]{display:none}
#plan text{font-family:var(--body);pointer-events:none}
#plan .case{cursor:pointer;outline:none}
#plan .case rect:first-child{transition:opacity .2s}
#plan .case.eteinte{opacity:.22}
#plan .case.choisie rect:first-child{stroke:#B0894C;stroke-width:.55}
.plan-promoteur{margin:0 0 12px}.plan-promoteur img{width:100%;border-radius:8px;border:1px solid var(--trait)}.plan-promoteur figcaption{font-size:.8rem;color:var(--discret);margin-top:4px}
.immeuble .vue .note{margin:.6rem 0 0}
@media (min-width:700px){.reperes{grid-template-columns:repeat(4,1fr)}}
@media (min-width:960px){
  .immeuble{display:grid;grid-template-columns:minmax(0,1.25fr) minmax(0,1fr);gap:0 24px;align-items:start}
  .immeuble .vue{position:sticky;top:10px}
  .immeuble .colonne-imm{position:sticky;top:10px}
  .immeuble .colonne-imm .vue{position:static}
  .immeuble .listes{margin-top:0}
}
.vues{display:flex;flex-wrap:wrap;gap:6px;margin:.5rem 0 .6rem}
.vues button{font:inherit;font-size:.88rem;padding:8px 12px;border-radius:6px;border:1px solid var(--trait);background:#fff;color:var(--bleu);font-weight:600;cursor:pointer}
.vues button:hover{background:var(--teinte)}
.geste{position:absolute;left:50%;bottom:14px;translate:-50% 0;background:rgba(0,88,117,.92);color:#fff;font-size:.88rem;font-weight:600;padding:8px 14px 8px 40px;border-radius:20px;pointer-events:none;opacity:0;transition:opacity .4s;z-index:2;white-space:nowrap}
.geste.visible{opacity:1}
.geste .main{position:absolute;left:12px;top:50%;width:16px;height:16px;margin-top:-8px;border-radius:50%;border:2px solid #fff;animation:glisse 1.6s ease-in-out infinite}
@keyframes glisse{0%,100%{translate:-4px 0}50%{translate:6px 0}}
.info-prog{position:absolute;left:50%;bottom:calc(100% + 8px);translate:-50% 0;background:#005875;color:#fff;font-family:var(--body);font-size:.8rem;line-height:1.35;padding:6px 10px;border-radius:6px;white-space:nowrap;text-align:left;box-shadow:0 3px 10px rgba(22,26,30,.25);opacity:0;pointer-events:none;transition:opacity .15s;z-index:5}
.info-prog b{display:block;font-family:var(--display);font-weight:500;font-size:.95rem}
button.repere.groupe{width:24px;height:24px;display:flex;align-items:center;justify-content:center}
button.repere.groupe::before{content:attr(data-n);color:#fff;font:600 .62rem var(--body)}
button.repere.groupe.ouvert{z-index:8}
button.repere.groupe.ouvert .info-prog,button.repere.groupe:focus-visible .info-prog{opacity:1;pointer-events:auto}
.choix-prog{display:block;margin-top:6px;padding-top:6px;border-top:1px solid rgba(255,255,255,.35);cursor:pointer;text-decoration:underline}
.info-prog::after{content:"";position:absolute;left:50%;top:100%;margin-left:-5px;border:5px solid transparent;border-top-color:#005875}
button.repere:hover .info-prog,button.repere:focus-visible .info-prog{opacity:1}
button.repere:hover{z-index:6}
.lieu:hover .info-prog,.lieu:focus .info-prog{opacity:1}
.lieu:hover,.lieu:focus{z-index:6;outline:none}
.lieu.ecole .info-prog{background:#8A6A2F}.lieu.ecole .info-prog::after{border-top-color:#8A6A2F}
.lieu.commerce .info-prog{background:#4A545E}.lieu.commerce .info-prog::after{border-top-color:#4A545E}
.boussole{position:absolute;left:12px;bottom:12px;width:64px;height:64px;padding:0;border:0;background:transparent;cursor:pointer;z-index:4;filter:drop-shadow(0 2px 5px rgba(22,26,30,.22))}
.boussole svg{display:block;width:100%;height:100%}
.boussole .aiguille{transition:transform .12s linear;transform-origin:0 0}
.scene3d{position:relative;border:1px solid var(--trait);border-radius:10px;overflow:hidden;background:radial-gradient(ellipse at 50% 30%,#FFFFFF 0%,#F4F0E8 70%);min-height:240px;touch-action:pan-y}
.scene3d canvas{display:block;width:100%;touch-action:none}
.coupe{display:flex;align-items:center;gap:10px;margin:0 0 10px;font-size:.9rem;color:var(--discret)}
.coupe input{flex:1;accent-color:#005875}
.coupe output{min-width:110px;text-align:right;color:var(--bleu);font-weight:600}
.aide{font-size:.85rem;color:var(--discret);margin:.5rem 0 0}
.perspective{margin:1rem 0 0}.perspective img{width:100%;border-radius:8px;border:1px solid var(--trait)}.perspective figcaption{font-size:.8rem;color:var(--discret);margin-top:4px}
.infos{display:grid;grid-template-columns:auto 1fr;gap:4px 14px;margin:0 0 1rem}
.infos dt{color:var(--discret)}
.infos dd{margin:0}
.note{font-size:.8rem;color:var(--discret);margin:1.2rem 0 0}
footer{border-top:1px solid var(--trait);padding:22px 16px;text-align:center;font-size:.85rem;color:var(--discret)}
footer a{color:var(--discret)}
.deps{display:grid;gap:8px}
.dep{border:1px solid var(--trait);border-radius:8px;background:var(--carte)}
.dep>summary{cursor:pointer;padding:13px 16px;font-weight:600;color:var(--bleu);display:flex;justify-content:space-between;gap:10px}
.dep>summary span{font-weight:400;color:var(--discret);font-size:.9rem}
.dep ul{list-style:none;margin:0;padding:0 16px 12px;display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:2px 18px}
.dep li{display:flex;justify-content:space-between;gap:8px;padding:7px 0;border-top:1px solid var(--trait)}
.dep li a{font-weight:600;text-decoration:none}
.dep li span{color:var(--discret);font-size:.88rem;white-space:nowrap}
.villes{display:grid;gap:12px}
.villes a{display:block;background:var(--carte);border:1px solid var(--trait);border-radius:8px;padding:16px;text-decoration:none;color:var(--texte)}
.villes a b{font-family:var(--display);font-weight:500;font-size:1.3rem;color:var(--bleu)}
.villes a span{display:block;color:var(--discret);font-size:.9rem}
@media (min-width:700px){.chiffres{grid-template-columns:repeat(4,1fr)}.deux{grid-template-columns:1fr 1fr}.liste,.villes{grid-template-columns:1fr 1fr}}
@media (min-width:1000px){.liste{grid-template-columns:1fr 1fr 1fr}}
`;

function tete({ titre, description, url, test, carte }) {
  return `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(titre)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${esc(url)}">
${test ? '<meta name="robots" content="noindex, nofollow">\n' : ''}<meta property="og:title" content="${esc(titre)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${esc(url)}">
<meta property="og:image" content="${SITE}/logo-glr.png">
<link rel="icon" type="image/png" href="/logo-glr.png">
<meta name="theme-color" content="#F4F0E8">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Bodoni+Moda:opsz,wght@6..96,400;6..96,500&family=Archivo:wght@400;500;600&display=swap">
${carte ? '<link rel="stylesheet" href="https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.css">\n' : ''}<style>${CSS}</style>
</head>
<body>
${test ? '<div class="test">Page d’essai — données fictives, non publiée</div>\n' : ''}<header><a href="/" aria-label="GLR Immobilier — accueil"><img src="/logo-glr.png" alt="GLR Immobilier" width="85" height="68"></a><a class="tel" href="tel:${CONTACT.tel}">${CONTACT.telAffiche}</a></header>`;
}

const pied = `<footer>GLR Immobilier — logements neufs en Île-de-France · <a href="/">Accueil</a> · <a href="/mentions-legales/">Mentions légales</a></footer>`;

function barres(obj, total) {
  const max = Math.max(1, ...Object.values(obj));
  return Object.entries(obj).map(([k, v]) =>
    `<div class="barre"><span>${esc(k)}</span><i><s style="width:${Math.round(v / max * 100)}%"></s></i><em>${nb(v)}</em></div>`).join('');
}

function carteProgramme(p) {
  // Deux ou trois lignes : nom, typologies · livraison · transport, disponibilité (et « à partir de » seulement si un prix est connu).
  const meta = [(p.typologies || []).length > 1 ? p.typologies[0] + ' au ' + p.typologies[p.typologies.length - 1] : (p.typologies || [])[0] || '',
    p.livraison ? (dejaLivre(p) ? 'déjà livré' : 'livraison ' + p.livraison.replace(/ trimestre /, ' trim. ')) : '',
    p.gare ? (p.gare_minutes_a_pied ? p.gare_minutes_a_pied + '\u00a0min ' : '') + deGare(p.gare) : ''].filter(Boolean).join(' · ');
  const prix = AFFICHER.prixAPartirDe && p.prix_a_partir_de != null && !p.picking ? `<span class="prix"><small>à partir de</small>${euros(p.prix_a_partir_de)}</span>` : '';
  const dispo = p.picking ? '<span class="dispo">Grille sur demande</span>' : (p.nb_lots_libres ? `<span class="dispo">${pluriel(p.nb_lots_libres, 'logement disponible', 'logements disponibles')}</span>` : '');
  const photo = p.image ? `<a class="prog-i" href="${esc(p.slug)}/" tabindex="-1" aria-hidden="true"><img src="${esc(p.image)}" alt="" width="960" height="640" loading="lazy" onerror="this.parentNode.remove()"></a>` : '';
  return `<article class="prog" data-typos="${esc((p.typologies || []).join(' '))}">
  ${photo}<h3><a href="${esc(p.slug)}/">${esc(p.nom)}</a></h3>
  ${meta ? `<p class="meta">${esc(meta)}</p>` : ''}
  ${prix || dispo ? `<div class="bas">${prix}${dispo}</div>` : ''}
</article>`;
}

function pageVille(d) {
  const c = d.chiffres, g = d.guide || {};
  const url = `${SITE}/neuf/${d.slug}/`;
  const titre = `Immobilier neuf à ${d.ville} (${d.cp}) : ${c.nb_programmes} programmes | GLR Immobilier`;
  const description = `${c.nb_programmes} programmes neufs et ${nb(c.nb_lots_libres)} logements disponibles à ${d.ville}` +
    (AFFICHER.prixM2 && c.prix_m2_moyen ? `, ${euros(c.prix_m2_moyen)}/m² en moyenne` : '') + `. Programmes, typologies et livraisons mis à jour chaque semaine ; plans présentés en rendez-vous.`;
  const typosFiltre = ['T1', 'T2', 'T3', 'T4', 'T5+'].filter(t => d.programmes.some(p => (p.typologies || []).includes(t)));
  // Programmes « picking » (sans mandat, source picking ; les « nomandat » ne sont jamais fournis) : en fin de liste, grille sur demande.
  const progs = [...d.programmes].sort((a, b) => (a.picking ? 1 : 0) - (b.picking ? 1 : 0) || (a.livraison_cle || '').localeCompare(b.livraison_cle || '') || (b.nb_lots_libres || 0) - (a.nb_lots_libres || 0));
  const progsVente = progs.filter(p => !p.picking), progsDemande = progs.filter(p => p.picking);
  const progsAvec = progsVente.filter(p => p.image), progsSans = progsVente.filter(p => !p.image), melange = progsAvec.length > 0 && progsSans.length > 0; // photos d'abord en grille, les autres en liste simple dessous
  const dv = donneesVille(d, true);
  const ld = {
    '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Accueil', item: SITE + '/' },
      { '@type': 'ListItem', position: 2, name: 'Immobilier neuf', item: SITE + '/neuf/' },
      { '@type': 'ListItem', position: 3, name: d.ville, item: url }]
  };
  return `${tete({ titre, description, url, test: d.test, carte: true })}
<main>
  <p class="fil"><a href="/">Accueil</a> › <a href="/neuf/">Immobilier neuf</a> › ${esc(d.ville)}</p>
  <h1>Immobilier neuf à ${esc(d.ville)}</h1>
  <hr class="filet">
  <p class="chapo">${pluriel(c.nb_programmes, 'programme neuf', 'programmes neufs')}, ${pluriel(c.nb_lots_libres, 'logement disponible', 'logements disponibles')} à ${esc(d.ville)} (${esc(d.cp)}).</p>

  ${dv.p.length ? blocCarte(false, dv.p.some(x => x.k)) : ''}
  ${typosFiltre.length > 1 ? `<div class="filtres" role="group" aria-label="Filtrer par taille"><button type="button" aria-pressed="true" data-t="">Tous</button>${typosFiltre.map(t => `<button type="button" aria-pressed="false" data-t="${t}">${t}</button>`).join('')}</div>` : ''}
  <div class="liste">
${(melange ? progsAvec : progsVente).map(carteProgramme).join('\n')}
  </div>${melange ? `
  <div class="autres-sans" id="autres-sans"><h2 class="autres-t">Autres programmes à ${esc(d.ville)}</h2>
  <div class="liste-compacte">
${progsSans.map(carteProgramme).join('\n')}
  </div></div>` : ''}
  <p class="vide">Aucun programme avec cette taille de logement en ce moment.</p>${d.programmes.some(x => x.image) ? '\n  <p class="note-persp">Perspectives non contractuelles.</p>\n  <style>.note-persp{font-size:.8rem;color:var(--discret);margin:10px 0 0}.prog-i{display:block;margin:-16px -16px 4px;aspect-ratio:3/2;overflow:hidden;border-radius:8px 8px 0 0;background:var(--teinte,#DCE7EC)}.prog-i img{display:block;width:100%;height:100%;object-fit:cover}.autres-t{font-family:var(--display);font-weight:500;font-size:1.3rem;margin:2rem 0 .8rem}.liste-compacte{display:grid;border:1px solid var(--trait);border-radius:8px;background:var(--carte);overflow:hidden}.liste-compacte .prog{border:0;border-radius:0;border-bottom:1px solid var(--trait);padding:12px 16px;display:grid;grid-template-columns:1fr auto;gap:2px 16px;align-items:baseline}.liste-compacte .prog:last-child{border-bottom:0}.liste-compacte .prog h3{grid-column:1;font-size:1.1rem}.liste-compacte .prog .meta{grid-column:1;margin:0}.liste-compacte .prog .bas{grid-column:2;grid-row:1/3;border:0;padding:0;margin:0;align-self:center}.liste-compacte .prog h3 a{display:inline-block;padding:10px 0}@media(max-width:700px){.liste-compacte .prog{grid-template-columns:1fr}.liste-compacte .prog .bas{grid-column:1;grid-row:auto;padding-top:4px}}</style>' + (melange ? "\n  <script>(function(){var g=document.getElementById('autres-sans');document.querySelectorAll('.filtres button').forEach(function(b){b.addEventListener('click',function(){setTimeout(function(){g.style.display=[].some.call(g.querySelectorAll('.prog'),function(c){return c.style.display!=='none'})?'':'none'})})})})();</script>" : '') : ''}
  ${progsDemande.length ? `<details class="autres"><summary>${pluriel(progsDemande.length, 'autre programme', 'autres programmes')} : grille sur demande</summary><div class="liste">
${progsDemande.map(carteProgramme).join('\n')}
  </div></details>` : ''}

  <details class="en-chiffres">
    <summary>Le neuf à ${esc(d.ville)} en chiffres</summary>
    <div class="chiffres">
      <div class="chiffre"><b>${nb(c.nb_programmes)}</b><span>programmes en vente</span></div>
      <div class="chiffre"><b>${nb(c.nb_lots_libres)}</b><span>logements disponibles</span></div>
      ${AFFICHER.prixM2 ? `<div class="chiffre"><b>${c.prix_m2_moyen ? euros(c.prix_m2_moyen) : '—'}</b><span>prix moyen au m²</span></div>` : ''}
      ${AFFICHER.prixAPartirDe ? `<div class="chiffre"><b>${c.prix_entree ? euros(c.prix_entree) : '—'}</b><span>premier prix</span></div>` : `<div class="chiffre"><b>${nb(Object.keys(c.livraisons || {}).length)}</b><span>années de livraison</span></div>`}
    </div>
    <div class="deux">
      ${c.typologies ? `<div class="bloc"><h3>Logements disponibles par taille</h3>${barres(c.typologies)}</div>` : ''}
      ${c.livraisons ? `<div class="bloc"><h3>Programmes par année de livraison</h3>${barres(c.livraisons)}</div>` : ''}
    </div>
    ${g.intro || (g.transports && g.transports.length) || g.zone_ptz || g.tva_reduite ? `<div class="bloc guide">
      ${g.intro ? `<p>${esc(g.intro)}</p>` : ''}
      ${g.transports && g.transports.length ? `<h3>Transports</h3><ul>${g.transports.map(t => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}
      ${g.zone_ptz ? `<p>${esc(d.ville)} est en zone ${esc(g.zone_ptz)} pour le prêt à taux zéro.</p>` : ''}
      ${g.tva_reduite ? `<p>Certains programmes sont éligibles à la TVA réduite à 5,5 %, sous conditions de ressources.</p>` : ''}
    </div>` : ''}
  </details>

  <section class="contact-bas" id="contact">
    <p>Les plans sont présentés en rendez-vous avec un conseiller. Une question ? <a href="tel:${CONTACT.tel}">Appeler le ${CONTACT.telAffiche}</a> · <a href="mailto:${CONTACT.mail}?subject=${encodeURIComponent('Plans et prix à ' + d.ville)}">Écrire</a></p>
  </section>
  <p class="note">Disponibilités relevées le ${dateFr(d.maj)} ; elles changent chaque semaine et sont confirmées par votre conseiller.</p>
</main>
${pied}
<script type="application/ld+json">${JSON.stringify(ld)}</script>
${dv.p.length ? `${LIBS}
<script type="application/json" id="carte-data">${JSON.stringify({ ville: d.slug, villes: [dv] }).replace(/</g, '\\u003c')}</script>
<script type="module" src="/neuf/carte.js?v=${VERSION_JS}"></script>` : ''}
<script>
(function(){var bs=document.querySelectorAll('.filtres button'),cs=document.querySelectorAll('.prog'),v=document.querySelector('.vide');
bs.forEach(function(b){b.addEventListener('click',function(){var t=b.getAttribute('data-t'),n=0;
bs.forEach(function(x){x.setAttribute('aria-pressed',x===b?'true':'false')});
cs.forEach(function(c){var ok=!t||(' '+c.getAttribute('data-typos')+' ').indexOf(' '+t+' ')>-1;c.style.display=ok?'':'none';if(ok)n++});
v.style.display=n?'none':'block';});});})();
</script>
</body>
</html>
`;
}

function contour(d) {
  if (!d.insee) return null;
  const f = path.join(ICI, 'donnees', 'contours', d.insee + '.json');
  if (!fs.existsSync(f)) return null;
  // Contour officiel de la commune (geo.api.gouv.fr, Licence Ouverte), coordonnées arrondies pour alléger la page.
  const g = JSON.parse(fs.readFileSync(f, 'utf8')).geometry;
  const arr = c => typeof c[0] === 'number' ? [Math.round(c[0] * 1e4) / 1e4, Math.round(c[1] * 1e4) / 1e4] : c.map(arr);
  return { type: 'Feature', properties: {}, geometry: { type: g.type, coordinates: arr(g.coordinates) } };
}

// Boussole : toujours affichée, de la carte de l'Île-de-France jusqu'à l'immeuble ; l'aiguille laiton montre le nord
const BOUSSOLE = id => `<button type="button" class="boussole" id="${id}" aria-label="Boussole : la pointe bleue marquée N indique le nord. Appuyer pour remettre le nord en haut." title="Remettre le nord en haut"><svg viewBox="-30 -30 60 60"><circle r="28" fill="#fff" stroke="#D8D2C5" stroke-width="1.4"/><g class="aiguille"><text x="0" y="-15.5" font-size="11" font-weight="700" text-anchor="middle" fill="#005875" font-family="Archivo,Arial,sans-serif">N</text><polygon points="0,-13 6.5,6 0,2 -6.5,6" fill="#005875"/><polygon points="0,2 6.5,6 0,20 -6.5,6" fill="#D8D2C5"/><line x1="-22" y1="0" x2="-18" y2="0" stroke="#9AA3AC" stroke-width="1.4"/><line x1="18" y1="0" x2="22" y2="0" stroke="#9AA3AC" stroke-width="1.4"/><line x1="0" y1="22" x2="0" y2="25" stroke="#9AA3AC" stroke-width="1.4"/></g><circle r="2" fill="#B0894C"/></svg></button>`;
const LIBS = `<link rel="modulepreload" href="https://unpkg.com/three@0.160.0/build/three.module.js"><link rel="modulepreload" href="https://unpkg.com/three@0.160.0/examples/jsm/controls/OrbitControls.js"><link rel="modulepreload" href="/neuf/maquette.js"><link rel="modulepreload" href="/neuf/immeuble3d.js">
<script src="https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.js"></script>
<script type="importmap">{"imports":{"three":"https://unpkg.com/three@0.160.0/build/three.module.js","three/addons/":"https://unpkg.com/three@0.160.0/examples/jsm/"}}</script>`;
const ARRONDI = x => Math.round(x * 1000) / 1000;
const logementsPublics = p => (p.logements || []).map(l => ({ i: l.id == null ? '' : String(l.id), t: l.typo, s: l.surface, e: l.etage == null ? null : l.etage, x: l.exterieur || '', n: l.numero ? String(l.numero) : '' }));
// Données de la carte d'une ville ; avecMaquette = on embarque les logements (sans prix) pour la maquette 3D
function donneesVille(d, avecMaquette) {
  return {
    v: d.ville, s: d.slug, cp: d.cp, i: d.insee || '', c: contour(d),
    r: `${pluriel(d.chiffres.nb_programmes, 'programme', 'programmes')} · ${nb(d.chiffres.nb_lots_libres)} logements disponibles`,
    p: d.programmes.filter(p => p.position && p.position.latitude != null).map(p => ({
      n: p.nom, s: p.slug, k: !!p.picking, a: ARRONDI(p.position.latitude), o: ARRONDI(p.position.longitude),
      z: !!(p.position && p.position.approx), u: `${d.slug}/${p.slug}/`,
      l: p.livraison || '', d: p.picking ? 'Grille sur demande' : (p.nb_lots_libres ? pluriel(p.nb_lots_libres, 'logement disponible', 'logements disponibles') : ''),
      }))
  };
}
const blocCarte = (grande, legendePicking) => `<div class="carte-zone">
    <div id="carte" class="carte${grande ? ' grande' : ''}" aria-label="Carte des programmes neufs"></div>
    ${BOUSSOLE('boussole-carte')}
  </div>
  <div class="fil-carte"><span id="fil-carte">Touchez un département.</span><span class="boutons-carte"><button type="button" id="carte-idf" hidden>Toute l’Île-de-France</button></span></div>
  <p class="legende"><span><i style="background:var(--bleu)"></i>Programme en vente</span>${legendePicking ? '<span><i style="background:var(--laiton)"></i>Grille sur demande</span>' : ''}</p>`;

function pageProgramme(d, p) {
  const url = `${SITE}/neuf/${d.slug}/${p.slug}/`;
  const titre = `${p.nom} à ${d.ville} — programme neuf | GLR Immobilier`;
  const description = `${p.nom}, programme neuf à ${d.ville} (${d.cp})` + (p.promoteur ? ` par ${p.promoteur}` : '') + (p.livraison ? `, livraison ${p.livraison}` : '') +
    (p.nb_lots_libres ? `. ${pluriel(p.nb_lots_libres, 'logement disponible', 'logements disponibles')}` : '') + `. Plans envoyés par GLR Immobilier.`;
  const infos = [['Promoteur', p.promoteur], ['Livraison', p.livraison], ['Quartier', p.quartier],
    ['Transport', p.gare ? p.gare + (p.gare_minutes_a_pied ? ' · ' + p.gare_minutes_a_pied + '\u00a0min à pied' : '') : null],
    ['Dispositifs', (p.dispositifs || []).filter(x => !/LLI|LMNP/i.test(x)).join(', ') || null]].filter(x => x[1]);
  const ordre = ['T1', 'T2', 'T3', 'T4', 'T5+'];
  const groupes = {};
  for (const l of p.logements || []) (groupes[l.typo] = groupes[l.typo] || []).push(l);
  const typos = Object.keys(groupes).sort((a, b) => ordre.indexOf(a) - ordre.indexOf(b));
  const ss = (p.logements || []).map(l => l.surface).filter(x => x != null);
  const surfaces = ss.length ? (Math.round(Math.min(...ss)) === Math.round(Math.max(...ss)) ? Math.round(ss[0]) + '\u00a0m²' : Math.round(Math.min(...ss)) + ' à ' + Math.round(Math.max(...ss)) + '\u00a0m²') : '';
  const etage = e => e == null ? 'non précisé' : e === 0 ? 'RDC' : e + (e === 1 ? 'er' : 'e');
  const plan2d = (p.logements || []).some(l => l.p2d && l.id); // au moins un logement a un plan du promoteur (jamais d'adresse : seulement ce drapeau)
  const acces = typos.length > 0; // formulaire d'accès à la place de « appelez-nous »
  const idsPlan = (p.logements || []).filter(l => l.p2d && l.id).map(l => l.id).join(',');
  // Zone de l'immeuble 3D en haut de fiche (les plans et visites de logement s'ouvrent dans un volet sous leur ligne, construit par visite3d.js)
  const zoneDocs = () => `<div class="immeuble3d" id="visite3d">
      <p class="etat3d" hidden></p>
      <iframe title="Immeuble 3D de ${esc(p.nom)}" allow="fullscreen"></iframe>
    </div><div class="acces-hote" id="acces-imm"></div>`;
  const fourchette = ls => { const x = ls.map(l => l.surface).filter(v => v != null); if (!x.length) return ''; const a = Math.round(Math.min(...x)), b = Math.round(Math.max(...x)); return a === b ? a + '\u00a0m²' : 'de ' + a + ' à ' + b + '\u00a0m²'; };
  // Une carte par typologie, logements repliés (Alex, 18/12/2026 : « il faudrait que tu listes par typologie plutôt, parce que là, tous les lots à la ligne, ça fait pas beau »)
  const tableau = (t, k) => `<section class="typo"><div class="typo-tete"><h3>${esc(t)} · ${pluriel(groupes[t].length, 'logement', 'logements')}</h3><p class="typo-infos">${fourchette(groupes[t])}<span class="typo-des"></span></p><button type="button" class="typo-voir" aria-expanded="false" aria-controls="typo-${k}" data-lib="${groupes[t].length > 1 ? 'Voir les ' + groupes[t].length + ' logements' : 'Voir le logement'}">${groupes[t].length > 1 ? 'Voir les ' + groupes[t].length + ' logements' : 'Voir le logement'}</button></div>
  <div class="typo-corps" id="typo-${k}" hidden><table class="lots"><thead><tr><th>Surface</th><th>Étage</th><th>Extérieur</th><th>Prix</th><th></th></tr></thead><tbody>
  ${groupes[t].sort((a, b) => (a.surface || 0) - (b.surface || 0)).map(l => `<tr id="l-${esc(l.id == null ? '' : l.id)}"><td>${l.surface != null ? nb(l.surface) + '\u00a0m²' : '—'}</td><td>${etage(l.etage)}</td><td>${esc(l.exterieur || '—')}</td><td class="prix-lot" data-lot="${esc(l.id == null ? '' : l.id)}" data-s="${l.surface || ''}">…</td><td class="plan"><div class="actions-lot">${IMMEUBLE_3D && (l.p2d || (p.visite_3d && l.v3d)) && l.id ? `<button type="button" class="lien-visite" data-voir="${esc(l.id)}">Voir</button>` : ''}${acces && l.id ? `<button type="button" class="lien-selection" data-sel="${esc(l.id)}" aria-pressed="false">Ajouter à ma sélection</button>` : ''}</div></td></tr>`).join('\n  ')}
  </tbody></table></div></section>`;
  const typosLigne = typos.length > 1 ? typos[0] + ' au ' + typos[typos.length - 1] : typos[0] || '';
  const dispo = (p.dispositifs || []).filter(x => !/LLI|LMNP/i.test(x));
  const cles = [p.nb_lots_libres ? pluriel(p.nb_lots_libres, 'logement', 'logements') : '', typosLigne, surfaces,
    p.livraison ? (dejaLivre(p) ? 'déjà livré' : 'livraison ' + p.livraison.replace(/ trimestre /, ' trim. ')) : '',
    p.gare ? (p.gare_minutes_a_pied ? p.gare_minutes_a_pied + '\u00a0min à pied ' : 'à côté ') + deGare(p.gare) : ''].filter(Boolean);
  // Les avantages du programme, par catégories (demande d'Alex du 30/11/2026) : seules les informations réellement connues s'affichent.
  const tr = transportDe(p.gare);
  const exter = (p.logements || []).filter(l => l.exterieur).length;
  const carte = (titre, corps) => `<div class="atout"><h3>${titre}</h3>${corps}</div>`;
  const cartes = [];
  // Un transport n'est un avantage que s'il est vraiment proche : 16 minutes à pied au plus (arbitrage d'Alex du 30/11/2026) ; sans durée connue, on ne l'affiche pas.
  if (tr && p.gare_minutes_a_pied && p.gare_minutes_a_pied <= 16) cartes.push(carte('Transports', `<p class="transport">${pastilleLigne(tr)}<span><b>${esc(tr.station)}</b>${tr.ligne ? `<small>${esc(tr.type + ' ' + tr.code)}</small>` : ''}</span>${p.gare_minutes_a_pied ? `<em>${p.gare_minutes_a_pied} min à pied</em>` : ''}</p>`));
  if (p.livraison) cartes.push(carte('Livraison', `<p class="gros">${dejaLivre(p) ? 'Déjà livré' : esc(p.livraison)}</p>`));
  if (dispo.length) cartes.push(carte('Avantages financiers', `<ul class="liste-atouts">${dispo.map(x => /5,5/.test(x) ? '<li><b>TVA réduite à 5,5 %</b><small>sous conditions de ressources</small></li>' : /PTZ/i.test(x) ? '<li><b>Prêt à taux zéro</b><small>PTZ, sous conditions</small></li>' : /BRS/i.test(x) ? '<li><b>Bail réel solidaire</b><small>BRS, sous conditions</small></li>' : `<li><b>${esc(x)}</b></li>`).join('')}</ul>`));
  if ((p.logements || []).length) cartes.push(carte('Les logements', `<ul class="liste-atouts"><li><b>${pluriel(p.nb_lots_libres || p.logements.length, 'logement disponible', 'logements disponibles')}</b><small>${esc([typosLigne, surfaces].filter(Boolean).join(' · '))}</small></li>${exter ? `<li><b>${exter === p.logements.length ? 'Tous avec extérieur' : pluriel(exter, 'logement avec extérieur', 'logements avec extérieur')}</b></li>` : ''}</ul>`));
  if (p.quartier) cartes.push(carte('Quartier', `<p class="gros">${esc(p.quartier)}</p>`));
  const avantages = cartes.length ? `<section class="atouts" aria-label="Les avantages du programme">${cartes.join('')}</section>` : '';
  return `${tete({ titre, description, url, test: d.test })}\n<main class="page-prog">
  <p class="fil"><a href="/">Accueil</a> › <a href="/neuf/">Immobilier neuf</a> › <a href="../">${esc(d.ville)}</a> › ${esc(p.nom)}</p>
  <div class="lien-retour"><style>.lien-retour{margin:0 0 .8rem}.lien-retour a{display:inline-flex;align-items:center;min-height:44px;padding:0 14px;border:1px solid var(--trait);border-radius:6px;color:var(--bleu);font-weight:600;text-decoration:none;background:var(--carte)}</style><a href="../">← Retour à la carte de ${esc(d.ville)}</a></div>
  <header class="hero">
    <div>
      <p class="sur">Programme neuf · ${esc(d.ville)} (${esc(d.cp)})</p>
      <h1>${esc(p.nom)}</h1>
      <hr class="filet">
      <p class="chapo">${p.picking ? 'Nous pouvons vous obtenir la grille de ce programme sur demande.' : `${p.promoteur ? 'Un programme ' + esc(p.promoteur) : 'Un programme neuf'}${p.quartier ? ', quartier ' + esc(p.quartier) : ''}${p.livraison ? (dejaLivre(p) ? ', déjà livré' : ', livré au ' + esc(p.livraison)) : ''}.`}</p>
    </div>
  </header>
  ${avantages}
  <p class="rdv-fiche"><style>.rdv-fiche{margin:0 0 1.4rem}.rdv-fiche a{display:inline-flex;align-items:center;min-height:44px;padding:0 20px;border-radius:6px;background:var(--bleu);color:#fff;font-weight:600;text-decoration:none}</style><a href="/rdv/?v=theophile&amp;p=${encodeURIComponent(p.nom + ' à ' + d.ville)}">Prendre rendez-vous avec un conseiller</a></p>
  ${!IMMEUBLE_3D && p.image ? `<figure class="perspective perspective-tete"><style>.perspective-tete{margin:0 0 1.2rem;max-width:860px}.perspective-tete img{aspect-ratio:3/2;object-fit:cover;max-height:520px}</style><img src="${esc(p.image)}" alt="Perspective de ${esc(p.nom)}" width="960" height="640" onerror="this.parentNode.remove()"><figcaption>Perspective du promoteur, non contractuelle.</figcaption></figure>` : ''}
  ${typos.length ? `<section class="immeuble" id="immeuble">${!IMMEUBLE_3D ? '<style>@media(min-width:960px){.immeuble{display:block}.immeuble .colonne-imm,.immeuble .vue{position:static}.immeuble .listes{margin-top:1.4rem}}@media(max-width:959px){body{padding-bottom:84px}}</style>' : ''}
   ${p.pm === true ? `<div class="colonne-imm"><div class="onglets3d onglets-masse">${IMMEUBLE_3D ? `<button type="button" data-masse="vue" aria-pressed="true">${p.visite_3d ? 'Immeuble 3D' : 'Maquette'}</button>` : ''}<button type="button" data-masse="masse" aria-pressed="false">Plan de masse</button></div>
   <div class="vue vue-masse"><div class="immeuble3d volet3d"><p class="etat3d" hidden></p><iframe title="Plan de masse de ${esc(p.nom)}" allow="fullscreen"></iframe><div class="planbox" hidden><div class="pagesplan" hidden><button type="button" data-page="prec">Page précédente</button><span></span><button type="button" data-page="suiv">Page suivante</button></div><img alt="Plan de masse"><p class="astuce-plan">Touchez le plan pour l’agrandir.</p><a class="ouvrir-plan" target="_blank" rel="noopener" hidden>Ouvrir le plan de masse</a></div></div><div class="acces-hote" id="acces-masse"></div></div>` : ''}
   ${IMMEUBLE_3D ? `
   ${p.visite_3d ? `<div class="vue vue3d">
    ${zoneDocs()}
   </div>` : ''}
   ${p.visite_3d ? `   <div class="vue" id="secours3d" hidden>
    ${p.plan_masse ? `<figure class="plan-promoteur"><img src="${esc(p.plan_masse)}" alt="Plan de masse de ${esc(p.nom)}" loading="lazy"><figcaption>Plan de masse du promoteur, non contractuel.</figcaption></figure>` : ''}
    <div class="plan-cadre">
      <div class="etages" id="etages" role="group" aria-label="Choisir un étage"></div>
      <div class="plan-dessin">
        <p class="etage-titre" id="etage-titre"></p>
        <div class="scene3d" id="imm3d" data-lat="${p.position ? ARRONDI(p.position.latitude) : ''}" data-lng="${p.position ? ARRONDI(p.position.longitude) : ''}" aria-label="L’immeuble sur son terrain : faites-le tourner, choisissez un étage, touchez un logement"><div class="geste" id="geste"><span class="main"></span>Glissez pour tourner</div>${BOUSSOLE('boussole-immeuble')}</div>
        <svg id="plan" hidden role="img" aria-label="Plan de masse : l’immeuble sur son terrain, avec les logements disponibles de l’étage choisi"></svg>
      </div>
    </div>
    <div class="vues" role="group" aria-label="Changer de vue"><button type="button" data-vue="ensemble">Vue d’ensemble</button><button type="button" data-vue="rue">Depuis la rue</button><button type="button" data-vue="arriere">Côté jardin</button><button type="button" data-vue="dessus">Du dessus</button><button type="button" data-vue="tour">Faire le tour</button></div>
    <div class="coupe"><label for="heure">Soleil à</label><input type="range" id="heure" min="6" max="22" step="0.25" value="14"><output id="heure-val"></output></div>
    <div class="fiche-lot" id="bulle" aria-live="polite">Choisissez un étage à gauche, touchez un logement, ou passez sur une ligne de la liste.</div>
    <p class="note">Plan et maquette dessinés automatiquement à partir des logements disponibles : la forme réelle du bâtiment et la place exacte des logements sur l’étage peuvent différer.</p>
   </div>` : `   <div class="vue">
    ${p.plan_masse ? `<figure class="plan-promoteur"><img src="${esc(p.plan_masse)}" alt="Plan de masse de ${esc(p.nom)}" loading="lazy"><figcaption>Plan de masse du promoteur, non contractuel.</figcaption></figure>` : ''}
    <div class="plan-cadre">
      <div class="etages" id="etages" role="group" aria-label="Choisir un étage"></div>
      <div class="plan-dessin">
        <p class="etage-titre" id="etage-titre"></p>
        <div class="scene3d" id="imm3d" data-lat="${p.position ? ARRONDI(p.position.latitude) : ''}" data-lng="${p.position ? ARRONDI(p.position.longitude) : ''}" aria-label="L’immeuble sur son terrain : faites-le tourner, choisissez un étage, touchez un logement"><div class="geste" id="geste"><span class="main"></span>Glissez pour tourner</div>${BOUSSOLE('boussole-immeuble')}</div>
        <svg id="plan" hidden role="img" aria-label="Plan de masse : l’immeuble sur son terrain, avec les logements disponibles de l’étage choisi"></svg>
      </div>
    </div>
    <div class="vues" role="group" aria-label="Changer de vue"><button type="button" data-vue="ensemble">Vue d’ensemble</button><button type="button" data-vue="rue">Depuis la rue</button><button type="button" data-vue="arriere">Côté jardin</button><button type="button" data-vue="dessus">Du dessus</button><button type="button" data-vue="tour">Faire le tour</button></div>
    <div class="coupe"><label for="heure">Soleil à</label><input type="range" id="heure" min="6" max="22" step="0.25" value="14"><output id="heure-val"></output></div>
    <div class="fiche-lot" id="bulle" aria-live="polite">Choisissez un étage à gauche, touchez un logement, ou passez sur une ligne de la liste.</div>
    <p class="note">Plan et maquette dessinés automatiquement à partir des logements disponibles : la forme réelle du bâtiment et la place exacte des logements sur l’étage peuvent différer.</p>
   </div>`}
` : ''}
   ${p.pm === true ? '</div>' : ''}
   <div class="listes">
    ${acces ? `<section class="selection" id="selection" aria-label="Ma sélection" aria-live="polite">
      <h2>Ma sélection <span id="sel-n"></span></h2>
      <p class="sel-vide" id="sel-vide">Choisissez les logements qui vous intéressent : ils s’ajoutent ici, et nous en parlons ensemble.</p>
      <ul class="sel-liste" id="sel-liste"></ul>
      <button type="button" class="sel-parler" id="sel-parler" hidden>En parler avec un conseiller</button>
      <div class="acces-hote" id="acces-sel"></div>
      <p class="sel-ok" id="sel-ok" hidden>Merci. Un conseiller GLR vous rappelle pour parler de ces logements.</p>
    </section>` : ''}
    <h2 class="titre-listes">Les logements disponibles</h2>
    ${typos.map(tableau).join('\n    ')}
   </div>
  </section>
  ${IMMEUBLE_3D && p.image ? `<figure class="perspective"><img src="${esc(p.image)}" alt="Perspective de ${esc(p.nom)}" loading="lazy"><figcaption>Perspective du promoteur, non contractuelle.</figcaption></figure>` : ''}` : `<h2>Les logements</h2><p>La grille de ce programme est envoyée sur demande.</p>`}
${acces ? '<div class="barre-sel" id="barre-sel" hidden><button type="button">Ma sélection <b id="barre-n"></b></button></div>' : ''}
${acces ? `<section class="contact-bas" id="compte" data-p="${esc(p.pige_id || '')}" data-lots="${esc((p.logements || []).filter(l => IMMEUBLE_3D && l.v3d && l.id).map(l => l.id).join(','))}" data-plans="${esc(idsPlan)}">
    <p>Une question sur ce programme ? <a href="tel:${CONTACT.tel}">Appeler le ${CONTACT.telAffiche}</a> · <a href="mailto:${CONTACT.mail}?subject=${encodeURIComponent('Plans de ' + p.nom + ' à ' + d.ville)}">Écrire</a></p>
    <div class="acces" id="acces">
      <h3 id="acces-titre">Voir les plans avec un conseiller</h3>
      <p class="acces-sous">Les plans se présentent en rendez-vous, en direct avec un conseiller. Laissez-nous vos coordonnées : nous vous rappelons.</p>
      <style>.form3d .accord{min-height:44px;padding:4px 0}.form3d .accord input{margin:0;width:24px;height:24px}.form3d input:not([type=checkbox]),.form3d button.plein{min-height:44px}</style>
      <form id="f3d" class="form3d" novalidate data-prog="${esc(p.nom)}" data-ville="${esc(d.ville)}">
        <label>Prénom<input name="prenom" autocomplete="given-name" maxlength="80" required></label>
        <label>Nom<input name="nom" autocomplete="family-name" maxlength="80" required></label>
        <label>Téléphone<input name="telephone" type="tel" inputmode="tel" autocomplete="tel" maxlength="30" required></label>
        <label>E-mail<input name="email" type="email" autocomplete="email" maxlength="160" required></label>
        <label class="accord"><input name="accord" type="checkbox"><span>J\u2019accepte d\u2019être recontacté par GLR Immobilier au sujet de ce programme.</span></label>
        <label class="accord"><input name="accord_promoteurs" type="checkbox"><span>J\u2019accepte que GLR Immobilier transmette mes coordonnées aux promoteurs des programmes neufs de cette ville, afin d\u2019enregistrer ma demande auprès d\u2019eux.</span></label>
        <p class="erreur3d" id="f3d-err" role="alert"></p>
        <button type="submit" class="plein">Être rappelé</button>
      </form>
      <p class="acces-contact">Vous préférez nous parler ? <a href="tel:${CONTACT.tel}">Appeler</a> · <a href="mailto:${CONTACT.mail}?subject=${encodeURIComponent('Plans de ' + p.nom + ' à ' + d.ville)}">Écrire</a></p>
    </div>
    <div class="acces-ok" id="f3d-ok" hidden><h3>Merci, c’est noté.</h3><p>Un conseiller GLR Immobilier vous rappelle. Vous pouvez aussi choisir tout de suite un créneau : les plans vous sont présentés en rendez-vous.</p><p class="rdv-fiche"><a href="/rdv/?v=theophile&amp;p=${encodeURIComponent(p.nom + ' à ' + d.ville)}">Prendre rendez-vous avec un conseiller</a></p></div>
  </section>` : `  <section class="appel" id="compte">
    <h2>Parler de ce programme</h2>
    <p>Les plans sont présentés en rendez-vous, en direct avec un conseiller. Appelez-nous ou écrivez-nous.</p>
    <div class="boutons"><a class="plein" href="tel:${CONTACT.tel}">Appeler le ${CONTACT.telAffiche}</a><a class="creux" href="mailto:${CONTACT.mail}?subject=${encodeURIComponent('Plans de ' + p.nom + ' à ' + d.ville)}">Écrire un e-mail</a></div>
  </section>`}
  <p class="note" id="mention-tva" hidden>* TVA 5,5 % : prix réservé aux acheteurs éligibles, sous conditions de ressources.</p>
  <p class="note">Disponibilités et prix relevés le ${dateFr(d.maj)} ; ils changent chaque semaine et sont confirmés par votre conseiller.</p>
</main>
${pied}
${typos.length ? `${`<script type="application/json" id="logements-data">${JSON.stringify((p.logements || []).map(l => ({ i: l.id == null ? '' : String(l.id), t: l.typo, s: l.surface, e: l.etage == null ? null : l.etage, x: l.exterieur || '', n: l.numero ? String(l.numero) : '' }))).replace(/</g, '\\u003c')}</script>`}
${IMMEUBLE_3D ? `<script type="importmap">{"imports":{"three":"https://unpkg.com/three@0.160.0/build/three.module.js","three/addons/":"https://unpkg.com/three@0.160.0/examples/jsm/"}}</script>
${p.visite_3d ? '' : '<script src="/neuf/programme.js?v=' + VERSION_JS + '" defer></script>'}` : (acces ? '' : `<script>(function(){var bs=document.querySelectorAll('.immeuble .filtres button');bs.forEach(function(b){b.addEventListener('click',function(){var t=b.getAttribute('data-t')||'';bs.forEach(function(x){x.setAttribute('aria-pressed',x===b?'true':'false')});document.querySelectorAll('section.typo').forEach(function(sec){sec.style.display=!t||sec.querySelector('h3').textContent.indexOf(t+' ')===0?'':'none'})})})})();</script>`)}
${acces ? '<script src="/neuf/visite3d.js?v=' + VERSION_JS + '" defer></script>' : ''}
<script>
(function(){var cs=document.querySelectorAll('td.prix-lot'),eu=function(n){return Math.round(n).toLocaleString('fr-FR')+'\u00a0€'};
var poser=function(j){j=j||{};var a=j.prix||{},b=j.prix_tva_reduite||{};window.GLR_PRIX=a;window.GLR_PRIX_R=b;var deux=false;
cs.forEach(function(c){var k=c.getAttribute('data-lot'),v=a[k],w=b[k];if(w)deux=true;
c.innerHTML=v||w?(v?eu(v):'')+(w?(v?'<br>':'')+'<span class="tva">'+eu(w)+' <small>TVA\u00a05,5\u00a0%*</small></span>':''):'sur demande'});
var n=document.getElementById('mention-tva');if(n)n.hidden=!deux;try{window.dispatchEvent(new Event('glr-prix'))}catch(e){}};
${d.test ? `// Page d'essai : prix fictifs calculés ici, aucun prix dans le dépôt.
var a={},b={},red=${(p.dispositifs || []).some(x => /5,5/.test(x)) ? 'true' : 'false'};cs.forEach(function(c,n){var k=c.getAttribute('data-lot'),v=Math.round(c.getAttribute('data-s')*5200/1000)*1000;if(!red||n%4)a[k]=v;if(red&&n%3!==1)b[k]=Math.round(v*0.88/1000)*1000});poser({prix:a,prix_tva_reduite:b});` :
`fetch(${JSON.stringify(PRIX_URL)}+'?p='+encodeURIComponent(${JSON.stringify(String(p.pige_id || ''))}),{headers:{accept:'application/json'}})
.then(function(r){if(!r.ok)throw 0;return r.json()}).then(function(j){poser(j)}).catch(function(){poser(null)});`}
})();
</script>` : ''}
</body>
</html>
`;
}

const DEPS = [['75', 'Paris'], ['77', 'Seine-et-Marne'], ['78', 'Yvelines'], ['91', 'Essonne'], ['92', 'Hauts-de-Seine'], ['93', 'Seine-Saint-Denis'], ['94', 'Val-de-Marne'], ['95', 'Val-d’Oise']];
let versionContours = '0';
let versionPoints = '0';
function pageIndex(villes) {
  const test = villes.some(d => d.test);
  const url = SITE + '/neuf/';
  const nbProg = villes.reduce((n, d) => n + donneesVille(d).p.length, 0);
  // Carte d'Île-de-France ouverte directement sur tous les programmes en points bleus (Alex, 18/12/2026) ; les liens des villes restent dans la page, repliés.
  return `${tete({ titre: 'Immobilier neuf en Île-de-France : tous les programmes sur la carte | GLR Immobilier', description: `${nb(nbProg)} programmes neufs dans ${villes.length} villes d'Île-de-France, sur une seule carte : logements disponibles, livraisons. Plans présentés en rendez-vous.`, url, test })}
<main>
  <p class="fil"><a href="/">Accueil</a> › Immobilier neuf</p>
  <h1>Tous les programmes neufs, sur une seule carte</h1>
  <hr class="filet">
  <p class="chapo">${nb(nbProg)} programmes dans ${villes.length} villes. Chaque point bleu est un programme que nous pouvons vous présenter : zoomez, touchez un point, ou cherchez votre ville.</p>
  <div id="carte-idf" data-points="/neuf/points.json?v=${versionPoints}"></div>
  <details class="toutes-villes"><summary>Voir toutes les villes</summary>
  <div class="deps" id="deps">
${DEPS.map(([n, nom]) => { const vs = villes.filter(d => (d.cp || '').slice(0, 2) === n); return vs.length ? `    <details class="dep"><summary>${esc(nom)} <span>${n === '75' ? pluriel(vs.length, 'arrondissement', 'arrondissements') : pluriel(vs.length, 'ville', 'villes')}</span></summary><ul>
${vs.map(d => `      <li><a href="/neuf/${d.slug}/">${esc(d.ville)}</a> <span>${pluriel(d.chiffres.nb_programmes, 'programme', 'programmes')}</span></li>`).join('\n')}
    </ul></details>` : ''; }).join('\n')}
  </div>
  </details>
  <p class="note-carte">Emplacements arrondis ; disponibilités mises à jour chaque semaine et confirmées par votre conseiller.</p>
  <style>.toutes-villes{margin:1.6rem 0 0;border:1px solid var(--trait);border-radius:10px;background:var(--carte);padding:0 16px}.toutes-villes>summary{cursor:pointer;font-family:var(--display);font-weight:500;font-size:1.2rem;padding:14px 0;min-height:44px}.toutes-villes .deps{margin:0 0 10px}.note-carte{font-size:.82rem;color:var(--discret);margin:1rem 0 0}</style>
</main>
${pied}
<script src="/neuf/carte-idf.js?v=${VERSION_JS}" defer></script>
</body>
</html>
`;
}

const dossier = path.join(ICI, 'donnees');
const COMMERCIALISATEURS = /^(iselection|accueil immobilier|valority|wemo)\b|agr[ée]gateur/i;
// Villes publiées : on commence par Colombes seule (demande d'Alex du 24/11/2026). Les autres fichiers restent prêts.
// Le générateur automatique (neuf/publier.js) écrit donnees/villes-publiees.json (liste des villes passées en « publiee » dans la base) ;
// sans ce fichier, Colombes seule.
const LISTE_PUBLIEES = path.join(dossier, 'villes-publiees.json');
const VILLES_ACTIVES = fs.existsSync(LISTE_PUBLIEES) ? JSON.parse(fs.readFileSync(LISTE_PUBLIEES, 'utf8')).villes : ['colombes'];
// Programmes autorisés (décision d'Alex du 22/12/2026 : « on garde bien cette version, juste avec les promoteurs qui sont OK ») :
// donnees/autorises.json liste les clés publiques des programmes dont le mandat permet la publication ; les autres ne sont pas fabriqués.
// Fichier absent = aucun tri (tous les programmes). Aucun nom de promoteur dans ce fichier (dépôt public).
const F_AUTORISES = path.join(dossier, 'autorises.json');
const AUTORISES = fs.existsSync(F_AUTORISES) ? new Set(JSON.parse(fs.readFileSync(F_AUTORISES, 'utf8')).programmes) : null;
const villes = fs.readdirSync(dossier).filter(f => f.endsWith('.json') && VILLES_ACTIVES.includes(f.replace(/\.json$/, ''))).sort().map(f => {
  const d = JSON.parse(fs.readFileSync(path.join(dossier, f), 'utf8'));
  verifier(d, f);
  if (AUTORISES) {
    d.programmes = d.programmes.filter(p => AUTORISES.has(String(p.pige_id || '')));
    // Les chiffres de la ville suivent les programmes gardés.
    const lots = d.programmes.flatMap(p => p.picking ? [] : (p.logements || []));
    d.chiffres.nb_programmes = d.programmes.filter(p => !p.picking).length;
    d.chiffres.typologies = {}; for (const l of lots) if (l.typo) d.chiffres.typologies[l.typo] = (d.chiffres.typologies[l.typo] || 0) + 1;
    d.chiffres.livraisons = {}; for (const p of d.programmes) { const an = String(p.livraison_cle || '').slice(0, 4); if (/^20\d\d$/.test(an)) d.chiffres.livraisons[an] = (d.chiffres.livraisons[an] || 0) + 1; }
    d.chiffres.nb_lots_libres = lots.length;
  }
  // « Logements disponibles » = libres + optionnés (décision d'Alex du 25/11/2026). La base compte les libres seuls dans nb_lots_libres :
  // on recalcule ici, programme par programme, à partir de la liste des logements, pour que le chiffre et la liste disent la même chose.
  // Jamais de nom de promoteur ni de commercialisateur sur les pages (décision d'Alex du 25/11/2026). On garde seulement le nombre de
  // vrais promoteurs (commercialisateurs exclus), compté avant d'effacer les noms, ou celui déjà écrit dans le fichier.
  { const vrais = new Set(d.programmes.map(p => String(p.promoteur || '').trim()).filter(n => n && !COMMERCIALISATEURS.test(n)));
    for (const p of d.programmes) { p.nom = nettoyerNom(p.nom, p.promoteur); p.promoteur = ''; }
    // Perspective du programme (une par programme, <IMAGES_BASE>/<clé publique>.webp) ; absente tant que IMAGES_BASE est vide.
    for (const p of d.programmes) p.image = IMAGES_BASE && PERSPECTIVES.has(String(p.pige_id || '')) ? IMAGES_BASE.replace(/\/$/, '') + '/' + p.pige_id + '.webp' : null; }
  for (const p of d.programmes) {
    if (p.picking || !(p.logements || []).length) continue;
    p.nb_lots_libres = p.logements.length;
  }
  d.programmes = d.programmes.filter(p => !p.picking); // plus de programmes « picking » sur le site (décision d'Alex du 30/11/2026)
  d.chiffres.nb_lots_libres = d.programmes.reduce((n, p) => n + (p.picking ? 0 : (p.logements || []).length || 0), 0) || d.chiffres.nb_lots_libres;
  return d;
}).filter(d => {
  // Une ville sans aucun logement à montrer (seulement du picking, ou rien) n'est pas présentable : pas de page (25/11/2026).
  const n = d.programmes.reduce((t, p) => t + (p.picking ? 0 : (p.logements || []).length), 0);
  if (!n) console.log('Ville non fabriquée (aucun logement à montrer) : ' + d.slug);
  return n > 0;
});
for (const d of villes) {
  fs.mkdirSync(path.join(ICI, d.slug), { recursive: true });
  fs.writeFileSync(path.join(ICI, d.slug, 'index.html'), pageVille(d));
  for (const p of d.programmes) {
    fs.mkdirSync(path.join(ICI, d.slug, p.slug), { recursive: true });
    fs.writeFileSync(path.join(ICI, d.slug, p.slug, 'index.html'), pageProgramme(d, p));
  }
  // Une page de programme qui n'est plus dans les données (programme parti de l'offre, ancien essai) ne reste pas en ligne :
  // on retire les dossiers fabriqués (un seul fichier index.html) qui ne sont plus dans la liste.
  const gardes = new Set(d.programmes.map(p => p.slug));
  for (const e of fs.readdirSync(path.join(ICI, d.slug), { withFileTypes: true })) {
    if (!e.isDirectory() || gardes.has(e.name)) continue;
    const dir = path.join(ICI, d.slug, e.name);
    if (fs.readdirSync(dir).join() === 'index.html') fs.rmSync(dir, { recursive: true });
  }
}
{ // Une ville qui n'a plus de page (plus aucun programme autorisé ou à montrer) ne reste pas en ligne : on retire son dossier fabriqué.
  // Seuls les dossiers qui portent le nom d'un fichier de données sont concernés (jamais donnees/ ni un autre dossier).
  const gardees = new Set(villes.map(d => d.slug));
  for (const f of fs.readdirSync(dossier)) {
    const s = f.replace(/\.json$/, ''); if (!f.endsWith('.json') || gardees.has(s) || !/^[a-z0-9-]+$/.test(s)) continue;
    const dir = path.join(ICI, s);
    if (fs.existsSync(path.join(dir, 'index.html'))) { fs.rmSync(dir, { recursive: true }); console.log('Page ville retirée : ' + s); }
  }
}
villes.sort((a, b) => a.ville.localeCompare(b.ville, 'fr'));
{ // contours des communes : un seul fichier, mis en cache par le navigateur, hors de la page /neuf/
  const tous = {}; for (const d of villes) { const c = contour(d); if (c) tous[d.slug] = c; }
  const texte = JSON.stringify(tous);
  fs.writeFileSync(path.join(ICI, 'contours.json'), texte);
  versionContours = require('crypto').createHash('sha1').update(texte).digest('hex').slice(0, 10);
}
{ // Points de la carte d'Île-de-France (accueil et /neuf/) : rien que du public, positions à 3 décimales, clé de la photo quand elle existe.
  // villes : [{v, s, cp, n, b:[ouest, sud, est, nord]}] ; points : [lon, lat, nom, n° de ville, 'ville/programme/', livraison, disponibilité, clé photo]
  const vs = [], pts = []; let lots = 0;
  villes.forEach(d => {
    const dv = donneesVille(d), ps = dv.p; if (!ps.length) return;
    const k = vs.length; lots += d.chiffres.nb_lots_libres || 0;
    vs.push({ v: d.ville, s: d.slug, cp: d.cp, n: ps.length, b: [Math.min(...ps.map(p => p.o)), Math.min(...ps.map(p => p.a)), Math.max(...ps.map(p => p.o)), Math.max(...ps.map(p => p.a))] });
    ps.forEach(p => { const src = d.programmes.find(x => x.slug === p.s) || {}; pts.push([p.o, p.a, p.n, k, p.u, p.l, p.d, src.image ? String(src.pige_id) : '']); });
  });
  const texte = JSON.stringify({ villes: vs, points: pts, lots });
  fs.writeFileSync(path.join(ICI, 'points.json'), texte);
  versionPoints = require('crypto').createHash('sha1').update(texte).digest('hex').slice(0, 10);
}
{ // Index des villes pour le champ « Quelle ville ? » de l'accueil (décision d'Alex du 18/12/2026) : nom + clé, ordre alphabétique.
  // Le champ mène à la page /neuf/<ville>/ ; aucune donnée de programme ici.
  fs.writeFileSync(path.join(ICI, 'villes.json'), JSON.stringify({ villes: villes.map(d => [d.ville, d.slug]) }));
}
{ // sitemap.xml : pages fixes + /neuf/ + les pages ville fabriquées (les fiches de programme n'y sont pas).
  const fixes = [['', '2026-12-21'], ['parcours/', '2026-12-21'], ['parrainage/', '2026-11-12'], ['mentions-legales/', '2026-10-07']];
  const lignes = [...fixes.map(([u, m]) => `  <url><loc>${SITE}/${u}</loc><lastmod>${m}</lastmod></url>`),
    `  <url><loc>${SITE}/neuf/</loc><lastmod>${villes.map(d => d.maj).sort().pop()}</lastmod></url>`,
    ...villes.map(d => `  <url><loc>${SITE}/neuf/${d.slug}/</loc><lastmod>${d.maj}</lastmod></url>`)];
  fs.writeFileSync(path.join(ICI, '..', 'sitemap.xml'), '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + lignes.join('\n') + '\n</urlset>\n');
}
fs.writeFileSync(path.join(ICI, 'index.html'), pageIndex(villes));
console.log(villes.length + ' pages ville fabriquées : ' + villes.map(d => d.slug).join(', '));
