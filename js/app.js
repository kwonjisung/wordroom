/* 말씀 서재 — 개역한글 성경읽기 앱
 * 성경 본문: data/bible.json (앱에 포함, 오프라인 검색)
 * 개인 기록: '내 키'로 온라인 저장(/api/sync, Netlify Function) + 기기에 사본 보관(오프라인용)
 */
(() => {
'use strict';

/* ---------- 버전 정보 ---------- */
const APP_VERSION = '1.8.0';   // 업데이트할 때마다 올림
const DEV_NO = '009';         // 프로그램 번호 — 고정, 바꾸지 않음
const RELEASED = '2026-12-15';

/* ---------- 기본 유틸 ---------- */
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const now = () => Date.now();
const pad2 = n => String(n).padStart(2, '0');
const ymd = d => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
const parseYmd = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const todayStr = () => ymd(new Date());
const WD = ['월', '화', '수', '목', '금', '토', '일'];
const wdIdx = d => (d.getDay() + 6) % 7;
const fmtMD = s => { const d = parseYmd(s); return `${d.getMonth() + 1}.${d.getDate()} (${WD[wdIdx(d)]})`; };
const fmtYMD = s => { const d = parseYmd(s); return `${d.getFullYear()}.${d.getMonth() + 1}.${d.getDate()}`; };
const relTime = t => {
  if (!t) return '';
  const s = Math.round((now() - t) / 1000);
  if (s < 60) return '방금';
  if (s < 3600) return `${Math.floor(s / 60)}분 전`;
  if (s < 86400) return `${Math.floor(s / 3600)}시간 전`;
  const d = new Date(t); return `${d.getMonth() + 1}.${d.getDate()}`;
};
const ICON_CHECK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12l5 5L20 7"/></svg>';
const ICON_PEN = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16v4z"/></svg>';
const ICON_X = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>';
const HL = [['yellow', '노랑'], ['green', '초록'], ['blue', '파랑'], ['pink', '분홍']];

/* ---------- 성경 데이터 ---------- */
let BOOKS = [];          // {a, n, c:[[verse...]]}
let CH = [];             // 전체 장 목록 {b, c, w(절수)}
let CH_IDX = {};         // "b:c" -> 전체 장 번호
let FLAT = null;         // 검색용 {b, c, v, t}
const OT_COUNT = 39;
const TOTAL_CH = () => CH.length;
const bookName = b => BOOKS[b].n;
const refLabel = (b, c, v) => `${bookName(b)} ${c}:${v}`;
const chLabel = i => `${bookName(CH[i].b)} ${CH[i].c}장`;

/* 역사 순서(권 단위 근사) */
const CHRON = ['창','욥','출','레','민','신','수','삿','룻','삼상','삼하','대상','시','왕상','잠','전','아','왕하','대하','욘','암','호','사','미','나','습','합','렘','애','욜','옵','겔','단','스','학','슥','에','느','말',
  '마','막','눅','요','행','약','갈','살전','살후','고전','고후','롬','엡','빌','골','몬','딤전','딛','딤후','벧전','벧후','유','히','요일','요이','요삼','계'];

async function loadBible() {
  const res = await fetch('data/bible.json');
  if (!res.ok) throw new Error('성경 데이터를 불러오지 못했어요');
  const data = await res.json();
  BOOKS = data.books;
  CH = []; CH_IDX = {};
  BOOKS.forEach((bk, b) => bk.c.forEach((vs, ci) => { CH_IDX[`${b}:${ci + 1}`] = CH.length; CH.push({ b, c: ci + 1, w: vs.length }); }));
  loadParas();
}
/* 문단 구분 데이터 (data/paragraphs.json): books[b][c-1] = [문단 시작 절들, 단락(소제목) 시작 절들] */
let PARAS = null;
async function loadParas() {
  try { const r = await fetch('data/paragraphs.json'); if (r.ok) { PARAS = (await r.json()).books; if (!$('#screen-read').hidden && settings().para) renderRead(true); } } catch (e) {}
}
function buildFlat() {
  if (FLAT) return;
  FLAT = [];
  BOOKS.forEach((bk, b) => bk.c.forEach((vs, ci) => vs.forEach((t, vi) => FLAT.push({ b, c: ci + 1, v: vi + 1, t }))));
}

/* ---------- 저장소 (로컬 + 동기화) ---------- */
const LS_KEY = 'malsseum-seojae-v1';
const LS_LOCAL = 'malsseum-seojae-local-v1';   // 동기화하지 않는 이 기기 설정(최근 검색 등)
const emptyDoc = () => ({ hl: {}, memo: {}, bm: {}, read: {}, cnote: {}, plans: {}, pdone: {}, snotes: {}, plan: null, settings: null, last: null });
let DOC = emptyDoc();
let LOCAL = { syncCode: '', docOwner: '', lastSync: 0, syncState: 'local', recent: [] };

function loadStore() {
  setTimeout(() => { if (!LOCAL.tbase) { rememberTextBase(DOC); saveLocal(); } }, 0);
  try { DOC = Object.assign(emptyDoc(), JSON.parse(localStorage.getItem(LS_KEY) || '{}')); } catch (e) { DOC = emptyDoc(); }
  try { LOCAL = Object.assign(LOCAL, JSON.parse(localStorage.getItem(LS_LOCAL) || '{}')); } catch (e) {}
}
function saveLocal() { try { localStorage.setItem(LS_LOCAL, JSON.stringify(LOCAL)); } catch (e) {} }
function persist() {
  try {
    // 같은 기기의 다른 화면(말씀 노트 등)이 저장한 내용과 먼저 합친 뒤 저장
    const other = JSON.parse(localStorage.getItem(LS_KEY) || 'null');
    if (other) DOC = mergeDocs(DOC, other);
    localStorage.setItem(LS_KEY, JSON.stringify(DOC));
  } catch (e) { toast('기기 저장 공간이 부족해요'); }
  scheduleSync();
}
/* 지도형 항목: {v, t} — v가 null이면 삭제(다른 기기에도 삭제를 전달) */
const getV = (map, k) => (DOC[map][k] && DOC[map][k].v != null) ? DOC[map][k].v : null;
function setV(map, k, v) { DOC[map][k] = { v: v == null ? null : v, t: now() }; }
const getSingle = k => DOC[k] ? DOC[k].v : null;
function setSingle(k, v) { DOC[k] = { v, t: now() }; }
const liveEntries = map => Object.entries(DOC[map]).filter(([, e]) => e && e.v != null);

function mergeDocs(a, b) {
  const out = emptyDoc();
  const SINGLES = ['plan', 'settings', 'last'];
  const maps = new Set([...Object.keys(out), ...Object.keys(a || {}), ...Object.keys(b || {})].filter(k => !SINGLES.includes(k)));
  for (const m of maps) {   // 지도형 항목은 모두 항목 단위로 병합 (말씀 노트 등 새 항목도 자동 포함)
    out[m] = Object.assign({}, a[m] || {});
    for (const [k, e] of Object.entries(b[m] || {})) if (!out[m][k] || (e && e.t > out[m][k].t)) out[m][k] = e;
  }
  for (const s of ['plan', 'settings', 'last']) {
    const x = a[s], y = b[s];
    out[s] = !x ? y || null : !y ? x : (y.t > x.t ? y : x);
  }
  return out;
}

/* ---------- 노트 글 충돌 합치기 ----------
 * 장 노트(cnote)·구절 메모(memo)는 장마다 글 한 덩어리라, 두 기기에서 따로 고치면
 * 나중에 저장한 쪽만 남던 문제가 있었음 → 마지막으로 서로 맞춘 시점(tbase) 이후 양쪽이 모두 바뀌었으면 합침 */
const TEXT_MAPS = ['cnote', 'memo'];
function combineText(a, b) {
  if (!a) return b; if (!b) return a;
  if (a.includes(b)) return a; if (b.includes(a)) return b;
  const left = a.split('\n'); const count = {};
  left.forEach(l => { count[l] = (count[l] || 0) + 1; });
  const extra = b.split('\n').filter(l => { if (count[l]) { count[l]--; return false; } return true; });
  while (extra.length && !extra[0].trim()) extra.shift();
  return extra.length ? a.replace(/\s+$/, '') + '\n\n' + extra.join('\n') : a;
}
function joinTextConflicts(local, remote, merged) {
  LOCAL.tbase = LOCAL.tbase || {}; let joined = false;
  for (const m of TEXT_MAPS) {
    const L = local[m] || {}, R = remote[m] || {};
    for (const k of Object.keys(L)) {
      const a = L[k], b = R[k]; if (!a || !b || a.t === b.t || a.v === b.v) continue;
      const base = LOCAL.tbase[m + '|' + k] || 0;
      if (a.t > base && b.t > base) {                     // 양쪽 모두 마지막으로 맞춘 뒤에 바뀜 = 충돌
        const v = combineText(a.v, b.v);
        merged[m][k] = { v, t: now() }; joined = joined || (v !== a.v);
      }
    }
  }
  if (joined) DOC = merged;
  return joined;
}
function rememberTextBase(doc) {
  LOCAL.tbase = LOCAL.tbase || {};
  for (const m of TEXT_MAPS) for (const [k, e] of Object.entries(doc[m] || {})) if (e) LOCAL.tbase[m + '|' + k] = e.t;
}

/* ---------- 온라인 저장 ---------- */
let syncTimer = null, syncing = false;
function scheduleSync() {
  if (!LOCAL.syncCode) return;
  clearTimeout(syncTimer);
  syncTimer = setTimeout(syncNow, 2000);
}
async function syncNow(manual) {
  if (!LOCAL.syncCode || syncing) return;
  syncing = true; setSyncState('syncing');
  try {
    const url = 'api/sync';
    const H = keyHeaders(LOCAL.syncCode);
    const r = await fetch(url, { cache: 'no-store', headers: H });
    let remote = emptyDoc();
    if (r.ok) remote = (await r.json()).doc || emptyDoc();
    else if (r.status !== 404) throw new Error('get ' + r.status);
    if (noteDirty) flushNote();                                   // 쓰던 노트를 먼저 기기에 저장
    const before = JSON.stringify(DOC);
    const merged = mergeDocs(DOC, remote);
    const joined = joinTextConflicts(DOC, remote, merged);           // 두 기기에서 같은 노트를 고쳤으면 합침
    if (!r.ok || JSON.stringify(merged) !== JSON.stringify(remote)) {   // 서버에 아직 없거나 달라졌을 때만 올림
      const w = await fetch(url, { method: 'PUT', headers: Object.assign({ 'Content-Type': 'application/json' }, H), body: JSON.stringify({ doc: merged }) });
      if (!w.ok) throw new Error('put ' + w.status);
    }
    rememberTextBase(merged);
    if (joined) toast('다른 기기에서 쓴 노트 내용을 합쳤어요');
    const changed = JSON.stringify(merged) !== before;
    DOC = merged; migratePlans();
    localStorage.setItem(LS_KEY, JSON.stringify(DOC));
    LOCAL.lastSync = now(); setSyncState('ok');
    if (changed) { applySettings(); refreshCurrent(); }
    if (manual) toast('내 키로 저장했어요');
  } catch (e) {
    setSyncState('fail');
    if (manual) toast('지금은 온라인에 저장하지 못했어요. 연결되면 다시 저장해요');
  } finally { syncing = false; saveLocal(); }
}
function setSyncState(s) {
  LOCAL.syncState = s; renderSyncPill();
  const ns = document.getElementById('note-status');
  if (ns && /올리는 중|연결 대기/.test(ns.textContent)) ns.textContent = s === 'ok' ? '저장됨 · 내 키에 저장 완료' : s === 'fail' ? '저장됨 · 연결되면 내 키에 올려요' : ns.textContent;
}
function syncLabel() {
  if (!LOCAL.syncCode) return '키 없음';
  if (LOCAL.syncState === 'syncing') return '저장 중…';
  if (LOCAL.syncState === 'fail') return '연결 대기 · 기기에 보관 중';
  return `내 키로 저장됨 · ${relTime(LOCAL.lastSync) || '대기'}`;
}
function renderSyncPill() {
  const el = $('#home-sync'); if (!el) return;
  el.innerHTML = (LOCAL.syncCode && LOCAL.syncState === 'ok' ? ICON_CHECK : '') + esc(syncLabel());
}
function newSyncCode() {
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const r = crypto.getRandomValues(new Uint8Array(12));
  const s = [...r].map(x => abc[x % abc.length]).join('');
  return `${s.slice(0, 4)}-${s.slice(4, 8)}-${s.slice(8, 12)}`;
}

/* ---------- 내 키 (로그인 대신 쓰는 개인 저장 키) ---------- */
const normKey = k => String(k || '').normalize('NFC').trim();
const keyHeaders = k => ({ 'X-Record-Key': encodeURIComponent(normKey(k)) });
function keyProblem(k) {
  k = normKey(k);
  if (k.length < 8) return '키는 8자 이상으로 정해 주세요';
  if (k.length > 64) return '키는 64자 이하로 정해 주세요';
  if (/[\u0000-\u001f]/.test(k)) return '키에 쓸 수 없는 문자가 있어요';
  return '';
}
/* 키 확인: 'found' | 'new' | 'offline' */
async function checkKey(k) {
  try {
    const r = await fetch('api/sync', { cache: 'no-store', headers: keyHeaders(k) });
    if (r.ok) { const j = await r.json(); return { state: 'found', doc: j.doc || emptyDoc() }; }
    if (r.status === 404) {
      const ct = r.headers.get('content-type') || '';
      return ct.includes('json') ? { state: 'new' } : { state: 'offline' };
    }
    return { state: 'offline' };
  } catch (e) { return { state: 'offline' }; }
}
function useKey(k, remote) {
  k = normKey(k);
  if (LOCAL.docOwner && LOCAL.docOwner !== k) DOC = emptyDoc();       // 다른 키의 기록은 섞지 않음
  if (remote) DOC = mergeDocs(DOC, remote);                             // 처음 쓰는 기기의 기록은 키로 합침
  migratePlans();
  LOCAL.syncCode = k; LOCAL.docOwner = k; LOCAL.syncState = 'local';
  localStorage.setItem(LS_KEY, JSON.stringify(DOC)); saveLocal();
  applySettings();
}
function logoutKey() {
  LOCAL.syncCode = ''; LOCAL.docOwner = ''; LOCAL.lastSync = 0; LOCAL.syncState = 'local';
  DOC = emptyDoc(); localStorage.setItem(LS_KEY, JSON.stringify(DOC)); saveLocal();
  applySettings(); showKeyScreen();
}
function maskKey(k) { return k.length <= 4 ? '••••' : k.slice(0, 2) + '•'.repeat(Math.min(10, k.length - 4)) + k.slice(-2); }

function showKeyScreen() {
  show('key');
  let pendingNew = '';
  const draw = (msg) => {
    $('#key-body').innerHTML = `<div class="stack">
      <div class="key-hero"><div class="serif" style="font-size:30px;font-weight:700">말씀 서재</div>
        <div class="muted" style="font-size:14px;line-height:1.7">형광펜·메모·북마크·읽은 장·통독 계획을<br><b style="color:var(--ink)">내 키</b>로 온라인에 저장해요.<br>다른 기기에서도 같은 키를 넣으면 그대로 이어져요.</div></div>
      <label class="field"><span>내 키</span>
        <div class="key-input"><input id="key-in" type="password" autocomplete="current-password" placeholder="8자 이상 (예: 나만 아는 문장)" value="${esc(pendingNew)}">
        <button type="button" class="link" id="key-eye">보기</button></div></label>
      ${msg ? `<div class="notice">${msg}</div>` : ''}
      ${pendingNew ? `<button class="btn primary block" type="button" id="key-create">이 키로 새로 시작하기</button>
        <button class="btn ghost block" type="button" id="key-cancel">다시 입력하기</button>`
      : `<button class="btn primary block" type="button" id="key-go">시작하기</button>
        <button class="btn ghost block" type="button" id="key-gen">키 자동으로 만들기</button>`}
      <div class="muted small" style="line-height:1.6">· 키는 비밀번호와 같아요. 다른 사람에게 알려주지 마세요.<br>· 키를 잊으면 기록을 찾을 수 없어요. 꼭 따로 적어 두세요.<br>· 성경 본문은 앱 안에 있어 키 없이도 읽고 검색할 수 있어요.</div>
      <div class="muted small" style="text-align:center"><button type="button" class="ver-btn" data-ver>말씀 서재 v${APP_VERSION} #${DEV_NO}</button></div></div>`;
    const inp = $('#key-in');
    $('#key-eye').onclick = () => { inp.type = inp.type === 'password' ? 'text' : 'password'; $('#key-eye').textContent = inp.type === 'password' ? '보기' : '숨기기'; };
    const go1 = $('#key-go');
    if (go1) {
      inp.onkeydown = e => { if (e.key === 'Enter') go1.click(); };
      go1.onclick = async () => {
        const k = normKey(inp.value); const bad = keyProblem(k); if (bad) { draw(bad); return; }
        go1.disabled = true; go1.textContent = '확인 중…';
        const res = await checkKey(k);
        if (res.state === 'found') { useKey(k, res.doc); enterApp(); toast('기록을 불러왔어요'); }
        else if (res.state === 'new') { pendingNew = k; draw('처음 쓰는 키예요. 오타가 없는지 확인하고 이 키로 새로 시작할지 정해 주세요.'); $('#key-in').type = 'text'; }
        else { useKey(k, null); enterApp(); toast('지금은 온라인에 연결할 수 없어요. 기기에 보관했다가 연결되면 저장해요'); }
      };
    }
    const gen = $('#key-gen');
    if (gen) gen.onclick = () => { pendingNew = newSyncCode(); draw('키를 만들었어요. 이 키를 꼭 따로 적어 두세요.'); $('#key-in').type = 'text'; };
    const cr = $('#key-create');
    if (cr) cr.onclick = async () => {
      const k = normKey($('#key-in').value); const bad = keyProblem(k); if (bad) { pendingNew = ''; draw(bad); return; }
      if (k !== pendingNew) { const res = await checkKey(k); if (res.state === 'found') { useKey(k, res.doc); enterApp(); toast('기록을 불러왔어요'); return; } }
      useKey(k, null); enterApp(); await syncNow(true);
    };
    const cc = $('#key-cancel'); if (cc) cc.onclick = () => { pendingNew = ''; draw(); };
  };
  draw();
}
function enterApp() { go('home'); syncNow(); }
/* 다른 기기 변경을 자주 받아오기: 노트를 열거나 누를 때, 그리고 화면을 보고 있는 동안 20초마다 */
function pullSoon() { if (LOCAL.syncCode && now() - (LOCAL.lastSync || 0) > 1500) syncNow(); }
setInterval(() => { if (document.visibilityState === 'visible' && LOCAL.syncCode && now() - (LOCAL.lastSync || 0) > 15000) syncNow(); }, 20000);
/* 말씀 노트에서 성구를 누르면 #read/책/장/절 로 들어옴 */
function handleHash() {
  const m = location.hash.match(/^#read\/(\d+)\/(\d+)(?:\/(\d+))?/); if (!m || !LOCAL.syncCode) return;
  const b = +m[1], c = +m[2], v = +(m[3] || 0);
  history.replaceState(null, '', location.pathname);
  if (BOOKS[b] && BOOKS[b].c[c - 1]) openRead(b, c, v);
}
window.addEventListener('hashchange', () => { if (BOOKS.length) handleHash(); });

/* ---------- 설정 ---------- */
const settings = () => (() => { const s = Object.assign({ theme: 'paper', fs: 18, lh: 1.9, layout: 'lines', para: false, noteOpen: false }, getSingle('settings') || {}); if (s.layout === 'para') { s.layout = 'flow'; s.para = true; } return s; })();
function applySettings() {
  const s = settings();
  document.body.dataset.theme = s.theme;
  document.documentElement.style.setProperty('--fs', s.fs + 'px');
  document.documentElement.style.setProperty('--lh', String(s.lh));
  const tc = { paper: '#F7F3EA', navy: '#13294B', green: '#F1F4EE', dark: '#1A1815' }[s.theme];
  $('meta[name="theme-color"]').setAttribute('content', tc);
}
function updateSettings(p) { setSingle('settings', Object.assign(settings(), p)); applySettings(); persist(); }

/* ---------- 화면 전환 ---------- */
let TAB = 'home';
function show(screen) {
  if (noteKey) flushNote();
  $$('.screen').forEach(s => s.hidden = s.id !== 'screen-' + screen);
  $('#tabbar').hidden = screen === 'plan' || screen === 'key';
  if (['home', 'read', 'search', 'records'].includes(screen)) {
    TAB = screen;
    $$('#tabbar button').forEach(b => b.classList.toggle('on', b.dataset.tab === screen));
  }
  closeActionBar();
}
function go(tab) {
  show(tab);
  if (tab === 'home') renderHome();
  if (tab === 'read') renderRead();
  if (tab === 'search') { renderSearch(); setTimeout(() => $('#search-input').focus({ preventScroll: true }), 50); }
  if (tab === 'records') renderRecords();
}
function refreshCurrent() {
  if (!$('#screen-home').hidden) renderHome();
  if (!$('#screen-read').hidden) renderRead(true);
  if (!$('#screen-records').hidden) renderRecords();
}

/* ---------- 토스트 / 시트 ---------- */
let toastTimer;
function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 1800);
}
function openSheet(title, html, mount) {
  const sh = $('#sheet');
  sh.innerHTML = `<div class="sheet-head"><h3>${esc(title)}</h3><button class="icon-btn" type="button" data-close aria-label="닫기">${ICON_X}</button></div><div class="sheet-body">${html}</div>`;
  sh.hidden = false; $('#sheet-backdrop').hidden = false;
  $('[data-close]', sh).onclick = closeSheet;
  if (mount) mount(sh);
}
function closeSheet() { $('#sheet').hidden = true; $('#sheet-backdrop').hidden = true; $('#sheet').innerHTML = ''; }

/* ---------- 통독 계획 (여러 개) ----------
 * DOC.plans: { id: {v: plan, t} }   DOC.pdone: { "planId:qi": {v: 'YYYY-MM-DD', t} }
 * plan = { id, name, scope:'all'|'books', books:[b], order:'seq'|'mix'|'chron', items:[장 번호...],
 *          start, end, wd:[월..일], repeat:{n, unit:'month'|'week'}, rebase:{date, qis}|null, created, t }
 * qi(계획 안 항목 번호) = 회차 × items.length + k  — 같은 장을 여러 번(반복) 읽어도 따로 기록
 */
const BOOK_SETS = [
  ['신약 전체', 39, 65], ['구약 전체', 0, 38], ['모세오경', 0, 4], ['역사서', 5, 16], ['시가서', 17, 21],
  ['대선지서', 22, 26], ['소선지서', 27, 38], ['복음서', 39, 42], ['바울서신', 44, 56], ['공동서신', 57, 64],
  ['시편', 18, 18], ['잠언', 19, 19], ['요한계시록', 65, 65]];
const plansAll = () => liveEntries('plans').map(([, e]) => e.v).sort((a, b) => a.created - b.created);
const planById = id => getV('plans', id);
function savePlan(p) { p.t = now(); setV('plans', p.id, p); persist(); }
const addMonths = (d, n) => { const x = new Date(d.getFullYear(), d.getMonth() + n, 1); const last = new Date(x.getFullYear(), x.getMonth() + 1, 0).getDate(); x.setDate(Math.min(d.getDate(), last)); return x; };
function planItems(scope, books, order) {
  if (scope === 'books') {
    const out = []; [...books].sort((a, b) => a - b).forEach(b => BOOKS[b].c.forEach((_, ci) => out.push(CH_IDX[`${b}:${ci + 1}`]))); return out;
  }
  if (order === 'chron') {
    const out = []; CHRON.forEach(a => { const b = BOOKS.findIndex(x => x.a === a); BOOKS[b].c.forEach((_, ci) => out.push(CH_IDX[`${b}:${ci + 1}`])); }); return out;
  }
  return CH.map((_, i) => i);
}
function roundWindows(p) {
  const n = p.repeat && p.repeat.n > 1 ? p.repeat.n : 1;
  if (n === 1) return [{ start: p.start, end: p.end }];
  const s0 = parseYmd(p.start); const out = [];
  for (let r = 0; r < n; r++) {
    const s = p.repeat.unit === 'week' ? addDays(s0, 7 * r) : addMonths(s0, r);
    const e = p.repeat.unit === 'week' ? addDays(s0, 7 * r + 6) : addDays(addMonths(s0, r + 1), -1);
    out.push({ start: ymd(s), end: ymd(e) });
  }
  return out;
}
const planRounds = p => (p.repeat && p.repeat.n > 1 ? p.repeat.n : 1);
const planTotal = p => p.items.length * planRounds(p);
const qiCh = (p, qi) => p.items[qi % p.items.length];
function readingDates(startS, endS, wd) {
  const out = []; let d = parseYmd(startS); const end = parseYmd(endS);
  while (d <= end) { if (wd[wdIdx(d)]) out.push(ymd(d)); d = addDays(d, 1); }
  return out;
}
/* 절 수 기준으로 고르게 나누되 장 단위로 끊음. qis: 항목 번호 목록 */
function distribute(qis, n, p) {
  const days = Array.from({ length: n }, () => []);
  if (!n) return days;
  const w = qi => CH[qiCh(p, qi)].w;
  const W = qis.reduce((s, q) => s + w(q), 0);
  let cum = 0, k = 0;
  for (let d = 0; d < n; d++) {
    const target = W * (d + 1) / n;
    while (k < qis.length && (d === n - 1 || cum + w(qis[k]) / 2 <= target)) { cum += w(qis[k]); days[d].push(qis[k]); k++; }
  }
  return days;
}
function distributeFor(p, qis, dates) {
  if (p.order === 'mix' && p.scope !== 'books') {
    const ot = qis.filter(q => CH[qiCh(p, q)].b < OT_COUNT), nt = qis.filter(q => CH[qiCh(p, q)].b >= OT_COUNT);
    const a = distribute(ot, dates.length, p), b = distribute(nt, dates.length, p);
    return a.map((x, i) => x.concat(b[i]));
  }
  return distribute(qis, dates.length, p);
}
const schedCache = new Map();
function planSchedule(p) {
  const key = JSON.stringify([p.id, p.t, p.start, p.end, p.wd, p.order, p.items.length, p.repeat, p.rebase && p.rebase.date, p.rebase && p.rebase.qis.length]);
  if (schedCache.has(key)) return schedCache.get(key);
  const L = p.items.length; const rb = p.rebase; const out = [];
  roundWindows(p).forEach((w, r) => {
    if (rb && w.end < rb.date) return;
    let dates, qis;
    if (rb && w.start <= rb.date && rb.date <= w.end) { dates = readingDates(rb.date, w.end, p.wd); qis = rb.qis; }
    else { dates = readingDates(w.start, w.end, p.wd); qis = p.items.map((_, k) => r * L + k); }
    const per = distributeFor(p, qis, dates);
    dates.forEach((date, i) => { if (per[i].length) out.push({ date, round: r, qis: per[i] }); });
  });
  if (schedCache.size > 30) schedCache.clear();
  schedCache.set(key, out);
  return out;
}
const pkey = (p, qi) => `${p.id}:${qi}`;
const isDone = (p, qi) => !!getV('pdone', pkey(p, qi));
function planDoneCount(p) { const pre = p.id + ':'; let n = 0; for (const [k, e] of Object.entries(DOC.pdone)) if (e && e.v && k.startsWith(pre)) n++; return n; }
function groupLabel(chs) {
  if (!chs.length) return '쉬어가는 날';
  const groups = [];
  chs.forEach(i => {
    const { b, c } = CH[i]; const g = groups[groups.length - 1];
    if (g && g.b === b && g.to === c - 1) g.to = c; else groups.push({ b, from: c, to: c });
  });
  return groups.map(g => `${bookName(g.b)} ${g.from === g.to ? g.from : g.from + '–' + g.to}장`).join(' · ');
}
const dayChs = (p, d) => d.qis.map(q => qiCh(p, q));
const estMinutes = chs => Math.max(1, Math.round(chs.reduce((s, i) => s + CH[i].w, 0) * 0.15));
function planStatus(p) {
  const sch = planSchedule(p); const t = todayStr();
  const todayDay = sch.find(d => d.date === t) || null;
  const next = sch.find(d => d.date > t) || null;
  const missed = sch.filter(d => d.date < t).map(d => ({ date: d.date, qis: d.qis.filter(q => !isDone(p, q)) })).filter(d => d.qis.length);
  const behind = missed.reduce((s, d) => s + d.qis.length, 0);
  const total = planTotal(p), done = planDoneCount(p);
  const rounds = roundWindows(p); const curRound = rounds.findIndex(w => w.start <= t && t <= w.end);
  return { sch, todayDay, next, missed, behind, done, total, rounds, curRound };
}
/* 이 계획에서 다음에 읽을 것: 밀린 것 먼저, 그다음 오늘(시작 전이면 첫날) 분량 */
function planNextList(p) {
  const st = planStatus(p); const out = [];
  st.missed.forEach(d => d.qis.forEach(q => out.push(q)));
  const today = st.todayDay || (todayStr() < p.start ? st.sch[0] : null);
  if (today) today.qis.forEach(q => { if (!isDone(p, q) && !out.includes(q)) out.push(q); });
  return out;
}
/* 성경 읽기 화면에서 장을 '읽음'으로 표시하면, 각 계획에서 그 장의 가장 이른 미완료 항목을 완료 처리 */
function markPlansForChapter(ch) {
  const t = todayStr(); const hits = [];
  plansAll().forEach(p => {
    const st = planStatus(p); let found = null;
    for (const d of st.sch) { if (d.date > t) break; const q = d.qis.find(q => qiCh(p, q) === ch && !isDone(p, q)); if (q != null) { found = q; break; } }
    let due = found != null;
    if (found == null && st.curRound >= 0) {
      const w = st.rounds[st.curRound];
      const limit = planRounds(p) > 1 ? w.end : ymd(addDays(new Date(), 7));   // 미리 읽기: 반복 계획은 이번 회차 안, 한 번 계획은 7일 안
      for (const d of st.sch) { if (d.date <= t || d.date > w.end || d.date > limit) continue; const q = d.qis.find(q => qiCh(p, q) === ch && !isDone(p, q)); if (q != null) { found = q; break; } }
    }
    if (found != null) { setV('pdone', pkey(p, found), t); hits.push({ p, due }); }
  });
  hits.sort((a, b) => b.due - a.due);
  return hits.map(h => h.p);
}
function unmarkPlansForChapterToday(ch) {
  const t = todayStr();
  plansAll().forEach(p => { const pre = p.id + ':'; for (const [k, e] of Object.entries(DOC.pdone)) if (e && e.v === t && k.startsWith(pre) && qiCh(p, +k.slice(pre.length)) === ch) setV('pdone', k, null); });
}
function toggleItem(pid, qi) {
  const p = planById(pid); if (!p) return;
  const k = pkey(p, qi);
  if (getV('pdone', k)) setV('pdone', k, null);
  else { setV('pdone', k, todayStr()); const ch = qiCh(p, qi); const rk = `${CH[ch].b}:${CH[ch].c}`; if (!getV('read', rk)) setV('read', rk, todayStr()); }
  persist();
}
function rebalancePlan(pid) {
  const p = planById(pid); if (!p) return;
  const t = todayStr(); const st = planStatus(p);
  const w = planRounds(p) > 1 ? st.rounds[st.curRound] : { start: p.start, end: p.end };
  if (!w || w.end < t) { toast('계획 기간이 끝났어요. 새 계획을 세워 보세요'); return; }
  const lastRound = planRounds(p) > 1 ? st.curRound : 0; const L = p.items.length;
  const qis = [];
  for (let q = 0; q < (lastRound + 1) * L; q++) if (!isDone(p, q)) qis.push(q);
  p.rebase = { date: t, qis };
  savePlan(p); renderHome(); toast(`‘${p.name}’ 남은 분량을 다시 나눴어요`);
}
function deletePlan(pid) {
  const p = planById(pid); if (!p) return;
  setV('plans', pid, null);
  const pre = pid + ':'; for (const [k, e] of Object.entries(DOC.pdone)) if (e && e.v && k.startsWith(pre)) setV('pdone', k, null);
  persist(); renderHome(); toast('계획을 지웠어요');
}
/* 예전 단일 계획(DOC.plan)을 여러 계획 구조로 옮김 */
function migratePlans() {
  const old = DOC.plan && DOC.plan.v;
  if (!old || !old.all) return false;
  const id = 'p' + (old.created || now());
  if (!DOC.plans[id]) {
    const items = old.all.slice();
    const p = { id, name: `성경 전체 · ${planLenLabel(old.start, old.end)}`, scope: 'all', books: [], order: old.order || 'seq', items,
      start: old.start, end: old.end, wd: old.wd, repeat: { n: 1, unit: 'month' }, rebase: null, created: old.created || now(), t: now() };
    items.forEach((ch, qi) => { const r = getV('read', `${CH[ch].b}:${CH[ch].c}`); if (r && r >= (old.since || '0')) DOC.pdone[pkey(p, qi)] = { v: r, t: now() }; });
    if (old.queue && old.queue.length < items.length) p.rebase = { date: old.start, qis: old.queue.map(ch => items.indexOf(ch)).filter(q => q >= 0 && !DOC.pdone[pkey(p, q)]) };
    DOC.plans[id] = { v: p, t: now() };
  }
  DOC.plan = { v: null, t: now() };
  return true;
}
function planLenLabel(s, e) {
  const days = Math.round((parseYmd(e) - parseYmd(s)) / 864e5) + 1;
  return days >= 700 ? '2년' : days >= 360 ? '1년' : days >= 175 ? '6개월' : days >= 85 ? '3개월' : days >= 28 ? `${Math.round(days / 30)}개월` : `${days}일`;
}
function scopeLabel(scope, books) {
  if (scope === 'all') return '성경 전체';
  const bs = [...books].sort((a, b) => a - b); if (!bs.length) return '책을 골라 주세요';
  const set = BOOK_SETS.find(([, a, z]) => z - a + 1 === bs.length && bs[0] === a && bs[bs.length - 1] === z);
  if (set) return set[0];
  return bs.length === 1 ? bookName(bs[0]) : `${bookName(bs[0])} 외 ${bs.length - 1}권`;
}

/* ---------- 홈 ---------- */
function ringSvg(pct) {
  const r = 38, C = 2 * Math.PI * r, f = Math.max(0, Math.min(1, pct)) * C;
  return `<svg class="ring" width="92" height="92" viewBox="0 0 92 92" role="img" aria-label="진행률 ${Math.round(pct * 100)}%">
    <circle cx="46" cy="46" r="${r}" fill="none" stroke="rgba(255,255,255,.18)" stroke-width="9"/>
    <circle cx="46" cy="46" r="${r}" fill="none" stroke="var(--hero-muted)" stroke-width="9" stroke-linecap="round" stroke-dasharray="${f} ${C}" transform="rotate(-90 46 46)"/>
    <text x="46" y="52" text-anchor="middle" fill="currentColor" stroke="none" font-size="18" font-weight="700" font-family="Noto Sans KR">${Math.round(pct * 100)}%</text></svg>`;
}
function streak() {
  const days = new Set(liveEntries('read').map(([, e]) => e.v));
  let d = new Date(); if (!days.has(ymd(d))) d = addDays(d, -1);
  let n = 0; while (days.has(ymd(d))) { n++; d = addDays(d, -1); }
  return n;
}
const showAllMissed = {};
const itemRow = (p, q) => { const ch = qiCh(p, q); const done = isDone(p, q);
  return `<div class="portion ${done ? 'read' : ''}"><button class="chk" type="button" data-toggle="${p.id}|${q}" aria-label="${esc(chLabel(ch))} 읽음 표시">${ICON_CHECK}</button>
  <button class="p-open" type="button" data-open-ch="${ch}">${esc(chLabel(ch))}</button><span class="muted small">${CH[ch].w}절</span></div>`; };
function planCard(p) {
  const st = planStatus(p); const t = todayStr(); const pct = st.total ? st.done / st.total : 0;
  const rounds = planRounds(p);
  const roundTxt = rounds > 1 ? ` · ${st.curRound >= 0 ? st.curRound + 1 : (t < p.start ? 0 : rounds)}/${rounds}회차` : '';
  let h = `<div class="card plan-card"><div class="row-between"><b class="serif" style="font-size:16px">${esc(p.name)}</b><button class="link" type="button" data-pmenu="${p.id}">관리</button></div>
    <div class="pbar" aria-hidden="true"><i style="width:${(pct * 100).toFixed(1)}%"></i></div>
    <div class="muted small">${st.done}/${st.total}장 · ${Math.round(pct * 100)}%${roundTxt} · ${t < p.start ? fmtMD(p.start) + ' 시작' : '~' + fmtYMD(p.end)}</div>`;
  if (st.behind > 0) {
    const LIMIT = 3; const list = showAllMissed[p.id] ? st.missed : st.missed.slice(-LIMIT);
    h += `<div class="notice stack" style="gap:8px;margin-top:10px"><span><b>${st.behind}장</b> 밀려 있어요</span>
      <div class="chapter-nav"><button class="btn primary" type="button" data-pact="missed" data-pid="${p.id}">밀린 장 이어 읽기</button><button class="btn ghost" type="button" data-pact="rebalance" data-pid="${p.id}" style="background:var(--surface)">분량 다시 나누기</button></div></div>
      ${st.missed.length > LIMIT && !showAllMissed[p.id] ? `<button class="link" type="button" data-pact="missed-all" data-pid="${p.id}">이전 ${st.missed.length - LIMIT}일 더 보기</button>` : ''}
      ${list.map(d => `<div class="muted small" style="margin-top:10px;font-weight:700">밀림 · ${fmtMD(d.date)}</div>` + d.qis.map(q => itemRow(p, q)).join('')).join('')}`;
  }
  const day = st.todayDay || (t < p.start ? st.sch[0] : null);
  if (st.done >= st.total) h += `<div class="notice" style="margin-top:10px">이 계획을 모두 읽었어요</div>`;
  else if (day && day.qis.length) h += `<div class="muted small" style="margin-top:12px;font-weight:700">${st.todayDay ? '오늘' : '첫날'} · ${fmtMD(day.date)} · 약 ${estMinutes(dayChs(p, day))}분</div>` + day.qis.map(q => itemRow(p, q)).join('');
  else if (st.next) h += `<div class="muted small" style="margin-top:10px">오늘은 쉬는 날 · 다음 ${fmtMD(st.next.date)} ${esc(groupLabel(dayChs(p, st.next)))}</div>`;
  else if (!st.behind) h += `<div class="muted small" style="margin-top:10px">계획 기간이 끝났어요</div>`;
  return h + '</div>';
}
function todayAll() {
  const t = todayStr(); let tot = 0, done = 0; const chs = []; let first = null;
  plansAll().forEach(p => {
    const st = planStatus(p);
    const nx = planNextList(p); if (first == null && nx.length) first = qiCh(p, nx[0]);
    if (st.todayDay) st.todayDay.qis.forEach(q => { tot++; if (isDone(p, q)) done++; chs.push(qiCh(p, q)); });
  });
  return { tot, done, chs, first, behind: plansAll().reduce((s, p) => s + planStatus(p).behind, 0) };
}
function renderHome() {
  const t = new Date();
  $('#home-date').textContent = `${t.getMonth() + 1}월 ${t.getDate()}일 ${WD[wdIdx(t)]}요일`;
  renderSyncPill();
  const plans = plansAll(); let h = '';
  if (!plans.length) {
    h += `<div class="hero" style="flex-direction:column;align-items:stretch;gap:8px">
      <div class="h-sub">아직 통독 계획이 없어요</div>
      <div class="h-main">성경 전체든 한 권이든<br>기간을 정하면 매일 분량을 나눠 드려요</div>
      <button class="btn primary" type="button" data-act="plan" style="background:var(--hero-ink);color:var(--hero)">통독 계획 세우기</button></div>`;
  } else {
    const ta = todayAll(); const pct = ta.tot ? ta.done / ta.tot : (ta.behind ? 0 : 1);
    const main = ta.tot ? (ta.done >= ta.tot ? '오늘 분량을 다 읽었어요' : groupLabel(ta.chs)) : '오늘은 정해진 분량이 없어요';
    h += `<button class="hero" type="button" data-act="today">${ringSvg(pct)}
      <div style="min-width:0"><div class="h-sub">오늘 읽을 분량 · 계획 ${plans.length}개 · ${ta.done}/${ta.tot}장</div>
      <div class="h-main">${esc(main)}</div><div class="h-sub">${ta.tot ? `약 ${estMinutes(ta.chs)}분` : ''}${ta.behind ? ` · 밀린 ${ta.behind}장` : ''}${streak() ? ` · 연속 ${streak()}일` : ''}</div></div></button>`;
    h += plans.map(planCard).join('');
    h += `<button class="btn ghost block" type="button" data-act="plan">+ 계획 추가하기</button>`;
  }
  h += `<a class="card row-between" href="notes/" style="text-decoration:none;color:inherit"><span><span class="muted small">예배 · 성경공부 · 큐티</span><br><b class="serif" style="font-size:16px">말씀 노트 열기</b> <span class="muted small">${liveEntries('snotes').length}개</span></span><span style="color:var(--accent);font-weight:700">›</span></a>`;
  const last = getSingle('last');
  if (last) h += `<button class="card row-between" type="button" data-act="continue" style="text-align:left;width:100%"><span><span class="muted small">이어 읽기</span><br><b class="serif" style="font-size:16px">${esc(bookName(last.b))} ${last.c}장</b></span><span style="color:var(--accent);font-weight:700">›</span></button>`;
  h += `<h2 class="sec">내 기록</h2><div class="stats">
    <button class="stat" type="button" data-rec="hl"><b>${liveEntries('hl').length}</b><span>형광펜</span></button>
    <button class="stat" type="button" data-rec="memo"><b>${liveEntries('memo').length}</b><span>메모</span></button>
    <button class="stat" type="button" data-rec="bm"><b>${liveEntries('bm').length}</b><span>북마크</span></button></div>`;
  const memos = liveEntries('memo').sort((a, b) => b[1].t - a[1].t);
  if (memos.length) {
    const [k, e] = memos[0]; const [b, c, v] = k.split(':').map(Number);
    h += `<button class="rec" type="button" data-jump="${k}"><div class="r1"><span>${esc(refLabel(b, c, v))} · 최근 메모</span><span>${relTime(e.t)}</span></div>
      <div class="r2">${esc(stripSup(BOOKS[b].c[c - 1][v - 1]))}</div><div class="r3">${esc(e.v)}</div></button>`;
  }
  h += `<div class="foot-row"><button type="button" class="ver-btn" data-ver>말씀 서재 v${APP_VERSION} #${DEV_NO}</button><button type="button" class="copy-link" data-act="copy-link">링크 복사</button></div>`;
  const body = $('#home-body'); body.innerHTML = `<div class="stack">${h}</div>`;
  body.onclick = e => {
    const a = e.target.closest('[data-act],[data-pact],[data-toggle],[data-open-ch],[data-rec],[data-jump],[data-pmenu]'); if (!a) return;
    if (a.dataset.toggle) { const [pid, q] = a.dataset.toggle.split('|'); toggleItem(pid, +q); renderHome(); return; }
    if (a.dataset.openCh) { const c = CH[+a.dataset.openCh]; openRead(c.b, c.c); return; }
    if (a.dataset.rec) { recTab = a.dataset.rec; go('records'); return; }
    if (a.dataset.jump) { const [b, c, v] = a.dataset.jump.split(':').map(Number); openRead(b, c, v); return; }
    if (a.dataset.pmenu) { openPlanMenu(a.dataset.pmenu); return; }
    if (a.dataset.pact) {
      const pid = a.dataset.pid, act = a.dataset.pact;
      if (act === 'rebalance') rebalancePlan(pid);
      if (act === 'missed-all') { showAllMissed[pid] = true; renderHome(); }
      if (act === 'missed') { const p = planById(pid); const n = planNextList(p); if (n.length) { const ch = CH[qiCh(p, n[0])]; openRead(ch.b, ch.c); } }
      return;
    }
    const act = a.dataset.act;
    if (act === 'plan') openPlanScreen();
    if (act === 'copy-link') copyAppLink();
    if (act === 'continue') { const l = getSingle('last'); openRead(l.b, l.c); }
    if (act === 'today') { const f = todayAll().first; if (f != null) openRead(CH[f].b, CH[f].c); else go('read'); }
  };
}
async function copyAppLink() {
  const url = location.origin + location.pathname;
  try { await navigator.clipboard.writeText(url); toast('앱 링크를 복사했어요'); }
  catch (e) { toast(url); }
}
function openPlanMenu(pid) {
  const p = planById(pid); if (!p) return;
  const st = planStatus(p);
  openSheet('계획 관리', `<div class="stack">
    <label class="field"><span>계획 이름</span><input id="pm-name" value="${esc(p.name)}" maxlength="40"></label>
    <div class="muted small" style="line-height:1.7">${esc(scopeLabel(p.scope, p.books))} · ${p.items.length}장${planRounds(p) > 1 ? ` × ${planRounds(p)}회 (${p.repeat.unit === 'week' ? '매주' : '매달'})` : ''}<br>
      ${fmtYMD(p.start)} ~ ${fmtYMD(p.end)} · 읽는 요일 ${p.wd.map((x, i) => x ? WD[i] : '').join('')}<br>진행 ${st.done}/${st.total}장</div>
    <button class="btn primary block" type="button" id="pm-save">이름 저장</button>
    <button class="btn ghost block" type="button" id="pm-del">이 계획 지우기</button></div>`, sh => {
    $('#pm-save', sh).onclick = () => { const v = $('#pm-name', sh).value.trim(); if (v) { p.name = v; savePlan(p); } closeSheet(); renderHome(); };
    $('#pm-del', sh).onclick = e => {
      const b = e.currentTarget;
      if (!b.dataset.sure) { b.dataset.sure = '1'; b.textContent = '정말 지울까요? 한 번 더 누르면 지워져요'; b.style.color = 'var(--accent)'; return; }
      closeSheet(); deletePlan(pid);
    };
  });
}

/* ---------- 통독 계획 세우기 화면 ---------- */
let planDraft = null;
const ONCE = [['1w', '1주', 'd', 7], ['2w', '2주', 'd', 14], ['1m', '1개월', 'm', 1], ['3m', '3개월', 'm', 3], ['6m', '6개월', 'm', 6], ['1y', '1년', 'm', 12], ['2y', '2년', 'm', 24], ['custom', '직접', '', 0]];
function openPlanScreen() {
  const t = todayStr(); const first = !plansAll().length;
  planDraft = { scope: first ? 'all' : 'books', books: new Set(first ? [] : [65]), mode: first ? 'once' : 'repeat', period: first ? '1y' : '1m',
    unit: 'month', count: 12, start: t, end: '', wd: [1, 1, 1, 1, 1, 1, 1], order: 'seq', name: '' };
  show('plan'); renderPlan();
}
function draftPlan(d) {
  const items = planItems(d.scope, d.books, d.order);
  let end, repeat = { n: 1, unit: d.unit };
  if (d.mode === 'repeat') {
    repeat.n = Math.max(2, d.count);
    const s0 = parseYmd(d.start);
    end = ymd(d.unit === 'week' ? addDays(s0, 7 * repeat.n - 1) : addDays(addMonths(s0, repeat.n), -1));
  } else if (d.period === 'custom') end = d.end || ymd(addDays(parseYmd(d.start), 29));
  else { const o = ONCE.find(x => x[0] === d.period); end = ymd(o[2] === 'd' ? addDays(parseYmd(d.start), o[3] - 1) : addDays(addMonths(parseYmd(d.start), o[3]), -1)); }
  const autoName = `${scopeLabel(d.scope, d.books)} · ${d.mode === 'repeat' ? `${d.unit === 'week' ? '매주' : '매달'} × ${repeat.n}` : (ONCE.find(x => x[0] === d.period) || [0, ''])[1] === '직접' ? planLenLabel(d.start, end) : ONCE.find(x => x[0] === d.period)[1]}`;
  return { id: 'draft', name: d.name.trim() || autoName, autoName, scope: d.scope, books: [...d.books].sort((a, b) => a - b), order: d.scope === 'all' ? d.order : 'seq',
    items, start: d.start, end, wd: d.wd.slice(), repeat, rebase: null, created: now(), t: -1 };
}
function renderPlan() {
  const d = planDraft; const fp = draftPlan(d);
  const ok = fp.items.length > 0;
  const sch = ok ? planSchedule(fp) : []; const n = sch.length; const total = planTotal(fp);
  const verses = fp.items.reduce((s, i) => s + CH[i].w, 0) * planRounds(fp);
  const bookPick = d.scope === 'books' ? `
    <div class="chips">${BOOK_SETS.map(([lab, a, z]) => { const on = [...Array(z - a + 1)].every((_, k) => d.books.has(a + k)) && d.books.size === z - a + 1;
      return `<button type="button" class="${on ? 'on' : ''}" data-set="${a}-${z}">${lab}</button>`; }).join('')}</div>
    <details class="book-pick" ${d.books.size && !BOOK_SETS.some(([, a, z]) => d.books.size === z - a + 1 && d.books.has(a) && d.books.has(z)) ? 'open' : ''}><summary>책 직접 고르기 (${d.books.size}권 선택)</summary>
      <div class="book-group">구약</div><div class="book-grid">${BOOKS.slice(0, 39).map((bk, i) => `<button type="button" data-bk="${i}" class="${d.books.has(i) ? 'on' : ''}">${esc(bk.n)}</button>`).join('')}</div>
      <div class="book-group">신약</div><div class="book-grid">${BOOKS.slice(39).map((bk, i) => `<button type="button" data-bk="${39 + i}" class="${d.books.has(39 + i) ? 'on' : ''}">${esc(bk.n)}</button>`).join('')}</div></details>` : '';
  let h = `<div class="stack">
  <div class="field"><span>무엇을 읽을까요?</span>
    <div class="opt-grid" style="grid-template-columns:1fr 1fr"><button type="button" class="opt ${d.scope === 'all' ? 'on' : ''}" data-scope="all">성경 전체</button><button type="button" class="opt ${d.scope === 'books' ? 'on' : ''}" data-scope="books">일부 (책 고르기)</button></div>
    ${bookPick}
    <div class="muted small" style="font-weight:400">${esc(scopeLabel(d.scope, d.books))} · ${fp.items.length.toLocaleString()}장</div></div>
  <div class="field"><span>어떻게 읽을까요?</span>
    <div class="opt-grid" style="grid-template-columns:1fr 1fr"><button type="button" class="opt ${d.mode === 'once' ? 'on' : ''}" data-mode="once">기간 안에 한 번</button><button type="button" class="opt ${d.mode === 'repeat' ? 'on' : ''}" data-mode="repeat">반복해서 여러 번</button></div>
    ${d.mode === 'once' ? `<div class="opt-grid" style="grid-template-columns:repeat(4,1fr)">${ONCE.map(([id, lab]) => `<button type="button" class="opt ${d.period === id ? 'on' : ''}" data-period="${id}">${lab}</button>`).join('')}</div>`
      : `<div class="row-between" style="font-weight:400"><div class="opt-grid" style="grid-template-columns:1fr 1fr;flex:1"><button type="button" class="opt ${d.unit === 'week' ? 'on' : ''}" data-unit="week">매주</button><button type="button" class="opt ${d.unit === 'month' ? 'on' : ''}" data-unit="month">매달</button></div>
        <div class="stepper"><button type="button" data-cnt="-1" aria-label="횟수 줄이기">−</button><b>${Math.max(2, d.count)}회</b><button type="button" data-cnt="1" aria-label="횟수 늘리기">+</button></div></div>
        <div class="muted small" style="font-weight:400">${d.unit === 'week' ? '한 주' : '한 달'}에 한 번씩 다 읽고, 이걸 ${Math.max(2, d.count)}번 반복해요</div>`}
  </div>
  <div class="custom-date"><label>시작 <input type="date" id="pl-start" value="${d.start}"></label>
    ${d.mode === 'once' && d.period === 'custom' ? `<label>끝 <input type="date" id="pl-end" value="${fp.end}" min="${d.start}"></label>` : `<span>→ ${fmtYMD(fp.end)}</span>`}</div>
  <div class="field"><span>읽는 요일</span>
    <div class="opt-grid w7">${WD.map((w, i) => `<button type="button" class="opt ${d.wd[i] ? 'on' : ''}" data-wd="${i}" aria-pressed="${!!d.wd[i]}">${w}</button>`).join('')}</div></div>
  ${d.scope === 'all' ? `<div class="field"><span>읽는 순서</span><div class="opt-list">
    ${[['seq', '성경 순서', '창세기부터 요한계시록까지'], ['mix', '구약 + 신약 함께', '매일 구약과 신약을 나눠 읽기'], ['chron', '역사 순서', '사건이 일어난 순서에 가깝게 권 단위로 재배치']]
      .map(([id, lab, ds]) => `<button type="button" class="opt-wide ${d.order === id ? 'on' : ''}" data-order="${id}"><b>${lab}</b><small>${ds}</small></button>`).join('')}</div></div>` : ''}
  <label class="field"><span>계획 이름</span><input id="pl-name" value="${esc(d.name)}" placeholder="${esc(fp.autoName)}" maxlength="40"></label>
  <div class="summary">
    <div class="row-between"><span class="sub">${total.toLocaleString()}장${planRounds(fp) > 1 ? ` (${fp.items.length}장 × ${planRounds(fp)}회)` : ''} · 읽는 날 ${n}일</span><span class="sub">하루 약 ${n ? Math.round(verses * 0.15 / n) : 0}분</span></div>
    <div class="big">${!ok ? '책을 골라 주세요' : n ? `하루 약 ${(total / n).toFixed(1)}장` : '읽는 날이 없어요'}</div>
    <div class="pv">${sch.slice(0, 4).map(x => `<div><span>${fmtMD(x.date)}</span><span>${esc(groupLabel(dayChs(fp, x)))}</span></div>`).join('')}${n > 4 ? `<div><span>…</span><span>${fmtMD(sch[n - 1].date)} ${esc(groupLabel(dayChs(fp, sch[n - 1])))}</span></div>` : ''}</div>
  </div>
  <div class="muted small">분량은 절 수 기준으로 고르게 나눠요. 계획은 여러 개 함께 진행할 수 있고, 같은 장을 읽으면 모든 계획에 함께 체크돼요.</div>
  <button class="btn primary block" type="button" id="pl-go" ${ok && n ? '' : 'disabled'}>이 계획 추가하기</button>
  </div>`;
  const body = $('#plan-body'); const sc = body.scrollTop; body.innerHTML = h; body.scrollTop = sc;
  body.onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.scope) { d.scope = b.dataset.scope; if (d.scope === 'books' && !d.books.size) d.books = new Set([65]); renderPlan(); }
    else if (b.dataset.set) { const [a, z] = b.dataset.set.split('-').map(Number); d.books = new Set([...Array(z - a + 1)].map((_, k) => a + k)); renderPlan(); }
    else if (b.dataset.bk) { const i = +b.dataset.bk; d.books.has(i) ? d.books.delete(i) : d.books.add(i); renderPlan(); }
    else if (b.dataset.mode) { d.mode = b.dataset.mode; renderPlan(); }
    else if (b.dataset.period) { d.period = b.dataset.period; renderPlan(); }
    else if (b.dataset.unit) { d.unit = b.dataset.unit; if (d.unit === 'week' && d.count === 12) d.count = 4; renderPlan(); }
    else if (b.dataset.cnt) { d.count = Math.max(2, Math.min(60, Math.max(2, d.count) + +b.dataset.cnt)); renderPlan(); }
    else if (b.dataset.wd) { const i = +b.dataset.wd; d.wd[i] = d.wd[i] ? 0 : 1; if (!d.wd.some(Boolean)) d.wd[i] = 1; renderPlan(); }
    else if (b.dataset.order) { d.order = b.dataset.order; renderPlan(); }
    else if (b.id === 'pl-go') {
      const p = draftPlan(d); p.id = 'p' + now(); p.created = now(); delete p.autoName;
      savePlan(p); toast(`‘${p.name}’ 계획을 추가했어요`); go('home');
    }
  };
  $('#pl-name').oninput = e => { d.name = e.target.value; };
  $('#pl-start').onchange = e => { if (e.target.value) { d.start = e.target.value; if (d.end && d.end < d.start) d.end = ''; renderPlan(); } };
  const pe = $('#pl-end'); if (pe) pe.onchange = e => { if (e.target.value && e.target.value >= d.start) { d.end = e.target.value; renderPlan(); } };
}

