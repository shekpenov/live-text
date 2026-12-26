const express = require('express');
const compression = require('compression');
const http = require('http');
const path = require('path');
const crypto = require('crypto');
const { WebSocketServer } = require('ws');
const Quiz = require('./public/quiz-core.js');

const PORT = process.env.PORT || 3000;
const MAX_TEXT = 20000;       // максимум символов в коде/ответе ученика
const MAX_TXT = 100000;       // максимум символов в файлах input.txt и output.txt (Python)
const MAX_OUT = 20000;        // максимум символов вывода программы
const MAX_NAME = 40;
const MAX_STUDENTS = 200;
const ROOM_TTL_MS = 12 * 60 * 60 * 1000; // комната живёт 12 часов без активности
const MAX_FILE = 30000;       // максимум символов в одной вкладке HTML/CSS/JS
const MODES = ['text', 'python', 'html', 'sql', 'quiz'];
const MAX_QUIZ_TEXT = Quiz.MAX_TEXT; // максимум символов в тексте теста (вместе с кодом картинок SVG)
const MAX_QUIZ_SERVER = 20000000; // то же для всех комнат вместе: тесты лежат в памяти
const QUIZ_COUNT_MS = 3000;     // отсчёт 3-2-1 перед вопросом
const MAX_QUIZ_Q = 200;         // максимум вопросов
const MAX_SQL_PART = 600000;    // максимум символов в скрипте одной таблицы
const MAX_SQL_TOTAL = 2000000;  // максимум символов во всех таблицах комнаты
const MAX_SQL_PARTS = 40;
// Файлы комнаты (фото, аудио, короткое видео) — хранятся в памяти сервера, пока жива комната
const MAX_MEDIA_FILE = 30 * 1024 * 1024;   // максимум на один файл
const MAX_MEDIA_TOTAL = 120 * 1024 * 1024; // максимум на всю комнату
const MAX_MEDIA_COUNT = 25;
// Общий лимит файлов всех комнат: файлы лежат в оперативной памяти, а на Render её мало (512 МБ на тарифе Free/Starter)
const MAX_MEDIA_SERVER = Number(process.env.MAX_MEDIA_MB || 150) * 1024 * 1024;
const MAX_ROOMS = Number(process.env.MAX_ROOMS || 300); // защита памяти и от бесконечного подбора кода комнаты
const MAX_WS_MESSAGE = 4 * 1024 * 1024; // самое большое честное сообщение — SQL-скрипт ~600 тыс. символов (до ~1,2 МБ)
const WS_PING_MS = 30 * 1000;           // пинг соединений, чтобы прокси и роутеры не рвали «тихие» WebSocket
const MEDIA_TYPES = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml',
  mp4: 'video/mp4', webm: 'video/webm', ogv: 'video/ogg', m4v: 'video/mp4',
  mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', m4a: 'audio/mp4', aac: 'audio/aac', opus: 'audio/ogg',
};
const MAX_TASK = 4000;                 // максимум символов в тексте задания
const REACTIONS = ['👍', '👏', '❤️', '😂', '😮', '🤔', '🔥', '🎉'];
// Реакции: можно слать свободно, но не больше REACTION_BURST за REACTION_WINDOW_MS; при превышении — пауза REACTION_COOLDOWN_MS
const REACTION_BURST = 3;
const REACTION_WINDOW_MS = 10 * 1000;
const REACTION_COOLDOWN_MS = 15 * 1000;
const STATES = ['idle', 'running', 'input'];
const emptyFiles = () => ({ html: '', css: '', js: '' });

const app = express();
app.use(compression());

// Эти заголовки нужны, чтобы input() в Python работал как в терминале
// (включают SharedArrayBuffer в браузере ученика).
app.use((req, res, next) => {
  if (req.path === '/pv.html') {
    // рамка предпросмотра: без COEP, чтобы внутри работали YouTube и другие внешние ресурсы
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.setHeader('Cross-Origin-Embedder-Policy', 'credentialless');
    return next();
  }
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Cross-Origin-Embedder-Policy', 'require-corp');
  next();
});

// Тяжёлые библиотеки (Pyodide ~13 МБ, sql.js, CodeMirror) меняются редко — браузер держит их неделю, не спрашивая сервер.
// Если обновите файлы в public/vendor, ученикам может понадобиться Ctrl+F5.
app.use('/vendor', express.static(path.join(__dirname, 'public', 'vendor'), { maxAge: '7d' }));
app.use('/sounds', express.static(path.join(__dirname, 'public', 'sounds'), { maxAge: '1d' }));
app.use(express.static(path.join(__dirname, 'public')));
app.get('/teacher', (req, res) =>
  res.sendFile(path.join(__dirname, 'public', 'teacher.html'))
);

// ---------- файлы комнаты ----------
const CYR = { а:'a',б:'b',в:'v',г:'g',д:'d',е:'e',ё:'e',ж:'zh',з:'z',и:'i',й:'y',к:'k',л:'l',м:'m',н:'n',о:'o',п:'p',р:'r',с:'s',т:'t',у:'u',ф:'f',х:'h',ц:'c',ч:'ch',ш:'sh',щ:'sch',ъ:'',ы:'y',ь:'',э:'e',ю:'yu',я:'ya',ә:'a',ғ:'g',қ:'k',ң:'n',ө:'o',ұ:'u',ү:'u',һ:'h',і:'i' };
// Безопасное имя для адреса: латиница, цифры, точка, дефис, подчёркивание
function mediaName(raw) {
  let n = String(raw || '').normalize('NFC').toLowerCase().split('').map((c) => (c in CYR ? CYR[c] : c)).join('');
  n = n.replace(/[^a-z0-9._-]+/g, '_').replace(/^[._-]+/, '').replace(/_+/g, '_');
  const dot = n.lastIndexOf('.');
  const ext = dot > 0 ? n.slice(dot + 1) : '';
  let base = (dot > 0 ? n.slice(0, dot) : n).replace(/\./g, '_').slice(0, 40) || 'file';
  return { name: base + (ext ? '.' + ext : ''), ext };
}
function mediaList(room) {
  return [...room.media.entries()].map(([name, f]) => ({ name, type: f.type, size: f.buf.length }));
}
function pushMedia(room) {
  const m = { type: 'media', media: mediaList(room) };
  toTeachers(room, m);
  for (const st of room.students.values()) if (st.ws) send(st.ws, m);
}

