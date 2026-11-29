'use strict';
/* workout.html: one session with sets, rest timer and autosave. */
const view = $('#view'), restBox = $('#rest');
const past = loadHistory(), cycle = loadCycle(past), pos = core.position(past, cycle);
const wanted = new URLSearchParams(location.search).get('day');

function makeItem(slot, exId) {
  const r = core.prescribe(slot, pos.week), g = core.suggest(slot, exId, pos.week, past, Date.now());
  return { slot: slot.ex, ex: exId, reason: g.reason,
    sets: Array.from({ length: r.sets }, () => ({ weight: g.weight, reps: r.range[0], unit: r.unit, done: false })) };
}
function fresh(dayId) {
  return { dayId, week: pos.week, startedAt: Date.now(), warm: [], cool: [], rest: null,
    items: core.day(dayId).slots.map(s => makeItem(s, s.ex)) };
}
/* A saved workout is used only if it still fits the program. */
function restore() {
  const a = store.get('active', null), d = a && core.day(a.dayId);
  const ok = d && Number.isFinite(a.startedAt) && Number.isFinite(a.week) && Array.isArray(a.warm) && Array.isArray(a.cool) &&
    Array.isArray(a.items) && a.items.length === d.slots.length &&
    a.items.every((it, i) => it && it.slot === d.slots[i].ex && core.exercise(it.ex) && Array.isArray(it.sets) &&
      it.sets.every(s => Number.isFinite(s.weight) && Number.isFinite(s.reps)));
  return ok ? a : null;
}

const w = restore() || fresh(core.day(wanted) ? wanted : pos.dayId);
const day = core.day(w.dayId);
let finished = false, beeped = true, audio = null, lock = null;
const keep = () => store.set('active', w);
const elapsed = () => (Date.now() - w.startedAt) / 1000;
const counts = () => { const all = w.items.flatMap(i => i.sets); return [all.filter(s => s.done).length, all.length]; };
const allDone = it => it.sets.every(s => s.done);

function stepper(i, k, field, label) {
  const at = `data-i="${i}" data-k="${k}"`;
  return `<span class="step"><button data-step="${field}" data-dir="-1" ${at} aria-label="${label}: меньше">−</button>
    <input inputmode="decimal" data-field="${field}" ${at} value="${fmt(w.items[i].sets[k][field])}" aria-label="${label}, подход ${k + 1}">
    <button data-step="${field}" data-dir="1" ${at} aria-label="${label}: больше">+</button></span>`;
}
function setRow(i, k) {
  const it = w.items[i], s = it.sets[k];
  return `<div class="set"><span class="n num">${k + 1}</span>
    ${core.exercise(it.ex).inc ? stepper(i, k, 'weight', 'Вес') : '<span class="sub" style="text-align:center">свой вес</span>'}
    ${stepper(i, k, 'reps', s.unit === 'sec' ? 'Секунды' : 'Повторы')}
    <button class="check" data-done data-i="${i}" data-k="${k}" aria-pressed="${s.done}" aria-label="Подход ${k + 1} выполнен">${CHECK}</button></div>`;
}
function exCard(i) {
  const it = w.items[i], slot = day.slots[i], e = core.exercise(it.ex), r = core.prescribe(slot, w.week);
  const light = e.inc ? core.rampWeights(it.ex, it.sets[0].weight) : [];
  const ramp = slot.ramp && e.inc && it.sets[0].weight > 0 && !it.sets.some(s => s.done);
  return `<section class="card ex ${allDone(it) ? 'done' : ''}" id="ex${i}">
    <div class="row"><div class="grow"><p class="small">${i + 1} из ${w.items.length}${slot.role === 'posture' ? ' · осанка' : ''}</p><h2 style="margin:2px 0 6px">${esc(e.name)}</h2>
      <p class="sub num">${dose(slot, w.week)}${e.unilateral ? ' на сторону' : ''}, запас ${r.rir}</p></div>
      <button class="tap" data-ex="${it.ex}" aria-label="Техника: ${esc(e.name)}" style="width:136px;flex:none">${art(it.ex)}</button></div>
    ${ramp ? `<p class="note" style="margin-top:12px">Сначала два лёгких подхода: ${light.map(x => `${fmt(x.weight)} кг × ${x.reps}`).join(' и ')}</p>` : ''}
    <div class="sethead"><span></span><span>${e.inc ? 'кг' + (e.gear === 'Гантели' ? ', каждая' : '') : ''}</span><span>${r.unit === 'sec' ? 'секунды' : 'повторы'}</span><span></span></div>
    ${it.sets.map((_, k) => setRow(i, k)).join('')}
    <div class="row" style="margin-top:12px"><span class="small grow">${e.inc ? esc(it.reason) : ''}</span>
      ${core.exercise(slot.ex).alt ? `<button class="btn quiet" data-swap="${i}" style="width:auto;min-height:44px;padding:0 4px">${it.ex === slot.ex ? 'Заменить' : 'Вернуть'}</button>` : ''}</div></section>`;
}
function checklist(key, title, block) {
  return `<section class="card"><div class="row"><h2 class="grow" style="margin:0 0 8px">${title}</h2><span class="sub">${block.minutes} мин</span></div>
    ${block.steps.map((s, i) => `<button class="todo" data-todo="${key}" data-i="${i}" aria-pressed="${w[key].includes(i)}"><span class="check">${CHECK}</span><span><span style="font-weight:500">${esc(s.name)}</span><br><span class="small">${esc(s.how)}</span></span></button>`).join('')}</section>`;
}
function render() {
  view.innerHTML = `<header class="wtop glass"><button class="icon" data-exit aria-label="Закрыть тренировку">${X}</button>
      <div class="grow"><b>${day.id} · ${esc(day.name)}</b><span class="timer num" id="timer"></span></div><span class="icon num small" id="count"></span></header>
    <h1 class="sr">Тренировка ${day.id}</h1>
    ${checklist('warm', 'Разминка', P.warmup)}${w.items.map((_, i) => exCard(i)).join('')}${checklist('cool', 'Растяжка', P.cooldown)}
    <button class="btn primary" data-finish style="margin-top:20px">Завершить тренировку</button>`;
  tick();
}
function redraw(i) { $('#ex' + i).outerHTML = exCard(i); tick(); }

