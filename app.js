/* Tastet, diari de vins. Tot es guarda al dispositiu (IndexedDB). Sense servidors ni comptes. */
(() => {
'use strict';

/* ================= Utilitats ================= */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const norm = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2, 10));
const todayStr = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

const nf1 = new Intl.NumberFormat('ca-ES', { maximumFractionDigits: 1 });
const nfMoney = new Intl.NumberFormat('ca-ES', { style: 'currency', currency: 'EUR' });
const fmtScore = (n) => (n == null ? '–' : nf1.format(n));
const fmtDate = (s) => (s ? new Intl.DateTimeFormat('ca-ES', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(s + 'T12:00:00')) : '');
const fmtMonth = (s) => cap(new Intl.DateTimeFormat('ca-ES', { month: 'long', year: 'numeric' }).format(new Date((s || todayStr()) + 'T12:00:00')));

const TYPES = [
  { id: 'negre', label: 'Negre', color: '#8E1236' },
  { id: 'blanc', label: 'Blanc', color: '#DCC15A' },
  { id: 'rosat', label: 'Rosat', color: '#E58A94' },
  { id: 'escumos', label: 'Escumós', color: '#C6CE7A' },
  { id: 'dolc', label: 'Dolç o generós', color: '#B8731F' },
  { id: 'altre', label: 'Altre', color: '#7C6A74' }
];
const typeOf = (id) => TYPES.find((t) => t.id === id) || null;
const colorOf = (w) => (typeOf(w.type) || { color: '#8E1236' }).color;

const wordFor = (v) => {
  if (v == null) return 'Sense nota';
  if (v <= 2) return 'Per oblidar';
  if (v <= 4) return 'Fluix';
  if (v === 5) return 'Correcte';
  if (v === 6) return 'Bo';
  if (v === 7) return 'Molt bo';
  if (v === 8) return 'Excel·lent';
  if (v === 9) return 'Extraordinari';
  return 'Memorable';
};
/* Les notes antigues anaven de 0 a 5: les passa a 0 a 10. */
const to10 = (w) => {
  if (w.scale10) return false;
  if (w.rating != null) w.rating = Math.min(10, Math.round(w.rating * 2));
  w.scale10 = true;
  return true;
};

/* ================= Base de dades (IndexedDB) ================= */
const STORE = 'wines';
let db;
const openDB = () => new Promise((res, rej) => {
  const r = indexedDB.open('tastet', 1);
  r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: 'id' });
  r.onsuccess = () => res(r.result);
  r.onerror = () => rej(r.error);
});
const tx = (mode, fn) => new Promise((res, rej) => {
  const t = db.transaction(STORE, mode);
  const out = fn(t.objectStore(STORE));
  t.oncomplete = () => res(out && 'result' in out ? out.result : undefined);
  t.onerror = () => rej(t.error);
  t.onabort = () => rej(t.error);
});
const dbAll = () => tx('readonly', (s) => s.getAll());
const dbPut = (w) => tx('readwrite', (s) => s.put(w));
const dbDel = (id) => tx('readwrite', (s) => s.delete(id));
const dbClear = () => tx('readwrite', (s) => s.clear());

let wines = [];
const byId = (id) => wines.find((w) => w.id === id);

const store = {
  get: (k) => { try { return localStorage.getItem('tastet.' + k); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem('tastet.' + k, v); } catch { /* res */ } }
};

/* ================= Fotos ================= */
const urls = new Map();
function photoURL(w) {
  if (!w.photo) return null;
  const c = urls.get(w.id);
  if (c && c.blob === w.photo) return c.url;
  if (c) URL.revokeObjectURL(c.url);
  const url = URL.createObjectURL(w.photo);
  urls.set(w.id, { blob: w.photo, url });
  return url;
}
async function shrink(file, max = 1100, q = 0.82) {
  let bmp;
  try { bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }); }
  catch {
    bmp = await new Promise((res, rej) => {
      const img = new Image();
      img.onload = () => res(img);
      img.onerror = rej;
      img.src = URL.createObjectURL(file);
    });
  }
  const w0 = bmp.width || bmp.naturalWidth, h0 = bmp.height || bmp.naturalHeight;
  const s = Math.min(1, max / Math.max(w0, h0));
  const c = document.createElement('canvas');
  c.width = Math.round(w0 * s); c.height = Math.round(h0 * s);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  return new Promise((res) => c.toBlob((b) => res(b), 'image/jpeg', q));
}
const blobToDataURL = (b) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(b); });

