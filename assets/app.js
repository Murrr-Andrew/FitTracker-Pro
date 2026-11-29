'use strict';
/* index.html: today, plan, exercises, progress. */
const view = $('#view');
const TABS = ['today', 'plan', 'library', 'progress'];
const hash = location.hash.slice(1);
let sessions = loadHistory(), cycle = loadCycle(sessions);
let tab = TABS.includes(hash) ? hash : 'today';
const pos = () => core.position(sessions, cycle);
let week = pos().week, muscle = '', query = '';

const minutes = (d, w) => `${core.sessionMinutes(d, w)} мин`;
const setsWord = n => `${n} ${plural(n, 'подход', 'подхода', 'подходов')}`;
const dateText = (iso, opts) => new Date(iso).toLocaleDateString('ru', { day: 'numeric', month: 'long', ...opts });
const weekSets = w => P.days.reduce((s, d) => s + core.sessionSets(d.id, w), 0);
const allWeeks = Array.from({ length: P.weeks }, (_, i) => i + 1);

function slotRow(s, w) {
  const e = core.exercise(s.ex);
  return `<button class="item" data-ex="${s.ex}">${still(s.ex)}<span class="grow"><span class="name">${esc(e.name)}</span><br>
    <span class="small">${e.unilateral ? 'на каждую сторону, ' : ''}отдых ${core.prescribe(s, w).rest} с</span></span>
    <span class="val num">${dose(s, w)}</span></button>`;
}

function today() {
  const p = pos();
  if (p.finished) return `<h1>Цикл завершён</h1><p class="sub">${p.total} тренировок за ${P.weeks} недель</p>
    <div class="card" style="margin-top:20px"><p>Сравни веса в «Прогрессе». Новый цикл начнётся с первой недели, а веса — с 80 % от нынешних.</p>
    <button class="btn primary" data-restart style="margin-top:16px">Начать новый цикл</button></div>`;
  const d = core.day(p.dayId), ph = core.phase(p.week);
  return `<h1>Сегодня</h1><p class="sub">Неделя ${p.week} из ${P.weeks} · ${esc(ph.name)}</p>
    <div class="card" style="margin-top:20px">
      <div class="row"><div class="grow"><p class="small">Тренировка ${d.id} · ${p.done % P.sessionsPerWeek + 1} из ${P.sessionsPerWeek}</p>
        <h2 style="margin:4px 0">${esc(d.name)}</h2><p class="sub">${esc(d.focus)}</p></div>
        <div style="width:128px;flex:none">${art(d.slots[0].ex)}</div></div>
      <div class="chips" style="margin:16px 0"><span class="chip num">${minutes(d.id, p.week)}</span><span class="chip num">${setsWord(core.sessionSets(d.id, p.week))}</span><span class="chip">запас ${ph.rir}</span></div>
      <a class="btn primary" href="workout.html?day=${d.id}">${store.get('active', null) ? 'Продолжить тренировку' : 'Начать тренировку'}</a>
    </div>
    <p class="sub" style="margin:16px 4px 0">${esc(ph.goal)}</p>
    <h2>Что делаем</h2><div class="list">${d.slots.map(s => slotRow(s, p.week)).join('')}</div>
    <p class="small" style="margin:0 4px">Время — без разминки (${P.warmup.minutes} мин) и растяжки (${P.cooldown.minutes} мин).</p>`;
}