app.put('/media/:code/:name', express.raw({ limit: MAX_MEDIA_FILE + 1024, type: () => true }), (req, res) => {
  const room = rooms.get(String(req.params.code));
  if (!room || req.get('x-teacher-key') !== room.teacherKey) return res.status(403).json({ error: 'Нет доступа' });
  const { name, ext } = mediaName(req.params.name);
  const type = MEDIA_TYPES[ext];
  if (!type) return res.status(415).json({ error: 'Такой тип файла не поддерживается. Можно: jpg, png, gif, webp, svg, mp4, webm, mp3, wav, ogg, m4a' });
  const buf = req.body;
  if (!Buffer.isBuffer(buf) || !buf.length) return res.status(400).json({ error: 'Файл пустой' });
  const old = room.media.get(name);
  const total = [...room.media.values()].reduce((n, f) => n + f.buf.length, 0) - (old ? old.buf.length : 0);
  if (!old && room.media.size >= MAX_MEDIA_COUNT) return res.status(413).json({ error: 'В комнате уже ' + MAX_MEDIA_COUNT + ' файлов. Удалите ненужные' });
  if (total + buf.length > MAX_MEDIA_TOTAL) return res.status(413).json({ error: 'Не хватает места в комнате (всего ' + (MAX_MEDIA_TOTAL >> 20) + ' МБ). Удалите ненужные файлы' });
  let serverTotal = 0;
  for (const r of rooms.values()) for (const f of r.media.values()) serverTotal += f.buf.length;
  if (serverTotal - (old ? old.buf.length : 0) + buf.length > MAX_MEDIA_SERVER) return res.status(507).json({ error: 'На сервере закончилось место для файлов (общий лимит всех комнат). Удалите ненужные файлы или попробуйте позже' });
  room.media.set(name, { type, buf, ts: Date.now() });
  room.touched = Date.now();
  pushMedia(room);
  res.json({ name, type, size: buf.length });
});

app.get('/media/:code/:name', (req, res) => {
  const room = rooms.get(String(req.params.code));
  const f = room && room.media.get(req.params.name);
  if (!f) return res.status(404).type('text/plain').send('Файл не найден (комната закрыта или файл удалён)');
  const size = f.buf.length;
  res.setHeader('Content-Type', f.type);
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  // страница учителя и ученика изолирована заголовками COEP, поэтому файл должен разрешить встраивание
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  if (f.type === 'image/svg+xml') res.setHeader('Content-Security-Policy', "sandbox; default-src 'none'; style-src 'unsafe-inline'");
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.get('range') || '');
  if (m && (m[1] || m[2])) {
    let start = m[1] ? parseInt(m[1], 10) : Math.max(0, size - parseInt(m[2], 10));
    let end = m[1] && m[2] ? Math.min(parseInt(m[2], 10), size - 1) : size - 1;
    if (start >= size || start > end) { res.status(416).setHeader('Content-Range', 'bytes */' + size); return res.end(); }
    res.status(206);
    res.setHeader('Content-Range', 'bytes ' + start + '-' + end + '/' + size);
    res.setHeader('Content-Length', end - start + 1);
    return res.end(f.buf.subarray(start, end + 1));
  }
  res.setHeader('Content-Length', size);
  res.end(f.buf);
});

// картинки SVG из текста теста. Имя — хеш содержимого: картинку будущего вопроса или пояснения не угадать
app.get('/quiz-img/:code/:name', (req, res) => {
  const room = rooms.get(String(req.params.code));
  const buf = room && room.quiz.img.get(req.params.name);
  if (!buf) return res.status(404).type('text/plain').send('Картинка не найдена');
  res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
  res.setHeader('Cache-Control', 'private, max-age=86400, immutable');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  res.setHeader('Content-Security-Policy', "sandbox; default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:");
  res.send(buf);
});

// ошибки (например, файл больше лимита) — понятным JSON, а не HTML-страницей
app.use((err, req, res, next) => {
  if (err && err.type === 'entity.too.large') return res.status(413).json({ error: 'Файл больше ' + (MAX_MEDIA_FILE >> 20) + ' МБ. Сожмите видео или выберите короче' });
  next(err);
});

const server = http.createServer(app);
// maxPayload: по умолчанию ws принимает до 100 МБ за сообщение — одно такое сообщение может уронить сервер по памяти
const wss = new WebSocketServer({ server, maxPayload: MAX_WS_MESSAGE });

// Пинг: держит соединение живым через прокси Render и школьные роутеры, а «мёртвые» соединения закрывает
const wsHeartbeat = setInterval(() => {
  for (const client of wss.clients) {
    if (client.isAlive === false) { client.terminate(); continue; }
    client.isAlive = false;
    try { client.ping(); } catch { /* соединение уже закрывается */ }
  }
}, WS_PING_MS);
wss.on('close', () => clearInterval(wsHeartbeat));

// rooms: code -> { code, teacherKey, mode, locked, students: Map, teachers: Set<ws>, touched }
const rooms = new Map();
let rxSeq = 0;
let sqlSeq = 0;