/* ================= SVG ================= */
const ICONS = {
  back: '<path d="M15 5l-7 7 7 7"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>',
  edit: '<path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z"/><path d="M14 6l4 4"/>',
  diary: '<path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3z"/><path d="M5 17a3 3 0 0 1 3-3h11"/>',
  stats: '<path d="M5 20V11M12 20V4M19 20v-6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>'
};
const icon = (n) => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[n]}</svg>`;

const BOWL = 'M25 8C19 44 22 80 50 92C78 80 81 44 75 8Z';
let gid = 0;
/* level: nota de 0 a 10 (o null). Retorna un got SVG amb el vi a aquell nivell. */
function glass(level, color, { w = 48, sw = 3.5, live = false } = {}) {
  const id = 'gl' + (++gid);
  const f = level == null ? 0 : Math.max(0, Math.min(1, level / 10));
  const y = 92 - f * 76;
  return `<svg class="glass" viewBox="0 0 100 160" width="${w}" height="${Math.round(w * 1.6)}" aria-hidden="true">
    <defs><clipPath id="${id}"><path d="${BOWL}"/></clipPath></defs>
    <g clip-path="url(#${id})"><g class="liq" style="transform:translateY(${y}px)">
      <rect x="0" y="0" width="100" height="160" fill="${color}"/>
      <ellipse cx="50" cy="0" rx="46" ry="4" fill="#fff" fill-opacity=".22"/>
    </g></g>
    <path class="outline" d="${BOWL}" stroke-width="${sw}"/>
    <path class="outline" d="M50 92V143" stroke-width="${sw}"/>
    <ellipse class="outline" cx="50" cy="148" rx="24" ry="5" stroke-width="${sw}"/>
    <path class="shine" d="M31 22C30 40 32 56 40 70" stroke-width="${sw * 0.8}"/>
  </svg>`;
}
function bottle(color) {
  return `<svg class="bottle" viewBox="0 0 60 120" aria-hidden="true">
    <path d="M24 4h12v22c0 6 10 10 10 24v62a4 4 0 0 1-4 4H18a4 4 0 0 1-4-4V50c0-14 10-18 10-24z" fill="${color}"/>
    <rect x="18" y="66" width="24" height="34" rx="2" fill="#fff" fill-opacity=".16"/>
  </svg>`;
}

/* ================= Avisos i diàlegs ================= */
let toastT;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastT);
  toastT = setTimeout(() => t.classList.remove('show'), 2600);
}
function ask({ title, text, ok = 'D\'acord', cancel = 'Cancel·la', danger = false }) {
  return new Promise((res) => {
    const d = $('#dlg');
    d.innerHTML = `<form method="dialog" class="box"><h2 class="display">${esc(title)}</h2><p>${esc(text)}</p>
      <div class="acts"><button class="btn ghost" value="no">${esc(cancel)}</button><button class="btn ${danger ? 'danger' : ''}" value="yes">${esc(ok)}</button></div></form>`;
    d.onclose = () => res(d.returnValue === 'yes');
    d.returnValue = 'no';
    if (d.showModal) d.showModal(); else res(window.confirm(title + '\n' + text));
  });
}

/* ================= Cerca al web ================= */
function searchLinks(w) {
  const words = [w.name, w.producer].filter(Boolean).join(' ').trim();
  const q = [words, w.vintage].filter(Boolean).join(' ').trim();
  const ready = !!words;
  const slug = encodeURIComponent(words.toLowerCase()).replace(/%20/g, '+');
  return [
    { label: 'Vivino', url: 'https://www.vivino.com/search/wines?q=' + encodeURIComponent(q), ready },
    { label: 'Wine-Searcher', url: 'https://www.wine-searcher.com/find/' + slug + (w.vintage ? '/' + w.vintage : ''), ready },
    { label: 'Google', url: 'https://www.google.com/search?q=' + encodeURIComponent(q + ' vi'), ready }
  ];
}
const linkHTML = (links) => links.map((l) =>
  `<a href="${l.ready ? esc(l.url) : '#'}" target="_blank" rel="noopener noreferrer" data-s="${esc(l.label)}" ${l.ready ? '' : 'aria-disabled="true"'}>${esc(l.label)}</a>`).join('');

/* ================= Router ================= */
const view = $('#view');
const ui = { q: '', type: '', sort: 'recent' };
let lastRoute = '';
let homeScroll = 0;

function setTabs(show, active) {
  const t = $('#tabs');
  t.hidden = !show;
  if (!show) return;
  t.innerHTML = `
    <a class="tab" href="#/" ${active === 'home' ? 'aria-current="page"' : ''}>${icon('diary')}<span>Diari</span></a>
    <a class="tab-add" href="#/new" aria-label="Afegeix un vi">${icon('plus')}</a>
    <a class="tab" href="#/stats" ${active === 'stats' ? 'aria-current="page"' : ''}>${icon('stats')}<span>Resum</span></a>`;
}
const goBack = () => { if (history.length > 1 && lastRoute) history.back(); else location.hash = '#/'; };

function route() {
  const h = location.hash.replace(/^#/, '') || '/';
  const seg = h.split('/').filter(Boolean);
  if (lastRoute === '/' || lastRoute === '') homeScroll = window.scrollY;
  const prev = lastRoute;
  lastRoute = h;
  try {
    if (!seg.length) { renderHome(); window.scrollTo(0, prev && prev !== '/' ? homeScroll : 0); return; }
    if (seg[0] === 'stats') renderStats();
    else if (seg[0] === 'settings') renderSettings();
    else if (seg[0] === 'new') renderForm(null);
    else if (seg[0] === 'edit' && byId(seg[1])) renderForm(seg[1]);
    else if (seg[0] === 'wine' && byId(seg[1])) renderDetail(seg[1]);
    else { location.replace('#/'); return; }
  } catch (e) { console.error(e); view.innerHTML = '<div class="page"><h1 class="display">Alguna cosa ha fallat</h1><p class="muted">Torna a obrir l\'app. Les teves dades no s\'han perdut.</p></div>'; }
  window.scrollTo(0, 0);
}

/* ================= Diari ================= */
function renderHome() {
  setTabs(true, 'home');
  view.innerHTML = `
  <div class="page">
    <div class="head">
      <div><h1 class="display">El meu diari</h1><p class="muted" id="count"></p></div>
      <a class="icon-btn" href="#/settings" aria-label="Còpia de seguretat i ajustos">${icon('gear')}</a>
    </div>
    <div class="search">${icon('search')}<input id="q" type="search" placeholder="Cerca per nom, celler, regió o raïm" autocomplete="off" value="${esc(ui.q)}" aria-label="Cerca"></div>
    <div class="chips" id="chips" role="group" aria-label="Filtra per tipus"></div>
    <div class="listbar"><span class="muted small" id="found"></span>
      <select class="sort" id="sort" aria-label="Ordena">
        <option value="recent">Més recents</option><option value="rating">Millor nota</option><option value="name">Nom</option>
      </select></div>
    <div id="list"></div>
  </div>`;
  $('#sort').value = ui.sort;
  $('#q').addEventListener('input', (e) => { ui.q = e.target.value; updateList(); });
  $('#sort').addEventListener('change', (e) => { ui.sort = e.target.value; updateList(); });
  $('#chips').addEventListener('click', (e) => {
    const b = e.target.closest('[data-type]'); if (!b) return;
    ui.type = ui.type === b.dataset.type ? '' : b.dataset.type;
    updateList();
  });
  updateList();
}

function rowHTML(w) {
  const url = photoURL(w);
  const t = typeOf(w.type);
  const sub = [w.producer, w.vintage].filter(Boolean).join(', ');
  const where = [w.region, t && t.id !== 'altre' ? t.label : ''].filter(Boolean).join(', ');
  return `<a class="row" href="#/wine/${esc(w.id)}">
    <div class="thumb">${url ? `<img src="${url}" alt="" loading="lazy">` : bottle(colorOf(w))}</div>
    <div><div class="name">${esc(w.name)}</div>${sub ? `<div class="sub">${esc(sub)}</div>` : ''}${where ? `<div class="where">${esc(where)}</div>` : ''}</div>
    <div class="score">${glass(w.rating, colorOf(w), { w: 22, sw: 6 })}<b>${fmtScore(w.rating)}</b></div>
  </a>`;
}

function updateList() {
  const used = new Set(wines.map((w) => w.type));
  $('#count').textContent = wines.length ? `${wines.length} ${wines.length === 1 ? 'vi apuntat' : 'vins apuntats'}` : 'Encara no hi ha cap vi';
  $('#chips').innerHTML = TYPES.filter((t) => used.has(t.id) || ui.type === t.id).map((t) =>
    `<button class="chip" data-type="${t.id}" aria-pressed="${ui.type === t.id}"><i style="--c:${t.color}"></i>${esc(t.label)}</button>`).join('');
  $('#chips').hidden = !wines.length;
  $('.listbar').hidden = !wines.length;
  $('.search').hidden = !wines.length;

  const q = norm(ui.q.trim());
  let list = wines.filter((w) => (!ui.type || w.type === ui.type) &&
    (!q || norm([w.name, w.producer, w.region, w.country, w.grapes, w.place, w.notes, w.vintage].join(' ')).includes(q)));

  const dateKey = (w) => (w.tastedAt || '') + '|' + (w.createdAt || '');
  if (ui.sort === 'rating') list.sort((a, b) => (b.rating ?? -1) - (a.rating ?? -1) || dateKey(b).localeCompare(dateKey(a)));
  else if (ui.sort === 'name') list.sort((a, b) => a.name.localeCompare(b.name, 'ca'));
  else list.sort((a, b) => dateKey(b).localeCompare(dateKey(a)));

  const box = $('#list');
  $('#found').textContent = (q || ui.type) ? `${list.length} ${list.length === 1 ? 'resultat' : 'resultats'}` : '';

  if (!wines.length) {
    box.innerHTML = `<div class="empty">${glass(7, '#8E1236', { w: 64, sw: 3 })}
      <h2 class="display">El primer got</h2>
      <p>Fes una foto a l'etiqueta del vi que estàs bevent i apunta-hi la nota.</p>
      <a class="btn" href="#/new">Afegeix un vi</a></div>`;
    return;
  }
  if (!list.length) { box.innerHTML = '<div class="empty"><p>Cap vi coincideix amb la cerca.</p></div>'; return; }

  if (ui.sort === 'recent') {
    let cur = '';
    box.innerHTML = list.map((w) => {
      const m = fmtMonth(w.tastedAt);
      const head = m !== cur ? `<div class="month">${esc(m)}</div>` : '';
      cur = m;
      return head + rowHTML(w);
    }).join('');
  } else box.innerHTML = list.map(rowHTML).join('');
}

/* ================= Detall ================= */
function renderDetail(id) {
  const w = byId(id);
  setTabs(false);
  const t = typeOf(w.type), color = colorOf(w), url = photoURL(w);
  const fact = (k, v, cls = '') => (v ? `<div><dt>${k}</dt><dd class="${cls}">${esc(v)}</dd></div>` : '');
  const facts = [
    fact('DO o regió', w.region), fact('País', w.country), fact('Raïms', w.grapes),
    fact('Alcohol', w.abv != null ? nf1.format(w.abv) + ' %' : ''),
    fact('Puntuació general', w.generalRating),
    fact('Característiques', w.profile, 'long')
  ].join('');
  const mine = [
    fact('Data', fmtDate(w.tastedAt)), fact('Lloc', w.place),
    fact('Preu', w.price != null ? nfMoney.format(w.price) : ''),
    fact('Repetiria', w.rebuy === 'si' ? 'Sí, el tornaria a comprar' : w.rebuy === 'no' ? 'No el tornaria a comprar' : '')
  ].join('');
  const where = [w.region, w.country].filter(Boolean).join(', ');

  view.innerHTML = `
  <div class="ohero" style="--c:${color}">
    ${url ? `<img class="ohero-bg" src="${url}" alt="">` : ''}
    <div class="bar"><button class="icon-btn" id="back" aria-label="Enrere">${icon('back')}</button>
      <a class="icon-btn" href="#/edit/${esc(w.id)}" aria-label="Edita el vi">${icon('edit')}</a></div>
  </div>
  <article class="ocard">
    <div class="ocard-photo">${url ? `<img src="${url}" alt="Etiqueta de ${esc(w.name)}">` : bottle(color)}</div>
    ${w.producer ? `<p class="oprod">${esc(w.producer)}</p>` : ''}
    <h1 class="oname">${esc(w.name)}</h1>
    <div class="ometa">
      ${w.vintage ? `<span class="pill year">${w.vintage}</span>` : ''}
      ${t ? `<span class="pill type"><i style="--c:${t.color}"></i>${esc(t.label)}</span>` : ''}
    </div>
    ${where ? `<p class="oregion">${esc(where)}</p>` : ''}
    <div class="oscore">
      ${glass(w.rating, color, { w: 40, sw: 4 })}
      ${w.rating != null
        ? `<div class="big num">${fmtScore(w.rating)}<small> / 10</small></div><div class="word">La meva nota<br><b>${wordFor(w.rating)}</b></div>`
        : `<div class="word">Encara no li has posat nota</div>`}
    </div>
    <a class="btn block" href="#/edit/${esc(w.id)}">${w.rating != null || w.notes ? 'Edita la meva cata' : 'Puntua aquest vi'}</a>
  </article>
  <div class="page sub" style="padding-top:4px">
    <section class="section">
      <h2 class="display">La meva cata</h2>
      ${w.notes ? `<p class="notes">${esc(w.notes)}</p>` : '<p class="muted">Encara no has descrit aquest vi.</p>'}
      ${mine ? `<dl class="facts" style="margin-top:14px">${mine}</dl>` : ''}
    </section>
    <section class="section">
      <h2 class="display">Fitxa del vi</h2>
      ${facts ? `<dl class="facts">${facts}</dl>` : '<p class="muted">Encara no hi ha dades del vi. Busca\'l al web i copia\'n les característiques.</p>'}
      <div class="lookup" style="margin-top:16px"><p>Busca'l al web</p><div class="links">${linkHTML(searchLinks(w))}</div></div>
      <p style="margin-top:14px"><a class="link" href="#/edit/${esc(w.id)}">${facts ? 'Edita la fitxa' : 'Omple la fitxa'}</a></p>
    </section>
  </div>`;
  $('#back').addEventListener('click', goBack);
}

/* ================= Formulari ================= */
const BLANK = () => ({ id: uid(), name: '', producer: '', vintage: null, type: 'negre', region: '', country: '', grapes: '', abv: null,
  profile: '', generalRating: '', rating: null, scale10: true, rebuy: '', notes: '',
  price: null, place: '', tastedAt: todayStr(), photo: null, createdAt: new Date().toISOString() });

function renderForm(id) {
  setTabs(false);
  const editing = !!id;
  const d = editing ? { ...byId(id) } : BLANK();
  let previewURL = null;

  const typeChips = TYPES.map((t) =>
    `<button type="button" class="chip" role="radio" data-type="${t.id}" aria-checked="${d.type === t.id}"><i style="--c:${t.color}"></i>${esc(t.label)}</button>`).join('');
  const txt = (k, label, extra = '') => `<label class="field"><span>${label}</span><input name="${k}" type="text" value="${esc(d[k] ?? '')}" ${extra}></label>`;

  view.innerHTML = `
  <div class="topbar"><button class="icon-btn" id="back" aria-label="Enrere">${icon('back')}</button>
    <div class="title">${editing ? 'Edita el vi' : 'Vi nou'}</div><span class="spacer"></span></div>
  <form class="page sub" id="form" novalidate autocomplete="off">
    <section>
      <div class="photo-box">
        <div class="photo-prev" id="prev"></div>
        <div class="photo-actions">
          <button type="button" class="btn" id="cam"></button>
          <button type="button" class="btn ghost" id="gal">Tria de la galeria</button>
          <button type="button" class="btn ghost" id="nophoto" hidden>Treu la foto</button>
          <input type="file" id="f-cam" accept="image/*" capture="environment">
          <input type="file" id="f-gal" accept="image/*">
        </div>
      </div>
    </section>
    <section class="section" style="margin-top:8px">
      <label class="field" id="fld-name"><span>Nom del vi</span><input name="name" type="text" value="${esc(d.name)}" autocapitalize="words" required><div class="err" hidden>Escriu el nom del vi.</div></label>
      <div class="row2">
        <label class="field"><span>Anyada</span><input name="vintage" type="text" inputmode="numeric" maxlength="4" value="${d.vintage ?? ''}" placeholder="2021"></label>
        ${txt('producer', 'Celler o elaborador', 'autocapitalize="words"')}
      </div>
      <div class="lookup"><p>Busca'l al web i copia'n les dades a la fitxa de sota.</p><div class="links" id="links"></div></div>
    </section>

    <section class="section">
      <h2 class="display">La meva cata</h2>
      <div class="rate10" id="rate"></div>
      <label class="field"><span>Descripció de la cata</span><textarea name="notes" rows="5" placeholder="Com l'has trobat? Aromes, gust, amb què l'has acompanyat…">${esc(d.notes)}</textarea></label>
      <div class="row2">
        <label class="field"><span>Data</span><input name="tastedAt" type="date" value="${esc(d.tastedAt || '')}"></label>
        <label class="field"><span>Preu</span><span class="suffix" data-suffix="€" style="margin:0"><input name="price" type="text" inputmode="decimal" value="${d.price != null ? String(d.price).replace('.', ',') : ''}"></span></label>
      </div>
      ${txt('place', 'On l\'has comprat o begut', 'autocapitalize="words"')}
      <div class="field"><span>El tornaries a comprar?</span>
        <div class="chips wrap" id="rebuy" role="radiogroup" aria-label="El tornaries a comprar?">
          <button type="button" class="chip" role="radio" data-v="si" aria-checked="${d.rebuy === 'si'}">Sí</button>
          <button type="button" class="chip" role="radio" data-v="no" aria-checked="${d.rebuy === 'no'}">No</button>
        </div></div>
    </section>

    <section class="section">
      <h2 class="display">Fitxa del vi</h2>
      <div class="chips wrap" id="types" role="radiogroup" aria-label="Tipus de vi">${typeChips}</div>
      <div class="row2">${txt('region', 'DO o regió', 'autocapitalize="words"')}${txt('country', 'País', 'autocapitalize="words"')}</div>
      ${txt('grapes', 'Raïms', 'placeholder="Garnatxa, carinyena…"')}
      <div class="row2">
        <label class="field"><span>Alcohol</span><span class="suffix" data-suffix="%" style="margin:0"><input name="abv" type="text" inputmode="decimal" value="${d.abv != null ? String(d.abv).replace('.', ',') : ''}"></span></label>
        ${txt('generalRating', 'Puntuació general', 'placeholder="Vivino 4,2"')}
      </div>
      <label class="field"><span>Característiques, criança, maridatge</span><textarea name="profile">${esc(d.profile)}</textarea></label>
    </section>
    ${editing ? '<p style="margin-top:36px"><button type="button" class="link danger" id="del">Elimina aquest vi</button></p>' : ''}
  </form>
  <div class="savebar"><button class="btn block" id="save">${editing ? 'Desa els canvis' : 'Desa el vi'}</button></div>`;

  const form = $('#form');
  const val = (n) => form.elements[n].value.trim();

  /* foto */
  const drawPhoto = () => {
    if (previewURL) { URL.revokeObjectURL(previewURL); previewURL = null; }
    if (d.photo) previewURL = URL.createObjectURL(d.photo);
    $('#prev').innerHTML = previewURL ? `<img src="${previewURL}" alt="Foto de l'etiqueta">` : bottle(colorOf(d));
    $('#cam').textContent = d.photo ? 'Fes una altra foto' : 'Fes una foto';
    $('#nophoto').hidden = !d.photo;
  };
  drawPhoto();
  const pick = async (e) => {
    const f = e.target.files[0]; e.target.value = '';
    if (!f) return;
    try { d.photo = await shrink(f); drawPhoto(); } catch { toast('No he pogut llegir la foto. Prova-ho amb una altra.'); }
  };
  $('#cam').addEventListener('click', () => $('#f-cam').click());
  $('#gal').addEventListener('click', () => $('#f-gal').click());
  $('#f-cam').addEventListener('change', pick);
  $('#f-gal').addEventListener('change', pick);
  $('#nophoto').addEventListener('click', () => { d.photo = null; drawPhoto(); });

  /* enllaços de cerca */
  const drawLinks = () => {
    $('#links').innerHTML = linkHTML(searchLinks({ name: val('name'), producer: val('producer'), vintage: val('vintage') }));
  };
  drawLinks();
  $('#links').addEventListener('click', (e) => { const a = e.target.closest('a'); if (a && a.getAttribute('aria-disabled') === 'true') e.preventDefault(); });
  ['name', 'producer', 'vintage'].forEach((n) => form.elements[n].addEventListener('input', () => {
    drawLinks();
    if (n === 'name') { $('#fld-name').classList.remove('invalid'); $('#fld-name .err').hidden = true; }
  }));

  /* nota de 0 a 10 */
  const rate = $('#rate');
  function drawRate() {
    rate.innerHTML = `
      <div class="rate-top">${glass(d.rating, colorOf(d), { w: 64, sw: 3.2 })}
        <div class="rate-read"><div class="rate-num num">${d.rating == null ? '–' : d.rating}<small>/ 10</small></div>
        <div class="rate-word">${wordFor(d.rating)}</div></div></div>
      <div class="scale" role="radiogroup" aria-label="La meva nota del 0 al 10">${Array.from({ length: 11 }, (_, i) =>
        `<button type="button" class="sc" role="radio" data-v="${i}" aria-checked="${d.rating === i}">${i}</button>`).join('')}</div>
      <p class="rate-help">${d.rating == null ? 'Toca un número per posar-li nota.' : 'Toca la mateixa nota per treure-la.'}</p>`;
  }
  rate.addEventListener('click', (e) => {
    const b = e.target.closest('.sc'); if (!b) return;
    const v = +b.dataset.v;
    d.rating = d.rating === v ? null : v;
    drawRate();
    const again = $(`.sc[data-v="${v}"]`, rate); if (again) again.focus();
  });
  drawRate();

  /* tipus i repetiria */
  $('#types').addEventListener('click', (e) => {
    const b = e.target.closest('[data-type]'); if (!b) return;
    d.type = b.dataset.type;
    $$('#types .chip').forEach((c) => c.setAttribute('aria-checked', String(c.dataset.type === d.type)));
    drawRate();
    if (!d.photo) drawPhoto();
  });
  $('#rebuy').addEventListener('click', (e) => {
    const b = e.target.closest('[data-v]'); if (!b) return;
    d.rebuy = d.rebuy === b.dataset.v ? '' : b.dataset.v;
    $$('#rebuy .chip').forEach((c) => c.setAttribute('aria-checked', String(c.dataset.v === d.rebuy)));
  });

  /* desar */
  const num = (s) => { const n = parseFloat(String(s).replace(',', '.')); return Number.isFinite(n) ? n : null; };
  $('#save').addEventListener('click', async () => {
    if (!val('name')) {
      $('#fld-name').classList.add('invalid'); $('#fld-name .err').hidden = false;
      form.elements.name.focus(); form.elements.name.scrollIntoView({ block: 'center', behavior: 'smooth' });
      return;
    }
    const v = parseInt(val('vintage'), 10);
    Object.assign(d, {
      name: val('name'), producer: val('producer'), vintage: v >= 1800 && v <= 2100 ? v : null,
      region: val('region'), country: val('country'), grapes: val('grapes'), abv: num(val('abv')),
      generalRating: val('generalRating'), profile: val('profile'), notes: val('notes'),
      tastedAt: val('tastedAt') || todayStr(), price: num(val('price')), place: val('place'),
      scale10: true, updatedAt: new Date().toISOString()
    });
    try {
      await dbPut(d);
      const i = wines.findIndex((w) => w.id === d.id);
      if (i >= 0) wines[i] = d; else wines.push(d);
      if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
      toast(editing ? 'Canvis desats' : 'Vi desat');
      if (previewURL) URL.revokeObjectURL(previewURL);
      if (!editing && wines.length % 10 === 0) setTimeout(() => toast('Ja en tens ' + wines.length + '. Fes una còpia de seguretat als ajustos.'), 2800);
      location.replace('#/wine/' + d.id);
    } catch (e) {
      console.error(e);
      toast('No s\'ha pogut desar. Mira que el mòbil tingui espai lliure.');
    }
  });
  $('#back').addEventListener('click', goBack);

  const del = $('#del');
  if (del) del.addEventListener('click', async () => {
    const ok = await ask({ title: 'Eliminar aquest vi?', text: 'S\'esborraran la fitxa, la foto i la teva cata. No es pot desfer.', ok: 'Elimina', danger: true });
    if (!ok) return;
    await dbDel(d.id);
    wines = wines.filter((w) => w.id !== d.id);
    const c = urls.get(d.id); if (c) { URL.revokeObjectURL(c.url); urls.delete(d.id); }
    toast('Vi eliminat');
    location.replace('#/');
  });
}

/* ================= Resum ================= */
function renderStats() {
  setTabs(true, 'stats');
  const rated = wines.filter((w) => w.rating != null);
  const avg = rated.length ? rated.reduce((a, w) => a + w.rating, 0) / rated.length : null;
  const priced = wines.filter((w) => w.price != null);
  const spent = priced.reduce((a, w) => a + w.price, 0);
  const rebuyN = wines.filter((w) => w.rebuy === 'si').length;

  const head = `<div class="head"><div><h1 class="display">Resum</h1></div>
    <a class="icon-btn" href="#/settings" aria-label="Còpia de seguretat i ajustos">${icon('gear')}</a></div>`;
  if (!wines.length) {
    view.innerHTML = `<div class="page">${head}<div class="empty">${glass(4, '#8E1236', { w: 64, sw: 3 })}<h2 class="display">Encara no hi ha res a resumir</h2><p>Quan hagis apuntat uns quants vins, aquí hi veuràs les teves preferències.</p><a class="btn" href="#/new">Afegeix un vi</a></div></div>`;
    return;
  }

  let lede = `Has apuntat <b>${wines.length}</b> ${wines.length === 1 ? 'vi' : 'vins'}`;
  lede += avg != null ? `, amb una nota mitjana de <b>${fmtScore(Math.round(avg * 10) / 10)}</b> sobre 10` : '';
  lede += priced.length ? `. Hi has gastat <b>${nfMoney.format(spent)}</b>` : '';
  lede += rebuyN ? ` i en tornaries a comprar <b>${rebuyN}</b>` : '';
  lede += '.';

  const group = (keyFn) => {
    const m = new Map();
    wines.forEach((w) => keyFn(w).forEach((k) => { if (!k) return; const e = m.get(k) || { k, n: 0, sum: 0, r: 0 }; e.n++; if (w.rating != null) { e.sum += w.rating; e.r++; } m.set(k, e); }));
    return [...m.values()].sort((a, b) => b.n - a.n || a.k.localeCompare(b.k, 'ca'));
  };
  const bars = (arr, colorFn) => {
    const max = Math.max(...arr.map((e) => e.n), 1);
    return `<div class="bars">${arr.map((e) => `<div class="brow"><span class="t" title="${esc(e.k)}">${esc(e.label || e.k)}</span>
      <span class="track"><div class="fill" style="width:${(e.n / max) * 100}%;${colorFn ? '--c:' + colorFn(e) : ''}"></div></span><span class="n">${e.n}</span></div>`).join('')}</div>`;
  };

  const byType = group((w) => [w.type]).map((e) => ({ ...e, label: (typeOf(e.k) || { label: e.k }).label }));
  const byRegion = group((w) => [w.region ? w.region.trim() : '']).slice(0, 6);
  const byGrape = group((w) => (w.grapes || '').split(/[,;/]+/).map((g) => g.trim()).filter(Boolean)
    .map((g) => cap(g.toLowerCase()))).slice(0, 6);
  const top = [...rated].sort((a, b) => b.rating - a.rating || (b.tastedAt || '').localeCompare(a.tastedAt || '')).slice(0, 5);

  const hist = Array.from({ length: 11 }, (_, i) => ({ v: i, n: rated.filter((w) => Math.round(w.rating) === i).length }));
  const hmax = Math.max(...hist.map((h) => h.n), 1);

  view.innerHTML = `<div class="page">${head}
    <p class="lede">${lede}</p>
    <section class="section"><h2 class="display">Per tipus</h2>${bars(byType, (e) => (typeOf(e.k) || { color: '#7C6A74' }).color)}</section>
    ${rated.length ? `<section class="section"><h2 class="display">Com puntues</h2>
      <div class="histo" role="img" aria-label="Nombre de vins per nota">${hist.map((h) => `<div><i data-n="${h.n}" style="height:${(h.n / hmax) * 100}%" title="${h.n} ${h.n === 1 ? 'vi' : 'vins'} amb ${fmtScore(h.v)}"></i></div>`).join('')}</div>
      <div class="histo-x">${hist.map((h) => `<span>${fmtScore(h.v)}</span>`).join('')}</div></section>` : ''}
    ${top.length ? `<section class="section"><h2 class="display">Els millors</h2>${top.map((w) => `<a class="top-row" href="#/wine/${esc(w.id)}"><div><div class="name">${esc(w.name)}</div><div class="sub">${esc([w.producer, w.vintage].filter(Boolean).join(', '))}</div></div><b>${fmtScore(w.rating)}</b></a>`).join('')}</section>` : ''}
    ${byRegion.length ? `<section class="section"><h2 class="display">Regions i DO</h2>${bars(byRegion)}</section>` : ''}
    ${byGrape.length ? `<section class="section"><h2 class="display">Raïms</h2>${bars(byGrape)}</section>` : ''}
  </div>`;
}

/* ================= Ajustos i còpies ================= */
const csvCell = (v) => { const s = v == null ? '' : String(v); return /[";\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
const decComma = (n) => (n == null ? '' : String(n).replace('.', ','));
async function deliver(blob, name) {
  const file = new File([blob], name, { type: blob.type });
  if (navigator.canShare && navigator.canShare({ files: [file] }) && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent)) {
    try { await navigator.share({ files: [file], title: name }); return true; }
    catch (e) { if (e && e.name === 'AbortError') return false; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  return true;
}
async function exportJSON() {
  const out = [];
  for (const w of wines) out.push({ ...w, photo: w.photo ? await blobToDataURL(w.photo) : null });
  const blob = new Blob([JSON.stringify({ app: 'tastet', version: 1, exportedAt: new Date().toISOString(), wines: out })], { type: 'application/json' });
  if (await deliver(blob, `tastet-copia-${todayStr()}.json`)) { store.set('lastBackup', new Date().toISOString()); toast('Còpia preparada'); renderSettings(); }
}
async function exportCSV() {
  const cols = ['Nom', 'Elaborador', 'Anyada', 'Tipus', 'DO o regió', 'País', 'Raïms', 'Alcohol %', 'Puntuació general', 'Característiques', 'Data', 'La meva nota (0-10)', 'Preu €', 'Lloc', 'El tornaria a comprar', 'Descripció de la cata'];
  const rows = [...wines].sort((a, b) => (b.tastedAt || '').localeCompare(a.tastedAt || '')).map((w) => [
    w.name, w.producer, w.vintage, (typeOf(w.type) || {}).label, w.region, w.country, w.grapes, decComma(w.abv), w.generalRating, w.profile,
    w.tastedAt, w.rating, decComma(w.price), w.place, w.rebuy === 'si' ? 'Sí' : w.rebuy === 'no' ? 'No' : '', w.notes
  ].map(csvCell).join(';'));
  const blob = new Blob(['\ufeff' + [cols.join(';'), ...rows].join('\r\n')], { type: 'text/csv;charset=utf-8' });
  if (await deliver(blob, `tastet-vins-${todayStr()}.csv`)) toast('Full de càlcul preparat');
}
async function importJSON(file) {
  try {
    const data = JSON.parse(await file.text());
    if (!data || !Array.isArray(data.wines)) throw new Error('format');
    let added = 0, skipped = 0;
    for (const raw of data.wines) {
      if (!raw || !raw.name) continue;
      const w = { ...BLANK(), scale10: false, ...raw, id: raw.id || uid() };
      to10(w);
      w.photo = raw.photo ? await (await fetch(raw.photo)).blob() : null;
      const cur = byId(w.id);
      if (cur && (cur.updatedAt || cur.createdAt || '') >= (w.updatedAt || w.createdAt || '')) { skipped++; continue; }
      await dbPut(w);
      const i = wines.findIndex((x) => x.id === w.id);
      if (i >= 0) wines[i] = w; else wines.push(w);
      added++;
    }
    toast(`${added} ${added === 1 ? 'vi recuperat' : 'vins recuperats'}${skipped ? `, ${skipped} ja hi eren` : ''}`);
    renderSettings();
  } catch (e) {
    console.error(e);
    toast('Aquest fitxer no és una còpia de Tastet.');
  }
}

function renderSettings() {
  setTabs(false);
  const last = store.get('lastBackup');
  let when = 'Encara no n\'has fet cap.';
  if (last) {
    const days = Math.floor((Date.now() - new Date(last)) / 86400000);
    when = days <= 0 ? 'L\'última còpia és d\'avui.' : `L'última còpia és de fa ${days} ${days === 1 ? 'dia' : 'dies'}.`;
  }
  view.innerHTML = `
  <div class="topbar"><button class="icon-btn" id="back" aria-label="Enrere">${icon('back')}</button><div class="title">Còpia i ajustos</div><span class="spacer"></span></div>
  <div class="page sub">
    <section class="section" style="margin-top:8px">
      <h2 class="display">Còpia de seguretat</h2>
      <p class="note">Els vins i les fotos es guarden només en aquest dispositiu. Si canvies de mòbil o esborres les dades del navegador, es perdrien. Fes-ne una còpia de tant en tant.</p>
      <p class="note"><b>${esc(when)}</b></p>
      <div class="stack" style="margin-top:16px">
        <button class="btn" id="exp">Desa una còpia amb fotos</button>
        <label class="btn ghost" style="cursor:pointer">Recupera una còpia<input id="imp" type="file" accept=".json,application/json" hidden></label>
        <button class="btn ghost" id="csv">Exporta a full de càlcul (CSV)</button>
      </div>
    </section>
    <section class="section">
      <h2 class="display">Tenir-la com una app</h2>
      <p class="note">A l'iPhone: obre-la amb Safari, toca Comparteix i després Afegeix a la pantalla d'inici.</p>
      <p class="note">A Android: obre-la amb Chrome, toca el menú dels tres punts i després Instal·la l'aplicació.</p>
    </section>
    <section class="section">
      <h2 class="display">Esborra-ho tot</h2>
      <p class="note">Elimina tots els vins d'aquest dispositiu. Fes abans una còpia si en vols conservar alguna cosa.</p>
      <p style="margin-top:12px"><button class="link danger" id="wipe">Esborra tots els vins</button></p>
    </section>
    <p class="note" style="margin-top:40px">Tastet 1.1</p>
  </div>`;
  $('#back').addEventListener('click', goBack);
  $('#exp').addEventListener('click', exportJSON);
  $('#csv').addEventListener('click', exportCSV);
  $('#imp').addEventListener('change', (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) importJSON(f); });
  $('#wipe').addEventListener('click', async () => {
    if (!wines.length) { toast('No hi ha cap vi per esborrar.'); return; }
    const ok = await ask({ title: 'Esborrar tots els vins?', text: `S'eliminaran ${wines.length} vins amb les seves fotos i valoracions. No es pot desfer.`, ok: 'Esborra-ho tot', danger: true });
    if (!ok) return;
    await dbClear(); wines = [];
    urls.forEach((c) => URL.revokeObjectURL(c.url)); urls.clear();
    toast('Tots els vins s\'han esborrat');
    location.hash = '#/';
  });
}

/* ================= Inici ================= */
async function start() {
  try { db = await openDB(); wines = await dbAll(); for (const w of wines) if (to10(w)) await dbPut(w); }
  catch (e) {
    console.error(e);
    view.innerHTML = '<div class="page"><h1 class="display">No puc guardar dades</h1><p class="muted">Aquest navegador no deixa guardar dades. Prova-ho fora del mode privat.</p></div>';
    return;
  }
  window.addEventListener('hashchange', route);
  route();
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
}
start();
})();