/* ---------- 말씀 노트 연결 (같은 키의 DOC.snotes 만 사용) ---------- */
const KIND = { worship: '예배', study: '성경공부', qt: '큐티' };
function chapterLinks(b, c) {
  const byV = {}; const all = new Set();
  liveEntries('snotes').forEach(([id, e]) => {
    (e.v.refs || []).forEach(r => {
      if (r.b !== b || r.c !== c) return;
      all.add(id);
      const v2 = r.v2 || r.v1;
      if (r.v1) for (let v = r.v1; v <= v2; v++) (byV[v] = byV[v] || []).includes(id) || byV[v].push(id);
    });
  });
  return { byV, all: [...all] };
}
const refText = r => `${bookName(r.b)} ${r.c}${r.v1 ? ':' + r.v1 + (r.v2 && r.v2 !== r.v1 ? '-' + r.v2 : '') : '장'}`;
function noteSummary(n) {
  const lines = (n.body || '').split('\n').map(x => x.trim()).filter(x => x && !/^\d+\.$/.test(x) && !/^(제목|핵심내용|인물|장소|궁금점)/.test(x));
  return lines.slice(0, 3).join(' · ');
}
function openLinkedNotes(ids, title) {
  const notes = (ids || []).map(id => getV('snotes', id)).filter(Boolean).sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  openSheet(title, notes.map(n => `<div class="rec" style="cursor:default">
      <div class="r1"><span>${esc(KIND[n.kind] || '노트')} · ${n.date ? fmtMD(n.date) : ''}</span><span>${(n.files || []).length ? '첨부 ' + n.files.length : ''}</span></div>
      <div class="r2" style="font-weight:700">${esc(n.title || '제목 없음')}</div>
      ${noteSummary(n) ? `<div class="r3">${esc(noteSummary(n))}</div>` : ''}
      <div class="muted small">성구: ${esc((n.refs || []).map(refText).join(' · '))}</div>
      <div class="chapter-nav" style="margin-top:6px"><button class="btn ghost" type="button" data-import="${n.id}">장 노트로</button><a class="btn primary" href="notes/#${encodeURIComponent(n.id)}" style="text-decoration:none">노트 열기</a></div>
    </div>`).join('') || '<div class="empty">연결된 노트가 없어요</div>', sh => {
    $('.sheet-body', sh).onclick = e => {
      const x = e.target.closest('[data-import]'); if (!x) return;
      const n = getV('snotes', x.dataset.import); if (!n) return;
      const k = `${cur.b}:${cur.c}`; const old = getV('cnote', k) || '';
      const block = `[${KIND[n.kind] || '노트'} ${n.date ? fmtYMD(n.date) : ''}] ${n.title || ''}\n${n.body || ''}\n성구: ${(n.refs || []).map(refText).join(', ')}`;
      setV('cnote', k, old.trim() ? old + '\n\n' + block : block); persist();
      closeSheet(); updateSettings({ noteOpen: true }); renderRead(true); toast('장 노트로 가져왔어요');
    };
  });
}