function plan() {
  const ph = core.phase(week), vol = core.weeklySets(week);
  const max = Math.max(...Object.values(vol)), top = Math.max(...allWeeks.map(weekSets));
  const block = (name, b) => `<details class="list"><summary class="item chev"><span class="grow name">${name}</span><span class="val">${b.minutes} мин</span></summary>
    ${b.steps.map(s => `<div class="item"><span class="grow"><span class="name">${esc(s.name)}</span><br><span class="small">${esc(s.how)}</span></span></div>`).join('')}</details>`;
  return `<h1>План</h1><p class="sub">${P.weeks} недель, ${P.sessionsPerWeek} занятия на всё тело, до ${P.maxMinutes} минут</p>
    <div class="card" style="margin-top:20px"><div class="weeks" role="group" aria-label="Недели">
      ${allWeeks.map(w => `<button data-week="${w}" aria-pressed="${week === w}" aria-label="${w} неделя, ${setsWord(weekSets(w))}"><i style="height:${Math.round(weekSets(w) / top * 84)}px"></i>${w}</button>`).join('')}</div>
      <h3 style="margin-top:20px">Неделя ${week}: ${esc(ph.name)}</h3><p class="sub" style="margin-top:4px">${esc(ph.goal)}</p>
      <div class="chips" style="margin-top:12px"><span class="chip num">${setsWord(weekSets(week))} за неделю</span><span class="chip">запас ${ph.rir}</span>${ph.load < 1 ? '<span class="chip">вес −10 %</span>' : ''}</div></div>
    <h2>Тренировки</h2>
    ${P.days.map(d => `<details class="list"><summary class="item chev"><span class="chip on letter">${d.id}</span><span class="grow"><span class="name">${esc(d.name)}</span><br><span class="small">${esc(d.focus)}</span></span><span class="val num">${minutes(d.id, week)}</span></summary>${d.slots.map(s => slotRow(s, week)).join('')}</details>`).join('')}
    <p class="small" style="margin:0 4px">Например: понедельник — A, среда — B, пятница — C. Между занятиями хотя бы день. Пропуск ничего не ломает: план идёт по выполненным тренировкам.</p>
    <h2>Подходы на мышцы за неделю</h2><div class="card"><div class="vol">${Object.entries(vol).sort((a, b) => b[1] - a[1]).map(([m, n]) => `<span>${P.muscles[m]}</span><span class="bar"><i style="width:${n / max * 100}%"></i></span><span class="num">${fmt(n)}</span>`).join('')}</div>
      <p class="small" style="margin-top:14px">Подход, где мышца только помогает, считается за половину.</p></div>
    <h2>Как расти</h2><div class="card stack">
      <p><b>Запас повторов.</b> «Запас 3» — остановись, когда мог бы сделать ещё три чистых повтора.</p>
      <p><b>Двойная прогрессия.</b> Верх диапазона во всех подходах — в следующий раз вес выше. Два подхода ниже диапазона — чуть легче. Вес подсказывает страница тренировки.</p>
      <p><b>Стартовые веса</b> — около 60 % прежних рабочих. Если запас меньше нужного, сразу снижай.</p>
      <p><b>Перерыв</b> больше двух недель — минус 10 %, больше четырёх — минус 20 %.</p></div>
    <h2>До и после</h2>${block('Разминка', P.warmup)}${block('Растяжка', P.cooldown)}
    <h2>В остальные дни</h2><div class="card stack"><p><b>Ходьба.</b> 7–9 тысяч шагов, раз-два в неделю — 30 минут быстрым шагом.</p><p><b>Сон.</b> 7–9 часов.</p></div>
    <div class="note"><b>Остановись</b> при острой боли в суставе, боли в груди, головокружении или онемении. Есть травмы, давление или проблемы с сердцем — до старта покажись врачу.</div>`;
}

function library() {
  return `<h1>Упражнения</h1><p class="sub" style="margin-bottom:16px">Оранжевым показано, что движется</p>
    <input class="search" type="search" placeholder="Поиск" aria-label="Поиск упражнения" value="${esc(query)}">
    <div class="scroll" role="group" aria-label="Мышцы">${[['', 'Все'], ...Object.entries(P.muscles)].map(([k, v]) => `<button class="pill" data-muscle="${k}" aria-pressed="${muscle === k}">${v}</button>`).join('')}</div>
    <div id="found" style="margin-top:12px"></div>
    <p class="small" style="margin:16px 4px">Иллюстрации: <a href="https://github.com/everkinetic/data">Everkinetic</a>, <a href="https://creativecommons.org/licenses/by-sa/4.0/deed.ru">CC BY-SA 4.0</a>. Анимированы и раскрашены.</p>`;
}

