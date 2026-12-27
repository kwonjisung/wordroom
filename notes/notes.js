/* 말씀 노트 — 예배 · 성경공부 · 큐티 노트
 * 말씀 서재와 같은 주소(같은 기기 저장소)를 쓰므로 내 키와 기록을 함께 씀.
 * 노트: DOC.snotes { id: {v: note, t} } — 내 키로 /api/sync 에 저장
 * 첨부: /api/files (내 키 해시 칸 안에만 저장, 키를 확인한 뒤에만 내려줌)
 */
(() => {
'use strict';
const APP_VERSION = '1.7.0', DEV_NO = '009';
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const now = () => Date.now();
const pad2 = n => String(n).padStart(2, '0');
const ymd = d => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
const parseYmd = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const WD = ['일', '월', '화', '수', '목', '금', '토'];
const fmtD = s => { if (!s) return ''; const d = parseYmd(s); return `${d.getFullYear()}.${d.getMonth() + 1}.${d.getDate()} (${WD[d.getDay()]})`; };
const KIND = { worship: '예배', study: '성경공부', qt: '큐티' };
const TEMPLATE = '제목 : \n\n핵심내용\n1.\n2.\n3.\n\n인물 (간략설명)\n1.\n2.\n3.\n\n장소\n1.\n2.\n3.\n\n궁금점 및 느낀점.\n1.\n2.\n3.\n';

/* ---------- 저장소 (말씀 서재와 같은 형식) ---------- */
const LS_KEY = 'malsseum-seojae-v1', LS_LOCAL = 'malsseum-seojae-local-v1';
const SINGLES = ['plan', 'settings', 'last'];
let DOC = {}, LOCAL = { syncCode: '', lastSync: 0 };
function loadStore() {
  try { DOC = JSON.parse(localStorage.getItem(LS_KEY) || '{}') || {}; } catch (e) { DOC = {}; }
  try { LOCAL = Object.assign(LOCAL, JSON.parse(localStorage.getItem(LS_LOCAL) || '{}')); } catch (e) {}
  if (!DOC.snotes) DOC.snotes = {};
}
function mergeDocs(a, b) {
  const out = {};
  for (const k of new Set([...Object.keys(a || {}), ...Object.keys(b || {})])) {
    const x = (a || {})[k], y = (b || {})[k];
    if (SINGLES.includes(k)) { out[k] = !x ? y || null : !y ? x : (y.t > x.t ? y : x); continue; }
    out[k] = Object.assign({}, x || {});
    for (const [i, e] of Object.entries(y || {})) if (!out[k][i] || (e && e.t > out[k][i].t)) out[k][i] = e;
  }
  if (!out.snotes) out.snotes = {};
  return out;
}
function persist() {
  try {
    const other = JSON.parse(localStorage.getItem(LS_KEY) || 'null');
    if (other) DOC = mergeDocs(DOC, other);
    localStorage.setItem(LS_KEY, JSON.stringify(DOC));
  } catch (e) { toast('기기 저장 공간이 부족해요'); }
  scheduleSync();
}
const getV = (m, k) => (DOC[m] && DOC[m][k] && DOC[m][k].v != null) ? DOC[m][k].v : null;
function setV(m, k, v) { (DOC[m] = DOC[m] || {})[k] = { v: v == null ? null : v, t: now() }; }
const live = m => Object.entries(DOC[m] || {}).filter(([, e]) => e && e.v != null);
const keyHeaders = () => ({ 'X-Record-Key': encodeURIComponent(String(LOCAL.syncCode || '').normalize('NFC').trim()) });
let syncTimer = null, syncing = false, syncState = '';
function scheduleSync() { if (!LOCAL.syncCode) return; clearTimeout(syncTimer); syncTimer = setTimeout(syncNow, 1500); setStatus('저장 중…'); }
async function syncNow() {
  if (!LOCAL.syncCode || syncing) return;
  syncing = true;
  try {
    const r = await fetch('/api/sync', { cache: 'no-store', headers: keyHeaders() });
    let remote = {};
    if (r.ok) remote = (await r.json()).doc || {};
    else if (r.status !== 404) throw new Error('get');
    const merged = mergeDocs(DOC, remote);
    const w = await fetch('/api/sync', { method: 'PUT', headers: Object.assign({ 'Content-Type': 'application/json' }, keyHeaders()), body: JSON.stringify({ doc: merged }) });
    if (!w.ok) throw new Error('put');
    const changed = JSON.stringify(merged) !== JSON.stringify(DOC);
    DOC = merged; localStorage.setItem(LS_KEY, JSON.stringify(DOC));
    LOCAL.lastSync = now(); try { localStorage.setItem(LS_LOCAL, JSON.stringify(LOCAL)); } catch (e) {}
    setStatus('내 키로 저장됨'); syncState = 'ok';
    if (changed && !$('#scr-list').hidden) renderList();
  } catch (e) { setStatus('연결 대기 · 기기에 보관'); syncState = 'fail'; }
  finally { syncing = false; }
}
function setStatus(t) { const el = $('#ed-status'); if (el) el.textContent = t; }

/* ---------- 성경 데이터 · 성구 인식 ---------- */
let BOOKS = [], REF_RE = null, NAME2B = {};
async function loadBible() {
  const r = await fetch('../data/bible.json'); if (!r.ok) throw new Error('성경 데이터를 불러오지 못했어요');
  BOOKS = (await r.json()).books;
  const names = [];
  BOOKS.forEach((bk, b) => { NAME2B[bk.n] = { b, full: true }; if (!NAME2B[bk.a]) NAME2B[bk.a] = { b, full: false }; names.push(bk.n, bk.a); });
  const alt = [...new Set(names)].sort((x, y) => y.length - x.length).map(n => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
  REF_RE = new RegExp(`(?<![가-힣A-Za-z])(${alt})\\s*(\\d{1,3})(?:\\s*(:|장)\\s*(?:(\\d{1,3})(?:\\s*[-~]\\s*(\\d{1,3}))?\\s*절?)?)?`, 'g');
}
function parseRefs(text) {
  const out = []; if (!text || !REF_RE) return out;
  for (const m of text.matchAll(REF_RE)) {
    const info = NAME2B[m[1]]; if (!info) continue;
    const c = +m[2], sep = m[3], v1 = m[4] ? +m[4] : 0;
    if (!info.full && !(sep === ':' && v1)) continue;          // 약어(요, 롬 …)는 '장:절' 형식일 때만 인식
    const chs = BOOKS[info.b].c; if (c < 1 || c > chs.length) continue;
    const nv = chs[c - 1].length; if (v1 > nv) continue;
    const v2 = m[5] ? Math.min(+m[5], nv) : v1;
    out.push({ b: info.b, c, v1, v2: v2 >= v1 ? v2 : v1 });
  }
  return out;
}
const refKey = r => `${r.b}:${r.c}:${r.v1}:${r.v2}`;
const uniqRefs = rs => { const s = new Set(); return rs.filter(r => { const k = refKey(r); if (s.has(k)) return false; s.add(k); return true; }); };
const refText = r => `${BOOKS[r.b].n} ${r.c}${r.v1 ? ':' + r.v1 + (r.v2 !== r.v1 ? '-' + r.v2 : '') : '장'}`;
const refShort = r => `${BOOKS[r.b].a} ${r.c}${r.v1 ? ':' + r.v1 + (r.v2 !== r.v1 ? '-' + r.v2 : '') : '장'}`;
const refLink = r => `../#read/${r.b}/${r.c}/${r.v1 || 0}`;
function refVerses(r) {
  const vs = BOOKS[r.b].c[r.c - 1];
  const a = r.v1 || 1, z = r.v1 ? r.v2 : Math.min(vs.length, 3);
  return vs.slice(a - 1, z).map((t, i) => ({ v: a + i, t }));
}

/* ---------- 공통 UI ---------- */
let toastTimer;
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 1900); }
function openSheet(title, html, mount) {
  const sh = $('#sheet');
  sh.innerHTML = `<div class="sheet-head"><h3>${esc(title)}</h3><button class="icon-btn" type="button" data-close aria-label="닫기"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div><div class="sheet-body">${html}</div>`;
  sh.hidden = false; $('#sheet-backdrop').hidden = false; $('[data-close]', sh).onclick = closeSheet; if (mount) mount(sh);
}
function closeSheet() { $('#sheet').hidden = true; $('#sheet-backdrop').hidden = true; $('#sheet').innerHTML = ''; }
function show(id) { $$('.screen').forEach(s => s.hidden = s.id !== id); }
function applyTheme() { const s = DOC.settings && DOC.settings.v; document.body.dataset.theme = (s && s.theme) || 'paper'; }
const footer = () => `<div class="foot-row"><span class="ver-btn">말씀 노트 v${APP_VERSION} #${DEV_NO}</span><button type="button" class="copy-link" data-copy-link>링크 복사</button></div>`;
async function copyLink() { const url = location.origin + location.pathname; try { await navigator.clipboard.writeText(url); toast('앱 링크를 복사했어요'); } catch (e) { toast(url); } }

/* ---------- 목록 ---------- */
let filter = 'all', query = '';
const notesAll = () => live('snotes').map(([, e]) => e.v).sort((a, b) => (b.date || '').localeCompare(a.date || '') || b.created - a.created);
function renderList() {
  const all = notesAll();
  const cnt = k => all.filter(n => n.kind === k).length;
  $('#n-filters').innerHTML = [['all', `전체 ${all.length}`], ['worship', `예배 ${cnt('worship')}`], ['study', `성경공부 ${cnt('study')}`], ['qt', `큐티 ${cnt('qt')}`], ['refs', '성구별']]
    .map(([id, l]) => `<button type="button" data-f="${id}" class="${filter === id ? 'on' : ''}">${l}</button>`).join('');
  const q = query.trim();
  let list = all.filter(n => filter === 'all' || filter === 'refs' || n.kind === filter);
  if (q) list = list.filter(n => [n.title, n.body, n.preacher, (n.refs || []).map(refText).join(' ')].join(' ').includes(q));
  let h = '';
  if (filter === 'refs') {
    const groups = new Map();
    list.forEach(n => (n.refs || []).forEach(r => { const k = refKey(r); if (!groups.has(k)) groups.set(k, { r, notes: [] }); groups.get(k).notes.push(n); }));
    const gs = [...groups.values()].sort((x, y) => x.r.b - y.r.b || x.r.c - y.r.c || x.r.v1 - y.r.v1);
    h = gs.map(g => {
      const cn = getV('cnote', `${g.r.b}:${g.r.c}`);
      return `<div class="refgroup"><div class="row-between"><a class="refchip main" href="${refLink(g.r)}">${esc(refText(g.r))}</a><span class="muted small">노트 ${g.notes.length}</span></div>
        <div class="vt">${esc(refVerses(g.r).map(x => x.t).join(' ').slice(0, 120))}${refVerses(g.r).map(x => x.t).join(' ').length > 120 ? '…' : ''}</div>
        ${g.notes.map(n => `<button class="ln" type="button" data-open="${esc(n.id)}"><b style="color:var(--accent)">${esc(KIND[n.kind] || '노트')}</b> ${esc(n.date ? fmtD(n.date) : '')} · ${esc(n.title || '제목 없음')}</button>`).join('')}
        ${cn ? `<a class="ln" href="${refLink({ b: g.r.b, c: g.r.c, v1: 0 })}" style="text-decoration:none"><b style="color:var(--accent)">장 노트</b> · ${esc(BOOKS[g.r.b].n)} ${g.r.c}장 (말씀 서재)</a>` : ''}</div>`;
    }).join('') || '<div class="empty">아직 성구가 연결된 노트가 없어요.<br>노트에 ‘요3:16’처럼 쓰면 자동으로 연결돼요.</div>';
  } else {
    h = list.map(n => `<button class="n-card" type="button" data-open="${esc(n.id)}">
      <div class="k"><span>${esc(KIND[n.kind] || '노트')} · ${esc(n.date ? fmtD(n.date) : '')}</span><span>${(n.files || []).length ? '첨부 ' + n.files.length : ''}</span></div>
      <div class="t">${esc(n.title || '제목 없음')}</div>
      ${(n.refs || []).length ? `<div class="refchips">${n.refs.slice(0, 5).map(r => `<span class="refchip">${esc(refShort(r))}</span>`).join('')}${n.refs.length > 5 ? `<span class="muted small">+${n.refs.length - 5}</span>` : ''}</div>` : ''}
    </button>`).join('') || `<div class="empty">${q ? '찾는 노트가 없어요' : '첫 노트를 써 보세요.<br>설교·성경공부 내용을 정리하고 PDF·사진을 붙일 수 있어요.'}</div>`;
  }
  $('#list-body').innerHTML = h + footer();
}

/* ---------- 노트 편집 ---------- */
let curId = null, saveTimer = null;
const curNote = () => getV('snotes', curId);
function newNote() {
  const id = 'n' + now().toString(36) + Math.random().toString(36).slice(2, 6);
  const n = { id, kind: 'worship', title: '', date: ymd(new Date()), preacher: '', refInput: '', body: '', refs: [], files: [], created: now() };
  setV('snotes', id, n); persist(); location.hash = id;
}
function saveNote(n, quiet) {
  n.refs = uniqRefs([...parseRefs(n.refInput), ...parseRefs(n.title), ...parseRefs(n.body)]);
  setV('snotes', n.id, n); persist();
  if (!quiet) renderRefs(n);
}
function queueSave() { clearTimeout(saveTimer); setStatus('입력 중…'); saveTimer = setTimeout(() => { const n = readForm(); if (n) saveNote(n); }, 600); }
function readForm() {
  const n = curNote(); if (!n) return null;
  n.title = $('#ed-title').value; n.date = $('#ed-date').value; n.preacher = $('#ed-preacher').value; n.refInput = $('#ed-refs').value; n.body = $('#ed-body').value;
  return n;
}
function renderEdit() {
  const n = curNote(); if (!n) { location.hash = ''; return; }
  show('scr-edit');
  $('#edit-body').innerHTML = `<div class="stack">
    <div class="kinds">${Object.entries(KIND).map(([k, l]) => `<button type="button" data-kind="${k}" class="${n.kind === k ? 'on' : ''}">${l}</button>`).join('')}</div>
    <input class="ed-title" id="ed-title" placeholder="제목 (설교 제목 · 공부 주제)" value="${esc(n.title)}" aria-label="제목">
    <div class="ed-row"><input type="date" id="ed-date" value="${esc(n.date || '')}" aria-label="날짜"><input id="ed-preacher" placeholder="설교자 · 인도자" value="${esc(n.preacher || '')}" aria-label="설교자 또는 인도자"></div>
    <label class="field"><span>본문 성구</span><input class="ed-refs" id="ed-refs" placeholder="예: 요3:16, 롬 8:28-30, 시편 23편" value="${esc(n.refInput || '')}" autocomplete="off"></label>
    <div id="ed-refview"></div>
    <div class="field"><span>첨부 (PDF · 사진)</span><div class="files" id="ed-files"></div>
      <input type="file" id="ed-file" accept="application/pdf,image/*" multiple hidden></div>
    <div class="sec-h"><span>정리</span><button class="note-sample" type="button" id="ed-sample">묵상 샘플</button></div>
    <textarea class="ed-body" id="ed-body" placeholder="말씀 내용, 적용, 기도 제목… 성구를 ‘롬 8:28’처럼 쓰면 자동으로 연결돼요">${esc(n.body || '')}</textarea>
    <div id="ed-autorefs"></div>
    ${footer()}</div>`;
  renderRefs(n); renderFiles(n); setStatus(LOCAL.syncCode ? (syncState === 'fail' ? '연결 대기 · 기기에 보관' : '내 키로 저장됨') : '기기에 저장');
  ['ed-title', 'ed-date', 'ed-preacher', 'ed-refs', 'ed-body'].forEach(id => $('#' + id).addEventListener('input', queueSave));
  $('#ed-body').addEventListener('blur', () => { clearTimeout(saveTimer); const x = readForm(); if (x) saveNote(x, true); });
}
function renderRefs(n) {
  const main = parseRefs(n.refInput);
  const box = $('#ed-refview'); if (!box) return;
  box.innerHTML = main.length ? `<div class="refchips" style="margin-bottom:8px">${main.map(r => `<a class="refchip main" href="${refLink(r)}">${esc(refText(r))}</a>`).join('')}</div>
    <div class="verse-prev">${main.map(r => refVerses(r).map(x => `<div><b>${esc(BOOKS[r.b].a)}${r.c}:${x.v}</b>${esc(x.t)}</div>`).join('')).join('')}</div>` : '';
  const auto = uniqRefs([...parseRefs(n.title), ...parseRefs(n.body)]).filter(r => !main.some(m => refKey(m) === refKey(r)));
  $('#ed-autorefs').innerHTML = auto.length ? `<div class="field"><span>정리에서 찾은 성구 (말씀 서재에 연결됨)</span><div class="refchips">${auto.map(r => `<a class="refchip" href="${refLink(r)}">${esc(refText(r))}</a>`).join('')}</div></div>` : '';
}

/* ---------- 첨부 ---------- */
const blobCache = {};
async function fetchFile(id) {
  if (blobCache[id]) return blobCache[id];
  const r = await fetch(`/api/files?id=${encodeURIComponent(id)}`, { headers: keyHeaders() });
  if (!r.ok) throw new Error('file ' + r.status);
  const url = URL.createObjectURL(await r.blob()); blobCache[id] = url; return url;
}
function renderFiles(n) {
  const box = $('#ed-files'); if (!box) return;
  box.innerHTML = (n.files || []).map(f => `<div class="file ${f.type === 'application/pdf' ? 'pdf' : ''}" data-fid="${esc(f.id)}" role="button" tabindex="0" aria-label="${esc(f.name)} 열기">
      ${f.type === 'application/pdf' ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h9l4 4v14H6z"/><path d="M9 13h6M9 17h4"/></svg>' : ''}<span class="nm">${esc(f.name)}</span>
      <button class="x" type="button" data-fdel="${esc(f.id)}" aria-label="${esc(f.name)} 지우기">✕</button></div>`).join('')
    + `<button class="file add" type="button" id="ed-add">+ PDF·사진</button>`;
  (n.files || []).filter(f => f.type.startsWith('image/')).forEach(f => fetchFile(f.id).then(u => {
    const el = box.querySelector(`[data-fid="${CSS.escape(f.id)}"]`); if (el && !el.querySelector('img')) el.insertAdjacentHTML('afterbegin', `<img src="${u}" alt="">`);
  }).catch(() => {}));
}
function shrinkImage(file) {
  return new Promise(res => {
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return res(file);
    const img = new Image(); const u = URL.createObjectURL(file);
    img.onload = () => {
      const s = Math.min(1, 1800 / Math.max(img.width, img.height));
      if (s === 1 && file.size < 1.5e6) { URL.revokeObjectURL(u); return res(file); }
      const cv = document.createElement('canvas'); cv.width = Math.round(img.width * s); cv.height = Math.round(img.height * s);
      cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height); URL.revokeObjectURL(u);
      cv.toBlob(b => res(b ? new File([b], file.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' }) : file), 'image/jpeg', 0.85);
    };
    img.onerror = () => { URL.revokeObjectURL(u); res(file); };
    img.src = u;
  });
}
async function uploadFiles(list) {
  if (!LOCAL.syncCode) { toast('첨부는 내 키가 있어야 저장돼요'); return; }
  for (const raw of list) {
    const f = await shrinkImage(raw);
    if (f.size > 5.5 * 1024 * 1024) { toast(`${raw.name}: 5.5MB 이하만 올릴 수 있어요`); continue; }
    toast(`${raw.name} 올리는 중…`);
    try {
      const r = await fetch(`/api/files?name=${encodeURIComponent(f.name)}&type=${encodeURIComponent(f.type)}`, { method: 'POST', headers: Object.assign({ 'Content-Type': f.type }, keyHeaders()), body: f });
      if (!r.ok) throw new Error(r.status);
      const meta = await r.json();
      const n = readForm(); n.files = (n.files || []).concat([{ id: meta.id, name: meta.name, type: meta.type, size: meta.size }]); saveNote(n, true); renderFiles(n);
      toast('첨부했어요');
    } catch (e) { toast('지금은 첨부를 올릴 수 없어요 (인터넷 연결 확인)'); }
  }
}
async function openFile(id) {
  const n = curNote(); const f = (n.files || []).find(x => x.id === id); if (!f) return;
  try {
    const u = await fetchFile(id);
    if (f.type === 'application/pdf') { const a = document.createElement('a'); a.href = u; a.target = '_blank'; a.rel = 'noopener'; a.download = f.name; a.click(); }
    else openSheet(f.name, `<div class="viewer"><img src="${u}" alt="${esc(f.name)}"></div>`);
  } catch (e) { toast('파일을 불러오지 못했어요'); }
}
async function deleteFile(id) {
  const n = readForm(); n.files = (n.files || []).filter(f => f.id !== id); saveNote(n, true); renderFiles(n);
  try { await fetch(`/api/files?id=${encodeURIComponent(id)}`, { method: 'DELETE', headers: keyHeaders() }); } catch (e) {}
  toast('첨부를 지웠어요');
}

/* ---------- 키 확인 ---------- */
function renderGate() {
  show('scr-gate');
  $('#gate-body').innerHTML = `<div class="stack" style="padding-top:60px;text-align:center">
    <div class="serif" style="font-size:28px;font-weight:700">말씀 노트</div>
    <div class="muted" style="line-height:1.8">예배·성경공부 노트는 <b style="color:var(--ink)">내 키</b>로만 저장되고,<br>같은 키로 들어온 사람만 볼 수 있어요.<br>말씀 서재에서 내 키를 먼저 넣어 주세요.</div>
    <a class="btn primary block" href="../" style="text-decoration:none">말씀 서재에서 키 넣기</a>${footer()}</div>`;
}

/* ---------- 이벤트 · 시작 ---------- */
function route() {
  if (!LOCAL.syncCode) { renderGate(); return; }
  const h = decodeURIComponent(location.hash.slice(1));
  if (h && getV('snotes', h)) { curId = h; renderEdit(); }
  else { curId = null; show('scr-list'); renderList(); }
}
function bind() {
  document.addEventListener('click', e => { if (e.target.closest('[data-copy-link]')) copyLink(); });
  $('#btn-new').onclick = newNote;
  $('#n-filters').onclick = e => { const b = e.target.closest('[data-f]'); if (b) { filter = b.dataset.f; renderList(); } };
  $('#n-q').oninput = e => { query = e.target.value; renderList(); };
  $('#list-body').onclick = e => { const b = e.target.closest('[data-open]'); if (b) location.hash = b.dataset.open; };
  $('#ed-back').onclick = () => { clearTimeout(saveTimer); const n = readForm(); if (n) saveNote(n, true); location.hash = ''; };
  $('#ed-del').onclick = e => {
    const b = e.currentTarget;
    if (!b.dataset.sure) { b.dataset.sure = '1'; toast('한 번 더 누르면 이 노트를 지워요'); setTimeout(() => delete b.dataset.sure, 3000); return; }
    delete b.dataset.sure;
    const n = curNote(); (n.files || []).forEach(f => fetch(`/api/files?id=${encodeURIComponent(f.id)}`, { method: 'DELETE', headers: keyHeaders() }).catch(() => {}));
    setV('snotes', curId, null); persist(); toast('노트를 지웠어요'); location.hash = '';
  };
  $('#edit-body').addEventListener('click', e => {
    const k = e.target.closest('[data-kind]'); if (k) { const n = readForm(); n.kind = k.dataset.kind; saveNote(n, true); $$('[data-kind]').forEach(x => x.classList.toggle('on', x === k)); return; }
    if (e.target.closest('#ed-sample')) {
      const ta = $('#ed-body'); ta.value = ta.value.trim() ? TEMPLATE + '\n' + ta.value : TEMPLATE; ta.focus(); ta.setSelectionRange(5, 5); ta.scrollTop = 0;
      const n = readForm(); saveNote(n); toast('묵상 양식을 맨 위에 넣었어요'); return;
    }
    const del = e.target.closest('[data-fdel]'); if (del) { e.stopPropagation(); deleteFile(del.dataset.fdel); return; }
    const f = e.target.closest('[data-fid]'); if (f) { openFile(f.dataset.fid); return; }
    if (e.target.closest('#ed-add')) $('#ed-file').click();
  });
  $('#edit-body').addEventListener('change', e => { if (e.target.id === 'ed-file' && e.target.files.length) { uploadFiles([...e.target.files]); e.target.value = ''; } });
  $('#sheet-backdrop').onclick = closeSheet;
  window.addEventListener('hashchange', route);
  window.addEventListener('storage', e => {
    if (e.key === LS_KEY && e.newValue) { try { DOC = mergeDocs(DOC, JSON.parse(e.newValue)); if (!$('#scr-list').hidden) renderList(); } catch (er) {} }
    if (e.key === LS_LOCAL) { loadStore(); route(); }
  });
  window.addEventListener('pagehide', () => { const n = curId && readForm(); if (n) saveNote(n, true); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') syncNow(); });
}
async function start() {
  loadStore(); applyTheme(); bind();
  try { await loadBible(); } catch (e) { $('#loading').innerHTML = `<div class="loading-title">불러오기 실패</div><div class="loading-sub">${esc(e.message)}</div>`; return; }
  $('#loading').hidden = true;
  route();
  if (LOCAL.syncCode) syncNow();
}
start();
})();