// Освободить место: удалить самую давнюю комнату, где нет ни учителя, ни учеников в сети
function evictIdleRoom() {
  let oldest = null;
  for (const room of rooms.values()) {
    if (room.teachers.size) continue;
    if ([...room.students.values()].some((s) => s.ws)) continue;
    if (!oldest || room.touched < oldest.touched) oldest = room;
  }
  if (oldest) rooms.delete(oldest.code);
  return !!oldest;
}

// Код комнаты из 4 цифр; null — если свободного нет (комнат не больше MAX_ROOMS, так что цикл конечен)
function newCode() {
  if (rooms.size >= MAX_ROOMS && !evictIdleRoom()) return null;
  for (let i = 0; i < 1000; i++) {
    const code = String(Math.floor(1000 + Math.random() * 9000));
    if (!rooms.has(code)) return code;
  }
  for (let n = 1000; n <= 9999; n++) if (!rooms.has(String(n))) return String(n);
  return null;
}

function send(ws, obj) {
  if (ws.readyState === 1) ws.send(JSON.stringify(obj));
}

function toTeachers(room, obj) {
  for (const t of room.teachers) send(t, obj);
}

// У каждого режима свой код ученика и свой вывод: переключение режима ничего не затирает.
const CODE_MODES = ['text', 'python', 'sql'];
// Новогоднее оформление: с 1 декабря по 14 января новые комнаты создаются с ним, учитель может выключить
const holidaySeason = (d = new Date()) => d.getMonth() === 11 || (d.getMonth() === 0 && d.getDate() <= 14);
const emptyCodes = () => ({ text: '', python: '', sql: '' });
const emptyOuts = () => ({ python: '', sql: '' });
// режим, к которому относится сообщение: его присылает клиент, иначе — текущий режим комнаты
const codeMode = (room, msg) => (CODE_MODES.includes(msg.mode) ? msg.mode : room.mode);

function publicStudent(id, s) {
  const m = s.room.mode;
  return { id, name: s.name, text: s.codes[m] || '', files: s.files, output: s.outs[m] || '', tin: s.tin || '', tout: s.tout || '', state: s.state, online: s.online, ts: s.ts, hand: !!s.hand, handAt: s.handAt || 0 };
}

// Таймер комнаты — конечный автомат. state: idle (не запущен) → running ⇄ paused → finished (время вышло).
// duration > 0 — обратный отсчёт на столько миллисекунд, 0 — секундомер. acc — уже отработанное время.
const MAX_TIMER_MS = 600 * 60000;
function newTimer(duration) { return { state: 'idle', duration: duration || 0, base: duration || 0, acc: 0, startedAt: 0 }; }
function elapsedOf(room) {
  const t = room.timer;
  return t.acc + (t.state === 'running' ? Date.now() - t.startedAt : 0);
}
function timerMsg(room) {
  const t = room.timer;
  return { type: 'timer', state: t.state, running: t.state === 'running', elapsed: elapsedOf(room), limitMs: t.duration, expired: t.state === 'finished' };
}
function setLocked(room, v, byTimer) {
  room.locked = !!v;
  room.lockedByTimer = !!v && !!byTimer;
  toTeachers(room, { type: 'lock', locked: room.locked });
  for (const st of room.students.values()) if (st.ws) send(st.ws, { type: 'lock', locked: room.locked });
}
// Время вышло: таймер встаёт на нуле, ввод у учеников закрывается автоматически
function unlockIfTimer(room) { if (room.locked && room.lockedByTimer) setLocked(room, false); }
function checkTimers() {
  for (const room of rooms.values()) {
    const z = room.quiz;
    if (z && z.phase === 'open' && z.endsAt && Date.now() >= z.endsAt) closeQuestion(room);
    const t = room.timer;
    if (t.state === 'running' && t.duration && elapsedOf(room) >= t.duration) {
      t.acc = t.duration; t.state = 'finished';
      pushTimer(room);
      if (room.mode === 'text' && !room.locked) setLocked(room, true, true); // код можно дописывать и после таймера
    }
  }
}
setInterval(checkTimers, 500);

function pushTimer(room) {
  const m = timerMsg(room);
  toTeachers(room, m);
  for (const s of room.students.values()) if (s.ws) send(s.ws, m);
}

// Таблица лидеров: кто нажал «Я всё», по порядку; время — по таймеру (null, если таймер не запускали)
function boardOf(room) {
  return [...room.students]
    .filter(([, s]) => s.doneAt)
    .sort((a, b) => a[1].doneAt - b[1].doneAt)
    .map(([id, s]) => ({ id, name: s.name, ms: s.doneMs }));
}

function pushBoard(room) {
  const m = { type: 'board', board: boardOf(room) };
  toTeachers(room, m);
  for (const s of room.students.values()) if (s.ws) send(s.ws, m);
}

