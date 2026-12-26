// Общие помощники интерфейса: тема, иконки, реакции, масштаб окон
(function () {
  var KEY = 'lt_theme';
  function stored() { try { return localStorage.getItem(KEY); } catch (e) { return null; } }
  function current() {
    var v = stored();
    if (v === 'dark' || v === 'light') return v;
    return window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  function apply() { document.documentElement.setAttribute('data-theme', current()); }
  apply();

  var LT = window.LT = {};
  LT.theme = current;
  LT.toggleTheme = function () {
    try { localStorage.setItem(KEY, current() === 'dark' ? 'light' : 'dark'); } catch (e) { /* без хранилища */ }
    apply();
    window.dispatchEvent(new Event('lt-theme'));
  };
  // цвет режима: верхняя полоса (.band) закрашивается новым цветом поверх прежнего
  LT.setMode = function (m) {
    var root = document.documentElement, old = root.getAttribute('data-mode');
    if (old === m) return;
    if (old) root.style.setProperty('--prev', getComputedStyle(root).getPropertyValue('--mode'));
    root.setAttribute('data-mode', m);
    if (old) document.querySelectorAll('.band').forEach(function (b) { b.classList.remove('sweep'); void b.offsetWidth; b.classList.add('sweep'); });
  };
  // <svg> с иконкой из /icons.svg
  LT.ic = function (n) { return '<svg class="ic" aria-hidden="true"><use href="/icons.svg#i-' + n + '"/></svg>'; };
  // кнопка: иконка + подпись (подпись — обычный текст)
  LT.btn = function (el, icon, label) {
    el.innerHTML = (icon ? LT.ic(icon) : '') + (label ? '<span>' + String(label).replace(/&/g, '&amp;').replace(/</g, '&lt;') + '</span>' : '');
  };
  // заменяет <i data-i="name"></i> в разметке на иконки
  LT.hydrate = function (root) {
    (root || document).querySelectorAll('i[data-i]').forEach(function (i) {
      i.outerHTML = LT.ic(i.getAttribute('data-i'));
    });
  };

  // ---------- звуки: public/sounds/*.wav, чтобы заменить звук, положите файл с тем же именем ----------
  var _ac = null, SFX = ['count', 'go', 'tick', 'good', 'bad', 'warn', 'step', 'first', 'hand'], raw = {}, bufs = {};
  function actx() { try { var A = window.AudioContext || window.webkitAudioContext; if (!A) return null; if (!_ac) { _ac = new A(); SFX.forEach(decode); } if (_ac.state === 'suspended') _ac.resume(); return _ac; } catch (e) { return null; } }
  function decode(n) { if (_ac && raw[n]) { var d = raw[n]; raw[n] = null; _ac.decodeAudioData(d, function (b) { bufs[n] = b; }, function () { /* без звука */ }); } }
  window.addEventListener('load', function () {
    SFX.forEach(function (n) { fetch('/sounds/' + n + '.wav').then(function (r) { if (!r.ok) throw 0; return r.arrayBuffer(); }).then(function (d) { raw[n] = d; decode(n); }).catch(function () { /* без звука */ }); });
  });
  // браузер разрешает звук только после первого нажатия на странице
  ['pointerdown', 'keydown'].forEach(function (ev) { window.addEventListener(ev, function () { actx(); }, { passive: true, capture: true }); });
  LT.sfx = function (name, vol, at) {
    var c = actx(); if (!c || c.state !== 'running' || !bufs[name]) return;
    var s = c.createBufferSource(), g = c.createGain(); s.buffer = bufs[name]; g.gain.value = vol || 0.6;
    s.connect(g); g.connect(c.destination); s.start(c.currentTime + (at || 0));
  };

  // ---------- масштаб отдельных окон: Ctrl + колёсико ----------
  var ZMIN = 0.5, ZMAX = 3;
  function zget(k) { try { var v = parseFloat(localStorage.getItem('lt_zoom_' + k)); return v >= ZMIN && v <= ZMAX ? v : 1; } catch (e) { return 1; } }
  function zset(k, v) { try { localStorage.setItem('lt_zoom_' + k, String(v)); } catch (e) { /* без хранилища */ } }
  var tip = null, tipT = 0;
  function ztip(el, z) {
    if (!tip) { tip = document.createElement('div'); tip.style.cssText = 'position:fixed;z-index:9999;padding:4px 10px;border-radius:8px;background:rgba(20,26,40,.88);color:#fff;font:600 13px system-ui,sans-serif;pointer-events:none;transition:opacity .25s'; document.body.appendChild(tip); }
    var r = el.getBoundingClientRect();
    tip.textContent = Math.round(z * 100) + '%';
    tip.style.left = Math.max(8, r.right - 70) + 'px'; tip.style.top = Math.max(8, r.top + 8) + 'px'; tip.style.opacity = '1';
    clearTimeout(tipT); tipT = setTimeout(function () { tip.style.opacity = '0'; }, 900);
  }
  function step(z, dir) { return Math.min(ZMAX, Math.max(ZMIN, Math.round(z * (dir < 0 ? 1.1 : 1 / 1.1) * 100) / 100)); }

  // el — окно; opts.cm — редактор CodeMirror (меняем размер шрифта); opts.key — имя для запоминания
  // без cm меняется CSS-zoom содержимого (вывод, таблицы)
  LT.zoom = function (el, opts) {
    if (!el || el._ltz) return; el._ltz = 1;
    opts = opts || {};
    var key = opts.key || el.id, cm = opts.cm, z = zget(key), base = 0, tgt = cm ? cm.getWrapperElement() : el;
    function apply(show) {
      if (cm) {
        if (!base) base = parseFloat(getComputedStyle(tgt).fontSize) || 15;
        tgt.style.fontSize = (base * z) + 'px'; cm.refresh();
      } else { el.style.zoom = z === 1 ? '' : z; }
      if (show) ztip(el, z);
    }
    function change(nz) { z = nz; zset(key, z); apply(true); }
    el.addEventListener('wheel', function (e) {
      if (!e.ctrlKey) return;
      e.preventDefault(); change(step(z, e.deltaY));
    }, { passive: false });
    el.addEventListener('keydown', function (e) {
      if ((e.ctrlKey || e.metaKey) && e.key === '0') { e.preventDefault(); change(1); }
    });
    if (z !== 1) setTimeout(function () { apply(false); }, 0);
  };

  // iframe с результатом: колёсико внутри рамки приходит сообщением из /pv.html
  LT.zoomFrame = function (fr, key) {
    if (!fr || fr._ltz) return; fr._ltz = 1;
    key = key || fr.id; fr._lz = zget(key);
    function send() { try { fr.contentWindow.postMessage({ lt_zoom: fr._lz }, '*'); } catch (e) { /* рамка ещё не готова */ } }
    function change(nz) { fr._lz = nz; zset(key, nz); send(); ztip(fr, nz); }
    fr.addEventListener('wheel', function (e) { if (e.ctrlKey) { e.preventDefault(); change(step(fr._lz, e.deltaY)); } }, { passive: false });
    window.addEventListener('message', function (e) {
      if (e.source !== fr.contentWindow || !e.data) return;
      if (typeof e.data.lt_zw === 'number') change(e.data.lt_zw === 0 ? 1 : step(fr._lz, e.data.lt_zw));
    });
  };

  // время урока вышло: три звонка
  LT.chime = function () { [0, 0.45, 0.9].forEach(function (d) { LT.sfx('good', 0.7, d); }); };

  // ---------- реакции: всплывают снизу слева ----------
  LT.reaction = function (emoji, name, rid) {
    if (rid) { LT._rx = LT._rx || {}; if (LT._rx[rid]) return; LT._rx[rid] = 1; }
    var layer = document.getElementById('rxLayer');
    if (!layer) { layer = document.createElement('div'); layer.id = 'rxLayer'; document.body.appendChild(layer); }
    var b = document.createElement('div');
    b.className = 'rx';
    b.style.left = (Math.random() * 40) + 'px';
    var e = document.createElement('span'); e.className = 'rx-e'; e.textContent = emoji;
    var n = document.createElement('span'); n.className = 'rx-n'; n.textContent = name || '';
    b.append(e, n);
    layer.appendChild(b);
    while (layer.children.length > 12) layer.removeChild(layer.firstChild);
    setTimeout(function () { b.remove(); }, 5200);
  };

})();