function signal() {
  beeped = true;
  navigator.vibrate?.([200, 80, 200]);
  $('#live').textContent = 'Отдых закончен';
  try {
    const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime;
    o.frequency.value = 880;
    g.gain.setValueAtTime(0.2, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.5);
    o.connect(g).connect(audio.destination);
    o.start(); o.stop(t + 0.5);
  } catch { /* sound is optional */ }
}
function tick() {
  if (finished) return;
  $('#timer').textContent = clock(elapsed());
  $('#count').textContent = counts().join('/');
  restBox.hidden = !w.rest;
  if (!w.rest) return;
  const left = (w.rest.until - Date.now()) / 1000;
  $('#rest-time').textContent = left > 0 ? clock(Math.ceil(left)) : 'Пора';
  $('#rest-label').textContent = w.rest.next;
  if (left <= 0 && !beeped) signal();
  if (left < -60) { w.rest = null; keep(); restBox.hidden = true; }
}
function startRest(i) {
  try { audio ||= new AudioContext(); audio.resume(); } catch { /* sound is optional */ }
  const it = w.items[i], more = !allDone(it), next = w.items.find(x => !allDone(x));
  if (!next) { w.rest = null; return; }
  beeped = false;
  w.rest = { until: Date.now() + core.prescribe(day.slots[i], w.week).rest * 1000,
    next: more ? `Отдых, дальше подход ${it.sets.findIndex(s => !s.done) + 1}` : `Дальше: ${core.exercise(next.ex).name}` };
}
async function awake() {
  try { if (!lock || lock.released) lock = await navigator.wakeLock.request('screen'); } catch { /* not supported */ }
}

function parseNumber(text, field) {
  const n = Number(text.trim().replace(',', '.'));
  if (!text.trim() || !Number.isFinite(n) || n < 0 || n > 999) return null;
  return field === 'reps' ? Math.round(n) : n;
}
/* A new weight carries over to the sets below that are not done yet. */
function change(i, k, field, value) {
  w.items[i].sets.forEach((s, x) => { if (x === k || (field === 'weight' && x > k && !s.done)) s[field] = value; });
  keep();
  $('#ex' + i).querySelectorAll('input').forEach(x => { x.value = fmt(w.items[i].sets[x.dataset.k][x.dataset.field]); });
}
function step(d, i, k) {
  const it = w.items[i], s = it.sets[k];
  const by = d.step === 'weight' ? core.exercise(it.ex).inc : s.unit === 'sec' ? 5 : 1;
  change(i, k, d.step, Math.min(999, Math.max(0, Math.round((s[d.step] + by * d.dir) * 100) / 100)));
}
function toggleSet(i, k) {
  const it = w.items[i], s = it.sets[k];
  s.done = !s.done;
  if (s.done) { startRest(i); awake(); } else w.rest = null;
  keep(); redraw(i);
  $(`#ex${i} [data-done][data-k="${k}"]`).focus({ preventScroll: true });
  const j = w.items.findIndex(x => !allDone(x));
  if (allDone(it) && j >= 0) {
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    $('#ex' + j).scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'start' });
  }
}
function swap(i) {
  const slot = day.slots[i], it = w.items[i];
  const to = it.ex === slot.ex ? core.exercise(slot.ex).alt : slot.ex;
  const go = () => { w.items[i] = makeItem(slot, to); w.rest = null; keep(); redraw(i); };
  if (it.sets.some(s => s.done)) confirmSheet('Заменить упражнение?', 'Отмеченные подходы этого упражнения сбросятся.', 'Заменить', go, false);
  else go();
}

