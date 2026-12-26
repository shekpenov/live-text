// Тест: разбор текста, подсчёт баллов, статистика и показ вопроса (код, таблицы, картинки).
// Один файл для сервера (require) и браузера (window.LTQuiz).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.LTQuiz = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var LET = ['A', 'B', 'C', 'D', 'E', 'F'];
  // русские буквы, похожие на латинские, в вариантах и ответах: А В С Е
  var CYR = { 'А': 'A', 'В': 'B', 'С': 'C', 'Е': 'E', 'а': 'A', 'в': 'B', 'с': 'C', 'е': 'E' };
  function lat(ch) { return CYR[ch] || ch.toUpperCase(); }

  var RE_ANSWER = /^\s*(?:(?:правильн\S*|дұрыс)\s+)?(?:ответ|жауа[пб])\S*\s*[:：]\s*(.*)$/i;
  var RE_EXPL = /^\s*(?:пояснени\S*|объяснени\S*|комментари\S*|разбор|түсін(?:ікте|дір)ме\S*)\s*[:：]\s*(.*)$/i;
  var RE_OPT = /^\s*([A-FАВСЕ])\s*[).]\s*(.*)$/;
  var RE_ITEM = /^\s*(\d)\s*[).]\s*(.*)$/;
  var RE_NUM = /^\s*(\d{1,3})\s*[.)]\s*(.*)$/;

  // ---------------------------------------------------------------- картинки SVG прямо в тексте теста
  // Блок <svg …>…</svg> заменяется короткой ссылкой ![](svg:0), дальше он ведёт себя как обычная картинка:
  // может стоять в вопросе, варианте, пункте, таблице и пояснении. Внутри ```кода``` (кроме ```svg) остаётся текстом.
  // Упоминание тега без размеров (<svg>) картинкой не считается — это может быть вопрос по HTML.
  var SVG_OPEN = /<svg\s(?=[^<>]*(?:viewBox|width|xmlns))[^<>]*>/i;

  function attr(tag, name) { var m = new RegExp('\\s' + name + '\\s*=\\s*["\']([^"\']*)["\']', 'i').exec(tag); return m ? m[1] : null; }
  // Картинка рисуется через <img>: нужны xmlns и размеры, иначе браузер её не покажет или покажет крошечной
  function fixSvg(svg) {
    var tag = /^<svg\b[^>]*>/i.exec(svg)[0], body = svg.slice(tag.length), add = '';
    var num = function (v) { return /^\s*[\d.]+\s*(px)?\s*$/.test(v || '') ? parseFloat(v) : 0; };
    var w = num(attr(tag, 'width')), h = num(attr(tag, 'height'));
    var vb = (attr(tag, 'viewBox') || '').trim().split(/[\s,]+/).map(Number);
    if (vb.length === 4 && vb[2] > 0 && vb[3] > 0) {
      if (w && !h) h = w * vb[3] / vb[2];
      else if (h && !w) w = h * vb[2] / vb[3];
      else if (!w) { var k = Math.max(1, 320 / Math.max(vb[2], vb[3])); w = vb[2] * k; h = vb[3] * k; }
    } else {
      if (w && h) add += ' viewBox="0 0 ' + w + ' ' + h + '"';
      w = w || 300; h = h || 150;
    }
    w = Math.max(1, Math.round(w)); h = Math.max(1, Math.round(h));
    tag = tag.replace(/\s(?:width|height)\s*=\s*(?:"[^"]*"|'[^']*')/gi, '');
    if (!/\sxmlns\s*=/.test(tag)) add += ' xmlns="http://www.w3.org/2000/svg"';
    if (/xlink:/.test(svg) && !/xmlns:xlink/.test(svg)) add += ' xmlns:xlink="http://www.w3.org/1999/xlink"';
    tag = tag.replace(/^<svg/i, '<svg' + add + ' width="' + w + '" height="' + h + '"');
    return { svg: tag + body.replace(/&nbsp;/g, '&#160;'), w: w, h: h };
  }
  function takeSvg(text) {
    var images = [], broken = [], open = 0;
    var lines = String(text || '').replace(/\r/g, '').split('\n'), res = [], chunk = [], fence = null;
    // part — текст не дальше строки с ответом, поэтому незакрытый <svg> не «съест» следующие вопросы
    function pull(t) {
      var o = '', m;
      while ((m = SVG_OPEN.exec(t))) {
        var re = /<svg\b[^<>]*>|<\/svg\s*>/gi, depth = 0, end = -1, x;
        o += t.slice(0, m.index); t = t.slice(m.index);
        while ((x = re.exec(t))) {
          if (x[0][1] === '/') { if (--depth === 0) { end = re.lastIndex; break; } } else if (!/\/>$/.test(x[0])) depth++;
        }
        if (end < 0) { broken.push(open + 1); break; }
        o += '![](svg:' + images.length + ')'; images.push(fixSvg(t.slice(0, end))); t = t.slice(end);
      }
      return o + t;
    }
    function flush() { if (chunk.length) { res.push(pull(chunk.join('\n'))); chunk = []; } }
    lines.forEach(function (ln) {
      var f = /^\s*```\s*(\w*)/.exec(ln);
      if (f && fence === null) { fence = f[1].toLowerCase(); if (fence !== 'svg') { flush(); res.push(ln); } return; }
      if (f) { if (fence !== 'svg') res.push(ln); fence = null; return; }
      if (fence !== null && fence !== 'svg') { res.push(ln); return; }
      if (RE_ANSWER.test(ln)) { flush(); res.push(ln); open++; } else chunk.push(ln);
    });
    flush();
    return { text: res.join('\n'), images: images, broken: broken };
  }
  // f(номер) → адрес картинки; меняет ссылки svg:N во всех частях вопроса
  function mapImages(q, f) {
    var fix = function (s) { return String(s || '').replace(/!\[\]\(svg:(\d+)\)/g, function (a, n) { var u = f(+n); return u ? '![](' + u + ')' : a; }); };
    q.text = fix(q.text); q.explain = fix(q.explain);
    q.options.concat(q.items).forEach(function (o) { o.text = fix(o.text); });
  }
  var RE_IMG_LINE = /^\s*(?:!\[[^\]]*\]\([^)]+\)\s*)+$/;

  // ---------------------------------------------------------------- разбор
  function splitRecords(text) {
    var lines = String(text || '').replace(/\r/g, '').split('\n');
    var recs = [], cur = [], fence = false, i, ln, m;
    for (i = 0; i < lines.length; i++) {
      ln = lines[i];
      if (/^\s*```/.test(ln)) fence = !fence;
      if (!fence && RE_ANSWER.test(ln)) {
        m = RE_ANSWER.exec(ln);
        var rec = { lines: cur, answer: m[1], explain: '', start: i };
        // пояснение — строки после ответа до пустой строки
        var j = i + 1;
        while (j < lines.length && lines[j].trim() === '') j++;
        if (j < lines.length && RE_EXPL.test(lines[j])) {
          var parts = [RE_EXPL.exec(lines[j])[1]];
          j++;
          while (j < lines.length && lines[j].trim() !== '' && !RE_ANSWER.test(lines[j])) { parts.push(lines[j]); j++; }
          rec.explain = parts.join('\n').trim();
          i = j - 1;
        }
        recs.push(rec); cur = [];
      } else cur.push(ln);
    }
    var tail = cur.join('\n').trim();
    return { recs: recs, tail: tail };
  }

  function parseAnswer(ans, items, optKeys) {
    var s = String(ans || '').replace(/[,;]/g, ' ').trim();
    var norm = '';
    for (var i = 0; i < s.length; i++) norm += lat(s[i]);
    if (items.length) {
      var map = {}, re = /(\d)\s*[-–—=:.]?\s*([A-F])/g, m, n = 0;
      while ((m = re.exec(norm))) { map[m[1]] = m[2]; n++; }
      if (n < items.length) {
        var lets = norm.match(/[A-F]/g) || [];
        if (lets.length === items.length && !/\d/.test(norm)) { map = {}; items.forEach(function (it, k) { map[it.k] = lets[k]; }); n = items.length; }
      }
      for (var k = 0; k < items.length; k++) {
        if (!map[items[k].k]) return { error: 'для соответствия «' + items[k].k + '» не указан ответ' };
        if (optKeys.indexOf(map[items[k].k]) < 0) return { error: 'ответ ' + map[items[k].k] + ' для «' + items[k].k + '» — такого варианта нет' };
      }
      return { type: 'match', correct: map };
    }
    var letters = [];
    (norm.match(/[A-F]/g) || []).forEach(function (l) { if (letters.indexOf(l) < 0) letters.push(l); });
    if (!letters.length) return { error: 'не найдены буквы ответа' };
    for (var q = 0; q < letters.length; q++) if (optKeys.indexOf(letters[q]) < 0) return { error: 'ответ ' + letters[q] + ' — такого варианта нет' };
    letters.sort();
    if (letters.length === 1) return { type: 'single', correct: letters[0] };
    return { type: 'multi', correct: letters };
  }

  function parseRecord(rec, idx) {
    var lines = rec.lines.slice();
    while (lines.length && lines[0].trim() === '') lines.shift();
    while (lines.length && lines[lines.length - 1].trim() === '') lines.pop();
    var n = idx + 1, m;
    // картинка стоит перед номером вопроса — переносим её под первую строку
    var pre = 0;
    while (pre < lines.length && (RE_IMG_LINE.test(lines[pre]) || lines[pre].trim() === '')) pre++;
    if (pre && pre < lines.length && RE_NUM.test(lines[pre])) lines = [lines[pre]].concat(lines.slice(0, pre), lines.slice(pre + 1));
    if (lines.length && (m = RE_NUM.exec(lines[0]))) { n = parseInt(m[1], 10); lines[0] = m[2]; }
    var text = [], opts = [], items = [], fence = false, mode = 'text', last = null;
    for (var i = 0; i < lines.length; i++) {
      var ln = lines[i];
      if (/^\s*```/.test(ln)) fence = !fence;
      if (!fence && !/^\s*```/.test(ln)) {
        var o = RE_OPT.exec(ln);
        var expect = LET[opts.length];
        if (o && lat(o[1]) === expect && (text.join('').trim() || opts.length)) {
          opts.push({ k: expect, text: o[2] }); mode = 'opt'; last = opts[opts.length - 1]; continue;
        }
        var it = RE_ITEM.exec(ln);
        if (it && mode !== 'opt' && text.join('').trim() && parseInt(it[1], 10) === items.length + 1) {
          items.push({ k: it[1], text: it[2] }); mode = 'item'; last = items[items.length - 1]; continue;
        }
        if (ln.trim() === '') { if (mode === 'text') text.push(ln); else if (mode === 'item') mode = 'itemgap'; continue; }
        if (mode === 'opt' || mode === 'item') { last.text += '\n' + ln.trim(); continue; }
        if (mode === 'itemgap') { mode = 'text'; text.push(ln); continue; }
      }
      text.push(ln);
    }
    var optKeys = opts.map(function (x) { return x.k; });
    var q = { n: n, text: text.join('\n').trim(), options: opts, items: [], explain: rec.explain || '' };
    if (opts.length < 2) return { error: 'вариантов ответа меньше двух (нужны строки вида «A) …»)', n: n };
    if (!q.text) return { error: 'нет текста вопроса', n: n };
    var pa = parseAnswer(rec.answer, items, optKeys);
    if (pa.error && items.length && !/\d/.test(String(rec.answer))) {
      // «1) …» мог быть просто списком внутри вопроса
      var pb = parseAnswer(rec.answer, [], optKeys);
      if (!pb.error) { pa = pb; items = []; }
    }
    if (pa.error) return { error: pa.error, n: n };
    if (pa.type !== 'match' && items.length) {
      // нумерованный список внутри условия
      q.text += '\n' + items.map(function (x) { return x.k + ') ' + x.text; }).join('\n'); items = [];
    }
    q.type = pa.type; q.correct = pa.correct; q.items = items;
    q.max = pa.type === 'single' ? 1 : pa.type === 'match' ? items.length : 2;
    if (pa.type === 'multi' && pa.correct.length > 3) q.warn = 'правильных ответов больше трёх';
    return { q: q };
  }

  function parseTest(text) {
    var ts = takeSvg(text), sp = splitRecords(ts.text), questions = [], errors = [];
    sp.recs.forEach(function (rec, i) {
      var r = parseRecord(rec, i);
      if (r.error) errors.push({ n: r.n || i + 1, msg: r.error });
      else { r.q.id = 'q' + (questions.length + 1); questions.push(r.q); if (r.q.warn) errors.push({ n: r.q.n, msg: r.q.warn, warn: true }); }
    });
    ts.broken.forEach(function (n) { errors.push({ n: n, msg: 'у картинки SVG нет закрывающего тега </svg>' }); });
    if (sp.tail) errors.push({ n: sp.recs.length + 1, msg: 'после последнего ответа остался текст без строки «Правильный ответ: …»', warn: true });
    // номера по порядку; если нет повторов — оставляем авторские
    return { questions: questions, errors: errors, images: ts.images };
  }

  // ---------------------------------------------------------------- баллы
  function normAnswer(q, a) {
    if (q.type === 'single') return (typeof a === 'string' && q.options.some(function (o) { return o.k === a; })) ? a : null;
    if (q.type === 'multi') {
      if (!Array.isArray(a)) return null;
      var out = [];
      a.forEach(function (x) { if (q.options.some(function (o) { return o.k === x; }) && out.indexOf(x) < 0) out.push(x); });
      out.sort();
      return out.length ? out : null;
    }
    if (q.type === 'match') {
      if (!a || typeof a !== 'object') return null;
      var res = {}, cnt = 0;
      q.items.forEach(function (it) { var v = a[it.k]; if (typeof v === 'string' && q.options.some(function (o) { return o.k === v; })) { res[it.k] = v; cnt++; } });
      return cnt ? res : null;
    }
    return null;
  }

  // к уже закреплённому ответу was можно только добавить
  function lockAnswer(q, was, a) {
    var ans = normAnswer(q, a);
    if (!was || !ans) return was || ans;
    if (q.type === 'single') return was;
    return normAnswer(q, q.type === 'multi' ? was.concat(ans) : Object.assign({}, ans, was));
  }

  // 0 / 1 / 2 за множественный выбор: доля = (верно выбрано − лишних) / число правильных
  function scoreAnswer(q, a) {
    var ans = normAnswer(q, a), max = q.max, pts = 0;
    if (!ans) return { points: 0, max: max, full: false, answered: false };
    if (q.type === 'single') pts = ans === q.correct ? 1 : 0;
    else if (q.type === 'match') q.items.forEach(function (it) { if (ans[it.k] === q.correct[it.k]) pts++; });
    else {
      var good = 0, bad = 0;
      ans.forEach(function (x) { if (q.correct.indexOf(x) >= 0) good++; else bad++; });
      var frac = Math.max(0, good - bad) / q.correct.length;
      pts = frac >= 1 ? 2 : frac >= 0.5 ? 1 : 0;
    }
    return { points: pts, max: max, full: pts === max, answered: true };
  }

  // баллы за скорость: сразу — 1000, к концу времени — 500; за частично верный ответ — такая же доля.
  // Без лимита времени до минимума доходит за NO_LIMIT_SEC секунд.
  var MAX_POINTS = 1000, MIN_POINTS = 500, NO_LIMIT_SEC = 60, MAX_WARN = 3;
  // выходы идут кругами: три предупреждения, на четвёртом снимается половина, дальше счёт с нуля
  function halves(w) { return Math.floor((w || 0) / (MAX_WARN + 1)); }
  function warnNo(w) { return (w || 0) % (MAX_WARN + 1); }
  function speedPoints(q, sc, ms, limitSec) {
    if (!sc.points) return 0;
    var part = Math.min(1, Math.max(0, ms) / ((limitSec || NO_LIMIT_SEC) * 1000));
    return Math.round(sc.points / q.max * (MAX_POINTS - (MAX_POINTS - MIN_POINTS) * part));
  }

  // статистика по ответам (arr — нормализованные ответы тех, кто ответил)
  function stats(q, answers) {
    var n = answers.length, res = { answered: n, full: 0, points: 0 };
    var cnt = {};
    q.options.forEach(function (o) { cnt[o.k] = 0; });
    if (q.type === 'match') {
      var per = {};
      q.items.forEach(function (it) { per[it.k] = {}; q.options.forEach(function (o) { per[it.k][o.k] = 0; }); });
      answers.forEach(function (a) { q.items.forEach(function (it) { if (a[it.k]) per[it.k][a[it.k]]++; }); });
      res.perItem = per;
    } else {
      answers.forEach(function (a) { (q.type === 'single' ? [a] : a).forEach(function (k) { cnt[k]++; }); });
    }
    res.counts = cnt;
    answers.forEach(function (a) { var s = scoreAnswer(q, a); if (s.full) res.full++; res.points += s.points; });
    return res;
  }

  // ---------------------------------------------------------------- показ (браузер)
  function safeSrc(src, mediaBase) {
    src = String(src || '').trim();
    if (/^https?:\/\//i.test(src)) return src;
    if (/^[^:\/\\]+$/.test(src) && mediaBase) return mediaBase + encodeURIComponent(src);
    if (/^\/(?:media|quiz-img)\//.test(src)) return src;
    return null;
  }

  function svgUrl(pic) { return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(pic.svg); }
  // размер известен заранее (он в имени файла) — страница не прыгает, пока картинка грузится
  function sized(im, p) {
    var m = p.w ? [0, p.w, p.h] : /-(\d+)x(\d+)\.[a-z]+$/.exec(p);
    if (!m || !+m[1] || !+m[2]) return;
    im.classList.add('sized'); im.style.setProperty('--w', m[1] + 'px'); im.style.setProperty('--r', String(m[1] / m[2]));
  }

  function inline(parent, text, opts) {
    var re = /(!\[([^\]]*)\]\(([^)]+)\))|(`([^`]+)`)|(\*\*([^*]+)\*\*)/g, last = 0, m;
    function addText(t) { if (t) parent.appendChild(document.createTextNode(t)); }
    while ((m = re.exec(text))) {
      addText(text.slice(last, m.index)); last = m.index + m[0].length;
      if (m[1]) {
        var sv = /^svg:(\d+)$/.exec(m[3]), pic = sv && opts.images && opts.images[+sv[1]];
        var src = pic ? svgUrl(pic) : safeSrc(m[3], opts.mediaBase);
        if (src) { var im = document.createElement('img'); im.className = 'qimg'; im.alt = m[2]; im.src = src; im.decoding = 'sync'; sized(im, pic || src); parent.appendChild(im); }
        else addText(m[0]);
      } else if (m[4]) { var c = document.createElement('code'); c.className = 'qic'; c.textContent = m[5]; parent.appendChild(c); }
      else { var b = document.createElement('b'); b.textContent = m[7]; parent.appendChild(b); }
    }
    addText(text.slice(last));
  }

  function cells(line) {
    var s = line.trim();
    if (s[0] === '|') s = s.slice(1);
    if (s[s.length - 1] === '|') s = s.slice(0, -1);
    return s.split('|').map(function (c) { return c.trim(); });
  }

  // Рисует текст вопроса/варианта: абзацы, ```код```, таблицы | a | b |, картинки ![](имя.png)
  function render(el, text, opts) {
    opts = opts || {};
    el.textContent = '';
    var lines = String(text || '').split('\n'), i = 0, para = [];
    function flush() {
      if (!para.length) return;
      var p = document.createElement('div'); p.className = 'qp';
      para.forEach(function (l, k) { if (k) p.appendChild(document.createElement('br')); inline(p, l, opts); });
      el.appendChild(p); para = [];
    }
    while (i < lines.length) {
      var ln = lines[i];
      if (/^\s*```/.test(ln)) {
        flush();
        var code = []; i++;
        while (i < lines.length && !/^\s*```/.test(lines[i])) { code.push(lines[i]); i++; }
        i++;
        var pre = document.createElement('pre'); pre.className = 'qcode';
        var cd = document.createElement('code'); cd.textContent = code.join('\n'); pre.appendChild(cd); el.appendChild(pre);
        continue;
      }
      if (/^\s*\|/.test(ln)) {
        flush();
        var rows = [];
        while (i < lines.length && /^\s*\|/.test(lines[i])) { rows.push(lines[i]); i++; }
        var t = document.createElement('table'); t.className = 'qtbl';
        var hasSep = rows.length > 1 && /^[\s|:\-]+$/.test(rows[1]);
        rows.forEach(function (r, k) {
          if (hasSep && k === 1) return;
          var tr = document.createElement('tr');
          cells(r).forEach(function (c) { var td = document.createElement(hasSep && k === 0 ? 'th' : 'td'); inline(td, c, opts); tr.appendChild(td); });
          t.appendChild(tr);
        });
        var wrap = document.createElement('div'); wrap.className = 'qtw'; wrap.appendChild(t); el.appendChild(wrap);
        continue;
      }
      if (ln.trim() === '') { flush(); i++; continue; }
      para.push(ln); i++;
    }
    flush();
  }

  // вопрос без правильного ответа — для учеников, пока вопрос открыт
  function publicQuestion(q) {
    return { id: q.id, n: q.n, type: q.type, text: q.text, options: q.options, items: q.items, max: q.max };
  }

  return { parseTest: parseTest, mapImages: mapImages, svgUrl: svgUrl, MAX_TEXT: 1200000, scoreAnswer: scoreAnswer, speedPoints: speedPoints, MAX_POINTS: MAX_POINTS, MAX_WARN: MAX_WARN, halves: halves, warnNo: warnNo, normAnswer: normAnswer, lockAnswer: lockAnswer, stats: stats, render: render, publicQuestion: publicQuestion, LET: LET };
});