/* ---------- 성경 읽기 ---------- */
let cur = { b: 0, c: 1 }; let sel = new Set(); let flashV = 0;
const stripSup = t => t.replace(/^\{[^}]*\}\s*/, '');
function openRead(b, c, v) { cur = { b, c }; flashV = v || 0; setSingle('last', { b, c }); persist(); go('read'); }
function renderRead(keepScroll) {
  const { b, c } = cur; const bk = BOOKS[b];
  $('#read-book').textContent = bk.n;
  $('#read-title').textContent = `${c}장`;
  $('#read-meta').textContent = `${b < OT_COUNT ? '구약' : '신약'} · ${bk.c[c - 1].length}절`;
  const vs = bk.c[c - 1];
  const linked = chapterLinks(b, c);
  const cb = $('#ch-notes'); cb.hidden = !linked.all.length; cb.textContent = `연결된 노트 ${linked.all.length}`;
  const flow = settings().layout === 'flow';
  const paraOn = settings().para && !!PARAS;
  const pinfo = paraOn ? PARAS[b][c - 1] : null;
  const pStart = new Set(pinfo ? pinfo[0] : []), sStart = new Set(pinfo ? pinfo[1] : []);
  const pTag = flow ? 'p' : 'div';
  let h = '';
  vs.forEach((t, i) => {
    if (paraOn && pStart.has(i + 1)) h += `${i ? `</${pTag}>` : ''}<${pTag} class="para${sStart.has(i + 1) ? ' sec' : ''}">`;
    const v = i + 1, k = `${b}:${c}:${v}`;
    const hl = getV('hl', k), memo = getV('memo', k), bm = getV('bm', k);
    const m = t.match(/^(\{[^}]*\})\s*(.*)$/);
    const body = m ? `<span class="sup">${esc(m[1])}</span> ${esc(m[2])}` : esc(t);
    const tag = flow ? 'span' : 'p';
    h += `<${tag} class="v ${sel.has(v) ? 'sel' : ''}" data-v="${v}"><span class="n">${v}</span><span class="t ${hl ? 'hl-' + hl : ''}">${body}</span>${bm ? '<span class="bm" aria-label="북마크"></span>' : ''}${linked.byV[v] ? `<button class="vnote" type="button" data-vnote="${v}" aria-label="${v}절과 연결된 노트 ${linked.byV[v].length}개">노트 ${linked.byV[v].length}</button>` : ''}</${tag}>`;
    if (memo) h += flow
      ? `<button class="memo-ico" type="button" data-memo="${v}" aria-label="${v}절 메모 보기">${ICON_PEN}</button> `
      : `<button class="memo" type="button" data-memo="${v}">${ICON_PEN}<span>${esc(memo)}</span></button>`;
    else if (flow) h += ' ';
  });
  const box = $('#verses');
  box.classList.toggle('flow', flow); box.classList.toggle('lines', !flow); box.classList.toggle('paras', paraOn);
  box.innerHTML = paraOn ? h + `</${pTag}>` : flow ? `<p class="flow-p">${h}</p>` : h;
  renderReadTools();
  renderNote();
  const rd = getV('read', `${b}:${c}`);
  const mr = $('#btn-mark-read');
  mr.textContent = rd ? `✓ 읽음 (${fmtMD(rd)}) · 취소` : '이 장 읽음 표시';
  mr.classList.toggle('read', !!rd);
  $('#btn-prev').disabled = CH_IDX[`${b}:${c}`] === 0;
  $('#btn-next').disabled = CH_IDX[`${b}:${c}`] === CH.length - 1;
  if (!keepScroll) {
    $('#read-scroll').scrollTop = 0;
    if (flashV) {
      const el = $(`.v[data-v="${flashV}"]`);
      if (el) { el.classList.add('flash'); requestAnimationFrame(() => el.scrollIntoView({ block: 'center' })); setTimeout(() => el.classList.remove('flash'), 2200); }
      flashV = 0;
    }
  }
  if (sel.size) renderActionBar();
}
const LH_MIN = 1.3, LH_MAX = 2.7;
function renderReadTools() {
  const s = settings();
  $$('#read-tools [data-rt]').forEach(b => {
    const r = b.dataset.rt;
    if (r === 'flow' || r === 'lines') b.setAttribute('aria-pressed', String(s.layout === r));
    if (r === 'para') b.setAttribute('aria-pressed', String(!!s.para));
    if (r === 'fs-') b.disabled = s.fs <= 14;
    if (r === 'fs+') b.disabled = s.fs >= 28;
    if (r === 'lh-') b.disabled = s.lh <= LH_MIN;
    if (r === 'lh+') b.disabled = s.lh >= LH_MAX;
  });
}
function readTool(r) {
  const s = settings();
  if (r === 'fs-' || r === 'fs+') {
    const fs = Math.max(14, Math.min(28, s.fs + (r === 'fs+' ? 2 : -2)));
    if (fs === s.fs) return;
    updateSettings({ fs }); renderReadTools(); toast(`글자 크기 ${fs}`);
  } else if (r === 'lh-' || r === 'lh+') {
    const lh = Math.round(Math.max(LH_MIN, Math.min(LH_MAX, s.lh + (r === 'lh+' ? 0.2 : -0.2))) * 10) / 10;
    if (lh === s.lh) return;
    updateSettings({ lh }); renderReadTools(); toast(`줄 간격 ${lh.toFixed(1)}`);
  } else if (r === 'para') {
    updateSettings({ para: !s.para }); renderRead(true); toast(!s.para ? '문단 나누기 켬' : '문단 나누기 끔');
  } else if (r !== s.layout) {
    updateSettings({ layout: r }); renderRead(true); toast(r === 'flow' ? '붙여보기' : '들여보기');
  }
}
/* ---------- 장 노트 (오른쪽 패널, 입력하면 자동 저장) ---------- */
let noteKey = '', noteTimer = null, noteDirty = false;
function flushNote() {
  clearTimeout(noteTimer); noteTimer = null; noteDirty = false;
  const ta = $('#note-text'); if (!ta || !noteKey) return;
  const v = ta.value; const old = getV('cnote', noteKey) || '';
  if (v === old) return;
  setV('cnote', noteKey, v.trim() ? v : null); persist();
  $('#note-status').textContent = LOCAL.syncCode ? '저장됨 · 내 키로 올리는 중' : '저장됨';
}
function renderNote() {
  const open = settings().noteOpen;
  document.body.classList.toggle('note-open', open);
  $('#note-panel').hidden = !open;
  $('#btn-note').setAttribute('aria-pressed', String(open));
  const k = `${cur.b}:${cur.c}`;
  if (noteKey && noteKey !== k) flushNote();
  const ta = $('#note-text');
  const saved = getV('cnote', k) || '';
  if (noteKey !== k || (!noteDirty && ta.value !== saved)) {      // 쓰는 중이 아니면 다른 기기 내용도 바로 반영
    const same = noteKey === k; const s0 = ta.selectionStart, s1 = ta.selectionEnd;
    noteKey = k; ta.value = saved;
    if (same && document.activeElement === ta) { try { ta.setSelectionRange(Math.min(s0, saved.length), Math.min(s1, saved.length)); } catch (er) {} }
    const e = DOC.cnote[k];
    $('#note-status').textContent = e && e.v ? `마지막 저장 ${relTime(e.t)}` : '입력하면 자동으로 저장돼요';
  }
  $('#note-title').textContent = `${bookName(cur.b)} ${cur.c}장 노트`;
}
function toggleNote(force) {
  flushNote();
  const open = force != null ? force : !settings().noteOpen;
  updateSettings({ noteOpen: open }); renderNote();
  if (open) pullSoon();
  if (open && innerWidth >= 700) setTimeout(() => $('#note-text').focus({ preventScroll: true }), 50);
}
/* 밀어서 노트 열고 닫기: ← (오른쪽에서 왼쪽) 열기, → (왼쪽에서 오른쪽) 닫기 */
function bindNoteSwipe() {
  const area = $('#screen-read'); let sx = 0, sy = 0, st = 0, track = false, inNote = null;
  area.addEventListener('touchstart', e => {
    if (e.touches.length !== 1 || e.target.closest('input, .action-bar, .read-tools')) { track = false; return; }
    inNote = e.target.closest('textarea');   // 노트 입력칸 위에서는 닫기(→)만 허용
    const t = e.touches[0]; sx = t.clientX; sy = t.clientY; st = Date.now(); track = true;
  }, { passive: true });
  area.addEventListener('touchend', e => {
    if (!track) return; track = false;
    const t = e.changedTouches[0]; const dx = t.clientX - sx, dy = t.clientY - sy;
    if (Date.now() - st > 800 || Math.abs(dx) < 60 || Math.abs(dy) > Math.abs(dx) * 0.6) return;   // 가로로 분명하게 민 경우만
    if (window.getSelection && String(window.getSelection())) return;                               // 글자 선택 중이면 무시
    if (inNote && (dx < 0 || inNote.selectionEnd > inNote.selectionStart)) return;                  // 노트 글자를 고르는 중이면 무시
    const open = settings().noteOpen;
    if (dx < 0 && !open) { toggleNote(true); toast('장 노트 열기 (오른쪽으로 밀면 닫혀요)'); }
    else if (dx > 0 && open) { toggleNote(false); toast('장 노트 닫기'); }
  }, { passive: true });
}
function toggleRead(i) {
  const k = `${CH[i].b}:${CH[i].c}`;
  setV('read', k, getV('read', k) ? null : todayStr()); persist();
}
function moveCh(delta) {
  const i = CH_IDX[`${cur.b}:${cur.c}`] + delta; if (i < 0 || i >= CH.length) return;
  sel.clear(); closeActionBar(); openRead(CH[i].b, CH[i].c);
}
function selRefLabel() {
  const vs = [...sel].sort((a, b) => a - b); const parts = []; let s = vs[0], p = vs[0];
  for (let i = 1; i <= vs.length; i++) { if (vs[i] === p + 1) { p = vs[i]; continue; } parts.push(s === p ? `${s}` : `${s}-${p}`); s = p = vs[i]; }
  return `${bookName(cur.b)} ${cur.c}:${parts.join(', ')}`;
}
function renderActionBar() {
  const bar = $('#action-bar'); bar.hidden = false;
  $('#ab-ref').textContent = selRefLabel() + (sel.size > 1 ? ` (${sel.size}절)` : '');
  const keys = [...sel].map(v => `${cur.b}:${cur.c}:${v}`);
  const cols = new Set(keys.map(k => getV('hl', k)));
  const one = cols.size === 1 ? [...cols][0] : null;
  $('#swatches').innerHTML = HL.map(([id, lab]) => `<button type="button" data-hl="${id}" class="${one === id ? 'on' : ''}" style="background:var(--hl-${id})" aria-label="${lab} 형광펜"></button>`).join('')
    + `<button type="button" class="none" data-hl="" aria-label="형광펜 지우기">✕</button>`;
  const allBm = keys.every(k => getV('bm', k));
  $('#ab-bookmark').textContent = allBm ? '북마크 해제' : '북마크';
}
function closeActionBar() { $('#action-bar').hidden = true; if (sel.size) { sel.clear(); $$('.v.sel').forEach(e => e.classList.remove('sel')); } }
function openMemo(v) {
  const k = `${cur.b}:${cur.c}:${v}`; const t = BOOKS[cur.b].c[cur.c - 1][v - 1]; const old = getV('memo', k) || '';
  openSheet(`메모 · ${refLabel(cur.b, cur.c, v)}`, `<div class="stack">
    <div class="serif" style="font-size:15px;line-height:1.7">${esc(t)}</div>
    <label class="field"><span>메모</span><textarea id="memo-text" placeholder="묵상, 설교 노트, 기도 제목 등">${esc(old)}</textarea></label>
    <button class="btn primary block" type="button" id="memo-save">저장</button>
    ${old ? '<button class="btn ghost block" type="button" id="memo-del">메모 삭제</button>' : ''}</div>`, sh => {
    $('#memo-text', sh).focus();
    $('#memo-save', sh).onclick = () => { const v2 = $('#memo-text', sh).value.trim(); setV('memo', k, v2 || null); persist(); closeSheet(); closeActionBar(); renderRead(true); toast(v2 ? '메모를 저장했어요' : '메모를 지웠어요'); };
    const del = $('#memo-del', sh); if (del) del.onclick = () => { setV('memo', k, null); persist(); closeSheet(); closeActionBar(); renderRead(true); toast('메모를 지웠어요'); };
  });
}
function openToc(startBook) {
  let mode = startBook == null ? 'books' : 'chapters'; let b = startBook == null ? cur.b : startBook;
  const draw = sh => {
    const body = $('.sheet-body', sh); $('.sheet-head h3', sh).textContent = mode === 'books' ? '성경 목차' : `${bookName(b)} — 장 선택`;
    if (mode === 'books') {
      const grid = (from, to) => `<div class="book-grid">${BOOKS.slice(from, to).map((bk, i) => `<button type="button" data-b="${from + i}" class="${from + i === cur.b ? 'on' : ''}">${esc(bk.n)}</button>`).join('')}</div>`;
      body.innerHTML = `<div class="book-group">구약 39권</div>${grid(0, 39)}<div class="book-group">신약 27권</div>${grid(39, 66)}`;
    } else {
      body.innerHTML = `<button class="link" type="button" data-back>‹ 책 목록</button><div class="ch-grid">${BOOKS[b].c.map((_, i) =>
        `<button type="button" data-c="${i + 1}" class="${getV('read', `${b}:${i + 1}`) ? 'read' : ''} ${b === cur.b && i + 1 === cur.c ? 'on' : ''}">${i + 1}</button>`).join('')}</div>`;
    }
  };
  openSheet('성경 목차', '', sh => {
    draw(sh);
    $('.sheet-body', sh).onclick = e => {
      const x = e.target.closest('button'); if (!x) return;
      if (x.dataset.b) { b = +x.dataset.b; mode = 'chapters'; draw(sh); $('.sheet-body', sh).scrollTop = 0; }
      else if (x.dataset.back != null) { mode = 'books'; draw(sh); }
      else if (x.dataset.c) { closeSheet(); sel.clear(); openRead(b, +x.dataset.c); }
    };
  });
}
function openFont() {
  const draw = sh => { $('.sheet-body', sh).innerHTML = `<div class="fs-row"><button type="button" data-fs="-1" aria-label="작게">가-</button><b style="min-width:60px;text-align:center">${settings().fs}px</b><button type="button" data-fs="1" aria-label="크게">가+</button></div>
    <div class="serif" style="font-size:var(--fs);line-height:1.9;padding:6px 0 10px">태초에 하나님이 천지를 창조하시니라</div>${themeRow()}`; };
  openSheet('글자 크기 · 테마', '', sh => {
    draw(sh);
    $('.sheet-body', sh).onclick = e => {
      const x = e.target.closest('button'); if (!x) return;
      if (x.dataset.fs) { updateSettings({ fs: Math.max(14, Math.min(28, settings().fs + 2 * +x.dataset.fs)) }); renderReadTools(); }
      if (x.dataset.theme) updateSettings({ theme: x.dataset.theme });
      draw(sh);
    };
  });
}
const themeRow = () => `<div class="theme-row">${[['paper', '종이', '#F7F3EA', '#8A3B2E'], ['navy', '남색', '#13294B', '#2457D6'], ['green', '초록', '#1F3D2B', '#3E8E5E'], ['dark', '다크', '#1A1815', '#D49A6A']]
  .map(([id, lab, a, b]) => `<button type="button" data-theme="${id}" class="${settings().theme === id ? 'on' : ''}"><i style="background:linear-gradient(90deg,${a} 50%,${b} 50%)"></i>${lab}</button>`).join('')}</div>`;