function finish() {
  const [d, n] = counts();
  if (!d) messageSheet('Пока пусто', 'Отметь хотя бы один подход или закрой тренировку крестиком.');
  else if (d < n) confirmSheet('Завершить раньше?', `Сделано подходов: ${d} из ${n}. Тренировка засчитается.`, 'Завершить', complete, false);
  else complete();
}
function complete() {
  const session = { dayId: w.dayId, week: w.week, cycle, seconds: Math.round(elapsed()), finishedAt: new Date().toISOString(), sets: {} };
  for (const it of w.items) {
    const l = it.sets.filter(s => s.done).map(({ weight, reps, unit }) => ({ weight, reps, unit }));
    if (l.length) session.sets[it.ex] = l;
  }
  if (!store.set('history', [...loadHistory(), session])) {
    messageSheet('Не сохранилось', 'Браузер запретил хранение данных. Тренировка осталась открытой.');
    return;
  }
  const [d, n] = counts();
  finished = true; store.del('active'); restBox.hidden = true; clearInterval(timerId); lock?.release?.();
  view.innerHTML = `<h1 style="margin-top:64px">Готово</h1><p class="sub">${day.id} · ${esc(day.name)}</p>
    <div class="card" style="margin-top:20px"><div class="stats"><div><b class="num">${Math.round(session.seconds / 60)}</b><span class="small">минут</span></div><div><b class="num">${d}/${n}</b><span class="small">подходов</span></div><div><b class="num">${fmt(core.volume(session))}</b><span class="small">кг всего</span></div></div>
    <p class="sub">Следующая тренировка — не раньше чем через день.</p></div><a class="btn primary" href="index.html#today">На главную</a>`;
  scrollTo(0, 0);
}
function exitSheet() {
  const s = sheet(`<h2>Выйти из тренировки?</h2><p class="sub">Подходы сохранены, можно вернуться позже.</p><div class="stack sheet-actions">
    <a class="btn primary" href="index.html">Выйти, продолжить позже</a><button class="btn danger" data-drop>Отменить тренировку</button></div>`, 'Выход');
  $('[data-drop]', s).onclick = () => { finished = true; store.del('active'); location.href = 'index.html'; };
}
function rest(action) {
  if (action === 'skip') w.rest = null;
  else if (w.rest) {
    w.rest.until = Math.max(Date.now(), w.rest.until) + Number(action) * 1000;
    if (w.rest.until > Date.now()) beeped = false;
  }
  keep(); tick();
}
function todo(b, key, i) {
  const l = w[key], at = l.indexOf(i);
  if (at >= 0) l.splice(at, 1); else l.push(i);
  keep(); b.setAttribute('aria-pressed', at < 0);
}

document.addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b || finished) return;
  const d = b.dataset, i = Number(d.i), k = Number(d.k);
  if (d.ex) exerciseSheet(d.ex);
  else if (d.step) step(d, i, k);
  else if ('done' in d) toggleSet(i, k);
  else if (d.swap) swap(Number(d.swap));
  else if (d.todo) todo(b, d.todo, i);
  else if (d.rest) rest(d.rest);
  else if ('finish' in d) finish();
  else if ('exit' in d) exitSheet();
});
document.addEventListener('change', e => {
  const x = e.target, d = x.dataset;
  if (!d.field) return;
  const i = Number(d.i), k = Number(d.k), n = parseNumber(x.value, d.field);
  change(i, k, d.field, n ?? w.items[i].sets[k][d.field]);
});
document.addEventListener('focusin', e => { if (e.target.dataset.field) e.target.select(); });
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && !finished) { tick(); if (counts()[0]) awake(); }
});
if (w.rest) beeped = w.rest.until < Date.now();
keep();
render();
const timerId = setInterval(tick, 500);
