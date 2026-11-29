/* Training rules. No DOM, no storage, no clock: this file is ported to Swift as is. */
(function (root) {
  'use strict';
  const DAY_MS = 86400000;

  function create(program) {
    const byId = Object.fromEntries(program.exercises.map(e => [e.id, e]));
    const exercise = id => byId[id];
    const day = id => program.days.find(d => d.id === id);
    const clampWeek = w => Math.min(Math.max(w, 1), program.weeks);
    const phase = week => program.phases.find(p => clampWeek(week) >= p.from && clampWeek(week) <= p.to);

    /* What to do in one slot of a day in a given week. */
    function prescribe(slot, week) {
      const p = phase(week);
      const sets = Math.min(p.sets[slot.role], slot.max || Infinity);
      const unit = slot.seconds ? 'sec' : 'reps';
      return { sets, unit, range: slot.seconds || p.reps[slot.role], rir: p.rir, rest: program.rest[slot.role] };
    }

    /* Seconds for one slot: setup, ramp-up sets, work and the rest between sets. */
    function slotSeconds(slot, week) {
      const t = program.time, r = prescribe(slot, week);
      const sides = exercise(slot.ex).unilateral ? 2 : 1;
      const work = r.range[1] * (r.unit === 'sec' ? 1 : t.secondsPerRep) * sides;
      const ramp = slot.ramp ? t.rampSets * t.rampSet : 0;
      return t.setupPerExercise + ramp + r.sets * work + (r.sets - 1) * r.rest;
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
      return ok ? { history: d.history } : null;
    }

    return { program, exercise, day, phase, prescribe, sessionMinutes, sessionSets, weeklySets, position, suggest, rampWeights, volume, parseBackup };
  }

  root.TrainingCore = { create };
  if (typeof module !== 'undefined') module.exports = { create };
})(typeof window !== 'undefined' ? window : globalThis);
