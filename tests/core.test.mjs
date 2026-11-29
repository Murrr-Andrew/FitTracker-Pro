import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
const root = new URL('../', import.meta.url);
const program = JSON.parse(readFileSync(new URL('data/program.json', root)));
const core = createRequire(import.meta.url)('../core/core.js').create(program);
const weeks = Array.from({ length: program.weeks }, (_, i) => i + 1);
const NOW = Date.parse('2026-12-01T10:00:00Z');
const at = daysAgo => new Date(NOW - daysAgo * 86400000).toISOString();
const squat = program.days[0].slots[0];
const log = (week, weight, reps, n, daysAgo = 3) =>
  ({ dayId: 'A', week, seconds: 3600, finishedAt: at(daysAgo), sets: { squat: Array.from({ length: n }, () => ({ weight, reps })) } });

test('every session of every week fits the limit', () => {
  for (const w of weeks) for (const d of program.days)
    assert.ok(core.sessionMinutes(d.id, w) <= program.maxMinutes, `${d.id} week ${w}: ${core.sessionMinutes(d.id, w)}`);
});
test('phases cover all weeks once', () => {
  for (const w of weeks) assert.equal(program.phases.filter(p => w >= p.from && w <= p.to).length, 1);
});
test('volume grows gradually and deloads', () => {
  const total = w => program.days.reduce((s, d) => s + core.sessionSets(d.id, w), 0);
  assert.ok(total(1) < total(3) && total(3) < total(5) && total(5) < total(9));
  assert.ok(total(8) < total(7) && total(12) < total(11));
});
test('build phase gives about ten weekly sets to the big muscle groups', () => {
  const v = core.weeklySets(9);
  for (const m of ['quads', 'hams', 'chest', 'back', 'shoulders']) assert.ok(v[m] >= 9 && v[m] <= 20, `${m} ${v[m]}`);
});
test('all references, media and the generated file are in sync', () => {
  for (const d of program.days) for (const s of d.slots) assert.ok(core.exercise(s.ex), s.ex);
  for (const e of program.exercises) {
    if (e.alt) assert.ok(core.exercise(e.alt), e.alt);
    assert.ok(existsSync(new URL(`media/gif/${e.id}.gif`, root)), e.id);
    assert.ok(existsSync(new URL(`media/poster/${e.id}.png`, root)), e.id);
    for (const m of [...e.primary, ...e.secondary]) assert.ok(program.muscles[m], m);
  }
  const js = readFileSync(new URL('data/program.js', root), 'utf8');
  assert.deepEqual(JSON.parse(js.slice(js.indexOf('window.PROGRAM = ') + 17).trim().replace(/;$/, '')), program);
});
test('an alternative trains the same main muscle', () => {
  for (const e of program.exercises) if (e.alt)
    assert.ok(core.exercise(e.alt).primary.some(m => e.primary.includes(m)), e.id);
});
test('position follows completed sessions', () => {
  assert.deepEqual([core.position([]).week, core.position([]).dayId], [1, 'A']);
  const n = k => Array.from({ length: k }, () => ({}));
  assert.deepEqual([core.position(n(4)).week, core.position(n(4)).dayId], [2, 'B']);
  assert.equal(core.position(n(35)).finished, false);
  assert.equal(core.position(n(36)).finished, true);
  assert.equal(core.position(n(36), 2).week, 1);
});
test('weight: a new cycle starts lighter but keeps the history', () => {
  assert.equal(core.suggest(squat, 'squat', 1, [log(11, 75, 8, 4, 5)], NOW).weight, 60);
});
test('weight: start, up, same, down', () => {
  assert.equal(core.suggest(squat, 'squat', 1, [], NOW).weight, 40);
  assert.equal(core.suggest(squat, 'squat', 2, [log(1, 40, 12, 2)], NOW).weight, 42.5);
  assert.equal(core.suggest(squat, 'squat', 2, [log(1, 40, 11, 2)], NOW).weight, 40);
  assert.equal(core.suggest(squat, 'squat', 2, [log(1, 40, 8, 2)], NOW).weight, 37.5);
});
test('weight: an unfinished exercise does not go up', () => {
  assert.equal(core.suggest(squat, 'squat', 2, [log(1, 40, 12, 1)], NOW).weight, 40);
});
test('weight: deload is lighter and is not a base for the next block', () => {
  const h = [log(7, 60, 9, 3, 10)];
  assert.equal(core.suggest(squat, 'squat', 8, h, NOW).weight, 55);
  assert.equal(core.suggest(squat, 'squat', 9, [...h, log(8, 55, 10, 2, 3)], NOW).weight, 60);
});
test('weight: lighter after a break', () => {
  assert.equal(core.suggest(squat, 'squat', 5, [log(4, 50, 12, 3, 20)], NOW).weight, 45);
  assert.equal(core.suggest(squat, 'squat', 5, [log(4, 50, 12, 3, 40)], NOW).weight, 40);
});
test('ramp-up weights can be loaded on the bar', () => {
  const w = x => core.rampWeights('bench-press', x).map(r => r.weight);
  assert.deepEqual(w(35), [20, 25]);
  assert.deepEqual(w(60), [30, 45]);
  assert.deepEqual(w(20), [20, 20]);
});
test('backup: valid passes, broken is refused', () => {
  assert.equal(core.parseBackup(JSON.stringify({ app: 'fittracker', history: [log(1, 40, 10, 2)] })).history.length, 1);
  for (const bad of ['', '{}', '[]', 'null', JSON.stringify({ app: 'fittracker', history: [null] }),
    JSON.stringify({ app: 'fittracker', history: [{ ...log(1, 40, 10, 2), dayId: '<b>' }] }),
    JSON.stringify({ app: 'fittracker', history: [{ ...log(1, 40, 10, 2), sets: { squat: [{ weight: '1', reps: 2 }] } }] })])
    assert.equal(core.parseBackup(bad), null);
});