/* ---------- 검색 ---------- */
let sq = { q: '', scope: 'all', book: -1, limit: 100 };
function parseRef(q) {
  const m = q.trim().match(/^([가-힣]+)\s*(\d+)(?:\s*(?::|장)\s*(\d+)?(?:\s*[-~]\s*(\d+))?)?\s*절?$/);
  if (!m) return null;
  const name = m[1];
  let b = BOOKS.findIndex(x => x.a === name || x.n === name);
  if (b < 0) b = BOOKS.findIndex(x => x.n.startsWith(name));
  if (b < 0) return null;
  const c = +m[2]; if (c < 1 || c > BOOKS[b].c.length) return null;
  const v = m[3] ? +m[3] : 0; const nv = BOOKS[b].c[c - 1].length;
  if (v > nv) return null;
  return { b, c, v, v2: m[4] ? Math.min(+m[4], nv) : v };
}
function runSearch() {
  const q = sq.q.trim(); const terms = q.split(/\s+/).filter(Boolean);
  if (!terms.length) return null;
  buildFlat();
  const t0 = performance.now(); const hits = [];
  for (const r of FLAT) { let ok = true; for (const w of terms) if (!r.t.includes(w)) { ok = false; break; } if (ok) hits.push(r); }
  return { hits, terms, ms: performance.now() - t0 };
}
function hlText(t, terms) {
  let s = esc(t);
  const re = new RegExp(terms.map(w => esc(w).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'g');
  return s.replace(re, m => `<mark>${m}</mark>`);
}
function renderSearch() {
  const body = $('#search-body'); const res = runSearch(); const ref = sq.q.trim() ? parseRef(sq.q) : null;
  $('#search-time').textContent = res ? `${res.ms < 1 ? '<1' : Math.round(res.ms)}ms` : '';
  const f = $('#search-filters');
  if (!res) {
    f.innerHTML = '';
    let h = '';
    if (ref) h += refCard(ref);
    h += `<div class="recent">${LOCAL.recent.length ? `<b style="font-size:13px">최근 검색</b><div class="chips">${LOCAL.recent.map(w => `<button type="button" data-q="${esc(w)}">${esc(w)}</button>`).join('')}</div>` : ''}
      <div class="empty">단어로 찾거나(예: <b>사랑 믿음</b>은 두 단어가 모두 있는 절)<br>장절로 바로 갈 수 있어요(예: <b>요3:16</b>, <b>시편 23</b>).<br>인터넷 없이 31,101절을 바로 검색해요.</div></div>`;
    body.innerHTML = h; return;
  }
  const all = res.hits;
  const ot = all.filter(r => r.b < OT_COUNT).length, nt = all.length - ot;
  let list = all.filter(r => sq.scope === 'all' || (sq.scope === 'ot' ? r.b < OT_COUNT : r.b >= OT_COUNT));
  if (sq.book >= 0) list = all.filter(r => r.b === sq.book);
  f.innerHTML = `<button type="button" data-scope="all" class="${sq.scope === 'all' && sq.book < 0 ? 'on' : ''}">전체 ${all.length.toLocaleString()}</button>
    <button type="button" data-scope="ot" class="${sq.scope === 'ot' && sq.book < 0 ? 'on' : ''}">구약 ${ot.toLocaleString()}</button>
    <button type="button" data-scope="nt" class="${sq.scope === 'nt' && sq.book < 0 ? 'on' : ''}">신약 ${nt.toLocaleString()}</button>
    <button type="button" data-scope="book" class="${sq.book >= 0 ? 'on' : ''}">${sq.book >= 0 ? esc(bookName(sq.book)) + ' ' + list.length : '책 선택'}</button>`;
  const counts = {}; all.forEach(r => counts[r.b] = (counts[r.b] || 0) + 1);
  const top = Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 5); const max = top.length ? top[0][1] : 1;
  let h = ref ? refCard(ref) : '';
  if (all.length) {
    h += `<div class="dist"><div class="muted small" style="margin-bottom:8px">많이 나온 책 (누르면 그 책만 보기)</div><div class="dist-grid">${top.map(([b, n]) =>
      `<button type="button" data-book="${b}">${esc(bookName(+b))}</button><div class="bar" style="width:${Math.max(4, n / max * 100)}%"></div><span style="text-align:right">${n}</span>`).join('')}</div></div>`;
    h += list.slice(0, sq.limit).map(r => `<button class="result" type="button" data-go="${r.b}:${r.c}:${r.v}"><div class="r-ref"><span>${esc(refLabel(r.b, r.c, r.v))}</span><span class="muted" style="font-weight:400">본문 열기 ›</span></div><div class="r-txt">${hlText(r.t, res.terms)}</div></button>`).join('');
    if (list.length > sq.limit) h += `<button class="btn ghost more" type="button" data-more>더 보기 (${(list.length - sq.limit).toLocaleString()}절 남음)</button>`;
  } else if (!ref) h += `<div class="empty">‘${esc(sq.q)}’이(가) 들어간 절이 없어요.<br>띄어쓰기를 바꾸거나 더 짧은 단어로 찾아보세요.</div>`;
  body.innerHTML = h;
}
function refCard(ref) {
  const { b, c, v, v2 } = ref; const vs = BOOKS[b].c[c - 1];
  const from = v || 1, to = v ? v2 : Math.min(3, vs.length);
  const lab = v ? `${bookName(b)} ${c}:${v}${v2 > v ? '-' + v2 : ''}` : `${bookName(b)} ${c}장`;
  return `<button class="result" type="button" data-go="${b}:${c}:${v}" style="background:var(--soft)"><div class="r-ref"><span>바로가기 · ${esc(lab)}</span><span>열기 ›</span></div>
    <div class="r-txt serif">${vs.slice(from - 1, to).map((t, i) => `<sup>${from + i}</sup> ${esc(t)}`).join(' ')}${!v && vs.length > 3 ? ' …' : ''}</div></button>`;
}
function addRecent(q) {
  q = q.trim(); if (!q) return;
  LOCAL.recent = [q, ...LOCAL.recent.filter(x => x !== q)].slice(0, 8); saveLocal();
}
function openBookFilter() {
  const res = runSearch(); const counts = {}; res.hits.forEach(r => counts[r.b] = (counts[r.b] || 0) + 1);
  const grid = (from, to) => `<div class="book-grid">${BOOKS.slice(from, to).map((bk, i) => { const b = from + i; const n = counts[b] || 0;
    return `<button type="button" data-b="${b}" ${n ? '' : 'disabled style="opacity:.35"'} class="${sq.book === b ? 'on' : ''}">${esc(bk.n)}<br><small>${n}</small></button>`; }).join('')}</div>`;
  openSheet('책 선택', `${grid(0, 39)}<div class="book-group"></div>${grid(39, 66)}`, sh => {
    $('.sheet-body', sh).onclick = e => { const x = e.target.closest('button[data-b]'); if (!x) return; sq.book = +x.dataset.b; sq.limit = 100; closeSheet(); renderSearch(); $('#search-body').scrollTop = 0; };
  });
}

