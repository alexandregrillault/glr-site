// Visite 3D et plans d'un programme : accès par formulaire (une fois), puis le fichier est demandé à la fonction plans-3d
// (lien temporaire de 5 minutes), téléchargé, et ouvert dans un cadre par un blob. Aucun plan n'est dans ce dépôt public.
// Deux endroits d'affichage : l'immeuble 3D en haut de fiche (sans formulaire), et un volet sous la ligne du logement touché
// dans le tableau (plan et/ou visite 3D du logement, un seul volet ouvert à la fois ; demande d'Alex du 28/11/2026).
(function () {
  var vq = ''; try { vq = new URL(document.currentScript.src).search; } catch (e) {} // ?v=empreinte, repris pour programme.js chargé en repli
  var FN = 'https://hydqfbxdtpmbuooexekp.supabase.co/functions/v1/plans-3d';
  var CLE = 'glr3d_jeton';
  var racine = document.getElementById('compte'), zone = document.getElementById('visite3d');
  if (!racine) return;
  var prog = racine.getAttribute('data-p');
  function liste(a) { return (racine.getAttribute(a) || '').split(',').filter(Boolean); }
  var clesOk = liste('data-lots'), clesPlan = liste('data-plans'); // logements avec visite 3D / avec plan du promoteur (drapeaux seulement)
  var mobile = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent));
  var attente = null; // ce que le client a demandé avant d'avoir son accès : {lot, mode}
  function jetonValide(j) { return /^[0-9a-f]{48}$/.test(j || ''); }
  // Un jeton qui n'a pas la bonne forme (48 caractères hexadécimaux) n'est jamais gardé : il est jeté, le formulaire redevient la porte d'entrée.
  function lireJeton() { try { var j = localStorage.getItem(CLE) || ''; if (j && !jetonValide(j)) { localStorage.removeItem(CLE); return ''; } return j; } catch (e) { return ''; } }
  function rouvrirFormulaire() { var f = document.getElementById('f3d'), ok = document.getElementById('f3d-ok'); if (f) f.hidden = false; if (ok) ok.hidden = true; }
  function ecrireJeton(j) { try { if (j) localStorage.setItem(CLE, j); else localStorage.removeItem(CLE); } catch (e) {} }
  // Le formulaire (un seul, déplacé) s'ouvre À L'ENDROIT du clic : dans le volet sous la ligne, sous l'immeuble ou sous le plan de masse. Jamais de saut en bas de page.
  var acces = document.getElementById('acces'), accesBas = document.getElementById('compte'), debut = Date.now();
  function titreLogement(lot) { // « Voir le plan du T2 de 39 m², 1er étage »
    var tr = document.getElementById('l-' + lot); if (!tr) return 'Voir le plan';
    var sec = tr.closest('section.typo'), h = sec && sec.querySelector('h3'), typo = h ? h.textContent.split(' \u00b7 ')[0].trim() : '';
    var m = parseFloat(String(tr.cells[0].textContent).replace(',', '.')), et = tr.cells[1] ? tr.cells[1].textContent.trim() : '';
    return 'Voir le plan' + (typo ? ' du ' + typo : ' du logement') + (m ? ' de ' + Math.round(m) + '\u00a0m\u00b2' : '') + (et && et !== 'non précisé' ? ', ' + (et === 'RDC' ? 'rez-de-chaussée' : et + ' étage') : '');
  }
  var basOuvert = true; // formulaire de demande de rappel, visible en bas de fiche tant qu'aucune demande n'est partie
  function cacherAcces(gardeAttente) {
    if (!acces || !accesBas) return;
    if (acces.parentNode !== accesBas) accesBas.appendChild(acces);
    acces.hidden = !basOuvert;
    if (!gardeAttente) { attente = null; abandonnerDedans(); }
  }
  // hote : élément où poser le formulaire ; lot : logement demandé (pour le titre) ou 'masse'
  function versFormulaire(t, hote, lot) {
    if (!acces || !hote) return;
    var ti = document.getElementById('acces-titre'); if (ti) ti.textContent = lot === 'masse' ? 'Voir le plan de masse' : lot === 'selection' ? 'Parler de ma s\u00e9lection avec un conseiller' : 'Voir les plans avec un conseiller';
    var bt = acces.querySelector('button[type=submit]'); if (bt) bt.textContent = lot === 'masse' ? 'Voir le plan' : '\u00catre rappel\u00e9';
    var e = document.getElementById('f3d-err'); if (e) e.textContent = (t && /expir/.test(t)) ? t : '';
    hote.appendChild(acces); acces.hidden = false; debut = Date.now();
    var r = acces.getBoundingClientRect();
    if (r.top < 60 || r.bottom > window.innerHeight) { try { acces.style.scrollMarginTop = '80px'; acces.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); } catch (x) {} }
    var p = acces.querySelector('input'); if (p) setTimeout(function () { try { p.focus({ preventScroll: true }); } catch (x) {} }, 400);
  }
  // La fonction répond 503 {"error":"reessayer"} quand le stockage refuse un instant : deux nouveaux essais à 1 seconde d'écart, sans rien afficher.
  function aller(url, opts, essai) {
    essai = essai || 0;
    return fetch(url, opts).then(function (r) {
      if ((r.status !== 503 && r.status !== 429) || essai >= 2) return r;
      return new Promise(function (ok) { setTimeout(ok, 1000 * (essai + 1)); }).then(function () { return aller(url, opts, essai + 1); });
    });
  }
  // Téléchargement du fichier lui-même (lien signé) : une erreur réseau, un 429 ou un 5xx sont retentés deux fois avant d'abandonner.
  function chercher(url, essai) {
    essai = essai || 0;
    var encore = function () { return new Promise(function (ok) { setTimeout(ok, 1000 * (essai + 1)); }).then(function () { return chercher(url, essai + 1); }); };
    return fetch(url).then(function (r) {
      if ((r.status === 429 || r.status >= 500) && essai < 2) return encore();
      return r;
    }, function (e) { if (essai < 2) return encore(); throw e; });
  }
  // Un « affichage » : un cadre, un message, des onglets, la boîte du plan. Un en haut (l'immeuble), un volet sous la ligne touchée.
  function vue(z) {
    var v = { z: z, cadre: z.querySelector('iframe'), etat: z.querySelector('.etat3d'), planbox: z.querySelector('.planbox'), onglets: z.querySelector('.onglets3d'), lienBlob: null, urlPlan: null, ouvert: null, lot: null, page: 1, nb: 1, req: 0 };
    v.img = v.planbox && v.planbox.querySelector('img'); v.lienPdf = v.planbox && v.planbox.querySelector('a.ouvrir-plan'); v.pager = v.planbox && v.planbox.querySelector('.pagesplan');
    v.libere = function () {
      if (v.lienBlob) { URL.revokeObjectURL(v.lienBlob); v.lienBlob = null; }
      if (v.urlPlan) { URL.revokeObjectURL(v.urlPlan); v.urlPlan = null; }
      v.cadre.removeAttribute('src');
      if (v.img) v.img.removeAttribute('src');
      if (v.lienPdf) { v.lienPdf.removeAttribute('href'); v.lienPdf.hidden = true; }
      if (v.planbox) v.planbox.hidden = true;
    };
    v.relance = null;
    v.message = function (t, relance) { // relance : fonction appelée par le bouton « Réessayer » (échecs qui peuvent passer : limite, réseau, serveur)
      v.etat.textContent = t || ''; v.etat.hidden = !t; v.relance = relance || null;
      if (relance) { var b = document.createElement('button'); b.type = 'button'; b.className = 'reessayer'; b.textContent = 'Réessayer'; v.etat.appendChild(document.createTextNode(' ')); v.etat.appendChild(b); }
    };
    // Onglets « Plan | Visite 3D » : seulement pour un logement qui a les deux
    v.onglet = function (lot, actif) {
      if (!v.onglets) return;
      var deux = clesOk.indexOf(lot) > -1 && clesPlan.indexOf(lot) > -1;
      v.onglets.hidden = !deux;
      v.onglets.querySelectorAll('button').forEach(function (b) { b.setAttribute('aria-pressed', b.getAttribute('data-onglet') === actif ? 'true' : 'false'); });
    };
    v.majPager = function () {
      if (!v.pager) return;
      v.pager.hidden = !(v.nb > 1);
      var sp = v.pager.querySelector('span'); if (sp) sp.textContent = 'Page ' + v.page + ' sur ' + v.nb;
      var bp = v.pager.querySelector('[data-page=prec]'), bs = v.pager.querySelector('[data-page=suiv]');
      if (bp) bp.disabled = v.page <= 1; if (bs) bs.disabled = v.page >= v.nb;
    };
    return v;
  }
  var haut = zone ? vue(zone) : null, bas = null, ligneOuverte = null;
  // Repli : si l'immeuble ne se charge pas (fonction indisponible, limite atteinte…), la maquette automatique prend sa place.
  var secoursFait = false;
  function secours() {
    var s = document.getElementById('secours3d'), z = document.querySelector('.vue3d');
    if (!s) return;
    if (z) z.hidden = true; s.hidden = false;
    if (secoursFait) return; secoursFait = true;
    var sc = document.createElement('script'); sc.src = '/neuf/programme.js' + vq; document.body.appendChild(sc);
  }
  // ---- Immeuble (en haut de fiche) : s'ouvre SANS formulaire ; le formulaire n'est demandé que pour un logement. ----
  function ouvrirImmeuble(sansDefiler) {
    if (!haut) return;
    var jeton = lireJeton();
    if (haut.ouvert === 'immeuble' && haut.cadre.getAttribute('src')) { if (!sansDefiler) haut.z.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
    var vz = haut.z.closest('.vue3d'); if (vz) vz.hidden = false;
    haut.libere(); haut.ouvert = 'immeuble'; haut.z.classList.remove('charge');
    haut.message('Chargement de l\u2019immeuble\u2026');
    if (!sansDefiler) haut.z.scrollIntoView({ behavior: 'smooth', block: 'start' });
    aller(FN + '?p=' + encodeURIComponent(prog) + (jeton ? '&t=' + encodeURIComponent(jeton) : ''), { headers: { accept: 'application/json' } })
      .then(function (r) {
        if (r.status === 401 && jeton) { ecrireJeton(''); haut.ouvert = null; ouvrirImmeuble(sansDefiler); return null; }
        if (!r.ok && r.status !== 401 && r.status !== 404 && r.status !== 503 && r.status !== 429) throw new Error('http');
        if (!r.ok) { haut.ouvert = null; secours(); return null; }
        return r.json();
      })
      .then(function (j) { if (!j || !j.url) return null; return chercher(j.url); })
      .then(function (r) { if (!r) return null; if (!r.ok) throw new Error('http'); return r.blob(); })
      .then(function (b) {
        if (!b || haut.ouvert !== 'immeuble') return;
        haut.libere(); haut.lienBlob = URL.createObjectURL(new Blob([b], { type: 'text/html;charset=utf-8' }));
        haut.attendPret = true; haut.cadre.src = haut.lienBlob; haut.z.classList.add('charge'); haut.message('');
      })
      .catch(function () { if (haut.ouvert === 'immeuble') { haut.ouvert = null; secours(); } });
  }
  // ---- Volet sous la ligne d'un logement ----
  function creerVolet(nbCol) {
    var tr = document.createElement('tr'); tr.className = 'volet';
    tr.innerHTML = '<td colspan="' + nbCol + '"><div class="immeuble3d volet3d"><div class="volet-barre"><div class="onglets3d" hidden><button type="button" data-onglet="visite" aria-pressed="false">Plan 3D</button><button type="button" data-onglet="plan" aria-pressed="false">Plan du promoteur</button></div><button type="button" class="ferme3d">Fermer</button></div><p class="volet-lot"></p><div class="volet-actions"></div>'
      + '<p class="etat3d" hidden></p><iframe title="Plan 3D du logement" allow="fullscreen"></iframe>'
      + '<div class="planbox" hidden><div class="pagesplan" hidden><button type="button" data-page="prec">Page précédente</button><span></span><button type="button" data-page="suiv">Page suivante</button></div><img alt="Plan du logement"><p class="astuce-plan">Touchez le plan pour l\u2019agrandir.</p><a class="ouvrir-plan" target="_blank" rel="noopener" hidden>Ouvrir le plan</a></div></div><div class="acces-hote"></div></td>';
    return tr;
  }
  function fermer() {
    cacherAcces();
    if (bas) { bas.libere(); bas.ouvert = null; bas.lot = null; bas.message(''); bas.req++; if (bas.tr.parentNode) bas.tr.parentNode.removeChild(bas.tr); }
    if (ligneOuverte) { ligneOuverte.classList.remove('ouverte'); ligneOuverte = null; }
  }
  function placer(lot) { // met le volet juste sous la ligne du logement ; renvoie l'affichage du volet, ou null si la ligne n'existe pas
    var ligne = document.getElementById('l-' + lot); if (!ligne) return null;
    var sec = ligne.closest('section.typo'); if (sec && sec.style.display === 'none') sec.style.display = ''; if (window.GLRTypoOuvrir) window.GLRTypoOuvrir(sec);
    if (!bas) { var tr = creerVolet(ligne.cells.length); bas = vue(tr.querySelector('.immeuble3d')); bas.tr = tr; }
    if (bas.tr.previousElementSibling !== ligne) {
      var avant = bas.ouvert; bas.libere(); bas.ouvert = null; bas.req++;
      if (ligneOuverte) ligneOuverte.classList.remove('ouverte');
      ligne.parentNode.insertBefore(bas.tr, ligne.nextSibling); void avant;
    }
    ligne.classList.add('ouverte'); ligneOuverte = ligne; bas.ligne = ligne;
    return bas;
  }
  function montrerLigne(ligne) { // la page ne saute que si la ligne n'est pas déjà bien visible ; la ligne reste au-dessus du volet
    var r = ligne.getBoundingClientRect();
    if (r.top < 70 || r.top > window.innerHeight * 0.5) { try { ligne.style.scrollMarginTop = '80px'; ligne.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (e) {} }
  }
  var MSG_OUVERTURE = 'Chargement\u2026';
  // mode : 'plan' (plan du promoteur) ou 'visite' (visite 3D du logement)
  function ouvrirLot(lot, mode, page) {
    if (dedansLot !== lot) abandonnerDedans(); // une demande de l'immeuble pour un AUTRE logement, encore en attente (formulaire), est rendue : la page ne la garde pas
    var jeton = lireJeton();
    if (!jeton) { // pas encore d'accès : le formulaire s'ouvre dans le volet, sous la ligne touchée
      var vf = placer(lot); if (!vf) return;
      vf.libere(); vf.ouvert = null; vf.lot = lot; vf.req++; vf.message(''); if (vf.onglets) vf.onglets.hidden = true;
      remplirRecap(vf, lot); montrerLigne(vf.ligne); attente = { lot: lot, mode: mode };
      versFormulaire('', vf.tr.querySelector('.acces-hote'), lot); return;
    }
    cacherAcces(true);
    if (mode === 'plan' && clesPlan.indexOf(lot) < 0) mode = 'visite';
    if (mode === 'visite' && clesOk.indexOf(lot) < 0) mode = 'plan';
    var v = placer(lot); if (!v) return;
    remplirRecap(v, lot);
    if (!page) montrerLigne(v.ligne);
    if (mode === 'plan') chargerPlan(v, lot, page || 1, jeton); else chargerVisite(v, lot, jeton);
  }
  function expire(v, lot, mode) { // l'accès n'est plus valable : le formulaire se rouvre au même endroit
    ecrireJeton('');
    if (lot === 'masse') { attente = { masse: true }; masse.libere(); masse.ouvert = null; masse.message(''); versFormulaire('Votre accès a expiré : recréez-le en une minute.', document.getElementById('acces-masse'), 'masse'); return; }
    attente = { lot: lot, mode: mode }; v.libere(); v.ouvert = null; v.message(''); if (v.onglets) v.onglets.hidden = true;
    versFormulaire('Votre accès a expiré : recréez-le en une minute.', v.tr.querySelector('.acces-hote'), lot);
  }
  function remplirRecap(v, lot) { // en tête du volet : typologie, surface, étage, extérieur, prix
    var el = v.z.querySelector('.volet-lot'), tr = document.getElementById('l-' + lot); if (!el || !tr) return;
    var sec = tr.closest('section.typo'), h = sec && sec.querySelector('h3'), typo = h ? h.textContent.split(' \u00b7 ')[0].trim() : '';
    var c = tr.cells, parts = [typo, c[0].textContent.trim(), c[1].textContent.trim() === 'RDC' ? 'RDC' : c[1].textContent.trim() + ' étage', c[2].textContent.trim() === '\u2014' ? '' : c[2].textContent.trim(), c[3].textContent.replace(/\s+/g, ' ').trim()];
    el.textContent = parts.filter(function (x) { return x && x !== '\u2026'; }).join(' \u00b7 ');
  }
  // Fichier du plan 3D d'un logement : demandé une seule fois par page (gardé en mémoire), que ce soit pour le volet sous la ligne ou pour l'immeuble.
  // Résout {blob} ou {statut} (401, 404, 429, 503) ; une erreur réseau fait échouer la promesse.
  var visites = {}, enCours = {};
  function recupererVisite(lot, jeton) {
    if (visites[lot]) return Promise.resolve({ blob: visites[lot] });
    if (enCours[lot]) return enCours[lot];
    var p = aller(FN + '?p=' + encodeURIComponent(prog) + '&l=' + encodeURIComponent(lot) + '&t=' + encodeURIComponent(jeton), { headers: { accept: 'application/json' } })
      .then(function (r) {
        if (r.status === 401 || r.status === 404 || r.status === 503 || r.status === 429) return { statut: r.status };
        if (!r.ok) throw new Error('http');
        return r.json().then(function (j) {
          if (!j || !j.url) throw new Error('http');
          return chercher(j.url).then(function (f) { if (!f.ok) throw new Error('http'); return f.blob(); });
        }).then(function (b) { visites[lot] = b; lireNumero(lot, b); return { blob: b }; });
      });
    enCours[lot] = p;
    var fin = function () { delete enCours[lot]; };
    p.then(fin, fin);
    return p;
  }
  function chargerVisite(v, lot, jeton) {
    var relance = function () { ouvrirLot(lot, 'visite'); };
    v.libere(); v.ouvert = lot; v.lot = lot; var req = ++v.req; v.z.classList.remove('charge'); v.onglet(lot, 'visite');
    v.message('Chargement du plan 3D\u2026');
    var actuel = function () { return v.ouvert === lot && req === v.req; };
    recupererVisite(lot, jeton)
      .then(function (r) {
        if (!actuel()) return;
        if (r.statut === 401) { expire(v, lot, 'visite'); return; }
        if (r.statut === 404) { v.ouvert = null; v.message('Ce plan 3D n\u2019est pas encore disponible.'); return; }
        if (r.statut === 503) { v.ouvert = null; v.message('Le serveur est occupé.', relance); return; }
        if (r.statut === 429) { v.ouvert = null; v.message('Trop de demandes d\u2019un coup.', relance); return; }
        v.libere(); v.lienBlob = URL.createObjectURL(new Blob([r.blob], { type: 'text/html;charset=utf-8' }));
        v.cadre.src = v.lienBlob; v.z.classList.add('charge'); v.message('');
      })
      .catch(function () { if (actuel()) { v.ouvert = null; v.message('Le plan 3D n\u2019a pas pu se charger.', relance); } });
  }
  // Plan 3D posé DANS l'immeuble (message {glr3d:'lot', lot, dedans:true}) : même formulaire, même téléchargement, mais pas de volet ;
  // le texte du fichier est renvoyé au cadre de l'immeuble ({glr3d:'plan3d', lot, html}), ou html:null si le client abandonne ou si ça échoue.
  var dedansLot = null; // le logement dont l'immeuble attend la réponse
  // « Voir » dans la liste : l'immeuble du haut montre aussi ce logement (étage ouvert, logement repéré). La page ne défile pas : le client reste sur sa ligne.
  // Si l'immeuble n'est pas encore chargé, la demande attend son message « pret ».
  var montrerLot = null;
  function montrerDansImmeuble(lot) {
    if (!haut) return;
    if (haut.ouvert === 'immeuble' && haut.cadre.getAttribute('src') && haut.cadre.contentWindow && !haut.attendPret) direImmeuble(lireJeton() ? { glr3d: 'montrer', lot: lot } : { glr3d: 'montrer', lot: lot, plan: false }); // sans accès : l'immeuble ouvre l'étage et repère le logement, sans demander de plan
    else montrerLot = lot;
  }
  function direImmeuble(msg) { try { if (haut && haut.cadre && haut.cadre.contentWindow && haut.cadre.getAttribute('src')) haut.cadre.contentWindow.postMessage(msg, location.origin); } catch (e) {} }
  function repondreImmeuble(lot, html) {
    if (dedansLot === lot) dedansLot = null;
    direImmeuble({ glr3d: 'plan3d', lot: lot, html: html });
  }
  function abandonnerDedans() { if (dedansLot) repondreImmeuble(dedansLot, null); }
  function ouvrirDedans(lot) {
    if (dedansLot && dedansLot !== lot) abandonnerDedans();
    dedansLot = lot;
    var memeVolet = !!(bas && bas.tr.parentNode && bas.lot === lot); // « Voir » dans la liste : le volet de CE logement reste ouvert, l'immeuble le montre aussi
    if (bas && bas.tr.parentNode && !memeVolet) { var gd = dedansLot; dedansLot = null; fermer(); dedansLot = gd; } // l'immeuble prend le logement : le volet d'un autre logement se ferme, sans passer par « Fermer »
    var jeton = lireJeton();
    if (!jeton && memeVolet) { // le formulaire est déjà ouvert dans le volet de ce logement : on le garde là, et le plan arrivera dans l'immeuble après l'envoi
      attente = attente || { lot: lot, mode: 'visite' }; attente.dedansAussi = true; direImmeuble({ glr3d: 'plan3d', lot: lot, attente: 'acces' }); return;
    }
    if (!jeton) { attente = { lot: lot, mode: 'visite', dedans: true }; direImmeuble({ glr3d: 'plan3d', lot: lot, attente: 'acces' }); versFormulaire('', document.getElementById('acces-imm'), lot); return; }
    recupererVisite(lot, jeton)
      .then(function (r) {
        if (dedansLot !== lot) return;
        if (r.statut === 401) { ecrireJeton(''); attente = { lot: lot, mode: 'visite', dedans: true }; direImmeuble({ glr3d: 'plan3d', lot: lot, attente: 'acces' }); versFormulaire('Votre accès a expiré : recréez-le en une minute.', document.getElementById('acces-imm'), lot); return; }
        if (!r.blob) { repondreImmeuble(lot, null); return; }
        return r.blob.text().then(function (t) { if (dedansLot !== lot) return; repondreImmeuble(lot, t); });
      })
      .catch(function () { if (dedansLot === lot) repondreImmeuble(lot, null); });
  }
  // Plan du promoteur : la fonction répond soit par le fichier lui-même (image ou PDF), soit par du JSON {url, expire, pages}
  // avec un lien signé vers une image (&page=n pour les plans de plusieurs pages) : les deux sont acceptés.
  function chargerPlan(v, lot, n, jeton, doc, silencieux) {
    var masseOn = doc === 'masse';
    var relance = function () { if (masseOn) ouvrirMasse(n > 1 ? n : 0); else ouvrirLot(lot, 'plan', n > 1 ? n : 0); };
    var cle = masseOn ? 'masse' : 'plan:' + lot, req = ++v.req;
    v.libere(); v.ouvert = cle; v.lot = lot; v.page = n; if (n === 1) v.nb = 1; v.onglet(lot, 'plan'); v.majPager();
    v.message(masseOn ? 'Chargement du plan de masse\u2026' : 'Chargement du plan\u2026');
    var actuel = function () { return v.ouvert === cle && req === v.req; };
    aller(FN + '?p=' + encodeURIComponent(prog) + (masseOn ? '' : '&l=' + encodeURIComponent(lot)) + (jeton ? '&t=' + encodeURIComponent(jeton) : '') + '&doc=' + (masseOn ? 'masse' : 'plan') + (n > 1 ? '&page=' + n : ''))
      .then(function (r) {
        if (!actuel()) return null;
        if (r.status === 401 && masseOn && !jeton) { // plan de masse demandé sans accès : la fonction l'exige encore (visible par tous voulu par Alex le 18/12/2026) -> formulaire, ou rien en silence à l'ouverture de la page
          v.ouvert = null; v.message('');
          if (silencieux) { fermerMasse(); return null; }
          attente = { masse: true }; versFormulaire('', document.getElementById('acces-masse'), 'masse'); return null;
        }
        if (r.status === 401) { expire(v, lot, 'plan'); return null; }
        if (r.status === 404 && silencieux) { fermerMasse(); return null; }
        if (r.status === 404) { v.ouvert = null; v.message(masseOn ? 'Ce plan de masse n\u2019est pas encore disponible. Appelez-nous, nous vous l\u2019envoyons.' : 'Ce plan n\u2019est pas disponible. Appelez-nous, nous vous l\u2019envoyons.'); return null; }
        if (r.status === 503) { v.ouvert = null; v.message('Le serveur est occupé.', relance); return null; }
        if (r.status === 429) { v.ouvert = null; v.message('Trop de demandes d\u2019un coup.', relance); return null; }
        if (!r.ok) throw new Error('http');
        if (/json/i.test(r.headers.get('content-type') || '')) { // mode « lien signé » : JSON puis image
          return r.json().then(function (j) {
            if (!j || !j.url) throw new Error('json');
            v.nb = Math.max(1, parseInt(j.pages, 10) || 1);
            return chercher(j.url).then(function (r2) { if (!r2.ok) throw new Error('http'); return r2.blob(); });
          });
        }
        v.nb = 1; return r.blob(); // mode « fichier direct »
      })
      .then(function (b) {
        if (!b || !actuel()) return;
        var t = String(b.type || '').toLowerCase();
        if (t.indexOf('image/') === 0) { v.urlPlan = URL.createObjectURL(b); v.img.src = v.urlPlan; v.planbox.hidden = false; v.message(''); v.majPager(); }
        else if (t.indexOf('pdf') > -1) {
          var pdf = new Blob([b], { type: 'application/pdf' });
          if (mobile) { // iPhone : un PDF ne s'affiche pas bien dans un cadre ; on l'ouvre dans une page à part, au toucher du client
            v.urlPlan = URL.createObjectURL(pdf); v.lienPdf.href = v.urlPlan; v.lienPdf.hidden = false; v.planbox.hidden = false; v.message(''); v.majPager();
          } else { v.lienBlob = URL.createObjectURL(pdf); v.cadre.src = v.lienBlob; v.message(''); v.majPager(); }
        } else { v.ouvert = null; v.message('Ce plan ne peut pas s\u2019afficher ici. Appelez-nous, nous vous l\u2019envoyons.'); }
      })
      .catch(function () { if (actuel()) { v.ouvert = null; v.message(masseOn ? 'Le plan de masse n\u2019a pas pu se charger.' : 'Le plan n\u2019a pas pu se charger.', relance); } });
  }
  // ---- Plan de masse du promoteur (image convertie, après le formulaire) : onglet « Plan de masse » à côté de l'immeuble / de la maquette ----
  var zm = document.querySelector('.vue-masse .immeuble3d'), masse = zm ? vue(zm) : null, bloc = document.getElementById('immeuble');
  function majOngletsMasse(actif) { document.querySelectorAll('[data-masse]').forEach(function (b) { b.setAttribute('aria-pressed', b.getAttribute('data-masse') === actif ? 'true' : 'false'); }); }
  function ouvrirMasse(page, auto) {
    if (!masse || !bloc) return;
    var jeton = lireJeton();
    bloc.classList.add('masse-on'); majOngletsMasse('masse');
    cacherAcces(true);
    chargerPlan(masse, 'masse', page || 1, jeton, 'masse', !!auto); // sans jeton : on essaie quand même (le plan de masse doit être visible par tous)
  }
  if (masse) setTimeout(function () { if (!masse.ouvert) ouvrirMasse(0, true); }, 0); // le plan de masse s'affiche à l'ouverture de la fiche quand la fonction le sert sans accès
  function fermerMasse() { if (!masse) return; masse.libere(); masse.ouvert = null; masse.req++; masse.message(''); if (bloc) bloc.classList.remove('masse-on'); majOngletsMasse('vue'); }
  // L'immeuble (1,4 Mo) n'est chargé que lorsqu'il arrive à l'écran, ou au toucher du bouton : jamais à l'ouverture de la page.
  if (haut && 'IntersectionObserver' in window) {
    var obs = new IntersectionObserver(function (es) { if (es.some(function (e) { return e.isIntersecting; })) { obs.disconnect(); if (!haut.ouvert) ouvrirImmeuble(true); } }, { rootMargin: '200px' });
    obs.observe(haut.z);
  }
  // Filtres de taille de la liste (la page n'utilise plus programme.js quand la visite 3D est là)
  var bs = document.querySelectorAll('.immeuble .filtres button');
  bs.forEach(function (b) { b.addEventListener('click', function () {
    var t = b.getAttribute('data-t') || '';
    bs.forEach(function (x) { x.setAttribute('aria-pressed', x === b ? 'true' : 'false'); });
    document.querySelectorAll('section.typo').forEach(function (sec) { sec.style.display = !t || sec.querySelector('h3').textContent.indexOf(t + ' ') === 0 ? '' : 'none'; });
  }); });
  // Survol (ou toucher sur téléphone) d'une ligne de la liste → l'immeuble repère le logement ; et dans l'autre sens, l'immeuble → la ligne.
  // On ne parle au cadre que lorsqu'il montre l'immeuble, et seulement pour un logement qui a sa visite (clé publique connue de la page).
  // Pastille du logement signalé par l'immeuble (survol) ou choisi (clic) : type, surface, étage, les deux prix, et le numéro de lot
  // visible par tous depuis le 30/11/2026 (Alex) : il vient des données de la page (champ n) ; à défaut, du titre du fichier du logement.
  var numeros = {}, survolLot = null, choisiLot = null, lignes = null;
  function donneesLot(cle) {
    if (!lignes) { lignes = {}; try { JSON.parse(document.getElementById('logements-data').textContent).forEach(function (l) { lignes[l.i] = l; if (l.n) numeros[l.i] = l.n; }); } catch (e) {} }
    return lignes[cle] || null;
  }
  function euros(n) { return Math.round(n).toLocaleString('fr-FR').replace(/ /g, ' ') + ' €'; }
  function echap(t) { return String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  var LIB = { ajouter: 'Ajouter à ma sélection', dedans: 'Dans ma sélection' }; // libellés faciles à changer
  var SELCLE = 'glr3d_sel_' + prog, selection = [];
  function lireSelection() { try { var a = JSON.parse(localStorage.getItem(SELCLE) || '[]'); selection = (Array.isArray(a) ? a : []).filter(function (k, i, t) { return /^[0-9a-f]{12}$/.test(k) && donneesLot(k) && t.indexOf(k) === i; }); } catch (e) { selection = []; } }
  function ecrireSelection() { try { localStorage.setItem(SELCLE, JSON.stringify(selection)); } catch (e) {} }
  function majPastille() { // ligne choisie dans l'immeuble : elle ressort dans la liste
    document.querySelectorAll('tr.choisi').forEach(function (t) { t.classList.remove('choisi'); });
    if (choisiLot) { var tc = document.getElementById('l-' + choisiLot); if (tc) tc.classList.add('choisi'); }
  }
  function majSelection() {
    var ul = document.getElementById('sel-liste'); if (!ul) return;
    document.querySelectorAll('[data-sel]').forEach(function (b) { var d = selection.indexOf(b.getAttribute('data-sel')) > -1; b.setAttribute('aria-pressed', d ? 'true' : 'false'); b.textContent = d ? LIB.dedans : LIB.ajouter; });
    ul.innerHTML = selection.map(function (cle) {
      var l = donneesLot(cle); if (!l) return '';
      var e = l.e == null ? '' : l.e === 0 ? 'rez-de-chaussée' : l.e + (l.e === 1 ? 'er' : 'e') + ' étage';
      var p = window.GLR_PRIX && window.GLR_PRIX[cle], r = window.GLR_PRIX_R && window.GLR_PRIX_R[cle];
      return '<li><span class="qui">' + echap(l.t) + (l.s != null ? ' · ' + String(l.s).replace('.', ',') + ' m²' : '') + '<small>' + echap([e, l.x].filter(Boolean).join(' · ')) + '</small></span>' +
        (numeros[cle] ? '<span class="num">Lot ' + echap(numeros[cle]) + '</span>' : '') + '<button type="button" class="retirer" data-retirer="' + cle + '">Retirer</button><span class="px">' +
        (p || r ? (p ? '<span>' + euros(p) + ' <small>TVA 20 %</small></span>' : '') + (r ? '<span>' + euros(r) + ' <small>TVA 5,5 %*</small></span>' : '') : '<span>Prix sur demande</span>') + '</span></li>';
    }).join('');
    var n = selection.length;
    document.getElementById('sel-vide').hidden = n > 0; document.getElementById('sel-parler').hidden = n === 0;
    document.getElementById('sel-n').textContent = n ? '(' + n + ')' : '';
    var bs = document.getElementById('barre-sel'); if (bs) { bs.hidden = n === 0; document.getElementById('barre-n').textContent = '(' + n + ')'; }
    if (n === 0) cacherSelectionForm();
  }
  function cacherSelectionForm() { var ok = document.getElementById('sel-ok'); if (ok) ok.hidden = true; if (attente && attente.conseiller) { attente = null; cacherAcces(); } }
  function basculerSelection(cle, voulu) {
    if (!donneesLot(cle)) return;
    var i = selection.indexOf(cle), ajout = voulu === undefined ? i < 0 : !!voulu;
    if (ajout && i < 0) selection.push(cle); else if (!ajout && i > -1) selection.splice(i, 1); else return;
    var ok = document.getElementById('sel-ok'); if (ok) ok.hidden = true;
    ecrireSelection(); majSelection(); direImmeuble({ glr3d: 'selection', selection: selection.slice() });
  }
  function lireNumero(lot, blob) {
    try { blob.text().then(function (t) { var m = t.match(/<title>[^<]*?\bLot\s+([A-Za-z0-9-]{1,12})/); if (m) { numeros[lot] = m[1]; majPastille(); envoyerDispo(); } }); } catch (e) {}
  }
  // Ce que l'immeuble reçoit pour ses étiquettes : prix absents si « sur demande », numéro seulement avec accès.
  function infosLots() {
    var o = {}; donneesLot('');
    clesOk.forEach(function (k) {
      var i = {}, p = window.GLR_PRIX && window.GLR_PRIX[k], r = window.GLR_PRIX_R && window.GLR_PRIX_R[k];
      if (p) i.prix = p; if (r) i.prix_tva_reduite = r; if (numeros[k]) i.numero = numeros[k];
      if (Object.keys(i).length) o[k] = i;
    });
    return o;
  }
  function envoyerDispo() {
    if (!haut || haut.ouvert !== 'immeuble' || haut.attendPret || !haut.cadre.getAttribute('src')) return;
    direImmeuble({ glr3d: 'dispo', lots: clesOk.slice(), plans: clesPlan.slice(), total: document.querySelectorAll('table.lots tr[id^="l-"]').length, infos: infosLots(), selection: selection.slice() });
  }
  window.addEventListener('glr-prix', function () { majSelection(); envoyerDispo(); });
  lireSelection(); majSelection();
  var ligneVisee = null;
  function surligner(cle) {
    if (ligneVisee) { ligneVisee.classList.remove('vise'); ligneVisee = null; }
    if (!cle) return;
    var tr = document.getElementById('l-' + cle); if (!tr) return;
    tr.classList.add('vise'); ligneVisee = tr;
    if (window.innerWidth >= 960) { try { tr.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch (e) {} }
  }
  function direAuCadre(cle) {
    try { if (haut && haut.ouvert === 'immeuble' && haut.cadre.contentWindow && haut.cadre.getAttribute('src')) haut.cadre.contentWindow.postMessage({ glr3d: 'survol', lot: cle }, location.origin); } catch (e) {}
  }
  if (haut) document.querySelectorAll('table.lots tr[id^="l-"]').forEach(function (tr) {
    var cle = tr.id.slice(2); if (clesOk.indexOf(cle) < 0) return;
    tr.addEventListener('mouseenter', function () { direAuCadre(cle); });
    tr.addEventListener('mouseleave', function () { direAuCadre(null); });
    tr.addEventListener('click', function (ev) { if (ev.target.closest && ev.target.closest('button,a')) return; direAuCadre(cle); }); // téléphone : un toucher sur la ligne
  });
  // Le cadre de l'immeuble dit quel logement on a touché ; le cadre d'un logement peut dire « retour à l'immeuble ».
  // On n'écoute que nos cadres, et que des clés connues.
  window.addEventListener('message', function (ev) {
    if (!ev.data || typeof ev.data !== 'object') return;
    var dHaut = haut && ev.source === haut.cadre.contentWindow, dBas = bas && ev.source === bas.cadre.contentWindow;
    if (!dHaut && !dBas) return;
    if (ev.data.glr3d === 'survol') { // l'immeuble nous dit quel logement est survolé : la ligne de la liste est surlignée
      if (!dHaut) return;
      var cle = ev.data.lot; if (cle !== null && !(typeof cle === 'string' && clesOk.indexOf(cle) > -1)) return;
      surligner(cle); survolLot = cle; majPastille(); return;
    }
    if (ev.data.glr3d === 'pret') {
      if (dHaut) { haut.attendPret = false; if (montrerLot) { var ml = montrerLot; montrerLot = null; setTimeout(function () { direImmeuble(lireJeton() ? { glr3d: 'montrer', lot: ml } : { glr3d: 'montrer', lot: ml, plan: false }); }, 50); } } // l'immeuble est prêt : on lui dit quels logements ont leur plan 3D aujourd'hui et combien la fiche en compte
      if (dHaut) direImmeuble({ glr3d: 'dispo', lots: clesOk.slice(), plans: clesPlan.slice(), total: document.querySelectorAll('table.lots tr[id^="l-"]').length, infos: infosLots(), selection: selection.slice() });
      return;
    }
    if (ev.data.glr3d === 'ouvrir') { // « Voir le plan du promoteur » dans l'immeuble : le volet du logement s'ouvre sur son plan (avec le formulaire à cet endroit si pas d'accès)
      if (dHaut && ev.data.onglet === 'plan' && typeof ev.data.lot === 'string' && clesPlan.indexOf(ev.data.lot) > -1) ouvrirLot(ev.data.lot, 'plan');
      return;
    }
    if (ev.data.glr3d === 'selection') { if (dHaut && typeof ev.data.lot === 'string' && typeof ev.data.dans === 'boolean') basculerSelection(ev.data.lot, ev.data.dans); return; }
    if (ev.data.glr3d === 'immeuble') { abandonnerDedans(); fermer(); ouvrirImmeuble(false); }
    else if (ev.data.glr3d === 'lot' && typeof ev.data.lot === 'string' && clesOk.indexOf(ev.data.lot) > -1) {
      choisiLot = ev.data.lot; survolLot = null; majPastille();
      if (ev.data.dedans === true && dHaut) ouvrirDedans(ev.data.lot); else ouvrirLot(ev.data.lot, 'visite');
    }
  });
  document.addEventListener('click', function (ev) {
    var t = ev.target.closest ? ev.target : null; if (!t) return;
    var zi = t.closest('.planbox img');
    if (zi && zi.getAttribute('src')) { ev.preventDefault(); try { window.open(zi.getAttribute('src'), '_blank'); } catch (e) {} return; } // un toucher sur le plan l'ouvre en grand (pincer-zoom du navigateur)
    var bsel = t.closest('[data-sel]'); if (bsel) { basculerSelection(bsel.getAttribute('data-sel')); return; }
    var bret = t.closest('[data-retirer]'); if (bret) { basculerSelection(bret.getAttribute('data-retirer'), false); return; }
    if (t.closest('#sel-parler')) { attente = { conseiller: true }; versFormulaire('', document.getElementById('acces-sel'), 'selection'); return; }
    if (t.closest('#barre-sel')) { var zs = document.getElementById('selection'); if (zs) zs.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
    var b = t.closest('[data-masse]');
    if (b) { ev.preventDefault(); if (bloc && bloc.classList.contains('masse-on')) { cacherAcces(); fermerMasse(); } else ouvrirMasse(); return; } // un seul bouton « Plan de masse » : un appui ouvre, le suivant ferme (plus d'onglet immeuble depuis le 18/12/2026)
    b = t.closest('[data-voir]');
    if (b) { ev.preventDefault(); var lv = b.getAttribute('data-voir'); choisiLot = lv; survolLot = null; majPastille(); montrerDansImmeuble(lv); ouvrirLot(lv, bas && bas.ouvert && bas.ouvert.indexOf('plan:') === 0 ? 'plan' : 'visite'); if (!lireJeton() && attente && attente.lot === lv) attente.dedansAussi = true; return; } // un volet est déjà ouvert : on reste sur le même onglet
    b = t.closest('[data-3d]');
    if (b) { ev.preventDefault(); var l3 = b.getAttribute('data-3d'); if (l3 === 'immeuble') ouvrirImmeuble(false); else ouvrirLot(l3, 'visite'); return; }
    b = t.closest('[data-plan]');
    if (b) { ev.preventDefault(); ouvrirLot(b.getAttribute('data-plan'), 'plan'); return; }
    b = t.closest('.reessayer');
    if (b) { var vr = t.closest('.vue-masse') ? masse : bas; if (vr && vr.relance) { ev.preventDefault(); vr.relance(); return; } }
    b = t.closest('[data-onglet]');
    if (b && bas && bas.lot) { ev.preventDefault(); ouvrirLot(bas.lot, b.getAttribute('data-onglet') === 'plan' ? 'plan' : 'visite', 0); return; }
    b = t.closest('[data-page]');
    if (b && masse && masse.ouvert === 'masse' && t.closest('.vue-masse')) { ev.preventDefault(); var nm = masse.page + (b.getAttribute('data-page') === 'suiv' ? 1 : -1); if (nm >= 1 && nm <= masse.nb) ouvrirMasse(nm); return; }
    if (b && bas && bas.lot && bas.ouvert && bas.ouvert.indexOf('plan:') === 0) { ev.preventDefault(); var np = bas.page + (b.getAttribute('data-page') === 'suiv' ? 1 : -1); if (np >= 1 && np <= bas.nb) ouvrirLot(bas.lot, 'plan', np); return; }
    if (t.closest('.ferme3d')) { ev.preventDefault(); var lg = ligneOuverte; fermer(); if (lg) { var r = lg.getBoundingClientRect(); if (r.top < 0) lg.scrollIntoView({ block: 'center' }); } }
  });
  // Formulaire d'accès
  // « debut » : temps entre l'affichage du formulaire et l'envoi, envoyé à la fonction (un envoi instantané n'est pas un humain) ; aucun champ caché : Chrome les remplit
  var f = document.getElementById('f3d'); if (!f) return;
  f.addEventListener('submit', function (ev) {
    ev.preventDefault();
    try { envoyer(); } catch (e) { var er = document.getElementById('f3d-err'); if (er) er.textContent = 'L\u2019envoi n\u2019a pas marché. Réessayez, ou appelez-nous.'; }
  });
  // Numéro français valide : 10 chiffres commençant par 0 (ou +33), sans suite évidente (06 00 00 00 00, 0612345678, 0123456789...).
  function telValide(t) {
    var c = String(t).replace(/\D/g, '');
    if (c.indexOf('0033') === 0) c = c.slice(2);
    if (c.indexOf('330') === 0 && c.length === 12) c = '0' + c.slice(3); else if (c.indexOf('33') === 0 && c.length === 11) c = '0' + c.slice(2);
    if (!/^0[1-9]\d{8}$/.test(c)) return false;
    var r = c.slice(2);
    if (/^(\d)\1{7}$/.test(r)) return false;                 // un seul chiffre répété
    if (/^(\d\d)\1{3}$/.test(r)) return false;               // deux chiffres répétés
    var m = true, w = true; for (var i = 1; i < r.length; i++) { var x = (+r[i] - +r[i - 1] + 10) % 10; if (x !== 1) m = false; if (x !== 9) w = false; }
    return !(m || w);                                          // suite montante ou descendante
  }
  function envoyer() {
    var err = document.getElementById('f3d-err'), go = f.querySelector('button[type=submit]');
    function v(n) { var e = f.elements[n]; return e && e.value ? String(e.value).trim() : ''; } // un champ absent ne fait jamais planter l'envoi
    var d = { action: 'inscrire', prenom: v('prenom'), nom: v('nom'), accord_promoteurs: !!(f.elements.accord_promoteurs && f.elements.accord_promoteurs.checked), telephone: v('telephone'), email: v('email'), accord: !!(f.elements.accord && f.elements.accord.checked), p: prog,
      programme: f.getAttribute('data-prog') || '', ville: f.getAttribute('data-ville') || '', societe: '', hp_glr: '', delai_ms: Date.now() - debut };
    var conseiller = !!(attente && attente.conseiller); if (conseiller && selection.length) d.selection = selection.slice();
    if (!d.prenom) { err.textContent = 'Indiquez votre prénom.'; return; }
    if (!d.nom) { err.textContent = 'Indiquez votre nom.'; return; }
    if (!d.telephone.replace(/\D/g, '')) { err.textContent = 'Indiquez votre numéro de téléphone.'; return; }
    if (!telValide(d.telephone)) { err.textContent = 'Ce numéro ne semble pas valide.'; return; }
    if (!/^[^@\s]+@[^@\s.]+(\.[^@\s.]+)+$/.test(d.email)) { err.textContent = d.email ? 'L’adresse e-mail ne semble pas valide.' : 'Indiquez votre e-mail.'; return; }
    if (!d.accord) { err.textContent = 'Cochez la case pour que votre conseiller puisse vous recontacter.'; return; }
    if (!d.accord_promoteurs) { err.textContent = 'Cochez la deuxième case pour que nous puissions enregistrer votre demande auprès des promoteurs.'; return; }
    err.textContent = ''; go.disabled = true; go.textContent = 'Envoi…';
    fetch(FN, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(d) })
      .then(function (r) { if (r.status === 429) throw new Error('429'); return r.json().then(function (j) { if (!r.ok || !j || !jetonValide(j.jeton)) throw new Error('x'); return j; }); })
      .then(function (j) {
        ecrireJeton(j.jeton); go.disabled = false; go.textContent = (attente && attente.masse) ? 'Voir le plan' : '\u00catre rappel\u00e9';
        document.getElementById('f3d-err').textContent = '';
        if (conseiller) { attente = null; cacherAcces(true); var ok = document.getElementById('sel-ok'); if (ok) ok.hidden = false; return; }
        var a = attente; attente = null; basOuvert = false; cacherAcces(true); // demande envoyée : message de remerciement + bouton de rendez-vous ; le plan de masse s'ouvre si c'est lui qui était demandé
        var mer = document.getElementById('f3d-ok'); if (mer) mer.hidden = false;
        if (a && a.masse) ouvrirMasse();
      })
      .catch(function (e) {
        go.disabled = false; go.textContent = (attente && attente.masse) ? 'Voir le plan' : conseiller ? '\u00catre recontact\u00e9' : '\u00catre rappel\u00e9';
        err.textContent = e.message === '429' ? 'Trop d’envois d’un coup : réessayez dans quelques minutes.' : 'L’envoi n’a pas marché. Réessayez, ou appelez-nous.';
      });
  }
})();

// Logements rangés par typologie : une carte par type, repliée ; le bouton déplie la liste. « à partir de » = plus petit prix affiché du type.
(function () {
  var secs = document.querySelectorAll('section.typo'); if (!secs.length) return;
  function regler(sec, ouvert) {
    var b = sec.querySelector('.typo-voir'), c = sec.querySelector('.typo-corps'); if (!b || !c) return;
    c.hidden = !ouvert; b.setAttribute('aria-expanded', ouvert ? 'true' : 'false'); b.textContent = ouvert ? 'Masquer' : b.getAttribute('data-lib');
  }
  window.GLRTypoOuvrir = function (sec) { if (sec) regler(sec, true); };
  secs.forEach(function (sec) {
    var b = sec.querySelector('.typo-voir'); if (!b) return;
    b.addEventListener('click', function () { regler(sec, b.getAttribute('aria-expanded') !== 'true'); });
  });
  if (secs.length === 1) regler(secs[0], true); // un seul type : rien à replier
  function prix() {
    var a = window.GLR_PRIX || {}, r = window.GLR_PRIX_R || {};
    secs.forEach(function (sec) {
      var z = sec.querySelector('.typo-des'), min = Infinity; if (!z) return;
      sec.querySelectorAll('td.prix-lot').forEach(function (c) { var k = c.getAttribute('data-lot'); [a[k], r[k]].forEach(function (v) { if (v > 0 && v < min) min = v; }); });
      z.innerHTML = min < Infinity ? ' \u00b7 à partir de <b>' + Math.round(min).toLocaleString('fr-FR') + '\u00a0€</b>' : '';
    });
  }
  window.addEventListener('glr-prix', prix); prix();
  // lien direct vers un logement (#l-<clé>) : sa typologie s'ouvre
  var h = location.hash && document.getElementById(location.hash.slice(1)); if (h && h.closest) window.GLRTypoOuvrir(h.closest('section.typo'));
})();
