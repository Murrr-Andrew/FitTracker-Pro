'use strict';
/* Helpers used by both pages. */
/* Storage can be blocked (private mode): the pages still open, without memory. */
const store = {
  get(k, fallback) {
    try { return JSON.parse(localStorage.getItem('ft2.' + k)) ?? fallback; } catch { return fallback; }
  },
  set(k, v) {
    try { localStorage.setItem('ft2.' + k, JSON.stringify(v)); return true; } catch { return false; }
  },
  del(k) { try { localStorage.removeItem('ft2.' + k); } catch { /* nothing to remove */ } },
};
const core = TrainingCore.create(window.PROGRAM, store.get('settings', null));
const P = core.program;
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const fmt = n => String(Math.round(n * 100) / 100).replace('.', ',');
const plural = (n, one, few, many) => {
  const d = n % 10, t = n % 100;
  return d === 1 && t !== 11 ? one : d > 1 && d < 5 && (t < 12 || t > 14) ? few : many;
};
const pad = n => String(n).padStart(2, '0');
const clock = s => {
  s = Math.max(0, Math.round(s));
  const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60;
  return (h ? h + ':' : '') + pad(m) + ':' + pad(s % 60);
};

const loadHistory = () =>
  core.parseBackup(JSON.stringify({ app: 'fittracker', history: store.get('history', []) }))?.history ?? [];
const loadCycle = h => Math.max(1, store.get('cycle', 1) || 1, ...h.map(x => x.cycle || 1));

const dose = (slot, week) => {
  const r = core.prescribe(slot, week);
  return `${r.sets} × ${r.range.join('–')}${r.unit === 'sec' ? ' с' : ''}`;
};
const art = id => `<span class="artbox"><picture><source media="(prefers-reduced-motion: reduce)" srcset="media/poster/${id}.png"><img class="art" src="media/gif/${id}.gif" alt="" width="480" height="480" loading="lazy"></picture></span>`;
const still = id => `<span class="artbox s"><img class="art" src="media/poster/${id}.png" alt="" width="480" height="480" loading="lazy"></span>`;
const X = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
const CHECK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';

function sheet(html, label) {
  const d = document.createElement('dialog');
  d.setAttribute('aria-label', label);
  d.innerHTML = `<div class="sheet"><div class="sheet-head"><button class="icon" data-close aria-label="Закрыть">${X}</button></div>${html}</div>`;
  d.addEventListener('click', e => { if (e.target === d || e.target.closest('[data-close]')) d.close(); });
  d.addEventListener('close', () => d.remove());
  document.body.append(d);
  d.showModal();
  return d;
}

function messageSheet(title, text) { sheet(`<h2>${esc(title)}</h2><p class="sub">${esc(text)}</p>`, title); }

function confirmSheet(title, text, action, run, danger = true) {
  const d = sheet(`<h2>${esc(title)}</h2><p class="sub">${esc(text)}</p><div class="stack sheet-actions">
    <button class="btn ${danger ? 'danger' : 'primary'}" data-go>${esc(action)}</button>
    <button class="btn" data-close>Отмена</button></div>`, title);
  $('[data-go]', d).onclick = () => { d.close(); run(); };
}

function exerciseSheet(id) {
  const e = core.exercise(id);
  const chips = (list, on) => list.map(m => `<span class="chip ${on}">${P.muscles[m]}</span>`).join('');
  const d = sheet(`<div class="big">${art(id)}</div><h2>${esc(e.name)}</h2>
    <p class="sub">${esc(e.en)} · ${esc(e.gear)}</p>
    <div class="chips" style="margin-top:12px">${chips(e.primary, 'on')}${chips(e.secondary, '')}</div>
    <h3>Техника</h3><ol>${e.cues.map(c => `<li>${esc(c)}</li>`).join('')}</ol>
    <h3>Не делай</h3><p>${esc(e.avoid)}</p>
    ${e.alt ? `<h3>Если занято</h3><button class="item chev" data-alt style="padding-left:0;padding-right:4px">${still(e.alt)}<span class="grow name">${esc(core.exercise(e.alt).name)}</span></button>` : ''}`, e.name);
  const alt = $('[data-alt]', d);
  if (alt) alt.onclick = () => { d.close(); exerciseSheet(e.alt); };
}
