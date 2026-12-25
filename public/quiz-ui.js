// Режим «Тест»: экран ученика и экран учителя. Логика вопросов и баллов — в quiz-core.js.
(function () {
  'use strict';
  var Q = window.LTQuiz;

  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; }
  function pct(n, d) { return d ? Math.round(100 * n / d) : 0; }
  function plural(n, a, b, c) { var m = n % 100, d = n % 10; return (m > 10 && m < 15) ? c : d === 1 ? a : (d > 1 && d < 5) ? b : c; }
  function fmtTime(sec) { sec = Math.max(0, Math.ceil(sec)); var m = Math.floor(sec / 60), s = sec % 60; return m + ':' + (s < 10 ? '0' : '') + s; }
  function typeLabel(q) {
    if (q.type === 'single') return LTT('Один ответ · 1 балл');
    if (q.type === 'match') return LTT('Соответствие · до ') + q.max + ' ' + plural(q.max, LTT('балла'), LTT('баллов'), LTT('баллов'));
    return LTT('Несколько ответов · до 2 баллов');
  }
  function rich(parent, text, base, cls) { var d = el('div', 'q-rich' + (cls ? ' ' + cls : '')); Q.render(d, text, { mediaBase: base }); parent.appendChild(d); return d; }

  // лидерборд: отдельная карточка с шапкой и таблицей.
  // Классы с префиксом q-lb-: короткие .rk/.pt/.nm уже заняты стилями страниц и ломали ячейки таблицы.
  function lbCard(board, meId, limit, big) {
    var rows = (board || []).slice(0, limit || 10);
    var card = el('section', 'q-lbcard' + (big ? ' big' : ''));
    var top = el('div', 'q-lb-top');
    top.appendChild(el(big ? 'h2' : 'h3', 'q-lb-title', big ? LTT('🏆 Лидерборд') : LTT('Лидерборд')));
    card.appendChild(top);
    if (!rows.length) { card.appendChild(el('div', 'q-lb-empty', LTT('Пока нет участников'))); return card; }
    var t = el('table', 'q-lb'), thead = el('thead'), head = el('tr'), body = el('tbody');
    [['#', 'q-lb-rank'], [LTT('Ученик'), 'q-lb-name'], [LTT('Верно'), 'q-lb-right'], [LTT('Баллы'), 'q-lb-pts']].forEach(function (h) {
      var th = el('th', h[1], h[0]); th.scope = 'col'; head.appendChild(th);
    });
    thead.appendChild(head); t.appendChild(thead); t.appendChild(body);
    rows.forEach(function (r) {
      var mine = r.id === meId, tr = el('tr', mine ? 'q-lb-me' : '');
      var medal = !big ? String(r.rank) : r.rank === 1 ? '🥇' : r.rank === 2 ? '🥈' : r.rank === 3 ? '🥉' : String(r.rank);
      tr.appendChild(el('td', 'q-lb-rank' + (r.rank <= 3 ? ' top' : '') + (!big && r.rank === 1 && r.points > 0 ? ' first' : ''), medal));
      var nm = el('td', 'q-lb-name', r.name); nm.title = r.name; tr.appendChild(nm);
      tr.appendChild(el('td', 'q-lb-right', r.correct + '/' + r.answered));
      tr.appendChild(el('td', 'q-lb-pts', String(r.points)));
      body.appendChild(tr);
    });
    card.appendChild(t);
    return card;
  }

  // строка варианта ответа со столбиком статистики
  function optRow(o, base, opt) {
    var row = el('div', 'q-opt' + (opt.cls ? ' ' + opt.cls : ''));
    if (opt.onClick) { row.tabIndex = 0; row.setAttribute('role', 'button'); row.onclick = opt.onClick; row.onkeydown = function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); opt.onClick(); } }; }
    if (opt.count !== undefined) { var bar = el('div', 'q-bar'); bar.style.width = opt.pct + '%'; row.appendChild(bar); }
    row.appendChild(el('div', 'q-k', o.k));
    var body = el('div', 'q-ot');
    if (!opt.hideText) rich(body, o.text, base);
    row.appendChild(body);
    if (opt.count !== undefined) { var st = el('div', 'q-st'); st.appendChild(el('b', '', opt.pct + '%')); st.appendChild(el('span', '', opt.count + '')); row.appendChild(st); }
    if (opt.mark) row.appendChild(el('div', 'q-mark', opt.mark));
    return row;
  }

  // блок соответствия: для каждого пункта 1), 2)… — ряд букв
  function matchBlock(q, base, opt) {
    var wrap = el('div', 'q-match');
    var legend = el('div', 'q-legend');
    q.options.forEach(function (o) { var r = el('div', 'q-leg'); r.appendChild(el('b', '', o.k)); if (!opt.hideText) rich(r, o.text, base); legend.appendChild(r); });
    q.items.forEach(function (it) {
      var row = el('div', 'q-mrow');
      var lab = el('div', 'q-mi'); lab.appendChild(el('b', '', it.k + ')')); if (!opt.hideText) rich(lab, it.text, base); row.appendChild(lab);
      var chips = el('div', 'q-chips');
      q.options.forEach(function (o) {
        var c = el('button', 'q-chip', o.k); c.type = 'button';
        var cls = [];
        if (opt.sel && opt.sel[it.k] === o.k) cls.push('sel');
        if (opt.correct) {
          if (opt.correct[it.k] === o.k) cls.push('right');
          else if (opt.sel && opt.sel[it.k] === o.k) cls.push('wrong');
        }
        if (cls.length) c.className += ' ' + cls.join(' ');
        if (opt.perItem) {
          var cnt = opt.perItem[it.k][o.k], n = opt.answered;
          c.textContent = ''; c.appendChild(el('span', 'q-cl', o.k)); c.appendChild(el('span', 'q-cp', pct(cnt, n) + '%'));
        }
        if (opt.onPick) c.onclick = function () { opt.onPick(it.k, o.k); };
        else c.disabled = true;
        chips.appendChild(c);
      });
      row.appendChild(chips); wrap.appendChild(row);
    });
    wrap.appendChild(legend);
    return wrap;
  }

  // ======================================================== ученик
  function student(cfg) {
    var root = cfg.root, S = { msg: null, qid: null, sel: null, off: 0 };
    var timerEl = null;

    function base() { return cfg.mediaBase(); }

    function setSel(q, m) {
      if (S.qid !== q.id + ':' + m.idx) {
        S.qid = q.id + ':' + m.idx;
        S.sel = q.type === 'multi' ? [] : q.type === 'match' ? {} : null;
      }
      if (m.mine !== undefined) S.sel = m.mine; // сервер подтвердил (или после перезахода)
    }
    function sendAns(q) {
      var a = S.sel;
      cfg.send({ type: 'quiz_answer', qid: q.id, ans: a });
    }

    function draw() {
      var m = S.msg; root.textContent = ''; timerEl = null;
      var wrap = el('div', 'q-wrap');
      root.appendChild(wrap);
      var head = el('div', 'q-head');
      head.appendChild(el('span', 'q-badge', LTT('Тест')));
      if (!m) { wrap.appendChild(head); wrap.appendChild(el('div', 'q-wait', LTT('Подключаемся…'))); return; }
      if (m.idx >= 0) head.appendChild(el('span', 'q-prog', LTT('Вопрос ') + (m.idx + 1) + LTT(' из ') + m.total));
      timerEl = el('span', 'q-timer'); head.appendChild(timerEl);
      if (m.me) { var me = el('span', 'q-me'); me.textContent = m.me.points + ' ' + plural(m.me.points, LTT('балл'), LTT('балла'), LTT('баллов')) + LTT(' · место ') + m.me.rank; head.appendChild(me); }
      wrap.appendChild(head);

      var q = m.q;
      if (!q || m.phase === 'idle') {
        wrap.appendChild(el('div', 'q-wait', m.total ? LTT('Ждите — учитель скоро запустит вопрос') : LTT('Тест пока не загружен')));
        if (m.board && m.board.length) wrap.appendChild(lbCard(m.board, cfg.myId(), 10));
        tick(); return;
      }
      setSel(q, m);
      var open = m.phase === 'open', closed = m.phase === 'closed', res = m.result;
      var card = el('div', 'q-card');
      card.appendChild(el('div', 'q-type', typeLabel(q)));
      rich(card, q.text, base(), 'q-qt');
      var hideText = false;

      if (q.type === 'single') {
        var list = el('div', 'q-opts');
        q.options.forEach(function (o) {
          var cls = [], st = res ? res.stats : null;
          if (S.sel === o.k) cls.push('sel');
          if (closed && res) { if (res.correct === o.k) cls.push('right'); else if (S.sel === o.k) cls.push('wrong'); }
          list.appendChild(optRow(o, base(), {
            cls: cls.join(' '), hideText: hideText,
            onClick: open ? function () { S.sel = o.k; sendAns(q); draw(); } : null,
            count: closed && st ? st.counts[o.k] : undefined, pct: closed && st ? pct(st.counts[o.k], st.answered) : 0,
            mark: closed && res && res.correct === o.k ? '✓' : (closed && S.sel === o.k ? '✗' : '')
          }));
        });
        card.appendChild(list);
      } else if (q.type === 'multi') {
        var l2 = el('div', 'q-opts');
        q.options.forEach(function (o) {
          var picked = (S.sel || []).indexOf(o.k) >= 0, cls = [];
          if (picked) cls.push('sel');
          if (closed && res) { if (res.correct.indexOf(o.k) >= 0) cls.push('right'); else if (picked) cls.push('wrong'); }
          var st = res ? res.stats : null;
          l2.appendChild(optRow(o, base(), {
            cls: cls.join(' '), hideText: hideText,
            onClick: open ? function () {
              var a = (S.sel || []).slice(), i = a.indexOf(o.k);
              if (i >= 0) a.splice(i, 1); else a.push(o.k);
              S.sel = a; sendAns(q); draw();
            } : null,
            count: closed && st ? st.counts[o.k] : undefined, pct: closed && st ? pct(st.counts[o.k], st.answered) : 0,
            mark: closed && res && res.correct.indexOf(o.k) >= 0 ? '✓' : (closed && picked ? '✗' : '')
          }));
        });
        card.appendChild(l2);
        if (open) card.appendChild(el('div', 'q-hint', LTT('Можно выбрать несколько вариантов')));
      } else {
        card.appendChild(matchBlock(q, base(), {
          hideText: hideText, sel: S.sel || {},
          onPick: open ? function (k, v) { var a = Object.assign({}, S.sel || {}); if (a[k] === v) delete a[k]; else a[k] = v; S.sel = a; sendAns(q); draw(); } : null,
          correct: closed && res ? res.correct : null,
          perItem: closed && res ? res.stats.perItem : null, answered: closed && res ? res.stats.answered : 0
        }));
      }
      wrap.appendChild(card);

      var status = el('div', 'q-status');
      if (open) {
        var has = S.sel && (Array.isArray(S.sel) ? S.sel.length : (typeof S.sel === 'object' ? Object.keys(S.sel).length : true));
        status.className += has ? ' ok' : '';
        status.textContent = has ? LTT('✓ Ответ принят. Пока вопрос открыт, его можно изменить.') : LTT('Выберите ответ');
      } else if (closed) {
        var sc = m.score;
        if (sc && sc.answered) {
          status.className += sc.full ? ' ok' : (sc.points ? ' part' : ' bad');
          status.textContent = (sc.full ? LTT('✓ Верно! ') : sc.points ? LTT('Частично верно. ') : LTT('✗ Неверно. ')) + LTT('Баллы за вопрос: ') + sc.points + LTT(' из ') + sc.max;
        } else { status.className += ' bad'; status.textContent = LTT('Вы не ответили. Баллы за вопрос: 0 из ') + q.max; }
        if (res) {
          var line = el('div', 'q-sum', LTT('Верно ответили: ') + pct(res.stats.full, res.stats.answered) + '% (' + res.stats.full + LTT(' из ') + res.stats.answered + LTT(' ответивших)'));
          card.appendChild(status); card.appendChild(line); status = null;
          if (res.explain) { var ex = el('div', 'q-expl'); ex.appendChild(el('b', '', LTT('Пояснение'))); rich(ex, res.explain, base()); card.appendChild(ex); }
        }
      }
      if (status) card.appendChild(status);
      if (m.board && m.board.length) wrap.appendChild(lbCard(m.board, cfg.myId(), 10));
      tick();
    }

    function tick() {
      var m = S.msg;
      if (!timerEl) return;
      if (m && m.phase === 'open' && m.endsAt) {
        var left = (m.endsAt - (Date.now() + S.off)) / 1000;
        timerEl.innerHTML = window.LT.ic('clock') + fmtTime(left);
        timerEl.className = 'q-timer' + (left <= 10 ? ' low' : '');
      } else timerEl.textContent = '';
    }
    setInterval(tick, 250);

    return {
      update: function (m) {
        S.off = m.now - Date.now(); S.msg = m; draw();
        // верный ответ празднуем один раз и только если вопрос закрыли при ученике, а не до его входа
        var key = m.q ? m.q.id + ':' + m.idx : null;
        if (m.phase === 'open') S.seen = key;
        else if (m.phase === 'closed' && S.seen && S.seen === key) { S.seen = null; if (m.score && m.score.full && cfg.onFull) cfg.onFull(); }
      },
      redraw: draw
    };
  }

  // ======================================================== учитель
  function teacher(cfg) {
    var root = cfg.root;
    var T = { qs: [], errors: [], text: '', msg: null, sel: 0, key: false, off: 0, limit: 0 };
    var bar = el('div', 'qt-bar'), nav = el('div', 'qt-nav'), stage = el('div', 'qt-stage');
    root.appendChild(bar); root.appendChild(nav); root.appendChild(stage);
    var progress = null, timerEl = null;
    function base() { return cfg.mediaBase(); }

    // ---- загрузка теста
    var SAMPLE = [
      LTT('1. Сколько бит в одном байте'),
      'A) 4', 'B) 8', 'C) 16', 'D) 10',
      LTT('Правильный ответ: B'), '',
      LTT('2. Что выведет программа'),
      '```python', 'x = 5', 'for i in range(3):', '    x += i', 'print(x)', '```',
      'A) 5', 'B) 8', 'C) 11', 'D) 3',
      LTT('Правильный ответ: B'), LTT('Пояснение: 5 + 0 + 1 + 2 = 8'), '',
      LTT('3. Установите соответствие между операцией и результатом при A = 1, B = 0'),
      '1) A AND B', '2) A OR B', '',
      'A) 0', 'B) 1', 'C) 2', 'D) 10',
      LTT('Правильный ответ: 1-A, 2-B'), '',
      LTT('4. Выберите верные утверждения о сетях'),
      LTT('A) IPv4-адрес состоит из 32 бит'), LTT('B) Порт HTTP по умолчанию 25'), LTT('C) DNS переводит имена в адреса'),
      LTT('D) TCP не гарантирует доставку'), LTT('E) HTTPS шифрует трафик'), LTT('F) MAC-адрес есть только у роутеров'),
      LTT('Правильный ответ: A, C, E'), '',
      LTT('5. Какая топология сети на рисунке'),
      '<svg viewBox="0 0 200 130"><g stroke="#555" stroke-width="3"><path d="M100 65 35 25M100 65 165 25M100 65 35 105M100 65 165 105"/></g><g fill="#3f8fc4"><circle cx="35" cy="25" r="14"/><circle cx="165" cy="25" r="14"/><circle cx="35" cy="105" r="14"/><circle cx="165" cy="105" r="14"/></g><rect x="80" y="47" width="40" height="36" rx="5" fill="#d8433f"/></svg>',
      LTT('A) Шина'), LTT('B) Звезда'), LTT('C) Кольцо'), LTT('D) Дерево'),
      LTT('Правильный ответ: B')
    ].join('\n');

    var dlg = el('div', 'qt-dlg hidden');
    dlg.innerHTML = '<div class="qt-dbox"><div class="qt-dh"><b>' + LTT('Загрузить тест') + '</b><button class="ibtn sm qd-x" title="' + LTT('Закрыть') + '">✕</button></div>' +
      '<div class="qt-dtxt">' + LTT('Вставьте тест в формате: номер и текст вопроса, варианты <code>A) …</code>, строка <code>Правильный ответ: B</code>. ') +
      LTT('Соответствие: пункты <code>1) …</code> <code>2) …</code>, затем варианты и ответ <code>1-A, 2-C</code>. Несколько ответов: <code>A, C, E</code>. ') +
      LTT('В вопросе можно использовать код в ``` ``` и таблицы <code>| a | b |</code>. <b>Картинка</b>: вставьте код <code>&lt;svg …&gt;…&lt;/svg&gt;</code> под текстом вопроса, в вариант или в пояснение. Фото добавьте кнопкой, перетащите сюда или вставьте через Ctrl+V.') + '</div>' +
      '<textarea class="qd-ta" spellcheck="false" placeholder="' + LTT('Вставьте текст теста…') + '"></textarea>' +
      '<div class="qd-res"></div>' +
      '<div class="qt-df"><button class="tb sm qd-sample">' + LTT('Вставить пример формата') + '</button><button class="tb sm qd-pic-add" title="' + LTT('SVG вставится кодом, фото загрузится в комнату. Поставьте курсор туда, где нужна картинка') + '">' + LTT('Добавить картинку') + '</button><input type="file" class="hidden qd-file" multiple accept="image/*,.svg"><span class="spacer"></span><button class="tb sm qd-check">' + LTT('Проверить') + '</button><button class="tb ok sm qd-go">' + LTT('Загрузить в комнату') + '</button></div></div>';
    root.appendChild(dlg);
    var ta = dlg.querySelector('.qd-ta'), resBox = dlg.querySelector('.qd-res');
    var bad = 0, liveT = 0;
    function check() {
      clearTimeout(liveT);
      var r = Q.parseTest(ta.value), n = { single: 0, match: 0, multi: 0 };
      r.questions.forEach(function (q) { n[q.type]++; });
      resBox.textContent = '';
      var s = el('div', 'qd-sum', LTT('Найдено вопросов: ') + r.questions.length + ' (ABCD: ' + n.single + LTT(', соответствие: ') + n.match + LTT(', несколько ответов: ') + n.multi + ')');
      resBox.appendChild(s);
      r.errors.forEach(function (e) { resBox.appendChild(el('div', 'qd-err' + (e.warn ? ' warn' : ''), (e.warn ? '⚠ ' : '✗ ') + LTT('Вопрос ') + e.n + ': ' + LTT.msg(e.msg))); });
      // миниатюры: видно, какая картинка попала в какой вопрос
      bad = 0;
      var pics = el('div', 'qd-pics');
      r.questions.forEach(function (q) {
        var box = el('div'), label = LTT('Вопрос ') + q.n;
        Q.render(box, [q.text].concat(q.items.concat(q.options).map(function (o) { return o.text; }), q.explain).join('\n'), { mediaBase: base(), images: r.images });
        box.querySelectorAll('img').forEach(function (im) {
          var p = el('div', 'qd-pic'), i = r.images.findIndex(function (x) { return Q.svgUrl(x) === im.getAttribute('src'); });
          im.removeAttribute('style'); im.className = ''; p.appendChild(im); p.appendChild(el('span', '', label)); pics.appendChild(p);
          var fail = function () { p.classList.add('bad'); p.lastChild.textContent = label + ': ' + LTT('не открывается'); };
          im.onerror = fail;
          if (i >= 0 && new DOMParser().parseFromString(r.images[i].svg, 'image/svg+xml').querySelector('parsererror')) {
            bad++; fail(); resBox.appendChild(el('div', 'qd-err', '✗ ' + label + ': ' + LTT('в коде SVG ошибка, картинка не откроется. Скопируйте код целиком ещё раз')));
          }
        });
      });
      if (pics.firstChild) resBox.appendChild(pics);
      return r;
    }
    ta.addEventListener('input', function () { clearTimeout(liveT); liveT = setTimeout(check, 700); });

    // ---- добавление картинок: SVG — кодом в текст, фото — файлом в комнату
    function note(t, err) { var n = resBox.querySelector('.qd-note') || resBox.insertBefore(el('div'), resBox.firstChild); n.className = 'qd-note ' + (err ? 'qd-err' : 'qd-sum'); n.textContent = t; }
    function insertPic(code) {
      var v = ta.value, at = ta.selectionEnd, a = v.lastIndexOf('\n', at - 1) + 1, b = v.indexOf('\n', at); if (b < 0) b = v.length;
      var line = v.slice(a, b), t;
      if (!line.trim()) t = code; // пустая строка
      else if (/^\s*\S{1,3}[).]\s*$/.test(line)) t = ' ' + code; // «A)» без текста — картинка и есть вариант
      else t = '\n' + code;
      ta.focus(); ta.setRangeText(t, b, b, 'end'); 
    }
    // фото с телефона весит 5–10 МБ: уменьшаем до 1600 px, чтобы у класса открывалось быстро
    function shrink(file) {
      var id = Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
      return new Promise(function (ok, no) {
        var im = new Image(), u = URL.createObjectURL(file);
        im.onerror = function () { URL.revokeObjectURL(u); no(new Error(LTT('файл не похож на картинку'))); };
        im.onload = function () {
          URL.revokeObjectURL(u);
          var k = Math.min(1, 1600 / Math.max(im.naturalWidth, im.naturalHeight)), w = Math.max(1, Math.round(im.naturalWidth * k)), h = Math.max(1, Math.round(im.naturalHeight * k));
          var name = function (ext) { return 'foto_' + id + '-' + w + 'x' + h + '.' + ext; };
          if (file.type === 'image/gif') { ok({ body: file, name: name('gif') }); return; } // анимацию не трогаем
          var c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').drawImage(im, 0, 0, w, h);
          c.toBlob(function (b) {
            var ext = { 'image/webp': 'webp', 'image/png': 'png', 'image/jpeg': 'jpg' };
            var use = b && (b.size < file.size || k < 1 || !ext[file.type]) ? b : file;
            ok({ body: use, name: name(ext[use.type] || 'png') });
          }, 'image/webp', 0.86);
        };
        im.src = u;
      });
    }
    async function addPics(files) {
      for (var i = 0; i < files.length; i++) {
        var f = files[i];
        try {
          if (f.type === 'image/svg+xml' || /\.svg$/i.test(f.name)) {
            var s = await f.text(), m = /<svg[\s\S]*<\/svg\s*>/i.exec(s);
            if (!m) throw new Error(LTT('в файле нет кода SVG'));
            insertPic(m[0].replace(/<!--[\s\S]*?-->/g, '').replace(/\n\s*\n+/g, '\n'));
          } else {
            note(LTT('Загрузка «') + f.name + '»…');
            var p = await shrink(f);
            insertPic('![](' + (await cfg.upload(p.name, p.body)) + ')');
          }
          check();
        } catch (e) { check(); note('«' + f.name + '»: ' + e.message, true); return; }
      }
    }
    var file = dlg.querySelector('.qd-file'), dbox = dlg.querySelector('.qt-dbox');
    dlg.querySelector('.qd-pic-add').onclick = function () { file.click(); };
    file.onchange = function () { var fs = [].slice.call(file.files); file.value = ''; addPics(fs); };
    function pics(dt) { return [].slice.call(dt.files || []).filter(function (f) { return /^image\//.test(f.type) || /\.svg$/i.test(f.name); }); }
    ta.addEventListener('paste', function (e) {
      if (e.clipboardData.getData('text/plain')) return; // обычный текст, в том числе из Word
      var fs = pics(e.clipboardData); if (fs.length) { e.preventDefault(); addPics(fs); }
    });
    dbox.addEventListener('dragover', function (e) { if ([].indexOf.call(e.dataTransfer.types, 'Files') >= 0) { e.preventDefault(); dbox.classList.add('over'); } });
    dbox.addEventListener('dragleave', function () { dbox.classList.remove('over'); });
    dbox.addEventListener('drop', function (e) { dbox.classList.remove('over'); if (e.dataTransfer.files.length) { e.preventDefault(); addPics(pics(e.dataTransfer)); } });
    dlg.querySelector('.qd-x').onclick = function () { dlg.classList.add('hidden'); };
    dlg.querySelector('.qd-sample').onclick = function () { ta.value = SAMPLE; check(); };
    dlg.querySelector('.qd-check').onclick = check;
    dlg.querySelector('.qd-go').onclick = function () {
      var r = check();
      if (!r.questions.length || bad) return;
      if (ta.value.length > Q.MAX_TEXT) { note(LTT.msg('Тест слишком большой. Упростите картинки SVG или разделите тест на части'), true); return; }
      if (T.msg && T.msg.phase !== 'idle' && !confirm(LTT('Текущий тест и набранные баллы будут заменены. Продолжить?'))) return;
      cfg.send({ type: 'quiz_load', text: ta.value }); dlg.classList.add('hidden');
    };
    function openDlg() { ta.value = T.text || ''; resBox.textContent = ''; if (ta.value) check(); dlg.classList.remove('hidden'); ta.focus(); }

    // ---- панель управления
    function button(label, cls, fn, title) { var b = el('button', 'tb ' + (cls || '')); b.textContent = label; b.type = 'button'; if (title) b.title = title; b.onclick = fn; return b; }
    function drawBar() {
      bar.textContent = '';
      var m = T.msg, n = T.qs.length, phase = m ? m.phase : 'idle', cur = m ? m.idx : -1;
      bar.appendChild(button(LTT('Загрузить тест'), '', openDlg));
      if (!n) return;
      var g = el('div', 'qt-grp');
      g.appendChild(button('◀', 'sm', function () { T.sel = Math.max(0, T.sel - 1); draw(); }, LTT('Предыдущий')));
      g.appendChild(el('span', 'qt-cnt', (T.sel + 1) + ' / ' + n));
      g.appendChild(button('▶', 'sm', function () { T.sel = Math.min(n - 1, T.sel + 1); draw(); }, LTT('Следующий')));
      bar.appendChild(g);
      var lim = el('div', 'qt-lim'); lim.appendChild(document.createTextNode(LTT('Время: ')));
      [[30, LTT('30 сек')], [60, LTT('1 мин')], [90, LTT('1,5 мин')], [120, LTT('2 мин')], [0, LTT('Без лимита')]].forEach(function (p) {
        var b = button(p[1], 'sm' + (T.limit === p[0] ? ' active' : ''), function () { T.limit = p[0]; cfg.send({ type: 'quiz_limit', sec: p[0] }); drawBar(); }, p[0] ? LTT('Время на вопрос') : LTT('Без ограничения времени'));
        lim.appendChild(b);
      });
      bar.appendChild(lim);
      if (phase === 'open') {
        bar.appendChild(button(LTT('■ Закрыть и показать результат'), 'danger', function () { cfg.send({ type: 'quiz_close' }); }));
      } else {
        var lab = phase === 'closed' && T.sel === cur ? LTT('↻ Запустить заново') : LTT('▶ Запустить вопрос ') + (T.sel + 1);
        bar.appendChild(button(lab, 'ok', function () { cfg.send({ type: 'quiz_open', idx: T.sel, limitSec: T.limit }); }));
        if (phase === 'closed' && cur >= 0 && cur < n - 1 && T.sel === cur) bar.appendChild(button(LTT('Следующий ▶'), '', function () { T.sel = cur + 1; cfg.send({ type: 'quiz_open', idx: T.sel, limitSec: T.limit }); }, LTT('Сразу запустить следующий вопрос')));
      }
      bar.appendChild(el('span', 'spacer'));
      var lb = button(m && m.lb ? LTT('🏆 Скрыть лидерборд') : LTT('🏆 Лидерборд'), m && m.lb ? 'active' : '', function () { cfg.send({ type: 'quiz_lb', show: !(m && m.lb) }); }, LTT('Показать таблицу баллов всем'));
      bar.appendChild(lb);
      function chk(label, val, fn, title) { var l = el('label', 'qt-chk'); var c = el('input'); c.type = 'checkbox'; c.checked = val; c.onchange = function () { fn(c.checked); }; l.appendChild(c); l.appendChild(document.createTextNode(' ' + label)); if (title) l.title = title; return l; }
      bar.appendChild(chk(LTT('Показать ключ мне'), T.key, function (v) { T.key = v; draw(); }, LTT('Отметить правильные ответы в предпросмотре (не включайте при показе экрана)')));
      bar.appendChild(button(LTT('Сбросить баллы'), 'dsoft', function () { if (confirm(LTT('Обнулить баллы и результаты всех вопросов?'))) cfg.send({ type: 'quiz_reset' }); }));
    }

    // ---- навигатор по вопросам
    function drawNav() {
      nav.textContent = '';
      var m = T.msg;
      T.qs.forEach(function (q, i) {
        var b = el('button', 'qt-n'); b.type = 'button'; b.textContent = String(i + 1);
        var closed = m && m.board && m.closedIds && m.closedIds[q.id];
        if (i === T.sel) b.className += ' sel';
        if (m && i === m.idx) b.className += m.phase === 'open' ? ' live' : ' done';
        else if (m && m.done && m.done[q.id] !== undefined) b.className += ' done';
        b.title = q.text.replace(/!\[[^\]]*\]\([^)]*\)/g, LTT('[картинка]')).replace(/\s+/g, ' ').slice(0, 80);
        b.onclick = function () { T.sel = i; draw(); };
        nav.appendChild(b);
      });
    }

    // ---- сцена
    function questionBlock(q, opts) {
      var card = el('div', 'q-card big');
      card.appendChild(el('div', 'q-type', LTT('Вопрос ') + (T.qs.indexOf(q) + 1) + ' · ' + typeLabel(q)));
      rich(card, q.text, base(), 'q-qt');
      var res = opts.res, st = res ? res.stats : null, key = opts.key;
      if (q.type === 'match') {
        card.appendChild(matchBlock(q, base(), { correct: res ? res.correct : (key ? q.correct : null), perItem: st ? st.perItem : null, answered: st ? st.answered : 0 }));
      } else {
        var list = el('div', 'q-opts');
        q.options.forEach(function (o) {
          var right = q.type === 'single' ? q.correct === o.k : q.correct.indexOf(o.k) >= 0;
          list.appendChild(optRow(o, base(), {
            cls: (res || key) && right ? 'right' : '',
            count: st ? st.counts[o.k] : undefined, pct: st ? pct(st.counts[o.k], st.answered) : 0,
            mark: (res || key) && right ? '✓' : ''
          }));
        });
        card.appendChild(list);
      }
      return card;
    }

    function draw() {
      drawBar(); drawNav();
      var m = T.msg; stage.textContent = ''; progress = null; timerEl = null;
      if (!T.qs.length) {
        var e = el('div', 'qt-empty');
        e.appendChild(el('div', 'qt-et', LTT('Тест ещё не загружен')));
        e.appendChild(el('div', 'qt-es', LTT('Нажмите «Загрузить тест», вставьте вопросы в формате с «Правильный ответ: …» и запустите первый вопрос.')));
        var bt = button(LTT('Загрузить тест'), 'ok', openDlg); e.appendChild(bt);
        if (T.errors.length) T.errors.forEach(function (x) { e.appendChild(el('div', 'qd-err', LTT('Вопрос ') + x.n + ': ' + LTT.msg(x.msg))); });
        stage.appendChild(e); return;
      }
      if (m && m.lb) {
        stage.appendChild(lbCard(m.board, null, 15, true)); return;
      }
      var q = T.qs[T.sel], live = m && m.idx === T.sel ? m : null;
      var phase = live ? live.phase : 'idle';
      var info = el('div', 'qt-info');
      if (phase === 'open') {
        progress = el('span', 'qt-prog'); info.appendChild(progress);
        timerEl = el('span', 'q-timer'); info.appendChild(timerEl);
      } else if (phase === 'closed' && live.result) {
        var r = live.result, st = r.stats;
        info.appendChild(el('span', 'qt-pill ok', LTT('Верно ответили: ') + pct(st.full, st.answered) + '% (' + st.full + LTT(' из ') + st.answered + ')'));
        info.appendChild(el('span', 'qt-pill', LTT('Ответили: ') + st.answered + LTT(' из ') + live.students));
        if (st.answered) info.appendChild(el('span', 'qt-pill', LTT('Средний балл: ') + (st.points / st.answered).toFixed(2) + LTT(' из ') + q.max));
      } else info.appendChild(el('span', 'qt-pill', m && m.idx >= 0 && m.idx !== T.sel ? LTT('Запущен другой вопрос — ') + (m.idx + 1) : LTT('Вопрос не запущен')));
      stage.appendChild(info);
      stage.appendChild(questionBlock(q, { res: phase === 'closed' && live ? live.result : null, key: T.key && phase !== 'closed' }));
      if (phase === 'closed' && live.result && live.result.explain) {
        var ex = el('div', 'q-expl'); ex.appendChild(el('b', '', LTT('Пояснение'))); rich(ex, live.result.explain, base()); stage.appendChild(ex);
      } else if (phase === 'idle' && q.explain && T.key) { var e2 = el('div', 'q-expl'); e2.appendChild(el('b', '', LTT('Пояснение (скрыто от учеников)'))); rich(e2, q.explain, base()); stage.appendChild(e2); }
      tick();
    }

    function tick() {
      var m = T.msg;
      if (progress && m) progress.textContent = LTT('Ответили: ') + m.answered + LTT(' из ') + m.students;
      if (timerEl) {
        if (m && m.phase === 'open' && m.endsAt) { var left = (m.endsAt - (Date.now() + T.off)) / 1000; timerEl.textContent = '⏱ ' + fmtTime(left); timerEl.className = 'q-timer' + (left <= 10 ? ' low' : ''); }
        else timerEl.textContent = '';
      }
    }
    setInterval(tick, 250);

    return {
      setQuestions: function (m) { T.qs = m.questions || []; T.errors = m.errors || []; T.text = m.text || ''; if (T.sel >= T.qs.length) T.sel = 0; draw(); },
      update: function (m) {
        T.off = m.now - Date.now(); T.msg = m;
        if (m.limitSec !== undefined && !T.limitInit) { T.limit = m.limitSec; T.limitInit = true; }
        // отмечаем в навигаторе вопросы, по которым уже есть результат: пока только текущий
        T.msg.done = T.msg.done || {}; if (m.phase === 'closed' && m.q) T.msg.done[m.q.id] = true;
        if (m.idx >= 0 && m.phase !== 'idle' && T.follow !== false && T.lastIdx !== m.idx) { T.sel = m.idx; }
        T.lastIdx = m.idx;
        draw();
      },
      progress: function (p) { if (T.msg) { T.msg.answered = p.answered; T.msg.students = p.students; tick(); } },
      open: openDlg
    };
  }

  window.LTQuizUI = { student: student, teacher: teacher };
})();
