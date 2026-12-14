/* «Подиум»: анимации по мотивам Portfolio-Template-06 (MIT): GSAP + ScrollTrigger + Lenis */
(function () {
  var doc = document, $ = function (s, r) { return (r || doc).querySelector(s); }, $$ = function (s, r) { return [].slice.call((r || doc).querySelectorAll(s)); };
  var reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var fine = matchMedia('(hover:hover) and (pointer:fine)').matches;
  var wide = function () { return innerWidth > 1000; };

  // ── форма заявки: окно по кнопке (работает без GSAP) ──
  var zf = $('#zayavka');
  function zoom(o) {
    if (!zf) return;
    zf.classList.toggle('open', o); zf.setAttribute('aria-hidden', !o);
    doc.body.classList.toggle('zopen', o); doc.documentElement.style.overflow = o ? 'hidden' : '';
    if (window.__lenis) o ? window.__lenis.stop() : window.__lenis.start();
    if (o) { menu(false); var i = $('input[name=name]', zf); i && setTimeout(function () { i.focus({ preventScroll: true }); }, 350); }
  }
  doc.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[href="#zayavka"]');
    if (a) { e.preventDefault(); zoom(true); return; }
    if ((e.target.closest && e.target.closest('.zx')) || e.target === zf) zoom(false);
  });
  doc.addEventListener('keydown', function (e) { if (e.key === 'Escape') zoom(false); });

  // ── «Задать вопрос» только после первого экрана ──
  var past = function () { doc.body.classList.toggle('past', scrollY > innerHeight * .9); };
  addEventListener('scroll', past, { passive: true }); past();

  // ── в подвале прячем нижнюю панель и «Задать вопрос» ──
  var ft = $('#contact');
  if (ft && 'IntersectionObserver' in window) new IntersectionObserver(function (es) { es.forEach(function (e) { doc.body.classList.toggle('foot', e.isIntersecting); }); }, { threshold: .08 }).observe(ft);

  // ── меню (работает без GSAP) ──
  var menuBtn = $('#menuToggle'), lenis = null;
  function menu(o) {
    doc.body.classList.toggle('menu-open', o);
    menuBtn && menuBtn.setAttribute('aria-expanded', o);
    if (lenis) o ? lenis.stop() : lenis.start();
    doc.documentElement.style.overflow = o ? 'hidden' : '';
  }
  menuBtn && menuBtn.addEventListener('click', function () { menu(!doc.body.classList.contains('menu-open')); });
  $$('.menu-link,.menu-aside a').forEach(function (a) { a.addEventListener('click', function () { menu(false); }); });
  doc.addEventListener('keydown', function (e) { if (e.key === 'Escape') menu(false); });

  // ── подгон размера крупных слов под ширину экрана ──
  function fit() {
    var box = $('#heroRoles'); if (!box) return;
    var W = box.clientWidth * .94;
    $$('.hero-role').forEach(function (r) {
      r.style.fontSize = ''; r.style.display = 'inline-block'; r.style.width = 'auto';
      var fs = parseFloat(getComputedStyle(r).fontSize), w = r.scrollWidth;
      r.style.display = ''; r.style.width = '';
      if (w > W) r.style.fontSize = Math.floor(fs * W / w) + 'px';
    });
  }
  var hr = $('#heroRoles'); if (hr && window.MutationObserver) new MutationObserver(function () { clearTimeout(fit.t); fit.t = setTimeout(fit, 60); }).observe(hr, { childList: true, subtree: true, characterData: true });
  fit(); addEventListener('resize', fit); addEventListener('load', fit);
  doc.fonts && doc.fonts.ready && doc.fonts.ready.then(fit);

  // ── вращение ролей в герое (без GSAP) ──
  var roles = $$('.hero-role'), ri = 0;
  if (roles.length > 1 && !reduce) setInterval(function () { roles[ri].classList.remove('is-active'); ri = (ri + 1) % roles.length; roles[ri].classList.add('is-active'); }, 2600);

  // ── время во Владивостоке ──
  function clock() { var el = $('#localTime'); if (!el) return; try { el.textContent = new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Vladivostok' }); } catch (e) {} }
  clock(); setInterval(clock, 30000);

  function showAll() { $$('.rv2').forEach(function (e) { e.classList.add('in-view'); }); $$('.hc-word span').forEach(function (s) { s.style.opacity = 1; s.style.transform = 'none'; }); $$('.reveal-words .w,.reveal-words-big .w,.lt').forEach(function (s) { s.classList.add('on'); }); }

  if (reduce || !window.gsap || !window.ScrollTrigger) {
    showAll();
    var up0 = $('#backToTop'); up0 && up0.addEventListener('click', function () { scrollTo({ top: 0 }); });
    return;
  }

  gsap.registerPlugin(ScrollTrigger);
  doc.documentElement.classList.add('mo');

  // ── плавный скролл ──
  if (window.Lenis) {
    lenis = new Lenis({ duration: 1.1, easing: function (t) { return Math.min(1, 1.001 - Math.pow(2, -10 * t)); }, smoothWheel: true, syncTouch: false });
    lenis.on('scroll', ScrollTrigger.update);
    gsap.ticker.add(function (t) { lenis.raf(t * 1000); });
    gsap.ticker.lagSmoothing(0);
    window.__lenis = lenis;
    var ckEl = $('#ck');
    if (ckEl) { var sync = function () { ckEl.classList.contains('show') ? lenis.stop() : lenis.start(); }; sync(); new MutationObserver(sync).observe(ckEl, { attributes: true, attributeFilter: ['class'] }); }
  }
  $$('a[href^="#"]').forEach(function (a) {
    a.addEventListener('click', function (e) {
      var h = a.getAttribute('href'); if (h.length < 2 || h === '#zayavka') return;
      var t = $(h); if (!t) return; e.preventDefault();
      if (lenis) lenis.scrollTo(t, { offset: h === '#zayavka' ? -20 : 0, duration: 1.3 }); else t.scrollIntoView({ behavior: 'smooth' });
    });
  });
  var up = $('#backToTop'); up && up.addEventListener('click', function () { lenis ? lenis.scrollTo(0, { duration: 1.6 }) : scrollTo({ top: 0, behavior: 'smooth' }); });

  // ── вход героя ──
  gsap.to('.hc-word span', { opacity: 1, y: 0, duration: .7, ease: 'power3.out', stagger: .05, delay: .2 });
  gsap.from('.hero-intro > *', { y: 24, opacity: 0, duration: .9, stagger: .1, ease: 'power3.out', delay: .5 });
  if (wide()) {
    gsap.to('.hero-bg', { yPercent: 12, ease: 'none', scrollTrigger: { trigger: '.hero', start: 'top top', end: 'bottom top', scrub: 1 } });
    gsap.to('.hero-roles', { yPercent: -40, opacity: .15, ease: 'none', scrollTrigger: { trigger: '.hero', start: 'top top', end: 'bottom top', scrub: 1 } });
  }

  // ── слова по мере прокрутки ──
  $$('.reveal-words,.reveal-words-big').forEach(function (el) {
    var words = el.textContent.trim().split(/\s+/);
    el.innerHTML = words.map(function (w) { return '<span class="w">' + w + '</span>'; }).join(' ');
    var sp = $$('.w', el);
    ScrollTrigger.create({ trigger: el, start: 'top 85%', end: 'bottom 55%', scrub: .4, onUpdate: function (s) { var c = Math.floor(s.progress * sp.length); sp.forEach(function (x, i) { x.classList.toggle('on', i <= c); }); } });
  });
  $$('.reveal-letters').forEach(function (el) {
    var txt = el.textContent.trim();
    el.setAttribute('translate', 'no'); el.innerHTML = txt.split(' ').map(function (w) { return '<span style="display:inline-block;white-space:nowrap">' + w.split('').map(function (c) { return '<span class="lt">' + c + '</span>'; }).join('') + '</span>'; }).join(' ');
    var l = $$('.lt', el);
    ScrollTrigger.create({ trigger: el, start: 'top 92%', end: 'top 45%', scrub: .4, onUpdate: function (s) { var c = Math.ceil(s.progress * l.length); l.forEach(function (x, i) { x.classList.toggle('on', i <= c); }); } });
  });

  // ── цифры ──
  $$('.stat-num').forEach(function (el) {
    var target = +el.dataset.count, o = { v: 0 }, plus = el.dataset.plus !== undefined;
    ScrollTrigger.create({ trigger: el, start: 'top 88%', once: true, onEnter: function () {
      gsap.to(o, { v: target, duration: 1.6, ease: 'power2.out', onUpdate: function () { el.innerHTML = Math.round(o.v) + (plus ? '<i>+</i>' : ''); } });
    } });
  });

  // ── заголовки и блоки ──
  $$('.big-h').forEach(function (el) {
    gsap.from(el, { y: 60, opacity: 0, duration: 1, ease: 'power4.out', scrollTrigger: { trigger: el, start: 'top 88%' } });
  });
  ScrollTrigger.batch('.rv2', { start: 'top 90%', once: true, onEnter: function (b) { gsap.delayedCall(0, function () { b.forEach(function (e, i) { setTimeout(function () { e.classList.add('in-view'); }, i * 90); }); }); } });
  $$('.step .num').forEach(function (el) { gsap.to(el, { yPercent: -18, ease: 'none', scrollTrigger: { trigger: el.parentElement, start: 'top bottom', end: 'bottom top', scrub: 1 } }); });
  gsap.from('.ct-line', { yPercent: 40, opacity: 0, duration: 1.1, stagger: .15, ease: 'power4.out', scrollTrigger: { trigger: '.contact-title', start: 'top 90%' } });

  // ── ролики: горизонтальный пин на компьютере, обычная лента на телефоне ──
  var mm = gsap.matchMedia();
  mm.add('(min-width:1001px)', function () {
    var track = $('#workTrack'); if (!track) return;
    var dist = function () { return Math.max(0, track.scrollWidth - innerWidth + innerWidth * .08); };
    gsap.to(track, { x: function () { return -dist(); }, ease: 'none', scrollTrigger: { trigger: '.work', start: 'top top', end: function () { return '+=' + dist(); }, pin: '.work-pin', scrub: 1, invalidateOnRefresh: true, anticipatePin: 1 } });
  });

  // точки под лентой роликов (телефон)
  var wt = $('#workTrack'), wd = $('#wdots');
  if (wt && wd) {
    var cs = $$('.work-card', wt); wd.innerHTML = cs.map(function () { return '<i></i>'; }).join(''); var ds = $$('i', wd);
    var upd = function () { var c = wt.scrollLeft + wt.clientWidth / 2, b = 0, bd = 1e9; cs.forEach(function (x, i) { var d = Math.abs(x.offsetLeft + x.offsetWidth / 2 - c); if (d < bd) { bd = d; b = i; } }); ds.forEach(function (d, i) { d.classList.toggle('on', i === b); }); };
    wt.addEventListener('scroll', upd, { passive: true }); upd();
  }
  // страховка: если что-то не успело проявиться
  setTimeout(function () { $$('.rv2').forEach(function (e) { e.classList.add('in-view'); }); }, 4500);
  addEventListener('load', function () { ScrollTrigger.refresh(); });
})();