function found() {
  const q = query.trim().toLowerCase();
  const list = P.exercises.filter(e => (!muscle || e.primary.includes(muscle) || e.secondary.includes(muscle)) &&
    (!q || `${e.name} ${e.en}`.toLowerCase().includes(q)));
  $('#found').innerHTML = list.length
    ? `<div class="list">${list.map(e => `<button class="item chev" data-ex="${e.id}">${still(e.id)}<span class="grow"><span class="name">${esc(e.name)}</span><br><span class="small">${e.primary.map(m => P.muscles[m]).join(', ')}</span></span></button>`).join('')}</div>`
    : '<div class="card empty"><h3>Ничего не нашлось</h3><p class="sub">Попробуй другое слово или сними фильтр.</p></div>';
}

/* A sparkline of working weights, oldest to newest. */
function sparkline(a) {
  const lo = Math.min(...a), hi = Math.max(...a);
  const y = v => hi === lo ? 22 : 38 - (v - lo) / (hi - lo) * 32;
  return `<svg class="chart" viewBox="0 0 300 44" preserveAspectRatio="none" aria-hidden="true"><polyline points="${a.map((v, i) => `${4 + i / (a.length - 1) * 292},${y(v)}`).join(' ')}" fill="none" stroke="var(--accent)" stroke-width="3" vector-effect="non-scaling-stroke" stroke-linejoin="round" stroke-linecap="round"/></svg>`;
}

function progress() {
  const p = pos(), by = {};
  for (const h of sessions) for (const [id, l] of Object.entries(h.sets)) {
    const w = Math.max(0, ...l.map(s => s.weight));
    if (w) (by[id] ||= []).push(w);
  }
  const rows = sessions.map((h, i) => `<button class="item chev" data-session="${i}"><span class="grow"><span class="name">${h.dayId} · ${esc(core.day(h.dayId).name)}</span><br><span class="small">${dateText(h.finishedAt)} · неделя ${h.week}</span></span><span class="val num">${Math.round(h.seconds / 60)} мин</span></button>`).reverse();
  const weights = Object.entries(by).map(([id, a]) => `<div class="item"><span class="grow"><span class="name">${esc(core.exercise(id).name)}</span>${a.length > 1 ? sparkline(a) : ''}</span><span class="val num">${a.length > 1 ? fmt(a[0]) + ' → ' : ''}${fmt(a.at(-1))} кг</span></div>`);
  return `<h1>Прогресс</h1><p class="sub">${p.done} из ${p.total} тренировок${cycle > 1 ? `, цикл ${cycle}` : ''}</p>
    <div class="card" style="margin-top:20px"><span class="bar" style="height:12px"><i style="width:${Math.min(100, p.done / p.total * 100)}%"></i></span></div>
    <h2>История</h2>${rows.length ? `<div class="list">${rows.join('')}</div>` : `<div class="card empty"><h3>Здесь появятся тренировки</h3><p class="sub" style="margin:6px 0 16px">Первая займёт около сорока минут.</p><a class="btn primary" href="workout.html?day=${p.dayId}">Начать первую</a></div>`}
    ${weights.length ? `<h2>Рабочие веса</h2><div class="list">${weights.join('')}</div>` : ''}
    <h2>Белок в день</h2><div class="card"><label class="row"><span class="grow">Вес тела, кг</span><input class="kg" id="kg" type="number" inputmode="decimal" min="30" max="250" value="${esc(store.get('weight', ''))}"></label><p class="sub" id="protein" style="margin-top:12px"></p></div>
    <h2>Данные</h2><div class="card stack"><p class="sub">Всё хранится только в этом браузере. Сохраняй копию раз в пару недель.</p>
      <button class="btn" data-export>Сохранить копию</button><button class="btn" data-import>Загрузить копию</button><input type="file" accept=".json,application/json" id="file" hidden>
      ${sessions.length ? '<button class="btn danger" data-wipe>Стереть историю</button>' : ''}</div>`;
}

