// Режим «Тест»: экран ученика и экран учителя. Логика вопросов и баллов — в quiz-core.js.
(function () {
  'use strict';
  var Q = window.LTQuiz;

  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; }
  function pct(n, d) { return d ? Math.round(100 * n / d) : 0; }
  function plural(n, a, b, c) { var m = n % 100, d = n % 10; return (m > 10 && m < 15) ? c : d === 1 ? a : (d > 1 && d < 5) ? b : c; }
  function fmtTime(sec) { sec = Math.max(0, Math.ceil(sec)); var m = Math.floor(sec / 60), s = sec % 60; return m + ':' + (s < 10 ? '0' : '') + s; }
  function typeLabel(q) {
    return (q.type === 'single' ? LTT('Один ответ') : q.type === 'match' ? LTT('Соответствие') : LTT('Несколько ответов')) + ' · ' + LTT('до 1000 баллов');
  }

  // ---------- звук: эффекты из public/sounds, играет LT.sfx ----------
  var SND = 'lt_quiz_mute', muted = false;
  try { muted = localStorage.getItem(SND) === '1'; } catch (e) { /* без хранилища */ }
  function play(name, vol, at) { if (!muted) window.LT.sfx(name, vol, at); }
  var sound = {
    count: function () { play('count', 0.5); },
    go: function () { play('go', 0.6); },
    tick: function () { play('tick', 0.5); },
    good: function () { play('good', 0.7); },
    bad: function () { play('bad', 0.4); },
    warn: function () { play('warn', 0.7); },
    podium: function () { play('step', 0.6); play('step', 0.6, 0.9); play('first', 0.7, 1.8); } // места выходят 3 → 2 → 1
  };
  function muteBtn(cls) {
    var b = el('button', cls); b.type = 'button';
    function paint() { b.innerHTML = window.LT.ic(muted ? 'mute' : 'sound'); b.title = muted ? LTT('Включить звук') : LTT('Выключить звук'); b.setAttribute('aria-label', b.title); }
    b.onclick = function () { muted = !muted; try { localStorage.setItem(SND, muted ? '1' : '0'); } catch (e) { /* без хранилища */ } paint(); if (!muted) sound.count(); };
    paint(); return b;
  }

  // ---------- отсчёт 3-2-1: S.off — разница часов с сервером ----------
  function counter(S) {
    var box = el('div', 'qg-count'), last = 0;
    box.setAttribute('role', 'timer');
    box.step = function () {
      var n = Math.max(1, Math.min(3, Math.ceil((S.msg.startsAt - (Date.now() + S.off)) / 1000)));
      if (n === last) return;
      last = n; box.textContent = ''; box.appendChild(el('span', '', String(n)));
      if (S.beep !== S.msg.run + ':' + n) { S.beep = S.msg.run + ':' + n; sound.count(); }
    };
    box.step(); return box;
  }
  // последние три секунды вопроса — тиканье
  function lastSeconds(S, left) {
    var n = Math.ceil(left), k = S.msg.run + ':t' + n;
    if (n >= 1 && n <= 3 && S.tick !== k) { S.tick = k; sound.tick(); }
  }

  // ---------- подиум ----------
  function podium(board, meId, anim) {
    var top = (board || []).filter(function (r) { return r.points > 0; }).slice(0, 3);
    var sec = el('section', 'qpod' + (anim ? ' anim' : ''));
    sec.appendChild(el('h2', 'qp-h', LTT('Тест завершён')));
    if (!top.length) { sec.appendChild(el('div', 'qp-none', LTT('Баллов ни у кого нет'))); return sec; }
    var row = el('div', 'qp-row');
    [1, 0, 2].forEach(function (i) {
      var r = top[i]; if (!r) return;
      var c = el('div', 'qp-col p' + (i + 1) + (meId && r.id === meId ? ' me' : ''));
      var n = el('div', 'qp-name', r.name); n.title = r.name; c.appendChild(n);
      c.appendChild(el('div', 'qp-pts', String(r.points)));
      c.appendChild(el('div', 'qp-step', String(i + 1)));
      row.appendChild(c);
    });
    sec.appendChild(row);
    return sec;
  }
  function secs(ms) { return (ms / 1000).toFixed(1) + LTT(' с'); }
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
        if (opt.onPick && !(opt.sel && opt.sel[it.k])) c.onclick = function () { opt.onPick(it.k, o.k); };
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
    var root = cfg.root, S = { msg: null, qid: null, sel: null, off: 0, away: false, noFs: false, wasFs: false };
    var timerEl = null, countEl = null;

    // ---- защита от списывания: полный экран, вкладка и окно; копирование текста теста закрыто
    var DE = document.documentElement, reqFs = DE.requestFullscreen || DE.webkitRequestFullscreen;
    var gate = el('div', 'qg hidden'), gateCount = null;
    gate.setAttribute('role', 'alertdialog'); gate.setAttribute('aria-label', LTT('Тест'));
    document.body.appendChild(gate);
    function fsOn() { return !!(document.fullscreenElement || document.webkitFullscreenElement); }
    function running() { var m = S.msg; return !!(m && cfg.active() && (m.phase === 'ready' || m.phase === 'open')); }
    function guarded() { return running() && S.msg.proctor; }
    // браузер разрешает полный экран только после нажатия; где его нет совсем (iPhone) — следим лишь за вкладкой
    function goFs(byClick) {
      if (fsOn() || !reqFs) return Promise.resolve();
      var p;
      try { p = Promise.resolve(reqFs.call(DE)).catch(function () { /* запрещено */ }); } catch (e) { p = Promise.resolve(); }
      // браузер может отказать или промолчать: тогда не держим ученика за закрытой дверью
      return Promise.race([p, new Promise(function (ok) { setTimeout(ok, 1500); })]).then(function () { if (byClick && !fsOn()) S.noFs = true; });
    }
    function exitFs() { if (fsOn()) try { Promise.resolve((document.exitFullscreen || document.webkitExitFullscreen).call(document)).catch(function () {}); } catch (e) { /* уже вышли */ } }
    function needGate() { return guarded() && (S.away || (reqFs && !S.noFs && !fsOn())); }
    function drawGate() {
      var on = needGate(); gate.classList.toggle('hidden', !on); gateCount = null;
      if (!on) return;
      var m = S.msg, w = S.away ? Math.max(1, m.me && m.me.warns || 0) : 0, no = Q.warnNo(w), box = el('div', 'qg-box');
      gate.textContent = ''; gate.appendChild(box);
      if (m.phase === 'ready') { gateCount = counter(S); box.appendChild(gateCount); }
      var h = S.away && w ? (!no ? LTT('Половина баллов снята') : LTT('Предупреждение ') + no + LTT(' из ') + Q.MAX_WARN) : LTT('Тест идёт в полном экране');
      box.appendChild(el('h2', S.away && w ? 'bad' : '', h));
      box.appendChild(el('p', '', S.away && w && !no ? LTT('Предупреждения начинаются заново: после трёх следующий выход снимет ещё половину.')
        : S.away && w ? LTT('Вы вышли из теста. После трёх предупреждений следующий выход снимет половину баллов.')
        : LTT('Не выходите из него, не переключайте вкладки и не сворачивайте окно. После трёх предупреждений снимается половина баллов.')));
      var b = el('button', 'qg-go', S.away ? LTT('Вернуться в тест') : LTT('Начать отвечать')); b.type = 'button';
      b.onclick = function () { goFs(true).then(function () { S.away = false; drawGate(); }); };
      box.appendChild(b);
    }
    function leave(force) {
      if (!guarded() || S.away || (!force && needGateNow())) return;
      S.away = true; cfg.send({ type: 'quiz_away' }); sound.warn(); drawGate();
    }
    function needGateNow() { return !gate.classList.contains('hidden'); } // вопрос уже закрыт окном — второй раз не считаем
    // проверяем и по событию, и по часам: событие приходит только вместе с кадром, а он бывает задержан
    function checkFs() {
      var on = fsOn(); if (on === S.wasFs) return;
      S.wasFs = on;
      if (on) S.noFs = false; else leave();
      drawGate();
    }
    ['fullscreenchange', 'webkitfullscreenchange'].forEach(function (n) { document.addEventListener(n, checkFs); });
    document.addEventListener('visibilitychange', function () { if (document.hidden) leave(); });
    window.addEventListener('blur', function () { setTimeout(function () { if (!document.hasFocus()) leave(); }, 900); });
    ['copy', 'cut', 'contextmenu', 'dragstart', 'selectstart'].forEach(function (n) { root.addEventListener(n, function (e) { e.preventDefault(); }); });
    document.addEventListener('copy', function (e) { if (cfg.active()) e.preventDefault(); });

    function base() { return cfg.mediaBase(); }

    function setSel(q, m) {
      if (S.qid !== q.id + ':' + m.run) {
        S.qid = q.id + ':' + m.run;
        S.sel = q.type === 'multi' ? [] : q.type === 'match' ? {} : null;
      }
      if (S.synced === m) return; // перерисовка без новых данных не должна отменять свежее нажатие
      S.synced = m;
      if (m.mine !== undefined) S.sel = m.mine; // сервер подтвердил (или после перезахода)
      else if (m.phase === 'open' && S.sel && (typeof S.sel === 'string' || Object.keys(S.sel).length)) sendAns(q); // нажатие не дошло (пропадала связь) — отправляем ещё раз
    }
    // больше выбирать нечего: один ответ выбран, все пары составлены или отмечены все варианты
    function answered(q) {
      if (q.type === 'single') return !!S.sel;
      return Object.keys(S.sel || {}).length >= (q.type === 'match' ? q.items : q.options).length;
    }
    function sendAns(q) {
      var a = S.sel;
      cfg.send({ type: 'quiz_answer', qid: q.id, ans: a });
    }

    function draw() {
      var m = S.msg; root.textContent = ''; timerEl = null; countEl = null;
      var wrap = el('div', 'q-wrap');
      root.appendChild(wrap);
      var head = el('div', 'q-head');
      head.appendChild(el('span', 'q-badge', LTT('Тест')));
      if (!m) { wrap.appendChild(head); wrap.appendChild(el('div', 'q-wait', LTT('Подключаемся…'))); return; }
      if (m.idx >= 0) head.appendChild(el('span', 'q-prog', LTT('Вопрос ') + (m.idx + 1) + LTT(' из ') + m.total));
      timerEl = el('span', 'q-timer'); head.appendChild(timerEl);
      if (m.me) { var me = el('span', 'q-me'); me.textContent = m.me.points + ' ' + plural(m.me.points, LTT('балл'), LTT('балла'), LTT('баллов')) + LTT(' · место ') + m.me.rank; if (m.me.half) { me.className += ' half'; me.title = LTT('Половина баллов снята за выходы из теста'); } head.appendChild(me); }
      if (m.proctor && m.me && m.me.warns && m.phase !== 'finished') head.appendChild(el('span', 'q-warns' + (m.me.half ? ' bad' : ''), LTT('Выходы: ') + Q.warnNo(m.me.warns) + LTT(' из ') + Q.MAX_WARN + (m.me.half ? ' · ' + LTT('минус половина баллов') + (m.me.half > 1 ? ' ×' + m.me.half : '') : '')));
      head.appendChild(muteBtn('q-snd'));
      wrap.appendChild(head);

      if (m.phase === 'finished') { drawFinal(wrap, m); return; }
      if (m.phase === 'ready') {
        var rd = el('div', 'q-ready'); countEl = counter(S);
        rd.appendChild(el('div', 'q-ready-t', LTT('Приготовьтесь'))); rd.appendChild(countEl);
        rd.appendChild(el('div', 'q-ready-s', LTT('Чем быстрее верный ответ, тем больше баллов: от 1000 до 500')));
        wrap.appendChild(rd); return;
      }
      var q = m.q;
      if (!q || m.phase === 'idle') {
        wrap.appendChild(el('div', 'q-wait', m.total ? LTT('Ждите — учитель скоро запустит вопрос') : LTT('Тест пока не загружен')));
        if (m.total && m.proctor) {
          var ru = el('div', 'q-rules');
          ru.appendChild(el('p', '', LTT('Тест идёт в полном экране. Не выходите из него, не переключайте вкладки и не сворачивайте окно: после трёх предупреждений снимается половина баллов.')));
          if (reqFs && !fsOn()) { var fb = el('button', 'qg-go', LTT('Открыть на весь экран')); fb.type = 'button'; fb.onclick = function () { goFs(true).then(draw); }; ru.appendChild(fb); }
          wrap.appendChild(ru);
        }
        if (m.board && m.board.length) wrap.appendChild(lbCard(m.board, cfg.myId(), 10));
        tick(); return;
      }
      setSel(q, m);
      var open = m.phase === 'open', closed = m.phase === 'closed', res = m.result;
      // ответ дан полностью: вопрос прячем, чтобы его не видели соседи, и ждём остальных
      if (open && answered(q)) {
        var wt = el('div', 'q-ready q-hold'); wt.setAttribute('role', 'status');
        wt.appendChild(el('div', 'q-hold-t', LTT('Ждём остальных'))); wt.appendChild(el('div', 'q-ready-s', LTT('Ваш ответ принят')));
        wrap.appendChild(wt); tick(); return;
      }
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
            onClick: open && !S.sel ? function () { S.sel = o.k; sendAns(q); draw(); } : null, // первое нажатие окончательное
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
            onClick: open && !picked ? function () {
              S.sel = (S.sel || []).concat(o.k); sendAns(q); draw();
            } : null,
            count: closed && st ? st.counts[o.k] : undefined, pct: closed && st ? pct(st.counts[o.k], st.answered) : 0,
            mark: closed && res && res.correct.indexOf(o.k) >= 0 ? '✓' : (closed && picked ? '✗' : '')
          }));
        });
        card.appendChild(l2);
        if (open) card.appendChild(el('div', 'q-hint', LTT('Можно выбрать несколько вариантов. Отменить выбранный нельзя.')));
      } else {
        card.appendChild(matchBlock(q, base(), {
          hideText: hideText, sel: S.sel || {},
          onPick: open ? function (k, v) { var a = Object.assign({}, S.sel || {}); a[k] = v; S.sel = a; sendAns(q); draw(); } : null,
          correct: closed && res ? res.correct : null,
          perItem: closed && res ? res.stats.perItem : null, answered: closed && res ? res.stats.answered : 0
        }));
      }
      wrap.appendChild(card);

      var status = el('div', 'q-status');
      if (open) {
        var has = S.sel && (Array.isArray(S.sel) ? S.sel.length : (typeof S.sel === 'object' ? Object.keys(S.sel).length : true));
        status.className += has ? ' ok' : '';
        status.textContent = !has ? LTT('Выберите ответ. Изменить его будет нельзя.')
          : q.type === 'multi' ? LTT('✓ Ответ принят. Можно добавить ещё вариант.')
          : LTT('✓ Принято. Выберите ответ для остальных пунктов.');
        if (has) card.classList.add('q-locked');
      } else if (closed) {
        var sc = m.score;
        if (sc && sc.answered) {
          status.className += sc.full ? ' ok' : (sc.points ? ' part' : ' bad');
          status.textContent = (sc.full ? LTT('✓ Верно! ') : sc.points ? LTT('Частично верно. ') : LTT('✗ Неверно. ')) + LTT('Баллы за вопрос: ') + sc.points + LTT(' из ') + sc.max;
        } else { status.className += ' bad'; status.textContent = LTT('Вы не ответили. Баллы за вопрос: 0 из ') + Q.MAX_POINTS; }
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

    // ---- итог ученика: подиум, свой результат и разбор заданных вопросов
    function drawFinal(wrap, m) {
      var first = S.final !== m.run; S.final = m.run;
      wrap.appendChild(podium(m.board, cfg.myId(), first));
      if (first) { sound.podium(); if (m.me && m.me.rank <= 3 && m.me.points && cfg.onFull) setTimeout(cfg.onFull, 2300); }
      var list = m.review || [], ok = list.filter(function (x) { return x.full; }).length;
      wrap.appendChild(el('h2', 'qv-h', LTT('Ваши ответы')));
      var sum = el('p', 'qv-sum', LTT('Верно: ') + ok + LTT(' из ') + list.length + (m.me ? '. ' + LTT('Баллы: ') + m.me.points + '. ' + LTT('Место: ') + m.me.rank : ''));
      wrap.appendChild(sum);
      if (m.me && m.me.half) wrap.appendChild(el('p', 'qv-sum bad', LTT('Половина баллов снята за выходы из теста')));
      list.forEach(function (x, i) {
        var q = x.q, c = el('section', 'q-card qv-card'), noAns = x.mine === null;
        var st = el('div', 'qv-st ' + (x.full ? 'ok' : x.points ? 'part' : 'bad'), (i + 1) + '. ' + (noAns ? LTT('Нет ответа') : x.full ? LTT('Верно') : x.points ? LTT('Частично верно') : LTT('Неверно')) + ' · ' + x.points + ' ' + plural(x.points, LTT('балл'), LTT('балла'), LTT('баллов')));
        c.appendChild(st);
        rich(c, q.text, base(), 'q-qt');
        if (q.type === 'match') c.appendChild(matchBlock(q, base(), { sel: x.mine || {}, correct: x.correct }));
        else {
          var l = el('div', 'q-opts');
          q.options.forEach(function (o) {
            var right = [].concat(x.correct).indexOf(o.k) >= 0, mine = !noAns && [].concat(x.mine).indexOf(o.k) >= 0;
            l.appendChild(optRow(o, base(), { cls: (mine ? 'sel ' : '') + (right ? 'right' : mine ? 'wrong' : ''), mark: right ? '✓' : mine ? '✗' : '' }));
          });
          c.appendChild(l);
        }
        if (x.explain) { var ex = el('div', 'q-expl'); ex.appendChild(el('b', '', LTT('Пояснение'))); rich(ex, x.explain, base()); c.appendChild(ex); }
        wrap.appendChild(c);
      });
    }

    function tick() {
      var m = S.msg;
      checkFs();
      if (countEl) countEl.step();
      if (gateCount) gateCount.step();
      if (!timerEl) return;
      if (m && m.phase === 'open' && m.endsAt) {
        var left = (m.endsAt - (Date.now() + S.off)) / 1000;
        timerEl.innerHTML = window.LT.ic('clock') + fmtTime(left);
        timerEl.className = 'q-timer' + (left <= 10 ? ' low' : ''); lastSeconds(S, left);
      } else timerEl.textContent = '';
    }
    setInterval(tick, 100);

    return {
      update: function (m) {
        var was = S.msg ? S.msg.phase : null, key = m.run + ':' + m.idx;
        S.off = m.now - Date.now(); S.msg = m;
        if (m.phase === 'ready' && was !== 'ready') { S.away = false; if (m.proctor && cfg.active()) goFs(false); }
        if (m.phase === 'open' && was === 'ready') sound.go();
        if (m.phase !== 'ready' && m.phase !== 'open') S.away = false;
        if (m.phase === 'finished') exitFs();
        draw(); drawGate();
        // отсчёт закончился, а ученик всё ещё на другой вкладке — это выход; просто неактивное окно в полном экране — нет
        if (m.phase === 'open' && was === 'ready' && document.hidden) leave(true);
        // верный ответ празднуем один раз и только если вопрос закрыли при ученике, а не до его входа
        if (m.phase === 'open') S.seen = key;
        else if (m.phase === 'closed' && S.seen === key) {
          S.seen = null;
          if (m.score && m.score.full) { sound.good(); if (cfg.onFull) cfg.onFull(); } else sound.bad();
        }
      },
      // режим страницы сменился: окно защиты и полный экран нужны только в тесте
      sync: function () { if (!cfg.active()) { S.away = false; if (S.msg && S.msg.total) exitFs(); } else if (running() || (S.msg && S.msg.total && S.msg.proctor && S.msg.phase !== 'finished')) goFs(false); draw(); drawGate(); },
      redraw: draw
    };
  }

  // ======================================================== учитель
  function teacher(cfg) {
    var root = cfg.root;
    var T = { qs: [], errors: [], text: '', msg: null, sel: 0, key: false, off: 0, limit: 0, report: false };
    var bar = el('div', 'qt-bar'), nav = el('div', 'qt-nav'), stage = el('div', 'qt-stage');
    root.appendChild(bar); root.appendChild(nav); root.appendChild(stage);
    var progress = null, timerEl = null, countEl = null, repEl = null, barSig = '';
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
    function button(label, cls, fn, title) { var b = el('button', 'tb ' + (cls || '')); var ic = /^[■↻▶◀]|▶$/.exec(label), t = label.replace(/^[■↻▶◀]\s*|\s*▶$/g, '');
      if (ic) { window.LT.btn(b, { '■': 'stop', '↻': 'reset', '◀': 'left', '▶': t && ic.index === 0 ? 'play' : 'right' }[ic[0]], t); if (!t) b.setAttribute('aria-label', title); } else b.textContent = label;
      b.type = 'button'; if (title) b.title = title; b.onclick = fn; return b; }
    // верхняя строка — ход теста, нижняя — настройки
    function drawBar() {
      var m = T.msg, n = T.qs.length, phase = m ? m.phase : 'idle', cur = m ? m.idx : -1;
      var given = m && m.qstats ? Object.keys(m.qstats).length : 0;
      // панель перерисовываем, только когда в ней что-то изменилось: иначе теряется набранное время
      var sig = [n, phase, cur, T.sel, T.limit, T.report, T.key, m && m.proctor, given > 0].join();
      if (sig === barSig) return;
      barSig = sig; bar.textContent = '';
      if (!n) return; // большая кнопка загрузки стоит посреди экрана
      var row = el('div', 'qt-row'), set = el('div', 'qt-row qt-set');
      bar.appendChild(row); bar.appendChild(set);
      set.appendChild(button(LTT('Загрузить тест'), 'sm', openDlg));
      if (phase === 'finished') {
        row.appendChild(button(LTT('Начать тест заново'), '', function () { if (confirm(LTT('Обнулить баллы и результаты всех вопросов?'))) { T.sel = 0; cfg.send({ type: 'quiz_reset' }); } }));
        set.appendChild(muteBtn('tb sm')); return;
      }
      var g = el('div', 'qt-grp');
      g.appendChild(button('◀', 'sm', function () { T.sel = Math.max(0, T.sel - 1); draw(); }, LTT('Предыдущий')));
      g.appendChild(el('span', 'qt-cnt', (T.sel + 1) + ' / ' + n));
      g.appendChild(button('▶', 'sm', function () { T.sel = Math.min(n - 1, T.sel + 1); draw(); }, LTT('Следующий')));
      row.appendChild(g);
      var lim = el('div', 'qt-lim'); lim.appendChild(document.createTextNode(LTT('Время: ')));
      [[15, LTT('15 сек')], [30, LTT('30 сек')], [60, LTT('1 мин')], [90, LTT('1,5 мин')], [120, LTT('2 мин')], [0, LTT('Без лимита')]].forEach(function (p) {
        var b = button(p[1], 'sm' + (T.limit === p[0] ? ' active' : ''), function () { T.limit = p[0]; cfg.send({ type: 'quiz_limit', sec: p[0] }); drawBar(); }, p[0] ? LTT('Время на вопрос') : LTT('Без ограничения времени. Баллы снижаются от 1000 до 500 за первую минуту'));
        lim.appendChild(b);
      });
      var own = el('input', 'qt-own'), isOwn = [0, 15, 30, 60, 90, 120].indexOf(T.limit) < 0;
      own.type = 'number'; own.min = 5; own.max = 3600; own.placeholder = LTT('своё, сек'); own.title = LTT('Своё время в секундах, от 5 до 3600'); own.setAttribute('aria-label', own.title);
      if (isOwn) { own.value = T.limit; own.className += ' active'; }
      own.onchange = function () { var v = Math.round(Number(own.value)); if (!v) return; T.limit = Math.max(5, Math.min(3600, v)); cfg.send({ type: 'quiz_limit', sec: T.limit }); barSig = ''; setTimeout(drawBar, 150); };
      own.onkeydown = function (e) { if (e.key === 'Enter') own.blur(); };
      lim.appendChild(own);
      set.appendChild(lim);
      if (phase === 'ready') {
        row.appendChild(button(LTT('Отменить запуск'), '', function () { cfg.send({ type: 'quiz_close' }); }));
      } else if (phase === 'open') {
        row.appendChild(button(LTT('■ Закрыть и показать результат'), 'primary', function () { cfg.send({ type: 'quiz_close' }); }));
      } else {
        var lab = phase === 'closed' && T.sel === cur ? LTT('↻ Запустить заново') : LTT('▶ Запустить вопрос ') + (T.sel + 1);
        row.appendChild(button(lab, phase === 'closed' && T.sel === cur && cur < n - 1 ? '' : 'primary', function () { cfg.send({ type: 'quiz_open', idx: T.sel, limitSec: T.limit }); }));
        if (phase === 'closed' && cur >= 0 && cur < n - 1 && T.sel === cur) row.appendChild(button(LTT('Следующий ▶'), 'primary', function () { T.sel = cur + 1; cfg.send({ type: 'quiz_open', idx: T.sel, limitSec: T.limit }); }, LTT('Сразу запустить следующий вопрос')));
      }
      row.appendChild(el('span', 'spacer'));
      row.appendChild(button(T.report ? LTT('Скрыть отчёт') : LTT('Отчёт'), T.report ? 'active' : '', function () { T.report = !T.report; draw(); }, LTT('Баллы учеников и статистика по каждому вопросу')));
      if (given || phase === 'open') row.appendChild(button(LTT('Завершить тест'), 'dsoft', function () { if (confirm(LTT('Завершить тест? Ученики увидят подиум и разбор своих ответов. Запускать вопросы дальше будет нельзя.'))) { T.report = false; cfg.send({ type: 'quiz_finish' }); } }));
      function chk(label, val, fn, title) { var l = el('label', 'qt-chk'); var c = el('input'); c.type = 'checkbox'; c.checked = val; c.onchange = function () { fn(c.checked); }; l.appendChild(c); l.appendChild(document.createTextNode(' ' + label)); if (title) l.title = title; return l; }
      set.appendChild(chk(LTT('Показать ключ мне'), T.key, function (v) { T.key = v; draw(); }, LTT('Отметить правильные ответы в предпросмотре (не включайте при показе экрана)')));
      set.appendChild(chk(LTT('Следить за вкладками'), !m || m.proctor, function (v) { cfg.send({ type: 'quiz_proctor', on: v }); }, LTT('Полный экран у учеников, предупреждения за выход из теста, больше трёх — минус половина баллов')));
      set.appendChild(muteBtn('tb sm'));
      set.appendChild(button(LTT('Сбросить баллы'), 'sm dsoft', function () { if (confirm(LTT('Обнулить баллы и результаты всех вопросов?'))) cfg.send({ type: 'quiz_reset' }); }));
    }

    // ---- навигатор по вопросам
    function drawNav() {
      nav.textContent = '';
      var m = T.msg;
      T.qs.forEach(function (q, i) {
        var b = el('button', 'qt-n'); b.type = 'button'; b.textContent = String(i + 1);
        if (i === T.sel) b.className += ' sel';
        if (m && i === m.idx) b.className += m.phase === 'open' ? ' live' : ' done';
        else if (m && m.qstats && m.qstats[q.id]) b.className += ' done';
        b.title = plain(q);
        b.onclick = function () { T.sel = i; draw(); };
        nav.appendChild(b);
      });
    }

    // ---- отчёт: кто не ответил, баллы учеников, статистика вопросов
    function studentsTable(m) {
      var box = el('section', 'qr-box'), live = m.phase === 'open' || m.phase === 'closed', ids = m.ids || [];
      if (live) {
        var none = m.board.filter(function (r) { return m.phase === 'closed' && m.cur ? m.cur[r.id] && !m.cur[r.id].answered : ids.indexOf(r.id) < 0; });
        var nb = el('div', 'qr-none' + (none.length ? '' : ' ok'));
        nb.appendChild(el('b', '', none.length ? (m.phase === 'open' ? LTT('Ещё не ответили: ') : LTT('Не ответили: ')) + none.length : LTT('Ответили все')));
        none.forEach(function (r) { nb.appendChild(el('span', '', r.name)); });
        if (m.board.length) box.appendChild(nb);
      }
      if (!m.board.length) { box.appendChild(el('div', 'q-lb-empty', LTT('Пока нет участников'))); return box; }
      var sc = el('div', 'qr-scroll'), t = el('table', 'qr'), hr = el('tr'), th = el('thead'), tb = el('tbody');
      var cols = ['#', LTT('Ученик')].concat(live ? [LTT('Этот вопрос'), LTT('Время')] : [], [LTT('Верно'), LTT('Всего баллов'), LTT('Выходы'), '']);
      cols.forEach(function (h, i) { var x = el('th', i > 1 ? 'num' : '', h); x.scope = 'col'; hr.appendChild(x); });
      th.appendChild(hr); t.appendChild(th); t.appendChild(tb); sc.appendChild(t); box.appendChild(sc);
      m.board.forEach(function (r) {
        var tr = el('tr'), c = m.cur && m.cur[r.id];
        tr.appendChild(el('td', '', String(r.rank)));
        var nm = el('td', 'qr-name' + (r.online ? '' : ' off'), r.name); nm.title = r.name + (r.online ? '' : ' — ' + LTT('не в сети')); tr.appendChild(nm);
        if (live) {
          var has = m.phase === 'open' ? ids.indexOf(r.id) >= 0 : !!(c && c.answered);
          tr.appendChild(el('td', 'num ' + (m.phase === 'open' ? (has ? 'ok' : 'mut') : !has ? 'mut' : c.full ? 'ok' : c.points ? 'part' : 'bad'), m.phase === 'open' ? (has ? LTT('ответил') : LTT('думает')) : has ? '+' + c.points : LTT('нет ответа')));
          tr.appendChild(el('td', 'num mut', c && c.answered ? secs(c.ms) : ''));
        }
        tr.appendChild(el('td', 'num', r.correct + '/' + r.answered));
        var p = el('td', 'num pts' + (r.half ? ' bad' : ''), String(r.points)); if (r.half) p.title = LTT('Половина баллов снята за выходы из теста'); tr.appendChild(p);
        var w = el('td', 'num');
        if (r.warns) { var wb = el('button', 'qr-w' + (r.half ? ' bad' : ''), String(r.warns)); wb.type = 'button'; wb.title = LTT('Простить выходы и вернуть баллы'); wb.onclick = function () { if (confirm(LTT('Обнулить выходы из теста у «') + r.name + '»?')) cfg.send({ type: 'quiz_forgive', id: r.id }); }; w.appendChild(wb); } else w.textContent = '0';
        tr.appendChild(w);
        var k = el('td', 'num'), kb = el('button', 'qr-x'); kb.type = 'button'; kb.innerHTML = window.LT.ic('x'); kb.title = LTT('Удалить ученика'); kb.setAttribute('aria-label', kb.title + ': ' + r.name);
        kb.onclick = function () { if (confirm(LTT('Удалить «') + r.name + LTT('» из комнаты?'))) cfg.send({ type: 'kick', id: r.id }); };
        k.appendChild(kb); tr.appendChild(k); tb.appendChild(tr);
      });
      return box;
    }
    function questionsTable(m) {
      var box = el('section', 'qr-box'), qs = m.qstats || {};
      box.appendChild(el('h3', 'qr-h', LTT('Вопросы')));
      var given = T.qs.filter(function (q) { return qs[q.id]; });
      if (!given.length) { box.appendChild(el('div', 'q-lb-empty', LTT('Вопросы ещё не запускались'))); return box; }
      var sc = el('div', 'qr-scroll'), t = el('table', 'qr'), hr = el('tr'), th = el('thead'), tb = el('tbody');
      ['№', LTT('Вопрос'), LTT('Верно'), LTT('Ответили'), LTT('Среднее время'), LTT('Средний балл')].forEach(function (h, i) { var x = el('th', i > 1 ? 'num' : '', h); x.scope = 'col'; hr.appendChild(x); });
      th.appendChild(hr); t.appendChild(th); t.appendChild(tb); sc.appendChild(t); box.appendChild(sc);
      given.forEach(function (q) {
        var x = qs[q.id], tr = el('tr'), v = pct(x.full, x.answered);
        tr.appendChild(el('td', '', String(T.qs.indexOf(q) + 1)));
        var nm = el('td', 'qr-name', plain(q)); nm.title = plain(q); tr.appendChild(nm);
        var c = el('td', 'num ' + (v >= 70 ? 'ok' : v >= 40 ? 'part' : 'bad'), v + '%'); c.title = x.full + LTT(' из ') + x.answered; tr.appendChild(c);
        tr.appendChild(el('td', 'num', x.answered + '/' + x.total));
        tr.appendChild(el('td', 'num mut', x.answered ? secs(x.ms / x.answered) : ''));
        tr.appendChild(el('td', 'num', String(x.total ? Math.round(x.points / x.total) : 0)));
        tb.appendChild(tr);
      });
      return box;
    }
    function plain(q) { return q.text.replace(/!\[[^\]]*\]\([^)]*\)/g, LTT('[картинка]')).replace(/\s+/g, ' ').slice(0, 120); }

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
      var m = T.msg; stage.textContent = ''; progress = null; timerEl = null; countEl = null; repEl = null;
      if (!T.qs.length) {
        var e = el('div', 'qt-empty');
        e.appendChild(el('div', 'qt-et', LTT('Тест ещё не загружен')));
        e.appendChild(el('div', 'qt-es', LTT('Нажмите «Загрузить тест», вставьте вопросы в формате с «Правильный ответ: …» и запустите первый вопрос.')));
        var bt = button(LTT('Загрузить тест'), 'ok', openDlg); e.appendChild(bt);
        if (T.errors.length) T.errors.forEach(function (x) { e.appendChild(el('div', 'qd-err', LTT('Вопрос ') + x.n + ': ' + LTT.msg(x.msg))); });
        stage.appendChild(e); return;
      }
      if (m && m.phase === 'finished') {
        var first = T.final !== m.run; T.final = m.run;
        stage.appendChild(podium(m.board, null, first)); if (first) sound.podium();
        stage.appendChild(studentsTable(m)); stage.appendChild(questionsTable(m)); return;
      }
      if (m && m.phase === 'ready') {
        var rd = el('div', 'q-ready big'); countEl = counter(T);
        rd.appendChild(el('div', 'q-ready-t', LTT('Вопрос ') + (m.idx + 1))); rd.appendChild(countEl); stage.appendChild(rd); return;
      }
      if (m && T.report) { repEl = studentsTable(m); stage.appendChild(repEl); stage.appendChild(questionsTable(m)); return; }
      var q = T.qs[T.sel], live = m && m.idx === T.sel ? m : null;
      var phase = live ? live.phase : 'idle';
      var info = el('div', 'qt-info');
      if (phase === 'open') {
        progress = el('span', 'qt-prog'); info.appendChild(progress);
        timerEl = el('span', 'q-timer'); info.appendChild(timerEl);
      } else if (phase === 'closed' && live.result) {
        var r = live.result, st = r.stats;
        info.appendChild(el('span', 'qt-pill ok', LTT('Верно ответили: ') + pct(st.full, st.answered) + '% (' + st.full + LTT(' из ') + st.answered + ')'));
        info.appendChild(el('span', 'qt-pill', LTT('Ответили: ') + st.answered + LTT(' из ') + live.result.students));
        if (st.answered) info.appendChild(el('span', 'qt-pill', LTT('Средний балл: ') + (live.result.students ? Math.round(st.points / live.result.students) : 0) + LTT(' из ') + Q.MAX_POINTS));
      } else if (m && m.qstats && m.qstats[q.id]) {
        var old = m.qstats[q.id];
        info.appendChild(el('span', 'qt-pill ok', LTT('Верно ответили: ') + pct(old.full, old.answered) + '% (' + old.full + LTT(' из ') + old.answered + ')'));
        info.appendChild(el('span', 'qt-pill', LTT('Ответили: ') + old.answered + LTT(' из ') + old.total));
      } else info.appendChild(el('span', 'qt-pill', m && m.idx >= 0 && m.idx !== T.sel ? LTT('Запущен другой вопрос — ') + (m.idx + 1) : LTT('Вопрос не запущен')));
      stage.appendChild(info);
      stage.appendChild(questionBlock(q, { res: phase === 'closed' && live ? live.result : null, key: T.key && phase !== 'closed' }));
      if (phase === 'closed' && live.result && live.result.explain) {
        var ex = el('div', 'q-expl'); ex.appendChild(el('b', '', LTT('Пояснение'))); rich(ex, live.result.explain, base()); stage.appendChild(ex);
      } else if (phase === 'idle' && q.explain && T.key) { var e2 = el('div', 'q-expl'); e2.appendChild(el('b', '', LTT('Пояснение (скрыто от учеников)'))); rich(e2, q.explain, base()); stage.appendChild(e2); }
      if (live && (phase === 'open' || phase === 'closed')) { repEl = studentsTable(m); stage.appendChild(repEl); }
      tick();
    }

    function tick() {
      var m = T.msg;
      if (countEl) countEl.step();
      if (progress && m) progress.textContent = LTT('Ответили: ') + m.answered + LTT(' из ') + m.students;
      if (timerEl) {
        if (m && m.phase === 'open' && m.endsAt) { var left = (m.endsAt - (Date.now() + T.off)) / 1000; timerEl.textContent = '⏱ ' + fmtTime(left); timerEl.className = 'q-timer' + (left <= 10 ? ' low' : ''); lastSeconds(T, left); }
        else timerEl.textContent = '';
      }
    }
    setInterval(tick, 100);

    return {
      setQuestions: function (m) { T.qs = m.questions || []; T.errors = m.errors || []; T.text = m.text || ''; if (T.sel >= T.qs.length) T.sel = 0; draw(); },
      update: function (m) {
        if (m.phase === 'open' && T.msg && T.msg.phase === 'ready') sound.go();
        T.off = m.now - Date.now(); T.msg = m;
        if (m.limitSec !== undefined && !T.limitInit) { T.limit = m.limitSec; T.limitInit = true; }
        if (m.idx >= 0 && m.phase !== 'idle' && T.follow !== false && T.lastIdx !== m.idx) { T.sel = m.idx; }
        T.lastIdx = m.idx;
        draw();
      },
      progress: function (p) { if (T.msg) { T.msg.answered = p.answered; T.msg.students = p.students; T.msg.ids = p.ids || []; tick(); if (repEl) { var x = studentsTable(T.msg); repEl.replaceWith(x); repEl = x; } } },
      open: openDlg
    };
  }

  window.LTQuizUI = { student: student, teacher: teacher };
})();
