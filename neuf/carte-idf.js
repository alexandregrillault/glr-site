// Carte d'Île-de-France avec tous les programmes en points bleus (accueil et /neuf/). Décision d'Alex du 18/12/2026 :
// « il faut qu'on mette en avant la map avec tous les points bleus directement et qu'après ils puissent zoomer eux-mêmes ».
// La page pose <div id="carte-idf" data-points="/neuf/points.json?v=…"></div> et charge ce script ; il fabrique le champ « Quelle ville ? »,
// la carte et le volet du programme touché (à côté ou sous la carte, jamais par-dessus). MapLibre n'est chargé qu'ici.
(async function () {
  var hote = document.getElementById('carte-idf'); if (!hote) return;
  var CSS = ".idf-recherche{position:relative;max-width:520px;margin:0 0 12px}\n.idf-recherche label{display:block;font-weight:600;font-size:.92rem;margin:0 0 4px}\n.idf-recherche input{width:100%;min-height:48px;padding:0 14px;border:1px solid #D8D2C5;border-radius:8px;background:#fff;font:inherit;color:#161A1E}\n.idf-recherche input:focus{outline:2px solid #005875;outline-offset:1px}\n.idf-sugg{position:absolute;left:0;right:0;top:100%;z-index:5;margin:4px 0 0;padding:4px;list-style:none;background:#fff;border:1px solid #D8D2C5;border-radius:8px;box-shadow:0 8px 24px rgba(22,26,30,.12);max-height:280px;overflow:auto}\n.idf-sugg[hidden]{display:none}\n.idf-sugg li{display:flex;justify-content:space-between;gap:10px;padding:10px 10px;border-radius:6px;cursor:pointer;min-height:44px;align-items:center}\n.idf-sugg li[aria-selected=true],.idf-sugg li:hover{background:#DCE7EC}\n.idf-sugg small{color:#616B75}\n.idf-deux{display:grid;gap:14px;grid-template-columns:minmax(0,1fr)}.idf-deux>*{min-width:0}\n#idf-carte{height:min(62vh,560px);min-height:380px;border:1px solid #D8D2C5;border-radius:10px;overflow:hidden;background:#EDE3CE}\n.idf-fil{display:flex;align-items:center;justify-content:space-between;gap:10px;margin:.5rem 0 0;font-size:.92rem;color:#616B75;min-height:2.2em}\n.idf-fil b{color:#005875;font-weight:600}\n.idf-fil button{font:inherit;font-size:.88rem;background:transparent;border:1px solid #D8D2C5;border-radius:6px;padding:8px 12px;color:#161A1E;cursor:pointer;white-space:nowrap;min-height:40px}\n.idf-volet{background:#FBF8F1;border:1px solid #D8D2C5;border-radius:10px;padding:14px;min-height:120px}\n.idf-volet h2{font-family:\"Bodoni Moda\",\"Didot\",\"Times New Roman\",serif;font-weight:500;font-size:1.2rem;margin:0 0 .5rem}\n.idf-volet .vide{color:#616B75;margin:0}\n.idf-fiche{display:grid;grid-template-columns:112px 1fr;gap:12px;align-items:start;padding:10px 0;border-top:1px solid #D8D2C5}\n.idf-fiche:first-of-type{border-top:0;padding-top:0}\n.idf-fiche.sans{grid-template-columns:1fr}\n.idf-fiche img{width:112px;height:76px;object-fit:cover;border-radius:6px;display:block;background:#DCE7EC}\n.idf-fiche h3{font-family:\"Bodoni Moda\",\"Didot\",\"Times New Roman\",serif;font-weight:500;font-size:1.12rem;line-height:1.2;margin:0 0 2px}\n.idf-fiche p{margin:0;font-size:.9rem;color:#616B75}\n\n.idf-volet .ville-lien{display:inline-block;margin-top:10px;font-weight:600}\n.idf-fiche .idf-btn{display:inline-flex;align-items:center;justify-content:center;min-height:40px;padding:0 14px;margin-top:8px;border-radius:6px;background:#005875;color:#fff;font-weight:600;font-size:.92rem;text-decoration:none}\n.idf-volet a{color:#005875}\n@media(min-width:960px){.idf-deux{grid-template-columns:minmax(0,1fr) 360px;align-items:start}#idf-carte{height:min(72vh,680px)}.idf-volet{max-height:min(72vh,680px);overflow:auto}}";
  var st0 = document.createElement('style'); st0.textContent = CSS; document.head.appendChild(st0);
  hote.innerHTML = '<div class="idf-recherche"><label for="idf-q">Quelle ville ?</label><input id="idf-q" type="search" autocomplete="off" placeholder="Colombes, Massy, Saint-Denis…" role="combobox" aria-expanded="false" aria-controls="idf-sugg" aria-autocomplete="list"><ul class="idf-sugg" id="idf-sugg" role="listbox" hidden></ul></div>' +
    '<div class="idf-deux"><div><div id="idf-carte" role="application" aria-label="Carte des programmes neufs d\u2019Île-de-France"></div><p class="idf-fil"><span id="idf-fil">Toute l\u2019Île-de-France</span><button type="button" id="idf-retour" hidden>Revoir toute l\u2019Île-de-France</button></p></div>' +
    '<aside class="idf-volet" id="idf-volet" aria-live="polite"><h2 id="idf-volet-titre">Touchez un point bleu</h2><p class="vide" id="idf-volet-vide">Le programme s\u2019affiche ici : sa photo quand nous l\u2019avons, sa ville, sa livraison et le nombre de logements disponibles.</p><div id="idf-volet-liste"></div></aside></div>';
  if (!window.maplibregl) await new Promise(function (ok, ko) {
    var l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.css'; document.head.appendChild(l);
    var s = document.createElement('script'); s.src = 'https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.js'; s.onload = ok; s.onerror = ko; document.head.appendChild(s);
  });
  var IMG = 'https://hydqfbxdtpmbuooexekp.supabase.co/storage/v1/object/public/perspectives/';
  var STYLE_IGN = 'https://data.geopf.fr/annexes/ressources/vectorTiles/styles/PLAN.IGN/standard.json';
  var SOL = { fond: '#EDE3CE', eau: '#8FC3D6', vert: '#B5D29A', rue: '#FFFFFF', axe: '#E2B45C', rail: '#7F8B96' };
  var AXES = ['autoroute', 'route principale', 'route regionale'];
  var IDF = [[1.44, 48.12], [3.56, 49.24]];
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var sansAccent = function (s) { return String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(); };

  var D = await (await fetch(hote.getAttribute('data-points') || '/neuf/points.json')).json();
  var V = D.villes, P = D.points;
  // ——— Fond de carte : le même sol épuré que la carte d'une ville (fond clair, rues blanches, grands axes laiton, Seine et parcs) ———
  var st = await (await fetch(STYLE_IGN)).json();
  var couches = [];
  st.layers.forEach(function (l) {
    var sl = l['source-layer'] || '', id = l.id.toLowerCase(), p = Object.assign({}, l.paint || {}), y = Object.assign({}, l.layout || {});
    if (l.type === 'background') { couches.push(Object.assign({}, l, { paint: { 'background-color': SOL.fond } })); return; }
    if (l.type === 'circle') return;
    if (/^(limite|oro|bati_surf|bati_ponc|bati_lin|routier_chemin|routier_surf|routier_liaison|parcellaire)/.test(sl)) return;
    if (l.type === 'symbol') {
      var rue = sl === 'toponyme_routier_odonyme_lin', loc = sl === 'toponyme_localite_ponc';
      if (!rue && !loc) return;
      delete y['icon-image'];
      y['text-font'] = ['Source Sans Pro Regular'];
      if (rue) { p = { 'text-color': '#7C8791', 'text-halo-color': '#FFFFFF', 'text-halo-width': 1.6 }; y['text-size'] = 11; couches.push(Object.assign({}, l, { minzoom: Math.max(l.minzoom || 0, 14.5), paint: p, layout: y })); return; }
      var ville = /importance/.test(id) || (/commune/.test(id) && !/non commune/.test(id));
      p = { 'text-color': ville ? '#616B75' : '#8A6A2F', 'text-halo-color': SOL.fond, 'text-halo-width': 1.8 };
      y['text-size'] = ville ? ['interpolate', ['linear'], ['zoom'], 8, 10.5, 16, 14] : 10.5; y['text-transform'] = 'uppercase'; y['text-letter-spacing'] = ville ? 0.14 : 0.2;
      couches.push(Object.assign({}, l, { minzoom: Math.max(l.minzoom || 0, ville ? 0 : 12.5), paint: p, layout: y })); return;
    }
    if (l.type === 'fill') {
      delete p['fill-pattern']; p['fill-outline-color'] = 'rgba(0,0,0,0)';
      p['fill-color'] = sl.indexOf('hydro') === 0 ? SOL.eau : (sl.indexOf('ocs_vegetation') === 0 || id.indexOf('vert') > -1 || id.indexOf('sport') > -1) ? SOL.vert : SOL.fond;
      couches.push(Object.assign({}, l, { paint: p })); return;
    }
    if (l.type === 'line') {
      delete p['line-pattern'];
      if (sl.indexOf('routier') === 0) {
        var axe = AXES.some(function (a) { return id.indexOf(a) > -1; });
        p['line-color'] = axe ? SOL.axe : SOL.rue;
        if (axe) { var w = p['line-width'], fin = function (v) { return Math.max(0.6, v * 0.45); }; p['line-width'] = typeof w === 'number' ? fin(w) : (w && w.stops) ? Object.assign({}, w, { stops: w.stops.map(function (s) { return [s[0], typeof s[1] === 'number' ? fin(s[1]) : s[1]]; }) }) : w; }
        couches.push(Object.assign({}, l, { minzoom: Math.max(l.minzoom || 0, axe ? 0 : 12.2), paint: p })); return;
      }
      if (sl.indexOf('ferre') === 0) { p['line-color'] = SOL.rail; couches.push(Object.assign({}, l, { minzoom: Math.max(l.minzoom || 0, 10.5), paint: p })); return; }
      if (sl.indexOf('hydro') === 0) { p['line-color'] = SOL.eau; couches.push(Object.assign({}, l, { paint: p })); return; }
      return;
    }
  });
  st.layers = couches;

  var map = new maplibregl.Map({ container: 'idf-carte', style: st, bounds: IDF, fitBoundsOptions: { padding: 12 }, maxBounds: [[0.6, 47.6], [4.4, 49.8]], minZoom: 7, maxZoom: 17, attributionControl: { compact: true }, dragRotate: false, pitchWithRotate: false, cooperativeGestures: false });
  map.touchZoomRotate.disableRotation();
  map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
  window.__carte = map;

  map.on('load', function () {
    map.addSource('prog', { type: 'geojson', cluster: true, clusterRadius: 32, clusterMaxZoom: 11,
      data: { type: 'FeatureCollection', features: P.map(function (p, i) { return { type: 'Feature', id: i, properties: { i: i }, geometry: { type: 'Point', coordinates: [p[0], p[1]] } }; }) } });
    map.addLayer({ id: 'grp-halo', type: 'circle', source: 'prog', filter: ['has', 'point_count'], paint: { 'circle-color': '#005875', 'circle-opacity': 0.18, 'circle-radius': ['step', ['get', 'point_count'], 20, 10, 25, 40, 31, 120, 38] } });
    map.addLayer({ id: 'grp', type: 'circle', source: 'prog', filter: ['has', 'point_count'], paint: { 'circle-color': '#005875', 'circle-stroke-color': '#FFFFFF', 'circle-stroke-width': 2, 'circle-radius': ['step', ['get', 'point_count'], 15, 10, 19, 40, 24, 120, 30] } });
    map.addLayer({ id: 'grp-n', type: 'symbol', source: 'prog', filter: ['has', 'point_count'], layout: { 'text-field': ['get', 'point_count_abbreviated'], 'text-font': ['Source Sans Pro Regular'], 'text-size': ['step', ['get', 'point_count'], 13, 40, 15, 120, 17], 'text-allow-overlap': true }, paint: { 'text-color': '#FFFFFF' } });
    map.addLayer({ id: 'pt', type: 'circle', source: 'prog', filter: ['!', ['has', 'point_count']], paint: { 'circle-color': ['case', ['boolean', ['feature-state', 'choisi'], false], '#B0894C', '#005875'], 'circle-stroke-color': '#FFFFFF', 'circle-stroke-width': 2, 'circle-radius': ['interpolate', ['linear'], ['zoom'], 8, 5, 12, 7, 15, 9] } });
    // zone de toucher plus large que le point (doigt)
    map.addLayer({ id: 'pt-zone', type: 'circle', source: 'prog', filter: ['!', ['has', 'point_count']], paint: { 'circle-radius': 18, 'circle-opacity': 0 } });

    var choisis = [];
    function marquer(ids) { choisis.forEach(function (i) { map.setFeatureState({ source: 'prog', id: i }, { choisi: false }); }); choisis = ids; ids.forEach(function (i) { map.setFeatureState({ source: 'prog', id: i }, { choisi: true }); }); }
    function fiche(i) {
      var p = P[i], v = V[p[3]], infos = [v.v + ' (' + v.cp + ')', p[5] ? (/livr/i.test(p[5]) ? 'Déjà livré' : 'Livraison ' + p[5].charAt(0).toLowerCase() + p[5].slice(1)) : '', p[6]].filter(Boolean);
      return '<article class="idf-fiche' + (p[7] ? '' : ' sans') + '">' + (p[7] ? '<img src="' + IMG + p[7] + '.webp" alt="" width="112" height="76" loading="lazy" onerror="this.parentNode.classList.add(\'sans\');this.remove()">' : '') +
        '<div><h3>' + esc(p[2]) + '</h3><p>' + infos.map(esc).join(' · ') + '</p><a class="idf-btn" href="/neuf/' + p[4] + '">Voir le programme</a></div></article>';
    }
    function montrer(ids, titre) {
      marquer(ids);
      document.getElementById('idf-volet-titre').textContent = titre;
      document.getElementById('idf-volet-vide').hidden = true;
      var v = V[P[ids[0]][3]], memeVille = ids.every(function (i) { return P[i][3] === P[ids[0]][3]; });
      document.getElementById('idf-volet-liste').innerHTML = ids.map(fiche).join('') + (memeVille ? '<a class="ville-lien" href="/neuf/' + v.s + '/">Tous les programmes à ' + esc(v.v) + ' (' + v.n + ')</a>' : '');
      if (window.innerWidth < 960) { var r = document.getElementById('idf-volet').getBoundingClientRect(); if (r.top > window.innerHeight - 140) document.getElementById('idf-volet').scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }
    }
    map.on('click', 'pt-zone', function (e) {
      // plusieurs programmes peuvent être au même endroit : on les montre tous
      var f = map.queryRenderedFeatures(e.point, { layers: ['pt-zone'] }), c = f[0].geometry.coordinates;
      var ids = f.filter(function (x) { return Math.abs(x.geometry.coordinates[0] - c[0]) < 1e-4 && Math.abs(x.geometry.coordinates[1] - c[1]) < 1e-4; }).map(function (x) { return x.properties.i; });
      ids = ids.filter(function (x, k) { return ids.indexOf(x) === k; });
      montrer(ids, ids.length > 1 ? ids.length + ' programmes ici' : 'Le programme');
    });
    map.on('click', 'grp', async function (e) {
      var f = map.queryRenderedFeatures(e.point, { layers: ['grp'] })[0], src = map.getSource('prog'), id = f.properties.cluster_id;
      var z = await src.getClusterExpansionZoom(id);
      if (z > 16 || map.getZoom() >= 11.5) { // groupe qui ne s'éclate plus (même immeuble, même rue) : on liste ses programmes
        var feuilles = await src.getClusterLeaves(id, 40, 0);
        montrer(feuilles.map(function (x) { return x.properties.i; }), feuilles.length + ' programmes ici'); return;
      }
      map.easeTo({ center: f.geometry.coordinates, zoom: Math.min(z + 0.3, 16), duration: 600 });
    });
    ['pt-zone', 'grp'].forEach(function (c) { map.on('mouseenter', c, function () { map.getCanvas().style.cursor = 'pointer'; }); map.on('mouseleave', c, function () { map.getCanvas().style.cursor = ''; }); });

    // ——— « Quelle ville ? » : centre la carte sur la ville ———
    var q = document.getElementById('idf-q'), sg = document.getElementById('idf-sugg'), fil = document.getElementById('idf-fil'), retour = document.getElementById('idf-retour'), actif = -1, liste = [];
    var index = V.map(function (v, i) { return { i: i, t: sansAccent(v.v), cp: String(v.cp) }; });
    function allerVille(i) {
      var v = V[i]; q.value = v.v; fermer();
      var b = v.b, m = 0.012, cam = map.cameraForBounds([[b[0] - m, b[1] - m], [b[2] + m, b[3] + m]], { padding: 30, maxZoom: 14.5 }); // jamais en dessous de 12,1 : à la vue d'une ville, chaque programme a son point
      map.easeTo({ center: cam.center, zoom: Math.max(cam.zoom, 12.1), duration: 900 });
      fil.innerHTML = '<b>' + esc(v.v) + '</b> · ' + v.n + ' programme' + (v.n > 1 ? 's' : '') + ' · <a href="/neuf/' + v.s + '/">voir la page de la ville</a>'; retour.hidden = false;
    }
    function fermer() { sg.hidden = true; q.setAttribute('aria-expanded', 'false'); actif = -1; }
    function proposer() {
      var t = sansAccent(q.value); if (!t) { fermer(); return; }
      liste = index.filter(function (x) { return x.t.indexOf(t) === 0 || x.cp.indexOf(t) === 0; }).concat(index.filter(function (x) { return x.t.indexOf(t) > 0; })).slice(0, 8);
      sg.innerHTML = liste.length ? liste.map(function (x, k) { var v = V[x.i]; return '<li role="option" data-k="' + k + '" aria-selected="false"><span>' + esc(v.v) + ' <small>' + v.cp + '</small></span><small>' + v.n + ' programme' + (v.n > 1 ? 's' : '') + '</small></li>'; }).join('')
        : '<li aria-disabled="true"><span>Pas encore de programme dans cette ville. <a href="/rdv/?v=theophile">Prendre rendez-vous</a></span></li>';
      sg.hidden = false; q.setAttribute('aria-expanded', 'true'); actif = -1;
    }
    q.addEventListener('input', proposer);
    q.addEventListener('keydown', function (e) {
      if (sg.hidden) return; var items = sg.querySelectorAll('li[data-k]');
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); actif = (actif + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length; items.forEach(function (li, k) { li.setAttribute('aria-selected', k === actif ? 'true' : 'false'); }); }
      else if (e.key === 'Enter') { e.preventDefault(); if (liste.length) allerVille(liste[Math.max(0, actif)].i); }
      else if (e.key === 'Escape') fermer();
    });
    sg.addEventListener('click', function (e) { var li = e.target.closest('li[data-k]'); if (li) allerVille(liste[+li.getAttribute('data-k')].i); });
    document.addEventListener('click', function (e) { if (!e.target.closest('.idf-recherche')) fermer(); });
    retour.addEventListener('click', function () { map.fitBounds(IDF, { padding: 12, duration: 900 }); fil.textContent = 'Toute l’Île-de-France'; retour.hidden = true; q.value = ''; });
    var dem = (location.search.match(/[?&]ville=([a-z0-9-]+)/) || [])[1]; if (dem) V.some(function (v, i) { if (v.s === dem) { allerVille(i); return true; } });
    document.documentElement.setAttribute('data-carte', 'prete');
  });
})().catch(function () { var h = document.getElementById('idf-carte'); if (h) h.innerHTML = '<p style="padding:16px">La carte ne se charge pas. Cherchez votre ville ci-dessus ou dans la liste ci-dessous.</p>'; });
