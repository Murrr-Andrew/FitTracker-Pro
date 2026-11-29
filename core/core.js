/* Training rules. No DOM, no storage, no clock: this file is ported to Swift as is. */
(function (root) {
  'use strict';
  const DAY_MS = 86400000;

  const isDate = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && new Date(s + 'T00:00:00Z').toISOString().slice(0, 10) === s;
  const addDays = (iso, n) => new Date(Date.parse(iso + 'T00:00:00Z') + n * DAY_MS).toISOString().slice(0, 10);
  const weekday = iso => new Date(iso + 'T00:00:00Z').getUTCDay();

  /* Calendar day of a moment, in the device time zone. */
  function localDate(t) {
    const d = new Date(t), p = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  }

  /* Settings from storage or a backup: anything malformed becomes the default. */
  function cleanSettings(program, raw) {
    const r = raw && typeof raw === 'object' ? raw : {};
    const ids = new Set(program.exercises.map(e => e.id));
    const slots = new Set(program.days.flatMap(d => d.slots.map(s => s.ex)));
    const alt = Object.fromEntries(program.exercises.map(e => [e.id, e.alt]));
    const swaps = {};
    for (const [a, b] of Object.entries(r.swaps && typeof r.swaps === 'object' ? r.swaps : {}))
      if (slots.has(a) && ids.has(b) && alt[a] === b) swaps[a] = b;
    const days = Array.isArray(r.weekdays) ? [...new Set(r.weekdays)].filter(d => Number.isInteger(d) && d >= 0 && d <= 6) : [];
    return {
      review: validDate(r.review) ? r.review : program.review,
      since: validDate(r.since) ? r.since : program.start,
      weekdays: days.length === program.sessionsPerWeek ? days.sort() : program.trainingDays,
      swaps, delta: r.delta === -1 ? -1 : 0,
    };
  }
  function validDate(s) { try { return isDate(s); } catch { return false; } }

  function create(base, settings) {
    const own = cleanSettings(base, settings);
    const program = JSON.parse(JSON.stringify(base));
    for (const d of program.days) for (const s of d.slots) if (own.swaps[s.ex]) { s.from = s.ex; s.ex = own.swaps[s.ex]; }
    for (const [a, b] of Object.entries(own.swaps)) { const e = program.exercises.find(x => x.id === b); if (!e.alt) e.alt = a; }
    const byId = Object.fromEntries(program.exercises.map(e => [e.id, e]));
    const exercise = id => byId[id];
    const day = id => program.days.find(d => d.id === id);
    const clampWeek = w => Math.min(Math.max(w, 1), program.weeks);
    const phase = week => program.phases.find(p => clampWeek(week) >= p.from && clampWeek(week) <= p.to);

    /* What to do in one slot of a day in a given week. */
    function prescribe(slot, week) {
      const p = phase(week);
      const cut = slot.role === 'main' ? 0 : own.delta;
      const sets = Math.max(1, Math.min(p.sets[slot.role], slot.max || Infinity) + cut);
      const unit = slot.seconds ? 'sec' : 'reps';
      return { sets, unit, range: slot.seconds || p.reps[slot.role], rir: p.rir, rest: program.rest[slot.role] };
    }

    /* Seconds for one slot: setup, ramp-up sets, work and the rest between sets. */
    function slotSeconds(slot, week) {
      const t = program.time, r = prescribe(slot, week);
      const sides = exercise(slot.ex).unilateral ? 2 : 1;
      const work = r.range[1] * (r.unit === 'sec' ? 1 : t.secondsPerRep) * sides;
      const ramp = slot.ramp ? t.rampSets * t.rampSet : 0;
      const setup = slot.role === 'posture' ? t.setupPosture : t.setupPerExercise;
      return setup + ramp + r.sets * work + (r.sets - 1) * r.rest;
    }

    const sessionMinutes = (dayId, week) =>
      Math.ceil(day(dayId).slots.reduce((s, x) => s + slotSeconds(x, week), 0) / 60);
    const sessionSets = (dayId, week) =>
      day(dayId).slots.reduce((s, x) => s + prescribe(x, week).sets, 0);

    /* Weekly sets per muscle: a primary muscle counts 1, a secondary one 0.5. */
    function weeklySets(week) {
      const out = Object.fromEntries(Object.keys(program.muscles).map(m => [m, 0]));
      for (const d of program.days) for (const s of d.slots) {
        const n = prescribe(s, week).sets, e = exercise(s.ex);
        e.primary.forEach(m => { out[m] += n; });
        e.secondary.forEach(m => { out[m] += n / 2; });
      }
      return out;
    }

    /* Position in the cycle follows completed sessions, so a missed day moves nothing. */
    function position(history, cycle = 1) {
      const total = program.weeks * program.sessionsPerWeek;
      const done = history.filter(h => (h.cycle || 1) === cycle).length;
      if (done >= total) return { finished: true, done, total, week: program.weeks, dayId: program.days[0].id };
      return { finished: false, done, total, week: Math.floor(done / program.sessionsPerWeek) + 1,
        dayId: program.days[done % program.days.length].id };
    }

    function roundTo(value, step) { return step ? Math.round(value / step) * step : value; }

    /* Weight for an exercise, with the reason in words. `now` is a timestamp. */
    function suggest(slot, exId, week, history, now) {
      const e = exercise(exId), p = phase(week), r = prescribe(slot, week);
      const own = history.filter(h => h.sets[exId] && h.sets[exId].length);
      const full = own.filter(h => phase(h.week).load === 1);
      const last = (full.length ? full : own).at(-1);
      if (!last) return { weight: e.start, reason: 'Стартовый вес' };
      const sets = last.sets[exId];
      let weight = sets.reduce((m, s) => Math.max(m, s.weight), 0), reason = 'Как в прошлый раз';
      const lastSlot = day(last.dayId) && day(last.dayId).slots.find(s => s.ex === slot.ex);
      const target = lastSlot ? prescribe(lastSlot, last.week).range : r.range;
      const away = (now - new Date(own.at(-1).finishedAt).getTime()) / DAY_MS;
      if (away > 14) {
        weight = roundTo(weight * (away > 28 ? 0.8 : 0.9), e.inc);
        return { weight, reason: 'После перерыва легче' };
      }
      if (last.week > week) return { weight: roundTo(weight * 0.8, e.inc), reason: 'Новый цикл: начинаем легче' };
      if (p.load < 1) return { weight: roundTo(weight * p.load, e.inc), reason: 'Лёгкая неделя' };
      const planned = lastSlot ? prescribe(lastSlot, last.week).sets : sets.length;
      if (e.inc && sets.length >= planned && sets.every(s => s.reps >= target[1])) {
        weight += e.inc; reason = 'Верх диапазона взят: +' + String(e.inc).replace('.', ',') + ' кг';
      } else if (sets.filter(s => s.reps < target[0]).length >= 2) {
        weight = Math.max(0, roundTo(weight * 0.95, e.inc) < weight ? roundTo(weight * 0.95, e.inc) : weight - e.inc);
        reason = 'Не хватило повторов: чуть легче';
      }
      return { weight, reason };
    }

    /* Dates of the next sessions: one per training weekday, starting from `from`. */
    function schedule(history, cycle, from) {
      const p = position(history, cycle), out = [];
      let date = from;
      for (let n = p.done; n < p.total; date = addDays(date, 1)) {
        if (!own.weekdays.includes(weekday(date))) continue;
        out.push({ date, dayId: program.days[n % program.days.length].id, week: Math.floor(n / program.sessionsPerWeek) + 1 });
        n++;
      }
      return out;
    }

    /* Estimated one-rep max of the best set; repetitions when there is no weight. */
    const best = sets => sets.reduce((m, s) => Math.max(m, s.weight ? s.weight * (1 + s.reps / 30) : s.reps), 0);

    /* Review of the weeks between two dates: what happened and what to change. */
    function review(history, from, to) {
      const list = history.filter(h => localDate(h.finishedAt) >= from && localDate(h.finishedAt) <= to);
      const days = Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS);
      const expected = Math.max(1, Math.floor(days / 7 * program.sessionsPerWeek));
      const done = list.length;
      if (done < 6) return { ready: false, done, expected, next: addDays(to, 14) };
      const changes = [], stalled = [];
      for (const d of program.days) for (const s of d.slots) {
        if (s.role === 'posture' || s.seconds) continue;
        const logs = list.filter(h => phase(h.week).load === 1 && h.sets[s.ex] && h.sets[s.ex].length).map(h => best(h.sets[s.ex]));
        if (logs.length < 2) continue;
        const growth = Math.round((logs.at(-1) / logs[0] - 1) * 100);
        changes.push({ ex: s.ex, growth });
        if (logs.length >= 3 && growth <= 0 && exercise(s.ex).alt && !s.from) stalled.push({ ex: s.ex, growth });
      }
      const swaps = Object.fromEntries(stalled.sort((a, b) => a.growth - b.growth).slice(0, 2).map(x => [x.ex, exercise(x.ex).alt]));
      const delta = done / expected < 0.6 ? -1 : 0;
      return { ready: true, done, expected, changes, swaps, delta, next: addDays(to, program.reviewEveryDays) };
    }

    /* Two light sets before the working ones. An empty barbell weighs 20 kg. */
    function rampWeights(exId, weight) {
      const e = exercise(exId), floor = e.gear === 'Штанга' ? 20 : 0;
      return [[0.5, 8], [0.75, 5]].map(([f, reps]) =>
        ({ weight: Math.min(weight, Math.max(floor, Math.floor(weight * f / e.inc) * e.inc)), reps }));
    }

    const volume = session => Object.values(session.sets).flat().reduce((s, x) => s + x.weight * (x.unit === 'sec' ? 0 : x.reps), 0);

    /* Accepts only a well-formed backup; returns null for anything else. */
    function parseBackup(text) {
      let d; try { d = JSON.parse(text); } catch { return null; }
      if (!d || d.app !== 'fittracker' || !Array.isArray(d.history)) return null;
      const num = x => typeof x === 'number' && Number.isFinite(x) && x >= 0;
      const ok = d.history.every(h => h && day(h.dayId) && num(h.week) && num(h.seconds) && (h.cycle === undefined || num(h.cycle)) &&
        !Number.isNaN(Date.parse(h.finishedAt)) && h.sets && typeof h.sets === 'object' &&
        Object.entries(h.sets).every(([id, l]) => byId[id] && Array.isArray(l) && l.every(s => s && num(s.weight) && num(s.reps))));
      return ok ? { history: d.history, settings: d.settings ? cleanSettings(base, d.settings) : null } : null;
    }

    return { program, exercise, day, phase, prescribe, sessionMinutes, sessionSets, weeklySets, position, suggest, rampWeights, schedule, review, settings: own, volume, parseBackup };
  }

  const api = { create, cleanSettings, addDays, weekday, localDate };
  root.TrainingCore = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