// ---------------------------------------------------------------- тест (квиз)
function newQuiz() {
  return { text: '', questions: [], errors: [], idx: -1, phase: 'idle', openedAt: 0, limitSec: 0, endsAt: 0,
    blind: false, lb: false, answers: new Map(), results: {}, img: new Map(),
    startsAt: 0, run: 0, runLimit: 0, proctor: true, warns: new Map() };
}
// Запуск вопроса: сначала отсчёт (phase 'ready', текст вопроса ученикам ещё не отправляется), потом 'open'
function readyQuestion(room, i) {
  const z = room.quiz, run = ++z.run;
  z.idx = i; z.phase = 'ready'; z.answers = new Map(); z.endsAt = 0; z.runLimit = z.limitSec;
  z.startsAt = Date.now() + QUIZ_COUNT_MS;
  pushQuiz(room);
  setTimeout(() => {
    if (room.quiz !== z || z.run !== run || z.phase !== 'ready') return; // отменили или загрузили другой тест
    delete z.results[z.questions[i].id];
    z.phase = 'open'; z.openedAt = Date.now();
    z.endsAt = z.runLimit ? z.openedAt + z.runLimit * 1000 : 0;
    pushQuiz(room);
  }, QUIZ_COUNT_MS);
}
function cancelReady(z) { if (z.phase === 'ready') { z.run++; z.phase = 'idle'; z.idx = -1; z.startsAt = 0; } }
// итог для ученика: только заданные вопросы, его ответы и верные ответы
function quizReview(room, id) {
  const z = room.quiz;
  return z.questions.filter((q) => z.results[q.id]).map((q) => {
    const x = z.results[q.id].per[id];
    return { q: Quiz.publicQuestion(q), correct: q.correct, explain: q.explain, mine: x && x.answered ? x.ans : null, points: x ? x.points : 0, full: !!(x && x.full) };
  });
}
// статистика по каждому заданному вопросу — для отчёта учителя
function quizQStats(room) {
  const z = room.quiz, out = {};
  for (const [qid, r] of Object.entries(z.results)) {
    const o = { total: 0, answered: 0, full: 0, ms: 0, points: 0 };
    for (const x of Object.values(r.per)) { o.total++; o.points += x.points; if (x.answered) { o.answered++; o.ms += x.ms; } if (x.full) o.full++; }
    out[qid] = o;
  }
  return out;
}
function pushQuizTeachers(room) { const b = quizBoard(room); for (const t of room.teachers) send(t, quizMsg(room, null, b)); }
function quizQ(room) { const z = room.quiz; return z.idx >= 0 ? z.questions[z.idx] : null; }

// итог по ученикам: баллы, число полностью верных ответов, суммарное время ответов
function quizBoard(room) {
  const z = room.quiz, rows = [];
  for (const [id, s] of room.students) {
    let pts = 0, ok = 0, ms = 0, ans = 0;
    for (const r of Object.values(z.results)) {
      const x = r.per[id];
      if (!x) continue;
      pts += x.points; if (x.full) ok++; if (x.answered) { ans++; ms += x.ms; }
    }
    const warns = z.warns.get(id) || 0, half = z.proctor ? Quiz.halves(warns) : 0; // каждый четвёртый выход из теста — минус половина
    rows.push({ id, name: s.name, points: Math.round(pts / Math.pow(2, half)), correct: ok, answered: ans, ms, warns, half, online: !!s.ws });
  }
  rows.sort((a, b) => b.points - a.points || b.correct - a.correct || a.ms - b.ms || a.name.localeCompare(b.name));
  rows.forEach((r, i) => { r.rank = i > 0 && rows[i - 1].points === r.points && rows[i - 1].correct === r.correct && rows[i - 1].ms === r.ms ? rows[i - 1].rank : i + 1; });
  return rows;
}

function quizResultOf(room, q) {
  const z = room.quiz, r = z.results[q.id];
  if (!r) return null;
  const arr = [];
  for (const x of Object.values(r.per)) if (x.answered) arr.push(x.ans);
  const st = Quiz.stats(q, arr);
  st.points = Object.values(r.per).reduce((n, x) => n + x.points, 0);
  return { correct: q.correct, explain: q.explain, stats: st, students: Object.keys(r.per).length, maxPoints: Quiz.MAX_POINTS };
}

function quizMsg(room, studentId, board) {
  const z = room.quiz, q = quizQ(room), teacher = studentId === null;
  const m = { type: 'quiz', phase: z.phase, idx: z.idx, total: z.questions.length, blind: z.blind, lb: z.lb,
    proctor: z.proctor, run: z.run, startsAt: z.startsAt, limitSec: teacher ? z.limitSec : z.runLimit, endsAt: z.endsAt, now: Date.now(), answered: z.answers.size, students: room.students.size };
  if (q && (teacher || z.phase === 'open' || z.phase === 'closed')) {
    m.q = teacher ? q : Quiz.publicQuestion(q);
    if (z.phase === 'closed') m.result = quizResultOf(room, q);
  }
  if (!teacher) {
    const a = z.answers.get(studentId);
    if (a) m.mine = a.ans;
    if (q && z.phase === 'closed') { const x = (z.results[q.id] || { per: {} }).per[studentId]; if (x) m.score = { points: x.points, max: x.max, full: x.full, answered: x.answered }; }
  }
  const b = board || quizBoard(room);
  if (teacher) {
    m.board = b;
    m.qstats = quizQStats(room);
    m.ids = [...z.answers.keys()];
    if (q && z.phase === 'closed' && z.results[q.id]) {
      m.cur = {};
      for (const [id, x] of Object.entries(z.results[q.id].per)) m.cur[id] = { points: x.points, full: x.full, answered: x.answered, ms: x.ms };
    }
  }
  else {
    const me = b.find((r) => r.id === studentId);
    if (me) m.me = me;
    // лидерборд у учеников виден всегда; чужие id и предупреждения не отправляем
    m.board = b.slice(0, 10).map((x) => ({ id: x.id === studentId ? x.id : '', name: x.name, points: x.points, correct: x.correct, answered: x.answered, rank: x.rank }));
    if (z.phase === 'finished') m.review = quizReview(room, studentId);
  }
  return m;
}

