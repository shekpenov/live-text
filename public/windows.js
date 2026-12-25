// Окна внутри режимов. На компьютере — как на рабочем столе: тащить за заголовок, тянуть за края,
// сворачивать, разворачивать, прижимать к краям. На телефоне (до 800 px) — вкладки.
// LT.panes(box, { key, panes:[{id, el, title, slot}], defaultHidden, fill, bottom, split, onChange })
//   key    — имя для запоминания раскладки (строка или функция, если раскладок несколько)
//   slot   — строка-заголовок внутри окна, за неё тащат; окно с классом hidden считается недоступным
//   fill   — высоту задаёт CSS; иначе область занимает экран до низа (bottom — отступ снизу)
//   split  — ширина левого окна при трёх окнах (доля)
(function () {
  'use strict';
  var LT = window.LT, GAP = 3, MINW = 240, MINH = 130, SNAP = 14;
  var CONTROLS = 'button,input,label,a,select,textarea';

  LT.panes = function (box, o) {
    var mq = window.matchMedia('(min-width: 801px)');
    var ids = o.panes.map(function (p) { return p.id; }), byId = {}, curKey = null, st = null;
    o.panes.forEach(function (p) { byId[p.id] = p; });

    // ---------- состояние ----------
    // pos — доли области {x,y,w,h}; custom — пользователь сам двигал окна; r — размер до прижатия к краю
    function load(k) {
      curKey = k;
      st = { z: ids.slice(), min: (o.defaultHidden || []).slice(), full: {}, pos: {}, custom: false, tab: ids[0] };
      try {
        var s = JSON.parse(localStorage.getItem('lt_win_' + k) || 'null');
        if (!s) return;
        var known = function (id) { return ids.indexOf(id) >= 0; };
        st.z = (s.z || []).filter(known); ids.forEach(function (id) { if (st.z.indexOf(id) < 0) st.z.push(id); });
        st.min = (s.min || []).filter(known);
        st.custom = !!s.custom;
        ids.forEach(function (id) {
          var p = (s.pos || {})[id];
          if (p && [p.x, p.y, p.w, p.h].every(function (v) { return typeof v === 'number' && v >= 0 && v <= 1; })) st.pos[id] = p;
          if ((s.full || {})[id]) st.full[id] = 1;
        });
        if (known(s.tab)) st.tab = s.tab;
      } catch (e) { /* без хранилища */ }
    }
    function save() { try { localStorage.setItem('lt_win_' + curKey, JSON.stringify(st)); } catch (e) { /* без хранилища */ } }
    function avail() { return ids.filter(function (id) { return !byId[id].el.classList.contains('hidden'); }); }
    function shown() { return avail().filter(function (id) { return st.min.indexOf(id) < 0; }); }
    function topId() { var v = shown(); return st.z.filter(function (id) { return v.indexOf(id) >= 0; }).pop(); }

    // ---------- раскладка ----------
    function tile() {
      var v = shown(), n = v.length, L = o.split || 0.5, put = function (i, x, y, w, h) { st.pos[v[i]] = { x: x, y: y, w: w, h: h }; };
      if (n === 1) put(0, 0, 0, 1, 1);
      else if (n === 2) { put(0, 0, 0, 0.5, 1); put(1, 0.5, 0, 0.5, 1); }
      else if (n === 3) { put(0, 0, 0, L, 1); put(1, L, 0, 1 - L, 0.5); put(2, L, 0.5, 1 - L, 0.5); }
      else if (n > 3) {
        put(0, 0, 0, 0.5, 1); put(1, 0.5, 0, 0.5, 0.5);
        for (var i = 2; i < n; i++) put(i, 0.5 + (i - 2) * 0.5 / (n - 2), 0.5, 0.5 / (n - 2), 0.5);
      }
    }
    function fit(p) { // не меньше минимума и не за краем
      var W = box.clientWidth || 1000, H = box.clientHeight || 600;
      var w = Math.min(1, Math.max(p.w, MINW / W)), h = Math.min(1, Math.max(p.h, MINH / H));
      return { x: Math.max(0, Math.min(p.x, 1 - w)), y: Math.max(0, Math.min(p.y, 1 - h)), w: w, h: h };
    }
    function place(el, p) {
      el.style.left = 'calc(' + p.x * 100 + '% + ' + GAP + 'px)'; el.style.top = 'calc(' + p.y * 100 + '% + ' + GAP + 'px)';
      el.style.width = 'calc(' + p.w * 100 + '% - ' + 2 * GAP + 'px)'; el.style.height = 'calc(' + p.h * 100 + '% - ' + 2 * GAP + 'px)';
    }

    function setHeight() {
      if (o.fill || !box.offsetParent) return;
      var top = box.getBoundingClientRect().top + window.scrollY, below = (o.bottom || 0) + (mq.matches ? bar.offsetHeight : 0);
      var h = Math.max(mq.matches ? 380 : 320, Math.floor(window.innerHeight - top - below)) + 'px';
      if (box.style.height !== h) box.style.height = h;
    }

    function render() {
      var k = typeof o.key === 'function' ? o.key() : o.key;
      if (k !== curKey) load(k);
      var desk = mq.matches, av = avail();
      box.classList.toggle('wm', desk); box.classList.toggle('wt', !desk);
      if (desk) { if (box.nextElementSibling !== bar) box.after(bar); } else if (box.previousElementSibling !== bar) box.before(bar);
      bar.classList.toggle('tabs-mode', !desk);
      if (desk && !st.custom) tile();
      var tab = av.indexOf(st.tab) >= 0 ? st.tab : av[0], top = desk ? topId() : tab;
      ids.forEach(function (id, n) {
        var p = byId[id], min = desk ? st.min.indexOf(id) >= 0 : id !== tab, full = desk && !!st.full[id];
        p.el.classList.toggle('win-min', min);
        p.el.classList.toggle('win-top', id === top);
        p.el.classList.toggle('win-full', full);
        if (desk) {
          if (!st.pos[id]) st.pos[id] = { x: 0.12 + n * 0.06, y: 0.08 + n * 0.07, w: 0.45, h: 0.55 };
          place(p.el, full ? { x: 0, y: 0, w: 1, h: 1 } : fit(st.pos[id]));
          p.el.style.zIndex = st.z.indexOf(id) + 1;
        } else ['left', 'top', 'width', 'height', 'zIndex'].forEach(function (s) { p.el.style[s] = ''; });
        p.bMax.innerHTML = LT.ic(full ? 'copy' : 'stop'); p.bMax.title = full ? LTT('Вернуть размер') : LTT('Развернуть');
        p.task.classList.toggle('hidden', av.indexOf(id) < 0);
        p.task.classList.toggle('on', id === top); p.task.classList.toggle('min', desk && min);
        p.task.setAttribute('aria-pressed', String(id === top));
        p.task.textContent = typeof p.title === 'function' ? p.title() : p.title;
      });
      bar.classList.toggle('single', av.length < 2);
      setHeight();
    }

    // ---------- действия ----------
    function raise(id) {
      if (st.z[st.z.length - 1] === id) return;
      st.z.splice(st.z.indexOf(id), 1); st.z.push(id); render(); save();
    }
    function show(id) {
      var i = st.min.indexOf(id);
      if (mq.matches) { if (i >= 0) st.min.splice(i, 1); st.z.splice(st.z.indexOf(id), 1); st.z.push(id); } else st.tab = id;
      render(); save();
    }
    function minimize(id) {
      if (st.min.indexOf(id) < 0) st.min.push(id);
      if (byId[id].el.contains(document.activeElement)) document.activeElement.blur();
      render(); save();
    }
    function toggleFull(id) { if (st.full[id]) delete st.full[id]; else st.full[id] = 1; raise(id); render(); save(); }
    function arrange() { st.custom = false; st.full = {}; st.pos = {}; st.min = st.min.filter(function (id) { return (o.defaultHidden || []).indexOf(id) >= 0; }); render(); save(); }

    // общая обвязка для перетаскивания: пока тянем, рамки (iframe) не перехватывают мышь
    function track(e, target, move, done) {
      var pid = e.pointerId;
      try { target.setPointerCapture(pid); } catch (x) { /* указатель уже отпущен */ }
      function mv(ev) { if (ev.pointerId === pid) move(ev); }
      function up(ev) {
        if (ev.pointerId !== pid) return;
        target.removeEventListener('pointermove', mv); target.removeEventListener('pointerup', up); target.removeEventListener('pointercancel', up);
        document.documentElement.classList.remove('win-busy'); done(ev);
      }
      target.addEventListener('pointermove', mv); target.addEventListener('pointerup', up); target.addEventListener('pointercancel', up);
    }

    function snapAt(px, py, W, H) {
      if (py <= 4) return { full: 1, x: 0, y: 0, w: 1, h: 1 };
      var side = px <= SNAP ? 0 : px >= W - SNAP ? 0.5 : -1;
      if (side < 0) return null;
      if (py < H * 0.22) return { x: side, y: 0, w: 0.5, h: 0.5 };
      if (py > H * 0.78) return { x: side, y: 0.5, w: 0.5, h: 0.5 };
      return { x: side, y: 0, w: 0.5, h: 1 };
    }

    function startDrag(id, e) {
      if (!mq.matches || e.button || e.target.closest(CONTROLS)) return;
      var p = byId[id], R = box.getBoundingClientRect(), W = box.clientWidth, H = box.clientHeight;
      var sx = e.clientX, sy = e.clientY, moved = false, snap = null, cur, fx, oy;
      var was = st.full[id] ? { x: 0, y: 0, w: 1, h: 1 } : fit(st.pos[id]);
      track(e, p.slot, function (ev) {
        var px = ev.clientX - R.left, py = ev.clientY - R.top;
        if (!moved) {
          if (Math.abs(ev.clientX - sx) + Math.abs(ev.clientY - sy) < 5) return;
          moved = true; document.documentElement.classList.add('win-busy');
          fx = (sx - R.left - was.x * W) / (was.w * W); oy = sy - R.top - was.y * H;
          cur = fit(st.full[id] ? st.pos[id] : (st.pos[id].r || st.pos[id])); // прижатое окно при перетаскивании возвращает прежний размер
          if (cur.h > 0.95) { cur.h = Math.max(0.65, Math.min(1, MINH / H)); if (cur.w > 0.95) cur.w = 0.6; } // окно во всю высоту вниз не сдвинуть — делаем его меньше
          delete st.full[id]; st.custom = true; st.pos[id] = cur; render();
        }
        cur.x = Math.max(0, Math.min((px - fx * cur.w * W) / W, 1 - cur.w)); cur.y = Math.max(0, Math.min((py - oy) / H, 1 - cur.h));
        place(p.el, cur);
        snap = snapAt(px, py, W, H);
        ghost.classList.toggle('hidden', !snap); if (snap) place(ghost, snap);
      }, function (ev) {
        ghost.classList.add('hidden');
        if (!moved) return;
        if (snap && ev.type === 'pointerup') {
          if (snap.full) st.full[id] = 1;
          else st.pos[id] = { x: snap.x, y: snap.y, w: snap.w, h: snap.h, r: { x: cur.x, y: cur.y, w: cur.w, h: cur.h } };
        }
        render(); save();
      });
    }

    function startResize(id, d, e) {
      if (!mq.matches || e.button) return;
      e.preventDefault();
      var W = box.clientWidth, H = box.clientHeight, a = fit(st.pos[id]), mw = Math.min(1, MINW / W), mh = Math.min(1, MINH / H), sx = e.clientX, sy = e.clientY;
      document.documentElement.classList.add('win-busy');
      track(e, e.target, function (ev) {
        var dx = (ev.clientX - sx) / W, dy = (ev.clientY - sy) / H, x1 = a.x, y1 = a.y, x2 = a.x + a.w, y2 = a.y + a.h;
        if (d.indexOf('w') >= 0) x1 = Math.max(0, Math.min(x1 + dx, x2 - mw));
        if (d.indexOf('e') >= 0) x2 = Math.min(1, Math.max(x2 + dx, x1 + mw));
        if (d.indexOf('n') >= 0) y1 = Math.max(0, Math.min(y1 + dy, y2 - mh));
        if (d.indexOf('s') >= 0) y2 = Math.min(1, Math.max(y2 + dy, y1 + mh));
        st.custom = true; st.pos[id] = { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
        place(byId[id].el, st.pos[id]);
      }, function () { render(); save(); });
    }

    // ---------- разметка ----------
    var bar = document.createElement('div'); bar.className = 'winbar'; bar.setAttribute('role', 'group');
    var ghost = document.createElement('div'); ghost.className = 'win-ghost hidden'; box.appendChild(ghost);
    function mkBtn(cls, icon, title, fn) {
      var b = document.createElement('button'); b.type = 'button'; b.className = cls; if (icon) b.innerHTML = LT.ic(icon); if (title) b.title = title; b.onclick = fn; return b;
    }
    o.panes.forEach(function (p) {
      var id = p.id;
      p.el.classList.add('win'); p.slot.classList.add('win-title');
      if (p.slot.children.length === 1 && p.slot.firstElementChild.tagName === 'SPAN') p.slot.classList.add('win-plain'); // на телефоне такой заголовок повторяет вкладку
      var c = document.createElement('span'); c.className = 'pc';
      p.bMax = mkBtn('pc-b', 'stop', '', function () { toggleFull(id); });
      c.append(mkBtn('pc-b', 'minus', LTT('Свернуть'), function () { minimize(id); }), p.bMax);
      p.slot.appendChild(c);
      ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw'].forEach(function (d) {
        var h = document.createElement('div'); h.className = 'win-h win-h-' + d; h.addEventListener('pointerdown', function (e) { startResize(id, d, e); }); p.el.appendChild(h);
      });
      p.el.addEventListener('pointerdown', function (e) { if (mq.matches && !e.target.closest('.pc')) raise(id); }, true);
      p.slot.addEventListener('pointerdown', function (e) { startDrag(id, e); });
      p.slot.addEventListener('dblclick', function (e) { if (mq.matches && !e.target.closest(CONTROLS)) toggleFull(id); });
      p.task = mkBtn('winbar-b', '', '', function () { if (mq.matches && st.min.indexOf(id) < 0 && topId() === id) minimize(id); else show(id); });
      bar.appendChild(p.task);
    });
    var arr = mkBtn('winbar-a', '', LTT('Разложить окна по местам'), arrange);
    LT.btn(arr, 'grid', LTT('Разложить')); bar.appendChild(arr);

    // щелчок внутри iframe страница не видит — ловим потерю фокуса
    window.addEventListener('blur', function () {
      setTimeout(function () {
        var a = document.activeElement;
        if (mq.matches && a && a.tagName === 'IFRAME') ids.forEach(function (id) { if (byId[id].el.contains(a)) raise(id); });
      }, 0);
    });

    // ---------- обновление ----------
    var raf = 0, state = '';
    function soon() { if (!raf) raf = requestAnimationFrame(function () { raf = 0; render(); }); }
    if (mq.addEventListener) mq.addEventListener('change', soon);
    window.addEventListener('resize', soon);
    if (window.MutationObserver) {
      var mo = new MutationObserver(function () { var s = avail().join(); if (s !== state) { state = s; soon(); } });
      o.panes.forEach(function (p) { mo.observe(p.el, { attributes: true, attributeFilter: ['class'] }); });
    }
    if (window.ResizeObserver) {
      var ro = new ResizeObserver(soon); ro.observe(box); if (!o.fill) ro.observe(document.body);
      var t = 0, rp = new ResizeObserver(function () { if (!t && o.onChange) t = requestAnimationFrame(function () { t = 0; o.onChange(); }); });
      o.panes.forEach(function (p) { rp.observe(p.el); });
    }
    render(); state = avail().join();
    return {
      render: render, show: show,
      // показать результат: на телефоне — перейти на вкладку, на компьютере — только развернуть, если окно свёрнуто
      reveal: function (id) { if (!mq.matches || st.min.indexOf(id) >= 0) show(id); }
    };
  };
})();
