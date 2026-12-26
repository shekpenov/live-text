// Новогоднее оформление: снег, гирлянда, ёлка, конфетти, подарок. Всё рисует браузер, сервер хранит только «вкл/выкл» комнаты.
// Включается классом ny на body. Стили — holiday.css. Чтобы убрать совсем: удалите подключение этих двух файлов.
(function () {
  'use strict';
  var KEY = 'lt_holiday_off', COLORS = ['#f0b23c', '#d8433f', '#3f8fc4', '#3f9c62', '#fffefa'];
  var calm = window.matchMedia('(prefers-reduced-motion: reduce)');
  var weak = (navigator.hardwareConcurrency || 8) <= 4 || (navigator.deviceMemory || 8) <= 4 || Math.min(screen.width, screen.height) < 600;
  var H = window.LTHoliday = { on: false }, scene = null, snow = null, listeners = [];

  // сезон — с 1 декабря по 14 января; выключенное учителем помним 30 дней
  function pref() {
    var d = new Date(), season = d.getMonth() === 11 || (d.getMonth() === 0 && d.getDate() <= 14);
    try { if (Date.now() - Number(localStorage.getItem(KEY) || 0) < 30 * 864e5) return false; } catch (e) { /* без хранилища */ }
    return season;
  }
  H.pref = pref;
  H.onChange = function (f) { listeners.push(f); };
  H.set = function (on, remember) {
    on = !!on;
    if (remember) try { if (on) localStorage.removeItem(KEY); else localStorage.setItem(KEY, String(Date.now())); } catch (e) { /* без хранилища */ }
    if (on === H.on) return;
    H.on = on;
    document.body.classList.toggle('ny', on);
    if (scene) { if (on) snow.start(); else snow.stop(); }
    listeners.forEach(function (f) { f(on); });
  };

  // ---------- сцена страницы ученика: холмы, ёлка, гирлянда, снег ----------
  var TREE = '<svg class="ny-tree" viewBox="0 0 240 350" aria-hidden="true">' +
    '<path d="M106 296h28v44h-28z" fill="#7a4f35"/>' +
    '<path d="M120 178 14 296q12 12 24 0 12 12 24 0 12 12 24 0 12 12 24 0h20q12 12 24 0 12 12 24 0 12 12 24 0 12 12 24 0z" fill="#1f5b41"/>' +
    '<path d="M120 112 32 218q11 11 22 0 11 11 22 0 11 11 22 0 11 11 22 0 11 11 22 0 11 11 22 0 11 11 22 0 11 11 22 0z" fill="#2a714f"/>' +
    '<path d="M120 48 54 140q11 10 22 0 11 10 22 0 11 10 22 0 11 10 22 0 11 10 22 0 11 10 22 0z" fill="#378a61"/>' +
    '<g fill="none" stroke="#fffefa" stroke-opacity=".55" stroke-width="2"><path d="M88 96q36 26 72 14"/><path d="M62 184q52 38 124 12"/><path d="M42 268q74 34 166-6"/></g>' +
    '<g class="ny-b1"><circle cx="103" cy="104" r="6" fill="#f0b23c"/><circle cx="140" cy="113" r="6" fill="#d8433f"/><circle cx="92" cy="200" r="7" fill="#3f8fc4"/><circle cx="160" cy="203" r="7" fill="#f0b23c"/><circle cx="72" cy="278" r="8" fill="#d8433f"/><circle cx="142" cy="283" r="8" fill="#3f8fc4"/></g>' +
    '<g class="ny-b2"><circle cx="121" cy="112" r="6" fill="#3f8fc4"/><circle cx="125" cy="208" r="7" fill="#d8433f"/><circle cx="106" cy="285" r="8" fill="#f0b23c"/><circle cx="180" cy="274" r="8" fill="#f0b23c"/></g>' +
    '<path class="ny-star" d="m120 8 8.5 19.500 21 2-16 14 5 21-18.500-11-18.500 11 5-21-16-14 21-2z" fill="#f0b23c"/></svg>';
  var HILLS = '<svg class="ny-hills" viewBox="0 0 1200 260" preserveAspectRatio="none" aria-hidden="true"><path class="h1" d="M0 120Q240 20 520 100T1200 60V260H0z"/><path class="h2" d="M0 200Q340 90 700 170T1200 140V260H0z"/></svg>';
  var HAT = '<svg class="ny-hat" viewBox="0 0 100 80" aria-hidden="true"><path d="M14 56C18 26 44 4 76 14q14 6 14 26l-8 2Q78 32 70 32q8 12 10 24z" fill="#c9353a"/><path d="M70 32q8 12 10 24H62q4-12 8-24z" fill="#a5272d"/><rect x="6" y="52" width="82" height="19" rx="9.500" fill="#fffefa" stroke="#c9d3dd" stroke-width="1.500"/><circle cx="87" cy="45" r="9" fill="#fffefa" stroke="#c9d3dd" stroke-width="1.500"/></svg>';

  // where(): 'join' — снег по всему экрану, 'work' — только на полях вокруг листа
  H.initStudent = function (where) {
    scene = document.createElement('div'); scene.className = 'ny-scene'; scene.setAttribute('aria-hidden', 'true');
    scene.innerHTML = HILLS + TREE + '<div class="ny-wire"></div><canvas></canvas>';
    document.body.appendChild(scene);
    document.querySelector('.cover-label').insertAdjacentHTML('beforeend', HAT);
    snow = makeSnow(scene.lastChild, where);
    H.refresh();
    H.set(pref());
  };
  H.refresh = function () { if (scene) { scene.classList.toggle('work', snow.where() !== 'join'); if (H.on) snow.start(); } };

  function makeSnow(cv, where) {
    var c = cv.getContext('2d'), fl = [], raf = 0, last = 0, slow = 0, cut = 1, W = 0, HH = 0, side = 0;
    function flake(any) {
      var x = Math.random() * W;
      if (side) x = Math.random() < 0.5 ? Math.random() * side : W - Math.random() * side;
      return { x: x, y: any ? Math.random() * HH : -8, r: 1.2 + Math.random() * 2.6, v: 18 + Math.random() * 30, p: Math.random() * 6.3, k: 0.4 + Math.random() * 0.6 };
    }
    function size() {
      W = cv.width = window.innerWidth; HH = cv.height = window.innerHeight;
      side = 0; var n = weak ? 35 : 90;
      if (where() !== 'join') {
        var r = document.getElementById(document.body.classList.contains('mode-quiz') ? 'quizPane' : 'work').getBoundingClientRect();
        side = Math.floor(r.left); n = side < 24 ? 0 : weak ? 10 : 24; // узкие поля — снег не нужен
      }
      n = Math.round(n * cut); fl = [];
      while (fl.length < n) fl.push(flake(true));
    }
    function paint(t) {
      c.clearRect(0, 0, W, HH); c.fillStyle = '#fff';
      fl.forEach(function (f) { c.globalAlpha = f.k; c.beginPath(); c.arc(f.x + (side ? 0 : Math.sin(t / 1400 + f.p) * 12), f.y, f.r, 0, 6.3); c.fill(); });
    }
    function step(t) {
      raf = requestAnimationFrame(step);
      var dt = t - last;
      if (dt < 30) return; // 30 кадров в секунду достаточно
      if (last && dt > 70 && dt < 1000 && ++slow > 25) { slow = 0; if (cut > 0.3) { cut /= 2; size(); } else { stop(); c.clearRect(0, 0, W, HH); return; } } // компьютер не успевает
      last = t; dt = Math.min(dt, 100) / 1000;
      for (var i = 0; i < fl.length; i++) { fl[i].y += fl[i].v * dt; if (fl[i].y > HH + 6) fl[i] = flake(false); }
      paint(t);
    }
    function stop() { cancelAnimationFrame(raf); raf = 0; }
    function start() {
      stop(); size(); last = 0; paint(0);
      if (fl.length && !calm.matches && !document.hidden) raf = requestAnimationFrame(step);
    }
    var rt = 0;
    window.addEventListener('resize', function () { clearTimeout(rt); rt = setTimeout(function () { if (H.on) start(); }, 200); });
    document.addEventListener('visibilitychange', function () { if (H.on) { if (document.hidden) stop(); else start(); } });
    if (calm.addEventListener) calm.addEventListener('change', function () { if (H.on) start(); });
    return { start: start, stop: stop, where: where };
  }

  // ---------- конфетти: летит из точки (x, y — доли экрана) ----------
  H.confetti = function (x, y) {
    if (!H.on || calm.matches || document.hidden) return;
    var cv = document.createElement('canvas'); cv.className = 'ny-top'; document.body.appendChild(cv);
    var W = cv.width = window.innerWidth, HH = cv.height = window.innerHeight, c = cv.getContext('2d'), ps = [], t0 = 0, last = 0, n = weak ? 45 : 110;
    for (var i = 0; i < n; i++) {
      var a = -Math.PI / 2 + (Math.random() - 0.5) * 2.4, v = 350 + Math.random() * 520;
      ps.push({ x: W * x, y: HH * y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, s: 5 + Math.random() * 6, a: Math.random() * 6, w: (Math.random() - 0.5) * 12, c: COLORS[i % COLORS.length], round: i % 3 === 0 });
    }
    requestAnimationFrame(function step(t) {
      if (!t0) { t0 = last = t; }
      var dt = Math.min(t - last, 60) / 1000, age = (t - t0) / 1000; last = t;
      if (age > 2.6) { cv.remove(); return; }
      c.clearRect(0, 0, W, HH); c.globalAlpha = Math.min(1, (2.6 - age) * 1.6);
      ps.forEach(function (p) {
        p.vy += 900 * dt; p.vx *= 1 - 1.4 * dt; p.vy *= 1 - 1.1 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.a += p.w * dt;
        c.save(); c.translate(p.x, p.y); c.rotate(p.a); c.fillStyle = p.c;
        if (p.round) { c.beginPath(); c.arc(0, 0, p.s / 2, 0, 6.3); c.fill(); } else { c.scale(1, Math.cos(p.a * 2)); c.fillRect(-p.s / 2, -p.s / 3, p.s, p.s / 1.5); }
        c.restore();
      });
      requestAnimationFrame(step);
    });
  };

  // ---------- «Я закончил»: открывается подарок ----------
  H.gift = function () {
    if (!H.on || calm.matches || document.querySelector('.ny-gift')) return;
    var g = document.createElement('div'); g.className = 'ny-gift'; g.setAttribute('aria-hidden', 'true');
    g.innerHTML = '<svg viewBox="0 -60 200 260"><g><path d="M28 92h144v96H28z" fill="#c9353a"/><path d="M28 92h144v14H28z" fill="#a5272d"/><path d="M88 92h24v96H88z" fill="#f0b23c"/></g>' +
      '<g class="ny-lid"><path d="M18 62h164v32H18z" fill="#d8433f"/><path d="M88 62h24v32H88z" fill="#f0b23c"/><path d="M100 62C70 62 52 46 62 32s34 6 38 30c4-24 28-44 38-30s-8 30-38 30z" fill="none" stroke="#f0b23c" stroke-width="10" stroke-linejoin="round"/></g></svg>';
    document.body.appendChild(g);
    setTimeout(function () { H.confetti(0.5, 0.5); }, 650);
    setTimeout(function () { g.remove(); }, 2300);
  };
})();
