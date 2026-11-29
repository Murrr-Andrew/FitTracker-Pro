// Drives both pages in headless Chrome from disk: node tests/e2e.mjs [folder for screenshots]
// Uses a throwaway profile; nothing is left running.
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';

const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const shots = process.argv[2];
if (shots) mkdirSync(shots, { recursive: true });
const root = new URL('../', import.meta.url).href;
const profile = mkdtempSync(join(tmpdir(), 'ft-e2e-'));
const chrome = spawn(CHROME, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--allow-file-access-from-files', 'about:blank'], { stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));
let failed = false;
try {
  const portFile = join(profile, 'DevToolsActivePort');
  for (let i = 0; i < 100 && !existsSync(portFile); i++) await sleep(100);
  await sleep(300);
  const port = readFileSync(portFile, 'utf8').split('\n')[0];
  const target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(t => t.type === 'page');
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise(r => { ws.onopen = r; });
  let id = 0; const wait = new Map(), errors = [];
  ws.onmessage = m => {
    const d = JSON.parse(m.data);
    if (d.id) { wait.get(d.id)(d); wait.delete(d.id); }
    if (d.method === 'Runtime.exceptionThrown') errors.push(d.params.exceptionDetails.exception?.description);
    if (d.method === 'Log.entryAdded' && d.params.entry.level === 'error') errors.push(d.params.entry.text);
  };
  const send = (method, params = {}) => new Promise(r => { wait.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
  const js = async code => {
    const r = (await send('Runtime.evaluate', { expression: code, returnByValue: true, awaitPromise: true })).result;
    if (r.exceptionDetails) throw new Error(code + '\n' + r.exceptionDetails.exception.description);
    return r.result.value;
  };
  const go = async path => { await send('Page.navigate', { url: root + path }); await sleep(900); };
  const click = async s => { await js(`document.querySelector(${JSON.stringify(s)}).click()`); await sleep(250); };
  const shot = async (name, full) => {
    if (!shots) return;
    await sleep(500);
    const r = await send('Page.captureScreenshot', full ? { captureBeyondViewport: true } : {});
    writeFileSync(join(shots, name + '.png'), Buffer.from(r.result.data, 'base64'));
  };
  const theme = v => send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: v }] });
  for (const d of ['Page', 'Runtime', 'Log']) await send(d + '.enable');
  const size = w => send('Emulation.setDeviceMetricsOverride', { width: w, height: 852, deviceScaleFactor: 2, mobile: true });
  await size(393); await theme('light');

  await go('index.html');
  for (const t of ['today', 'plan', 'library', 'progress']) {
    for (const w of [320, 393]) {
      await size(w); await click(`[data-tab=${t}]`);
      assert.ok(await js('document.documentElement.scrollWidth <= innerWidth'), `${t}: horizontal scroll at ${w}`);
      assert.equal(await js(`[...document.querySelectorAll('button:not(.weeks button),a.btn,input:not([hidden])')].filter(b => b.getClientRects().length && b.getBoundingClientRect().height < 44).length`), 0, `${t}: small targets`);
    }
    await shot('light-' + t);
  }
  await click('[data-tab=library]');
  assert.equal(await js(`document.querySelectorAll('#found .item').length`), 39);
  await click('[data-muscle=calves]');
  assert.equal(await js(`document.querySelectorAll('#found .item').length`), 2);
  await js(`(() => { const s = document.querySelector('.search'); s.value = 'нет такого'; s.dispatchEvent(new Event('input')); })()`);
  assert.match(await js(`document.querySelector('#found').innerText`), /Ничего не нашлось/);
  await click('[data-tab=plan]'); await click('[data-week="9"]');
  assert.match(await js('view.innerText'), /Неделя 9: Развитие/);
  await js(`document.querySelector('details').open = true`); await click('[data-ex=squat]'); await shot('light-exercise');
  assert.ok(await js(`document.querySelector('dialog .art').naturalWidth === 480`), 'gif loads');
  await click('dialog [data-alt]');
  assert.match(await js(`document.querySelector('dialog h2').innerText`), /Гакк/);
  await click('dialog [data-close]');
  assert.equal(await js(`document.querySelectorAll('dialog').length`), 0);

  await go('workout.html?day=A'); await shot('light-workout');
  await js(`document.querySelector('#ex0').scrollIntoView()`); await shot('light-set');
  assert.ok(await js('document.documentElement.scrollWidth <= innerWidth'), 'workout: horizontal scroll');
  await size(320); assert.ok(await js('document.documentElement.scrollWidth <= innerWidth'), 'workout: horizontal scroll at 320'); await size(393);
  await click('#ex0 [data-step=weight][data-dir="1"]');
  assert.deepEqual(await js(`[...document.querySelectorAll('#ex0 [data-field=weight]')].map(x => x.value)`), ['42,5', '42,5']);
  await js(`(() => { const x = document.querySelector('#ex0 [data-field=reps]'); x.value = 'abc'; x.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  assert.equal(await js(`document.querySelector('#ex0 [data-field=reps]').value`), '10', 'bad input is put back');
  await click('#ex0 [data-done][data-k="0"]');
  assert.equal(await js(`document.querySelector('#rest').hidden`), false); await shot('light-rest');
  await click('[data-rest="15"]');
  assert.match(await js(`document.querySelector('#rest-time').innerText`), /^02:4/);
  await go('workout.html?day=B');
  assert.match(await js('view.innerText'), /A · Присед и жим/, 'an open workout survives a reload');
  assert.equal(await js(`document.querySelector('#count').innerText`), '1/14');
  await click('[data-rest=skip]');
  await click('[data-swap="1"]');
  assert.match(await js(`document.querySelector('#ex1 h2').innerText`), /гантелей лёжа/i);
  const n = await js(`document.querySelectorAll('[data-done]').length`);
  for (let i = 1; i < n; i++) await js(`document.querySelectorAll('[data-done]')[${i}].click()`);
  assert.equal(await js(`document.querySelector('#count').innerText`), '14/14');
  assert.equal(await js(`document.querySelector('#rest').hidden`), true);
  await click('[data-finish]'); await shot('light-done');
  assert.match(await js('view.innerText'), /14\/14/);

  await go('index.html#progress');
  assert.match(await js('view.innerText'), /1 из 36/); await shot('light-progress-filled');
  await click('[data-session="0"]'); await shot('light-session'); await click('dialog [data-close]');
  await click('[data-tab=today]');
  assert.match(await js('view.innerText'), /Тренировка B/);
  await js(`importBackup({ target: { files: [new File(['{"app":"x"}'], 'a.json')], value: '' } })`); await sleep(200);
  assert.match(await js(`document.querySelector('dialog').innerText`), /не подошёл/);
  await click('dialog [data-close]');
  await js(`save(Array.from({ length: 36 }, (_, i) => ({ ...sessions[0], week: Math.floor(i / 3) + 1 })))`);
  assert.match(await js('view.innerText'), /Цикл завершён/);
  await click('[data-restart]'); await click('dialog [data-go]');
  assert.match(await js('view.innerText'), /Неделя 1 из 12/);
  await js(`localStorage.setItem('ft2.history', '{broken'); localStorage.setItem('ft2.active', '{"dayId":"A"}')`);
  await go('workout.html?day=C'); assert.match(await js('view.innerText'), /C · Выпады/, 'broken storage is ignored');

  await theme('dark'); await js('localStorage.clear()');
  await go('index.html'); await shot('dark-today'); await click('[data-tab=plan]'); await shot('dark-plan');
  await go('workout.html?day=B'); await js(`document.querySelector('#ex0').scrollIntoView()`); await shot('dark-set');
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 852, deviceScaleFactor: 1, mobile: false });
  await theme('light'); await go('index.html#plan'); await shot('desktop-plan');
  assert.deepEqual(errors, [], 'console errors');
  console.log('e2e: ok');
  ws.close();
} catch (e) { failed = true; console.error(e); } finally {
  chrome.kill(); await new Promise(r => { chrome.exitCode !== null ? r() : chrome.once('exit', r); });
  rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
process.exit(failed ? 1 : 0);