/* ---------- 기록 ---------- */
let recTab = 'hl';
function renderRecords() {
  const tabs = [['hl', `형광펜 ${liveEntries('hl').length}`], ['memo', `메모 ${liveEntries('memo').length}`], ['bm', `북마크 ${liveEntries('bm').length}`], ['cnote', `장 노트 ${liveEntries('cnote').length}`], ['read', '읽은 장'], ['set', '저장·설정']];
  $('#records-seg').innerHTML = tabs.map(([id, l]) => `<button type="button" data-seg="${id}" class="${recTab === id ? 'on' : ''}">${l}</button>`).join('');
  const body = $('#records-body'); let h = '';
  const verseOf = k => { const [b, c, v] = k.split(':').map(Number); return { b, c, v, t: BOOKS[b].c[c - 1][v - 1] }; };
  if (recTab === 'hl' || recTab === 'memo' || recTab === 'bm') {
    const items = liveEntries(recTab).sort((a, b) => b[1].t - a[1].t);
    if (!items.length) h = `<div class="empty">${{ hl: '성경 읽기에서 구절을 눌러 형광펜을 칠해 보세요.', memo: '구절을 누르고 ‘메모’로 묵상을 남겨 보세요.', bm: '구절을 누르고 ‘북마크’로 저장해 보세요.' }[recTab]}</div>`;
    h += items.map(([k, e]) => { const x = verseOf(k);
      return `<button class="rec" type="button" data-jump="${k}"><div class="r1"><span>${recTab === 'hl' ? `<i class="swatch-dot" style="background:var(--hl-${e.v})"></i>` : ''}${esc(refLabel(x.b, x.c, x.v))}</span><span>${relTime(e.t)}</span></div>
        <div class="r2">${esc(stripSup(x.t))}</div>${recTab === 'memo' ? `<div class="r3">${esc(e.v)}</div>` : ''}</button>`; }).join('');
  } else if (recTab === 'cnote') {
    const items = liveEntries('cnote').sort((a, b) => b[1].t - a[1].t);
    if (!items.length) h = '<div class="empty">성경 읽기 화면의 노트 버튼을 눌러 장마다 기록을 남겨 보세요.</div>';
    h += items.map(([k, e]) => { const [b, c] = k.split(':').map(Number);
      return `<button class="rec" type="button" data-jump="${b}:${c}:0" data-open-note="1"><div class="r1"><span>${esc(bookName(b))} ${c}장</span><span>${relTime(e.t)}</span></div>
        <div class="r3" style="color:var(--ink);display:-webkit-box;-webkit-line-clamp:4;-webkit-box-orient:vertical;overflow:hidden">${esc(e.v)}</div></button>`; }).join('');
  } else if (recTab === 'read') {
    const read = new Set(liveEntries('read').map(([k]) => k));
    h += `<div class="notice" style="margin-bottom:12px">지금까지 <b>${read.size.toLocaleString()}장</b> / ${TOTAL_CH().toLocaleString()}장 읽었어요 (${(read.size / TOTAL_CH() * 100).toFixed(1)}%)</div>`;
    h += BOOKS.map((bk, b) => { const n = bk.c.filter((_, i) => read.has(`${b}:${i + 1}`)).length;
      return `<button class="rec" type="button" data-book-open="${b}" style="flex-direction:row;align-items:center;justify-content:space-between"><span class="serif" style="font-size:15px">${esc(bk.n)}</span>
        <span style="display:flex;align-items:center;gap:8px;font-size:12px;color:var(--muted)"><span style="width:90px;height:6px;border-radius:3px;background:var(--line);overflow:hidden"><span style="display:block;height:100%;width:${n / bk.c.length * 100}%;background:var(--accent)"></span></span>${n}/${bk.c.length}</span></button>`; }).join('');
  } else {
    h += `<div class="stack">
      <div class="field"><span>테마</span>${themeRow()}</div>
      <div class="card stack" style="gap:10px"><b>내 키</b>
        <div class="muted small" style="line-height:1.6">형광펜·메모·북마크·읽은 장·통독 계획은 이 키로 온라인에 저장돼요. 다른 기기에서 같은 키를 넣으면 이어서 쓸 수 있어요.</div>
        <div class="row-between"><b style="font-size:16px;letter-spacing:1px" id="key-show">${esc(maskKey(LOCAL.syncCode))}</b>
          <span><button class="link" type="button" data-s="reveal">보기</button><button class="link" type="button" data-s="copy">복사</button></span></div>
        <div class="muted small">${esc(syncLabel())}</div>
        <button class="btn primary block" type="button" data-s="sync">지금 저장하기</button>
        <button class="btn ghost block" type="button" data-s="off">다른 키로 바꾸기 (이 기기에서 나가기)</button>
      </div>
      <div class="card stack" style="gap:10px"><b>백업 파일</b>
        <div class="muted small">기록을 파일로 내려받거나, 받아둔 파일을 다시 불러와 합칠 수 있어요.</div>
        <div class="chapter-nav"><button class="btn ghost" type="button" data-s="export">내보내기</button><button class="btn ghost" type="button" data-s="import">불러오기</button></div>
        <input type="file" id="imp-file" accept="application/json,.json" hidden></div>
      <div class="card stack" style="gap:8px"><b>앱 정보</b>
        <button type="button" class="row-between small ver-row" data-ver><span class="muted">버전</span><b>v${APP_VERSION} #${DEV_NO}</b></button>
        <div class="row-between small"><span class="muted">업데이트</span><span>${fmtYMD(RELEASED)}</span></div>
        <div class="row-between small"><span class="muted">성경 본문</span><span>개역한글 · 66권 1,189장 31,101절</span></div></div>
      <div class="muted small" style="text-align:center"><button type="button" class="ver-btn" data-ver>말씀 서재 v${APP_VERSION} #${DEV_NO}</button></div></div>`;
  }
  body.innerHTML = h;
  $('#records-seg').onclick = e => { const x = e.target.closest('[data-seg]'); if (!x) return; recTab = x.dataset.seg; renderRecords(); body.scrollTop = 0; };
  body.onclick = async e => {
    const x = e.target.closest('button'); if (!x) return;
    if (x.dataset.jump) { const [b, c, v] = x.dataset.jump.split(':').map(Number); if (x.dataset.openNote) updateSettings({ noteOpen: true }); openRead(b, c, v); return; }
    if (x.dataset.bookOpen) { go('read'); openToc(+x.dataset.bookOpen); return; }
    if (x.dataset.theme) { updateSettings({ theme: x.dataset.theme }); renderRecords(); return; }
    const s = x.dataset.s; if (!s) return;
    if (s === 'reveal') { const el = $('#key-show'); const shown = el.textContent === LOCAL.syncCode; el.textContent = shown ? maskKey(LOCAL.syncCode) : LOCAL.syncCode; x.textContent = shown ? '보기' : '숨기기'; return; }
    if (s === 'sync') { await syncNow(true); renderRecords(); }
    if (s === 'off') { openLogout(); return; }
    if (s === 'copy') { try { await navigator.clipboard.writeText(LOCAL.syncCode); toast('키를 복사했어요'); } catch (er) { toast('복사할 수 없는 환경이에요'); } }
    if (s === 'export') {
      const blob = new Blob([JSON.stringify({ app: 'malsseum-seojae', v: 1, exported: new Date().toISOString(), doc: DOC }, null, 1)], { type: 'application/json' });
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `말씀서재-기록-${todayStr()}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    }
    if (s === 'import') $('#imp-file').click();
  };
  const imp = $('#imp-file');
  if (imp) imp.onchange = async () => {
    const f = imp.files[0]; if (!f) return;
    try { const j = JSON.parse(await f.text()); if (!j.doc) throw 0; DOC = mergeDocs(DOC, j.doc); persist(); applySettings(); toast('기록을 불러와 합쳤어요'); renderRecords(); }
    catch (er) { toast('불러올 수 없는 파일이에요'); }
  };
}

function openLogout() {
  openSheet('다른 키로 바꾸기', `<div class="stack">
    <div style="font-size:14px;line-height:1.7">먼저 지금 기록을 내 키로 저장한 뒤, 이 기기에서 기록을 지우고 키 입력 화면으로 돌아가요. 같은 키를 다시 넣으면 기록은 그대로 돌아와요.</div>
    <div class="notice" id="lo-msg">저장 상태: ${esc(syncLabel())}</div>
    <button class="btn primary block" type="button" id="lo-go">저장하고 나가기</button>
    <button class="btn ghost block" type="button" data-close>취소</button></div>`, sh => {
    $$('[data-close]', sh).forEach(b => b.onclick = closeSheet);
    $('#lo-go', sh).onclick = async () => {
      const btn = $('#lo-go', sh); btn.disabled = true; btn.textContent = '저장 중…';
      await syncNow();
      if (LOCAL.syncState !== 'ok') {
        $('#lo-msg', sh).innerHTML = '<b>온라인에 저장하지 못했어요.</b> 지금 나가면 아직 저장 안 된 기록이 사라질 수 있어요.';
        btn.disabled = false; btn.textContent = '그래도 나가기';
        btn.onclick = () => { closeSheet(); logoutKey(); };
        return;
      }
      closeSheet(); logoutKey(); toast('나갔어요. 같은 키로 다시 들어올 수 있어요');
    };
  });
}

/* ---------- 버전 히스토리 (버전 정보 3번 누르기) ---------- */
let verTaps = 0, verTimer = null;
function tapVersion() {
  verTaps++; clearTimeout(verTimer);
  if (verTaps >= 3) { verTaps = 0; openVersionHistory(); return; }
  verTimer = setTimeout(() => { verTaps = 0; }, 1200);
}
async function openVersionHistory() {
  let list = [];
  try { list = (await (await fetch('data/versions.json', { cache: 'no-store' })).json()).history || []; }
  catch (e) { toast('버전 기록을 불러오지 못했어요'); return; }
  openSheet('버전 히스토리', list.map(v => `<div class="ver-item">
    <div class="row-between"><b>v${esc(v.version)} · ${esc(v.title)}</b><span class="muted small">${esc(fmtYMD(v.date))}</span></div>
    <ul>${(v.changes || []).map(c => `<li>${esc(c)}</li>`).join('')}</ul></div>`).join('') || '<div class="empty">기록이 없어요</div>');
}
document.addEventListener('click', e => { if (e.target.closest('[data-ver]')) tapVersion(); });

/* ---------- 이벤트 연결 ---------- */
function bind() {
  $('#tabbar').onclick = e => { const b = e.target.closest('[data-tab]'); if (b) go(b.dataset.tab); };
  $('#plan-back').onclick = () => go('home');
  $('#btn-toc').onclick = () => openToc();
  $('#btn-title').onclick = () => openToc(cur.b);
  $('#btn-book').onclick = () => openToc();
  $('#btn-font').onclick = openFont;
  $('#btn-note').onclick = () => toggleNote();
  bindNoteSwipe();
  $('#ch-notes').onclick = () => openLinkedNotes(chapterLinks(cur.b, cur.c).all, `${bookName(cur.b)} ${cur.c}장과 연결된 노트`);
  $('#note-close').onclick = () => toggleNote(false);
  $('#note-sample').onclick = () => {
    const ta = $('#note-text');
    const tpl = '제목 : \n\n핵심내용\n1.\n2.\n3.\n\n인물 (간략설명)\n1.\n2.\n3.\n\n장소\n1.\n2.\n3.\n\n궁금점 및 느낀점.\n1.\n2.\n3.\n';
    const old = ta.value;
    ta.value = old.trim() ? tpl + '\n' + old : tpl;
    ta.focus(); ta.setSelectionRange(5, 5); ta.scrollTop = 0;
    flushNote(); toast('묵상 양식을 맨 위에 넣었어요');
  };
  $('#note-text').addEventListener('focus', pullSoon);
  $('#note-text').addEventListener('pointerdown', pullSoon);
  $('#note-text').addEventListener('input', () => {
    noteDirty = true;
    $('#note-status').textContent = '입력 중…';
    clearTimeout(noteTimer); noteTimer = setTimeout(flushNote, 600);
  });
  $('#note-text').addEventListener('blur', flushNote);
  window.addEventListener('pagehide', flushNote);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flushNote(); });
  $('#read-tools').onclick = e => { const b = e.target.closest('[data-rt]'); if (b) readTool(b.dataset.rt); };
  $('#btn-prev').onclick = () => moveCh(-1);
  $('#btn-next').onclick = () => moveCh(1);
  $('#btn-mark-read').onclick = () => {
    const k = `${cur.b}:${cur.c}`; const was = getV('read', k);
    setV('read', k, was ? null : todayStr()); persist(); renderRead(true);
    const i = CH_IDX[k];
    if (!was) {
      const hits = markPlansForChapter(i); persist();
      const nx = hits.length ? planNextList(hits[0]) : [];
      if (nx.length) {
        const n = qiCh(hits[0], nx[0]);
        toast(`읽음 표시했어요 · 다음: ${chLabel(n)}`);
        setTimeout(() => { sel.clear(); closeActionBar(); openRead(CH[n].b, CH[n].c); }, 700);
      } else if (hits.length) toast(`‘${hits[0].name}’ 오늘 분량을 모두 읽었어요`);
      else {
        toast(i < CH.length - 1 ? '읽음 표시했어요 · 다음 장으로 넘어가요' : '읽음 표시했어요');
        if (i < CH.length - 1) setTimeout(() => moveCh(1), 700);
      }
    } else { unmarkPlansForChapterToday(i); persist(); }
  };
  $('#sheet-backdrop').onclick = closeSheet;
  $('#verses').onclick = e => {
    const vn = e.target.closest('[data-vnote]'); if (vn) { const v = +vn.dataset.vnote; openLinkedNotes(chapterLinks(cur.b, cur.c).byV[v], `${refLabel(cur.b, cur.c, v)}과 연결된 노트`); return; }
    const m = e.target.closest('[data-memo]'); if (m) { openMemo(+m.dataset.memo); return; }
    const p = e.target.closest('.v'); if (!p) return;
    const v = +p.dataset.v;
    if (sel.has(v)) sel.delete(v); else sel.add(v);
    p.classList.toggle('sel', sel.has(v));
    if (sel.size) renderActionBar(); else $('#action-bar').hidden = true;
  };
  $('#action-bar').onclick = async e => {
    const x = e.target.closest('button'); if (!x) return;
    const keys = [...sel].sort((a, b) => a - b).map(v => `${cur.b}:${cur.c}:${v}`);
    if (x.dataset.hl != null) { keys.forEach(k => setV('hl', k, x.dataset.hl || null)); persist(); closeActionBar(); renderRead(true); return; }
    const act = x.dataset.act;
    if (act === 'close') closeActionBar();
    if (act === 'memo') openMemo(Math.min(...sel));
    if (act === 'bookmark') { const all = keys.every(k => getV('bm', k)); keys.forEach(k => setV('bm', k, all ? null : 1)); persist(); closeActionBar(); renderRead(true); toast(all ? '북마크를 해제했어요' : '북마크했어요'); }
    if (act === 'copy') {
      const vs = [...sel].sort((a, b) => a - b);
      const txt = vs.map(v => `${v} ${BOOKS[cur.b].c[cur.c - 1][v - 1]}`).join('\n') + `\n— ${selRefLabel()} (개역한글)`;
      try { await navigator.clipboard.writeText(txt); toast('복사했어요'); } catch (er) { toast('복사할 수 없는 환경이에요'); }
      closeActionBar();
    }
  };
  let st;
  $('#search-input').oninput = e => { clearTimeout(st); st = setTimeout(() => { sq.q = e.target.value; sq.book = -1; sq.limit = 100; renderSearch(); $('#search-body').scrollTop = 0; }, 180); };
  $('#search-input').onkeydown = e => { if (e.key === 'Enter') { addRecent(e.target.value); const r = parseRef(e.target.value); if (r && !runSearch().hits.length) openRead(r.b, r.c, r.v); } };
  $('#search-filters').onclick = e => {
    const x = e.target.closest('[data-scope]'); if (!x) return;
    if (x.dataset.scope === 'book') { openBookFilter(); return; }
    sq.scope = x.dataset.scope; sq.book = -1; sq.limit = 100; renderSearch();
  };
  $('#search-body').onclick = e => {
    const x = e.target.closest('button'); if (!x) return;
    if (x.dataset.q) { $('#search-input').value = x.dataset.q; sq.q = x.dataset.q; renderSearch(); return; }
    if (x.dataset.book) { sq.book = +x.dataset.book; sq.limit = 100; renderSearch(); $('#search-body').scrollTop = 0; return; }
    if (x.dataset.more != null) { sq.limit += 100; renderSearch(); return; }
    if (x.dataset.go) { addRecent(sq.q); const [b, c, v] = x.dataset.go.split(':').map(Number); openRead(b, c, v); }
  };
  $('#home-sync').onclick = () => { recTab = 'set'; go('records'); };
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { syncNow(); if (!$('#screen-home').hidden) renderHome(); } });
  window.addEventListener('online', () => syncNow());
  window.addEventListener('storage', e => { if (e.key === LS_KEY && e.newValue) { try { DOC = mergeDocs(DOC, JSON.parse(e.newValue)); refreshCurrent(); } catch (er) {} } });
}

/* ---------- 시작 ---------- */
async function start() {
  loadStore(); applySettings(); bind();
  try { await loadBible(); }
  catch (e) { $('#loading').innerHTML = `<div class="loading-title">불러오기 실패</div><div class="loading-sub">${esc(e.message)}</div>`; return; }
  $('#loading').hidden = true;
  if (migratePlans()) persist();
  const last = getSingle('last'); if (last && BOOKS[last.b] && BOOKS[last.b].c[last.c - 1]) cur = { b: last.b, c: last.c };
  if (LOCAL.syncCode) { if (!LOCAL.docOwner) LOCAL.docOwner = LOCAL.syncCode; enterApp(); handleHash(); }
  else showKeyScreen();
  setTimeout(buildFlat, 300);
  if ('serviceWorker' in navigator && location.protocol === 'https:' && !location.hostname.endsWith('claude.ai') && !location.hostname.includes('claudeusercontent')) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
}
start();
})();