function pushQuiz(room) {
  const b = quizBoard(room);
  for (const t of room.teachers) send(t, quizMsg(room, null, b));
  for (const [id, st] of room.students) if (st.ws) send(st.ws, quizMsg(room, id, b));
}
function quizSetMsg(room) {
  const z = room.quiz;
  return { type: 'quiz_set', text: z.text, questions: z.questions, errors: z.errors };
}
function closeQuestion(room) {
  const z = room.quiz, q = quizQ(room);
  if (!q || z.phase !== 'open') return;
  const per = {};
  for (const [id] of room.students) {
    const a = z.answers.get(id);
    if (!a) { per[id] = { points: 0, max: Quiz.MAX_POINTS, full: false, answered: false, ms: 0 }; continue; }
    const sc = Quiz.scoreAnswer(q, a.ans);
    const ms = Math.max(0, a.at - z.openedAt);
    per[id] = { points: Quiz.speedPoints(q, sc, ms, z.runLimit), max: Quiz.MAX_POINTS, full: sc.full, answered: sc.answered, ans: Quiz.normAnswer(q, a.ans), ms };
  }
  z.results[q.id] = { per };
  z.phase = 'closed'; z.endsAt = 0; z.lb = false;
  pushQuiz(room);
}

function pushSql(room) {
  const m = { type: 'sql', sql: room.sql };
  toTeachers(room, m);
  for (const st of room.students.values()) if (st.ws) send(st.ws, m);
}

// В комнате управляет только один учитель (одна вкладка). sid — номер вкладки: она же после обрыва связи входит без вопросов.
function seatTeacher(room, ws, sid) {
  for (const old of [...room.teachers]) {
    if (old === ws) continue;
    room.teachers.delete(old);
    old.role = null; old.room = null;
    send(old, { type: 'teacher_replaced' });
    old.close();
  }
  ws.role = 'teacher'; ws.room = room; ws.sid = String(sid || '').slice(0, 40);
  room.teachers.add(ws);
}

function teacherReady(room) {
  return {
    type: 'teacher_ready',
    code: room.code,
    key: room.teacherKey,
    mode: room.mode,
    locked: room.locked,
    holiday: room.holiday,
    students: [...room.students].map(([id, s]) => publicStudent(id, s)),
    board: boardOf(room),
    timer: timerMsg(room),
    task: room.task,
    sql: room.sql,
    media: mediaList(room),
    quizSet: quizSetMsg(room),
    quiz: quizMsg(room, null),
  };
}

