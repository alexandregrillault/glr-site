// Accueil et page « Votre parcours » : apparitions au défilement, compteurs, photos, bandes par ville, jauge du parcours.
(function () {
  var IMG = 'https://hydqfbxdtpmbuooexekp.supabase.co/storage/v1/object/public/perspectives/';
  var calme = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var sa = function (s) { return String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(); };
  var fr = function (n) { return Math.round(n).toLocaleString('fr-FR'); };
  var obs = 'IntersectionObserver' in window ? new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('vu'); if (e.target.__vu) e.target.__vu(); obs.unobserve(e.target); } }); }, { rootMargin: '0px 0px -8% 0px', threshold: 0.12 }) : null;
  function suivre(el) { if (obs) obs.observe(el); else { el.classList.add('vu'); if (el.__vu) el.__vu(); } }
  document.querySelectorAll('.rv').forEach(suivre);

  fetch('/neuf/points.json').then(function (r) { return r.json(); }).then(function (D) {
    var N = { p: D.points.length, v: D.villes.length, l: D.lots };
    document.querySelectorAll('[data-nb]').forEach(function (e) { e.textContent = fr(N[e.getAttribute('data-nb')]); });
    // compteurs qui montent quand ils arrivent à l'écran
    document.querySelectorAll('[data-compte]').forEach(function (e) {
      var but = N[e.getAttribute('data-compte')]; if (calme) { e.textContent = fr(but); return; }
      e.textContent = '0'; e.__vu = function () { var t0 = performance.now(), d = 1400; (function pas(t) { var k = Math.min(1, (t - t0) / d), x = 1 - Math.pow(1 - k, 3); e.textContent = fr(but * x); if (k < 1) requestAnimationFrame(pas); })(t0); };
      suivre(e);
    });
    var avecPhoto = D.points.filter(function (p) { return p[7]; });
    // ouverture : photos de programmes qui se succèdent
    var dia = document.getElementById('diapo'), leg = document.getElementById('diapo-leg');
    if (dia) {
      var unParVille = function (min) { var vus = {}; return avecPhoto.filter(function (p) { if (vus[p[3]] || D.villes[p[3]].n < min) return false; vus[p[3]] = 1; return true; }).slice(0, 6); };
      var choix = unParVille(8); if (choix.length < 4) choix = unParVille(1); // peu de programmes en ligne : toutes les villes comptent
      var k = -1, imgs = [];
      function montrer() { k = (k + 1) % choix.length; var p = choix[k]; if (!imgs[k]) { imgs[k] = new Image(); imgs[k].alt = ''; imgs[k].src = IMG + p[7] + '.webp'; dia.appendChild(imgs[k]); }
        var go = function () { imgs.forEach(function (i, n) { if (i) i.classList.toggle('on', n === k); }); leg.hidden = false; leg.textContent = p[2] + ' · ' + D.villes[p[3]].v; leg.href = '/neuf/' + p[4]; };
        if (imgs[k].complete) requestAnimationFrame(go); else imgs[k].onload = go; }
      if (choix.length) { montrer(); if (!calme) setInterval(montrer, 5200); }
    }
    // bandes de photos, par ville
    var z = document.getElementById('bandes');
    if (z) {
      var parVille = {}; avecPhoto.forEach(function (p) { (parVille[p[3]] = parVille[p[3]] || []).push(p); });
      var top = Object.keys(parVille).sort(function (a, b) { return parVille[b].length - parVille[a].length; }).slice(0, 3);
      z.innerHTML = top.map(function (i) { var v = D.villes[i]; return '<div class="bande-titre rv"><h3>À ' + esc(v.v) + '</h3><a href="/neuf/' + v.s + '/">Les ' + v.n + ' programmes</a></div><div class="bande rv">' +
        parVille[i].slice(0, 8).map(function (p) { return '<a class="photo" href="/neuf/' + p[4] + '"><img src="' + IMG + p[7] + '.webp" alt="" width="960" height="640" loading="lazy" onerror="this.closest(\'a\').remove()"><div><b>' + esc(p[2]) + '</b><span>' + esc([p[5] && !/livr/i.test(p[5]) ? 'Livraison ' + p[5].charAt(0).toLowerCase() + p[5].slice(1) : p[5] ? 'Déjà livré' : '', p[6]].filter(Boolean).join(' · ')) + '</span></div></a>'; }).join('') + '</div>'; }).join('');
      z.querySelectorAll('.rv').forEach(suivre);
    }
    // « Quelle ville ? » de l'ouverture : mène à la page de la ville
    var q = document.getElementById('vq'); if (!q) return;
    var sg = document.getElementById('vsugg'), actif = -1, liste = [], V = D.villes;
    var index = V.map(function (v, i) { return { i: i, t: sa(v.v), cp: String(v.cp) }; });
    function fermer() { sg.hidden = true; q.setAttribute('aria-expanded', 'false'); actif = -1; }
    function aller(i) { location.href = '/neuf/' + V[i].s + '/'; }
    q.addEventListener('input', function () {
      var t = sa(q.value); if (!t) { fermer(); return; }
      liste = index.filter(function (x) { return x.t.indexOf(t) === 0 || x.cp.indexOf(t) === 0; }).concat(index.filter(function (x) { return x.t.indexOf(t) > 0; })).slice(0, 7);
      sg.innerHTML = liste.length ? liste.map(function (x, k) { var v = V[x.i]; return '<li role="option" data-k="' + k + '" aria-selected="false"><span>' + esc(v.v) + ' <small>' + v.cp + '</small></span><small>' + v.n + ' programme' + (v.n > 1 ? 's' : '') + '</small></li>'; }).join('') : '<li aria-disabled="true"><span>Pas encore de programme dans cette ville. <a href="/rdv/?v=theophile">Prendre rendez-vous</a></span></li>';
      sg.hidden = false; q.setAttribute('aria-expanded', 'true'); actif = -1;
    });
    q.addEventListener('keydown', function (e) { if (sg.hidden) return; var it = sg.querySelectorAll('li[data-k]');
      if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && it.length) { e.preventDefault(); actif = (actif + (e.key === 'ArrowDown' ? 1 : -1) + it.length) % it.length; it.forEach(function (li, k) { li.setAttribute('aria-selected', k === actif ? 'true' : 'false'); }); }
      else if (e.key === 'Enter') { e.preventDefault(); if (liste.length) aller(liste[Math.max(0, actif)].i); } else if (e.key === 'Escape') fermer(); });
    sg.addEventListener('click', function (e) { var li = e.target.closest('li[data-k]'); if (li) aller(liste[+li.getAttribute('data-k')].i); });
    document.getElementById('vgo').addEventListener('click', function () { if (liste.length) aller(liste[0].i); else q.focus(); });
    document.addEventListener('click', function (e) { if (!e.target.closest('.recherche')) fermer(); });
  }).catch(function () {});

  // page parcours : la ligne se remplit en descendant, l'étape en cours s'allume en haut
  var pc = document.getElementById('pc'); if (!pc) return;
  var jauge = document.getElementById('pc-jauge'), etapes = [].slice.call(pc.querySelectorAll('[data-etape]')), liens = [].slice.call(document.querySelectorAll('.pc-nav a')), attente = false;
  function maj() { attente = false; var r = pc.getBoundingClientRect(), repere = innerHeight * 0.55, fait = Math.max(0, Math.min(r.height, repere - r.top));
    jauge.style.height = fait + 'px'; var ici = 0;
    etapes.forEach(function (e, k) { var on = e.getBoundingClientRect().top < repere; e.classList.toggle('vu', on); if (on) ici = k; });
    liens.forEach(function (a, k) { var on = k === ici; if (on && !a.classList.contains('ici')) { a.classList.add('ici'); var p = a.parentNode; p.scrollTo({ left: a.offsetLeft - 40, behavior: calme ? 'auto' : 'smooth' }); } else if (!on) a.classList.remove('ici'); }); }
  addEventListener('scroll', function () { if (!attente) { attente = true; requestAnimationFrame(maj); } }, { passive: true }); addEventListener('resize', maj); maj();
})();