function protein() {
  const kg = Number($('#kg').value), ok = kg >= 30 && kg <= 250;
  if (ok) store.set('weight', kg); else store.del('weight');
  $('#protein').textContent = ok
    ? `${Math.round(kg * 1.6)}–${Math.round(kg * 2)} г, то есть 1,6–2 г на килограмм. Раздели на 3–4 приёма.`
    : 'Впиши вес — посчитаю норму. Число остаётся на этом устройстве.';
}

const screens = { today, plan, library, progress };
function render() {
  view.innerHTML = screens[tab]();
  document.querySelectorAll('[data-tab]').forEach(b => {
    if (b.dataset.tab === tab) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  });
  if (tab === 'library') { found(); $('.search').oninput = e => { query = e.target.value; found(); }; }
  if (tab === 'progress') { protein(); $('#kg').oninput = protein; $('#file').onchange = importBackup; }
}

function save(next, nextCycle = 1) {
  if (!store.set('history', next) || !store.set('cycle', nextCycle)) {
    messageSheet('Не сохранилось', 'Браузер запретил хранение данных.');
    return;
  }
  sessions = next; cycle = loadCycle(next); week = pos().week; render();
}

async function importBackup(e) {
  const f = e.target.files[0];
  if (!f) return;
  const b = core.parseBackup(await f.text());
  e.target.value = '';
  if (!b) { messageSheet('Файл не подошёл', 'Это не копия FitTracker или она повреждена. Текущая история не тронута.'); return; }
  confirmSheet('Заменить историю?', `Тренировок в копии: ${b.history.length}, сейчас: ${sessions.length}.`, 'Заменить', () => save(b.history));
}

function exportBackup() {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify({ app: 'fittracker', history: sessions })], { type: 'application/json' }));
  a.download = `fittracker-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

function sessionSheet(i) {
  const h = sessions[i];
  const set = x => `${x.weight ? fmt(x.weight) + '×' : ''}${x.reps}${x.unit === 'sec' ? ' с' : ''}`;
  const s = sheet(`<h2>${h.dayId} · ${esc(core.day(h.dayId).name)}</h2>
    <p class="sub">${dateText(h.finishedAt, { year: 'numeric' })} · ${clock(h.seconds)} · ${fmt(core.volume(h))} кг</p>
    <dl>${Object.entries(h.sets).filter(x => x[1].length).map(([id, l]) => `<dt>${esc(core.exercise(id).name)}</dt><dd class="num">${l.map(set).join(', ')}</dd>`).join('')}</dl>
    <button class="btn danger" data-del>Удалить тренировку</button>`, 'Тренировка');
  $('[data-del]', s).onclick = () => {
    s.close();
    confirmSheet('Удалить тренировку?', 'План сдвинется на одну тренировку назад.', 'Удалить', () => save(sessions.filter((_, k) => k !== i), cycle));
  };
}

function pickWeek(w) {
  const open = [...view.querySelectorAll('details')].map(x => x.open);
  week = w; render();
  view.querySelectorAll('details').forEach((x, i) => { x.open = open[i]; });
  $(`[data-week="${w}"]`).focus();
}

document.addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b) return;
  const d = b.dataset;
  if (d.tab) { tab = d.tab; window.history.replaceState(null, '', '#' + tab); render(); scrollTo(0, 0); }
  else if (d.ex) exerciseSheet(d.ex);
  else if (d.week) pickWeek(Number(d.week));
  else if ('muscle' in d) {
    muscle = d.muscle;
    view.querySelectorAll('[data-muscle]').forEach(x => x.setAttribute('aria-pressed', x.dataset.muscle === muscle));
    found();
  }
  else if (d.session) sessionSheet(Number(d.session));
  else if ('export' in d) exportBackup();
  else if ('import' in d) $('#file').click();
  else if ('wipe' in d) confirmSheet('Стереть историю?', 'План начнётся с первой недели. Вернуть можно только из копии.', 'Стереть', () => save([]));
  else if ('restart' in d) confirmSheet('Начать новый цикл?', 'История и веса сохранятся.', 'Начать', () => save(sessions, cycle + 1), false);
});
render();