wss.on('connection', (ws) => {
  ws.role = null;
  ws.room = null;
  ws.studentId = null;
  ws.isAlive = true;
  ws.on('pong', () => { ws.isAlive = true; });
  ws.on('error', () => { /* например, сообщение больше maxPayload — ws само закроет соединение */ });

  ws.on('message', (raw) => {
    ws.isAlive = true;
    let msg;
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }
    if (!msg || typeof msg.type !== 'string') return;

    // ---------- Учитель ----------
    if (msg.type === 'teacher_create') {
      const code = newCode();
      if (!code) {
        send(ws, { type: 'error', reason: 'server_full' });
        return;
      }
      const room = {
        code,
        teacherKey: crypto.randomBytes(12).toString('hex'),
        mode: 'text',
        locked: false,
        holiday: msg.holiday !== false && holidaySeason(),
        students: new Map(),
        teachers: new Set(),
        touched: Date.now(),
        timer: newTimer(0),
        task: { text: '', ts: 0 },
        media: new Map(), // файлы комнаты: name -> {type, buf}
        quiz: newQuiz(),
        sql: [], // таблицы комнаты: [{id, name, script}] — у каждого ученика из них собирается своя база SQLite
      };
      rooms.set(room.code, room);
      if (ws.room && ws.role === 'teacher') ws.room.teachers.delete(ws);
      seatTeacher(room, ws, msg.sid);
      send(ws, teacherReady(room));
      return;
    }

    if (msg.type === 'teacher_join') {
      const room = rooms.get(String(msg.code));
      if (!room || room.teacherKey !== msg.key) {
        send(ws, { type: 'error', reason: 'room_not_found' });
        return;
      }
      const sid = String(msg.sid || '').slice(0, 40);
      if (!msg.take && [...room.teachers].some((t) => t !== ws && t.readyState === 1 && !(sid && t.sid === sid))) {
        send(ws, { type: 'error', reason: 'teacher_busy' });
        return;
      }
      seatTeacher(room, ws, sid);
      room.touched = Date.now();
      send(ws, teacherReady(room));
      return;
    }

    if (ws.role === 'teacher' && ws.room) {
      const room = ws.room;
      room.touched = Date.now();
      if (msg.type === 'set_lock') {
        setLocked(room, !!msg.locked, false);
      } else if (msg.type === 'set_holiday') {
        room.holiday = !!msg.on;
        const m = { type: 'holiday', on: room.holiday };
        toTeachers(room, m);
        for (const s of room.students.values()) if (s.ws) send(s.ws, m);
      } else if (msg.type === 'set_mode') {
        const mode = MODES.includes(msg.mode) ? msg.mode : 'text';
        room.mode = mode;
        if (mode !== 'text') unlockIfTimer(room);
        toTeachers(room, { type: 'mode', mode, students: [...room.students].map(([id, s]) => publicStudent(id, s)) });
        for (const s of room.students.values()) {
          if (s.ws) send(s.ws, { type: 'mode', mode });
        }
      } else if (msg.type === 'quiz_load') {
        const text = String(msg.text || '');
        let all = text.length;
        for (const x of rooms.values()) if (x !== room) all += x.quiz.text.length;
        if (text.length > MAX_QUIZ_TEXT || all > MAX_QUIZ_SERVER) {
          send(ws, { type: 'quiz_error', error: text.length > MAX_QUIZ_TEXT ? 'Тест слишком большой. Упростите картинки SVG или разделите тест на части' : 'На сервере закончилось место для тестов. Попробуйте позже' });
          return;
        }
        const r = Quiz.parseTest(text);
        const z = newQuiz();
        z.text = text; z.questions = r.questions.slice(0, MAX_QUIZ_Q); z.errors = r.errors;
        const urls = r.images.map((p) => {
          const buf = Buffer.from(p.svg), name = crypto.createHash('sha256').update(buf).digest('hex').slice(0, 20) + '-' + p.w + 'x' + p.h + '.svg';
          z.img.set(name, buf);
          return '/quiz-img/' + room.code + '/' + name;
        });
        for (const q of z.questions) Quiz.mapImages(q, (n) => urls[n]);
        z.limitSec = room.quiz.limitSec; z.proctor = room.quiz.proctor; z.blind = false;
        room.quiz = z;
        toTeachers(room, quizSetMsg(room));
        pushQuiz(room);
      } else if (msg.type === 'quiz_open') {
        const z = room.quiz, i = Math.round(Number(msg.idx));
        if (i >= 0 && i < z.questions.length && z.phase !== 'finished' && z.phase !== 'open') {
          if (typeof msg.limitSec === 'number') z.limitSec = Math.max(0, Math.min(3600, Math.round(msg.limitSec)));
          z.lb = false;
          readyQuestion(room, i);
        }
      } else if (msg.type === 'quiz_close') {
        if (room.quiz.phase === 'ready') { cancelReady(room.quiz); pushQuiz(room); } else closeQuestion(room);
      } else if (msg.type === 'quiz_finish') {
        const z = room.quiz;
        cancelReady(z);
        if (z.phase === 'open') closeQuestion(room);
        if (Object.keys(z.results).length) { z.phase = 'finished'; z.idx = -1; z.lb = false; }
        pushQuiz(room);
      } else if (msg.type === 'quiz_proctor') {
        room.quiz.proctor = !!msg.on; pushQuiz(room);
      } else if (msg.type === 'quiz_forgive') {
        if (room.quiz.warns.delete(String(msg.id))) pushQuiz(room);
      } else if (msg.type === 'quiz_lb') {
        room.quiz.lb = !!msg.show; pushQuiz(room);
      } else if (msg.type === 'quiz_blind') {
        room.quiz.blind = false; pushQuiz(room);   // текст вопроса всегда показывается и ученикам
      } else if (msg.type === 'quiz_limit') {
        room.quiz.limitSec = Math.max(0, Math.min(3600, Math.round(Number(msg.sec) || 0)));
      } else if (msg.type === 'quiz_reset') {
        const z = room.quiz;
        z.run++; z.startsAt = 0; z.warns = new Map();
        z.idx = -1; z.phase = 'idle'; z.answers = new Map(); z.results = {}; z.endsAt = 0; z.lb = false;
        pushQuiz(room);
      } else if (msg.type === 'media_remove') {
        if (room.media.delete(String(msg.name))) pushMedia(room);
      } else if (msg.type === 'media_clear') {
        room.media.clear(); pushMedia(room);
      } else if (msg.type === 'sql_add') {
        const name = String(msg.name || '').replace(/[^\p{L}\p{N}_ .\-]/gu, '').trim().slice(0, 60) || 'таблица';
        const script = String(msg.script || '');
        const total = room.sql.reduce((n, p) => n + p.script.length, 0);
        if (!script.trim() || script.length > MAX_SQL_PART || total + script.length > MAX_SQL_TOTAL || room.sql.length >= MAX_SQL_PARTS) {
          send(ws, { type: 'sql_error', reason: script.length > MAX_SQL_PART ? 'Скрипт слишком большой' : 'Достигнут лимит таблиц комнаты' });
        } else {
          room.sql.push({ id: ++sqlSeq + '-' + Date.now().toString(36), name, script });
          pushSql(room);
        }
      } else if (msg.type === 'sql_remove') {
        room.sql = room.sql.filter((p) => p.id !== msg.id);
        pushSql(room);
      } else if (msg.type === 'sql_clear') {
        room.sql = [];
        pushSql(room);
      } else if (msg.type === 'clear_all') {
        for (const [id, s] of room.students) {
          s.codes = emptyCodes();
          s.files = emptyFiles();
          s.outs = emptyOuts();
          s.tin = '';
          s.tout = '';
          s.state = 'idle';
          s.ts = Date.now();
          s.doneAt = 0;
          s.hand = false;
          if (s.ws) send(s.ws, { type: 'set_text', text: '', files: emptyFiles(), tin: '', tout: '', clearOutput: true });
          if (s.ws) send(s.ws, { type: 'hand', hand: false });
          toTeachers(room, { type: 'student', student: publicStudent(id, s) });
        }
        room.timer = newTimer(room.timer.base);
        unlockIfTimer(room);
        pushBoard(room);
        pushTimer(room);
      } else if (msg.type === 'task_set') {
        // новое задание: текст + (по желанию) новый раунд с таймером
        room.task = { text: String(msg.text || '').slice(0, MAX_TASK), ts: Date.now() };
        const m = { type: 'task', task: room.task };
        toTeachers(room, m);
        for (const st of room.students.values()) if (st.ws) send(st.ws, m);
        if (msg.start) {
          const limit = typeof msg.limitMin === 'number' && msg.limitMin > 0 && msg.limitMin <= 600 ? Math.round(msg.limitMin * 60000) : 0;
          room.timer = { state: 'running', duration: limit, base: limit, acc: 0, startedAt: Date.now() };
          unlockIfTimer(room);
          for (const st of room.students.values()) st.doneAt = 0;
          pushBoard(room);
          pushTimer(room);
        }
      } else if (msg.type === 'task_clear') {
        room.task = { text: '', ts: Date.now() };
        const m = { type: 'task', task: room.task };
        toTeachers(room, m);
        for (const st of room.students.values()) if (st.ws) send(st.ws, m);
      } else if (msg.type === 'timer_set') {
        // длительность задаётся только пока таймер не запущен; 0 — секундомер
        const t = room.timer;
        if (t.state === 'idle') {
          t.duration = t.base = Math.max(0, Math.min(MAX_TIMER_MS, Math.round(Number(msg.sec) || 0) * 1000));
          pushTimer(room);
        }
      } else if (msg.type === 'timer_start') {
        // старт из «не запущен», продолжение с паузы, или заново после «время вышло»
        const t = room.timer;
        if (t.state === 'idle' && typeof msg.sec === 'number') t.duration = t.base = Math.max(0, Math.min(MAX_TIMER_MS, Math.round(msg.sec) * 1000));
        if (t.state === 'finished') { t.acc = 0; unlockIfTimer(room); }
        if (t.state !== 'running') { t.state = 'running'; t.startedAt = Date.now(); }
        pushTimer(room);
      } else if (msg.type === 'timer_pause') {
        const t = room.timer;
        if (t.state === 'running') { t.acc = elapsedOf(room); t.state = 'paused'; }
        pushTimer(room);
      } else if (msg.type === 'timer_add') {
        // ±секунды к длительности. Если время уже вышло — отсчёт продолжается с добавленных секунд, ввод открывается
        const t = room.timer;
        const sec = Math.max(-3600, Math.min(3600, Math.round(Number(msg.sec) || 0)));
        if (t.state === 'idle') t.duration = t.base = Math.max(0, Math.min(MAX_TIMER_MS, t.duration + sec * 1000));
        else if (t.duration) {
          if (t.state === 'finished') {
            if (sec > 0) { t.duration += sec * 1000; t.state = 'running'; t.startedAt = Date.now(); unlockIfTimer(room); }
          } else t.duration = Math.max(1000, Math.min(MAX_TIMER_MS, t.duration + sec * 1000));
        }
        pushTimer(room);
      } else if (msg.type === 'timer_reset') {
        // в «не запущен», длительность сохраняется; таблица лидеров не трогается
        room.timer = newTimer(room.timer.base);
        unlockIfTimer(room);
        pushTimer(room);
      } else if (msg.type === 'lb_remove') {
        const s = room.students.get(msg.id);
        if (s) { s.doneAt = 0; pushBoard(room); }
      } else if (msg.type === 'lb_reset') {
        for (const s of room.students.values()) s.doneAt = 0;
        pushBoard(room);
      } else if (msg.type === 'hand_down') {
        const s = room.students.get(msg.id);
        if (s) {
          s.hand = false;
          if (s.ws) send(s.ws, { type: 'hand', hand: false });
          toTeachers(room, { type: 'student', student: publicStudent(msg.id, s) });
        }
      } else if (msg.type === 'teacher_edit') {
        // учитель правит код/текст ученика: сохраняем и отправляем ученику
        const s = room.students.get(msg.id);
        const field = msg.field;
        const cmode = codeMode(room, msg);
        if (s && ['text', 'html', 'css', 'js'].includes(field) && typeof msg.value === 'string' && (field !== 'text' || CODE_MODES.includes(cmode))) {
          if (field === 'text') s.codes[cmode] = msg.value.slice(0, MAX_TEXT);
          else s.files = { ...s.files, [field]: msg.value.slice(0, MAX_FILE) };
          s.ts = Date.now();
          if (s.ws) send(s.ws, { type: 'teacher_edit', field, mode: cmode, value: field === 'text' ? s.codes[cmode] : s.files[field] });
          toTeachers(room, { type: 'student', student: publicStudent(msg.id, s) });
        }
      } else if (msg.type === 'kick') {
        const s = room.students.get(msg.id);
        if (s) {
          if (s.ws) {
            send(s.ws, { type: 'kicked' });
            s.ws.close();
          }
          room.students.delete(msg.id);
          const z = room.quiz;
          z.answers.delete(msg.id); z.warns.delete(msg.id);
          for (const x of Object.values(z.results)) delete x.per[msg.id];
          toTeachers(room, { type: 'student_removed', id: msg.id });
          pushBoard(room);
          if (z.questions.length) pushQuiz(room);
        }
      }
      return;
    }

    // ---------- Ученик ----------
    if (msg.type === 'student_join') {
      const room = rooms.get(String(msg.code));
      if (!room) {
        send(ws, { type: 'error', reason: 'room_not_found' });
        return;
      }
      const name = String(msg.name || '').trim().slice(0, MAX_NAME);
      if (!name) {
        send(ws, { type: 'error', reason: 'name_required' });
        return;
      }
      let id = typeof msg.id === 'string' && room.students.has(msg.id) ? msg.id : null;
      if (!id) {
        if (room.students.size >= MAX_STUDENTS) {
          send(ws, { type: 'error', reason: 'room_full' });
          return;
        }
        id = crypto.randomBytes(8).toString('hex');
        room.students.set(id, { room, name, codes: emptyCodes(), files: emptyFiles(), outs: emptyOuts(), tin: '', tout: '', state: 'idle', online: true, ts: Date.now(), ws: null, doneAt: 0, hand: false, handAt: 0 });
      }
      const s = room.students.get(id);
      if (s.ws && s.ws !== ws) s.ws.close();
      s.ws = ws;
      s.name = name;
      s.online = true;
      ws.role = 'student';
      ws.room = room;
      ws.studentId = id;
      room.touched = Date.now();
      send(ws, { type: 'student_ready', id, codes: s.codes, files: s.files, outs: s.outs, tin: s.tin || '', tout: s.tout || '', mode: room.mode, locked: room.locked, holiday: room.holiday, hand: !!s.hand, board: boardOf(room), timer: timerMsg(room), task: room.task, sql: room.sql, media: mediaList(room), quiz: quizMsg(room, id) });
      toTeachers(room, { type: 'student', student: publicStudent(id, s) });
      if (s.doneAt) pushBoard(room);
      if (room.mode === 'quiz') pushQuizTeachers(room);
      return;
    }

    if (ws.role === 'student' && ws.room) {
      const room = ws.room;
      const s = room.students.get(ws.studentId);
      if (!s) return;

      if (msg.type === 'quiz_answer') {
        const z = room.quiz, q = quizQ(room);
        if (q && z.phase === 'open' && msg.qid === q.id && !(z.endsAt && Date.now() > z.endsAt)) {
          // ответ окончательный: выбранное не меняется и не снимается, можно только добавить вариант или пару; время — по последнему добавлению
          const was = z.answers.get(ws.studentId), ans = Quiz.lockAnswer(q, was && was.ans, msg.ans);
          if (ans && (!was || JSON.stringify(was.ans) !== JSON.stringify(ans))) z.answers.set(ws.studentId, { ans, at: Date.now() });
          for (const t of room.teachers) send(t, { type: 'quiz_progress', answered: z.answers.size, students: room.students.size, ids: [...z.answers.keys()] });
          send(ws, quizMsg(room, ws.studentId));
        }
        return;
      }

      if (msg.type === 'quiz_away') {
        // вышел из полного экрана, переключил вкладку или свернул окно во время вопроса
        const z = room.quiz, now = Date.now();
        if (room.mode !== 'quiz' || !z.proctor || (z.phase !== 'open' && z.phase !== 'ready') || now - (s.awayAt || 0) < 300) return;
        s.awayAt = now;
        z.warns.set(ws.studentId, (z.warns.get(ws.studentId) || 0) + 1);
        send(ws, quizMsg(room, ws.studentId));
        pushQuizTeachers(room);
        return;
      }

      if (msg.type === 'done') {
        const want = !!msg.done;
        if (want && !s.doneAt) {
          s.doneAt = Date.now();
          const el = elapsedOf(room);
          s.doneMs = (room.timer.state !== 'idle' || el > 0) ? el : null;
        }
        else if (!want) s.doneAt = 0;
        room.touched = Date.now();
        pushBoard(room);
        return;
      }
      if (msg.type === 'reaction') {
        const emoji = String(msg.emoji || '');
        if (!REACTIONS.includes(emoji)) return;
        const now = Date.now();
        const wait = (s.rxBlockUntil || 0) - now;
        if (wait > 0) { send(ws, { type: 'reaction_wait', ms: wait }); return; }
        s.rxTimes = (s.rxTimes || []).filter((t) => now - t < REACTION_WINDOW_MS);
        if (s.rxTimes.length >= REACTION_BURST) { // слишком часто — уходит в паузу, эта реакция не показывается
          s.rxBlockUntil = now + REACTION_COOLDOWN_MS; s.rxTimes = [];
          send(ws, { type: 'reaction_wait', ms: REACTION_COOLDOWN_MS });
          return;
        }
        s.rxTimes.push(now);
        const m = { type: 'reaction', emoji, name: s.name, rid: ++rxSeq };
        toTeachers(room, m);
        for (const st of room.students.values()) if (st.ws) send(st.ws, m);
        return;
      }
      if (msg.type === 'hand') {
        const want = !!msg.hand;
        if (want !== !!s.hand) { s.hand = want; s.handAt = want ? Date.now() : 0; }
        room.touched = Date.now();
        toTeachers(room, { type: 'student', student: publicStudent(ws.studentId, s) });
        return;
      }
      if (msg.type === 'text') {
        if (room.locked) return;
        const cmode = codeMode(room, msg);
        if (!CODE_MODES.includes(cmode)) return;
        s.codes[cmode] = String(msg.text || '').slice(0, MAX_TEXT);
      } else if (msg.type === 'files') {
        if (room.locked) return;
        const f = msg.files || {};
        s.files = {
          html: String(f.html || '').slice(0, MAX_FILE),
          css: String(f.css || '').slice(0, MAX_FILE),
          js: String(f.js || '').slice(0, MAX_FILE),
        };
      } else if (msg.type === 'txt') {
        if (room.locked) return;
        const v = String(msg.txt || '').slice(0, MAX_TXT);
        if (msg.which === 'out') s.tout = v; else s.tin = v;
      } else if (msg.type === 'output') {
        const omode = msg.mode || room.mode;
        if (omode === 'python' || omode === 'sql') s.outs[omode] = String(msg.output || '').slice(-MAX_OUT);
        s.state = STATES.includes(msg.state) ? msg.state : 'idle';
      } else {
        return;
      }
      s.ts = Date.now();
      room.touched = Date.now();
      toTeachers(room, { type: 'student', student: publicStudent(ws.studentId, s) });
    }
  });

  ws.on('close', () => {
    const room = ws.room;
    if (!room) return;
    if (ws.role === 'teacher') {
      room.teachers.delete(ws);
    } else if (ws.role === 'student') {
      const s = room.students.get(ws.studentId);
      if (s && s.ws === ws) {
        s.online = false;
        s.ws = null;
        toTeachers(room, { type: 'student', student: publicStudent(ws.studentId, s) });
        if (room.mode === 'quiz') pushQuizTeachers(room);
      }
    }
  });
});

// Чистим старые комнаты
setInterval(() => {
  const now = Date.now();
  for (const [code, room] of rooms) {
    if (now - room.touched > ROOM_TTL_MS && room.teachers.size === 0) {
      rooms.delete(code);
    }
  }
}, 10 * 60 * 1000);

server.listen(PORT, () => {
  console.log(`Сервер запущен: http://localhost:${PORT}`);
  console.log(`Страница учителя: http://localhost:${PORT}/teacher`);
});
