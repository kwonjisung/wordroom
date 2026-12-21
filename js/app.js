/* 말씀 서재 — 개역한글 성경읽기 앱
 * 성경 본문: data/bible.json (앱에 포함, 오프라인 검색)
 * 개인 기록: '내 키'로 온라인 저장(/api/sync, Netlify Function) + 기기에 사본 보관(오프라인용)
 */
(() => {
'use strict';

/* ---------- 버전 정보 ---------- */
const APP_VERSION = '1.5.3';   // 업데이트할 때마다 올림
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
const emptyDoc = () => ({ hl: {}, memo: {}, bm: {}, read: {}, cnote: {}, plan: null, settings: null, last: null });
let DOC = emptyDoc();
let LOCAL = { syncCode: '', docOwner: '', lastSync: 0, syncState: 'local', recent: [] };

function loadStore() {
  try { DOC = Object.assign(emptyDoc(), JSON.parse(localStorage.getItem(LS_KEY) || '{}')); } catch (e) { DOC = emptyDoc(); }
  try { LOCAL = Object.assign(LOCAL, JSON.parse(localStorage.getItem(LS_LOCAL) || '{}')); } catch (e) {}
}
function saveLocal() { try { localStorage.setItem(LS_LOCAL, JSON.stringify(LOCAL)); } catch (e) {} }
function persist() {
  try { localStorage.setItem(LS_KEY, JSON.stringify(DOC)); } catch (e) { toast('기기 저장 공간이 부족해요'); }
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
  for (const m of ['hl', 'memo', 'bm', 'read', 'cnote']) {
    out[m] = Object.assign({}, a[m] || {});
    for (const [k, e] of Object.entries(b[m] || {})) if (!out[m][k] || (e && e.t > out[m][k].t)) out[m][k] = e;
  }
  for (const s of ['plan', 'settings', 'last']) {
    const x = a[s], y = b[s];
    out[s] = !x ? y || null : !y ? x : (y.t > x.t ? y : x);
  }
  return out;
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
    const merged = mergeDocs(DOC, remote);
    const w = await fetch(url, { method: 'PUT', headers: Object.assign({ 'Content-Type': 'application/json' }, H), body: JSON.stringify({ doc: merged }) });
    if (!w.ok) throw new Error('put ' + w.status);
    const changed = JSON.stringify(merged) !== JSON.stringify(DOC);
    DOC = merged;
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

/* ---------- 설정 ---------- */
const settings = () => (() => { const s = Object.assign({ theme: 'paper', fs: 18, lh: 1.9, layout: 'lines', para: false, noteOpen: false }, getSingle('settings') || {}); if (s.layout === 'para') { s.layout = 'flow'; s.para = true; } return s; })();
function applySettings() {
  const s = settings();
  document.body.dataset.theme = s.theme;
  document.documentElement.style.setProperty('--fs', s.fs + 'px');
  document.documentElement.style.setProperty('--lh', String(s.lh));
  const tc = { paper: '#F7F3EA', navy: '#13294B', green: '#F1F4EE' }[s.theme];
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

/* ---------- 통독 계획 ---------- */
const planObj = () => getSingle('plan');
function planQueue(order) {
  if (order === 'chron') {
    const out = [];
    CHRON.forEach(a => { const b = BOOKS.findIndex(x => x.a === a); BOOKS[b].c.forEach((_, ci) => out.push(CH_IDX[`${b}:${ci + 1}`])); });
    return out;
  }
  return CH.map((_, i) => i);
}
function readingDates(startS, endS, wd) {
  const out = []; let d = parseYmd(startS); const end = parseYmd(endS);
  while (d <= end) { if (wd[wdIdx(d)]) out.push(ymd(d)); d = addDays(d, 1); }
  return out;
}
/* 절 수 기준으로 균등하게 나누되 장 단위로 끊음 */
function distribute(queue, n) {
  const days = Array.from({ length: n }, () => []);
  if (!n) return days;
  const W = queue.reduce((s, i) => s + CH[i].w, 0);
  let cum = 0, k = 0;
  for (let d = 0; d < n; d++) {
    const target = W * (d + 1) / n;
    while (k < queue.length && (d === n - 1 || cum + CH[queue[k]].w / 2 <= target)) { cum += CH[queue[k]].w; days[d].push(queue[k]); k++; }
  }
  return days;
}
let schedCache = { key: '', val: null };
function schedule(p) {
  const key = JSON.stringify([p.start, p.end, p.wd, p.order, p.queue.length, p.queue[0], p.t]);
  if (schedCache.key === key) return schedCache.val;
  const dates = readingDates(p.start, p.end, p.wd);
  let per;
  if (p.order === 'mix') {
    const ot = p.queue.filter(i => CH[i].b < OT_COUNT), nt = p.queue.filter(i => CH[i].b >= OT_COUNT);
    const a = distribute(ot, dates.length), b = distribute(nt, dates.length);
    per = a.map((x, i) => x.concat(b[i]));
  } else per = distribute(p.queue, dates.length);
  const val = dates.map((date, i) => ({ date, chs: per[i] }));
  schedCache = { key, val };
  return val;
}
const readDate = i => getV('read', `${CH[i].b}:${CH[i].c}`);
const isReadForPlan = (i, p) => { const r = readDate(i); return !!r && r >= p.since; };
function groupLabel(chs) {
  if (!chs.length) return '쉬어가는 날';
  const groups = [];
  chs.forEach(i => {
    const { b, c } = CH[i]; const g = groups[groups.length - 1];
    if (g && g.b === b && g.to === c - 1) g.to = c; else groups.push({ b, from: c, to: c });
  });
  return groups.map(g => `${bookName(g.b)} ${g.from === g.to ? g.from : g.from + '–' + g.to}장`).join(' · ');
}
const estMinutes = chs => Math.max(1, Math.round(chs.reduce((s, i) => s + CH[i].w, 0) * 0.15));
function planStatus(p) {
  const sch = schedule(p); const t = todayStr();
  const done = p.total ? countPlanRead(p) : 0;
  let todayDay = sch.find(d => d.date === t) || null;
  const next = sch.find(d => d.date > t) || null;
  let due = 0, dueRead = 0;
  sch.forEach(d => { if (d.date < t) d.chs.forEach(i => { due++; if (isReadForPlan(i, p)) dueRead++; }); });
  return { sch, todayDay, next, behind: due - dueRead, done, total: p.total };
}
/* 밀린 장: 오늘 이전 날짜에 배정됐는데 아직 안 읽은 장 (날짜별) */
function missedDays(p) {
  const t = todayStr();
  return schedule(p).filter(d => d.date < t).map(d => ({ date: d.date, chs: d.chs.filter(i => !isReadForPlan(i, p)) })).filter(d => d.chs.length);
}
/* 통독 순서대로 다음에 읽을 장: 밀린 장 먼저, 그다음 오늘 분량 */
function planNextList(p) {
  if (!p) return [];
  const st = planStatus(p);
  const out = missedDays(p).flatMap(d => d.chs);
  const today = st.todayDay || (todayStr() < p.start ? st.sch[0] : null);
  if (today) today.chs.forEach(i => { if (!isReadForPlan(i, p) && !out.includes(i)) out.push(i); });
  return out;
}
let showAllMissed = false;
function countPlanRead(p) {
  let n = 0; for (const i of p.all) if (isReadForPlan(i, p)) n++; return n;
}
function createPlan(o) {
  const q = planQueue(o.order);
  setSingle('plan', { start: o.start, end: o.end, wd: o.wd, order: o.order, queue: q, all: q.slice(), total: q.length, since: todayStr(), created: now(), t: now() });
  persist();
}
function rebalancePlan() {
  const p = planObj(); if (!p) return;
  const t = todayStr();
  if (p.end < t) { openPlanScreen(); toast('목표일이 지났어요. 새 목표일을 정해 주세요'); return; }
  const queue = p.queue.filter(i => !isReadForPlan(i, p));
  setSingle('plan', Object.assign({}, p, { queue, start: t > p.start ? t : p.start, t: now() }));
  persist(); renderHome(); toast('남은 분량을 다시 나눴어요');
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
function renderHome() {
  const t = new Date();
  $('#home-date').textContent = `${t.getMonth() + 1}월 ${t.getDate()}일 ${WD[wdIdx(t)]}요일`;
  renderSyncPill();
  const p = planObj(); let h = '';
  if (!p) {
    h += `<div class="hero" style="flex-direction:column;align-items:stretch;gap:8px">
      <div class="h-sub">아직 통독 계획이 없어요</div>
      <div class="h-main">얼마 만에 성경을 완독할지 정하면<br>매일 읽을 분량을 나눠 드려요</div>
      <button class="btn primary" type="button" data-act="plan" style="background:var(--hero-ink);color:var(--hero)">통독 계획 세우기</button></div>`;
  } else {
    const st = planStatus(p); const tday = todayStr();
    const day = st.todayDay; const pct = st.total ? st.done / st.total : 0;
    const dayNo = tday < p.start ? 0 : st.sch.findIndex(d => d.date >= tday) + 1;
    let main, sub;
    if (tday < p.start) { main = groupLabel(st.sch[0] ? st.sch[0].chs : []); sub = `${fmtMD(p.start)}부터 시작`; }
    else if (day) { main = groupLabel(day.chs); sub = `오늘 분량 · 약 ${estMinutes(day.chs)}분`; }
    else if (st.next) { main = '오늘은 쉬는 날'; sub = `다음: ${fmtMD(st.next.date)} ${groupLabel(st.next.chs)}`; }
    else { main = st.done >= st.total ? '완독했어요!' : '계획 기간이 끝났어요'; sub = '새 계획을 세워 보세요'; }
    h += `<button class="hero" type="button" data-act="today">${ringSvg(pct)}
      <div style="min-width:0"><div class="h-sub">${esc(planName(p))} · ${st.done}/${st.total}장${dayNo > 0 ? ` · ${dayNo}일째` : ''}</div>
      <div class="h-main">${esc(main)}</div><div class="h-sub">${esc(sub)}${streak() ? ` · 연속 ${streak()}일` : ''}</div></div></button>`;
    if (st.behind > 0) {
      const md = missedDays(p);
      h += `<div class="notice stack" style="gap:10px"><span>계획보다 <b>${st.behind}장</b> 밀려 있어요</span>
        <div class="chapter-nav"><button class="btn primary" type="button" data-act="missed">밀린 장 이어 읽기</button><button class="btn ghost" type="button" data-act="rebalance" style="background:var(--surface)">분량 다시 나누기</button></div></div>`;
      const LIMIT = 3; const list = showAllMissed ? md : md.slice(-LIMIT);
      h += `<div class="card"><div class="row-between"><b style="font-size:14px">밀린 장 <span style="color:var(--accent)">${st.behind}</span></b><span class="muted small">눌러서 읽기 · 동그라미로 읽음 표시</span></div>
        ${md.length > LIMIT && !showAllMissed ? `<button class="link" type="button" data-act="missed-all">이전 ${md.length - LIMIT}일 더 보기</button>` : ''}
        ${list.map(d => `<div class="muted small" style="margin-top:10px;font-weight:700">${fmtMD(d.date)}</div>` + d.chs.map(i => portionRow(i, p)).join('')).join('')}</div>`;
    }
    const portion = day || (tday < p.start ? st.sch[0] : null);
    if (portion && portion.chs.length) {
      h += `<div class="card"><div class="row-between"><b style="font-size:14px">${day ? '오늘 읽을 장' : '첫날 읽을 장'}</b><span class="muted small">${fmtMD(portion.date)}</span></div>
        ${portion.chs.map(i => portionRow(i, p)).join('')}</div>`;
    }
    h += weekStrip(p, st);
    h += `<div class="row-between"><span class="muted small">목표 완독 ${fmtYMD(p.end)} · ${p.wd.map((x, i) => x ? WD[i] : '').join('')}</span><button class="link" type="button" data-act="plan">계획 변경</button></div>`;
  }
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
  h += `<div class="muted small" style="text-align:center;padding-top:6px"><button type="button" class="ver-btn" data-ver>말씀 서재 v${APP_VERSION} #${DEV_NO}</button></div>`;
  const body = $('#home-body'); body.innerHTML = `<div class="stack">${h}</div>`;
  body.onclick = e => {
    const a = e.target.closest('[data-act],[data-toggle],[data-open-ch],[data-rec],[data-jump]'); if (!a) return;
    if (a.dataset.toggle) { toggleRead(+a.dataset.toggle); renderHome(); return; }
    if (a.dataset.openCh) { const c = CH[+a.dataset.openCh]; openRead(c.b, c.c); return; }
    if (a.dataset.rec) { recTab = a.dataset.rec; go('records'); return; }
    if (a.dataset.jump) { const [b, c, v] = a.dataset.jump.split(':').map(Number); openRead(b, c, v); return; }
    const act = a.dataset.act;
    if (act === 'plan') openPlanScreen();
    if (act === 'rebalance') rebalancePlan();
    if (act === 'missed-all') { showAllMissed = true; renderHome(); }
    if (act === 'missed') { const n = planNextList(planObj()); if (n.length) openRead(CH[n[0]].b, CH[n[0]].c); }
    if (act === 'continue') { const l = getSingle('last'); openRead(l.b, l.c); }
    if (act === 'today') {
      const p = planObj(); const st = planStatus(p);
      const portion = st.todayDay || st.sch.find(d => d.date >= todayStr());
      const first = portion && (portion.chs.find(i => !isReadForPlan(i, p)) ?? portion.chs[0]);
      if (first != null) openRead(CH[first].b, CH[first].c); else go('read');
    }
  };
}
const portionRow = (i, p) => `<div class="portion ${isReadForPlan(i, p) ? 'read' : ''}"><button class="chk" type="button" data-toggle="${i}" aria-label="${esc(chLabel(i))} 읽음 표시">${ICON_CHECK}</button>
  <button class="p-open" type="button" data-open-ch="${i}">${esc(chLabel(i))}</button><span class="muted small">${CH[i].w}절</span></div>`;
const planName = p => {
  const days = Math.round((parseYmd(p.end) - parseYmd(p.start)) / 864e5) + 1;
  const o = { seq: '성경 순서', mix: '구약+신약', chron: '역사 순서' }[p.order];
  const len = days >= 700 ? '2년 1독' : days >= 360 ? '1년 1독' : days >= 175 ? '6개월 1독' : days >= 85 ? '3개월 1독' : `${days}일 1독`;
  return `${len} · ${o}`;
};
function weekStrip(p, st) {
  const t = new Date(); const mon = addDays(t, -wdIdx(t)); const tday = todayStr();
  const byDate = Object.fromEntries(st.sch.map(d => [d.date, d]));
  let h = '<div class="week">';
  for (let i = 0; i < 7; i++) {
    const ds = ymd(addDays(mon, i)); const d = byDate[ds];
    let cls = '', lab = '';
    if (!d) { cls = 'off'; lab = (ds < p.start || ds > p.end) ? '' : '쉼'; }
    else {
      const all = d.chs.length && d.chs.every(x => isReadForPlan(x, p));
      if (ds === tday) { cls = all ? 'today done' : 'today'; lab = all ? '완료' : '오늘'; }
      else if (all) { cls = 'done'; lab = '완료'; }
      else if (ds < tday) { lab = '밀림'; }
      else lab = '예정';
    }
    h += `<div class="d ${cls}"><span class="dot">${WD[i]}</span><span>${lab}</span></div>`;
  }
  return h + '</div>';
}

/* ---------- 통독 계획 세우기 화면 ---------- */
let planDraft = null;
function openPlanScreen() {
  const p = planObj(); const t = todayStr();
  planDraft = { period: '1y', start: t, end: '', wd: p ? p.wd.slice() : [1, 1, 1, 1, 1, 1, 1], order: p ? p.order : 'seq' };
  show('plan'); renderPlan();
}
const PERIODS = [['3m', '3개월', 90], ['6m', '6개월', 182], ['1y', '1년', 365], ['2y', '2년', 730], ['custom', '직접', 0]];
function draftEnd(d) {
  if (d.period === 'custom') return d.end || ymd(addDays(parseYmd(d.start), 99));
  const n = PERIODS.find(x => x[0] === d.period)[2];
  return ymd(addDays(parseYmd(d.start), n - 1));
}
function renderPlan() {
  const d = planDraft; const end = draftEnd(d);
  const fake = { start: d.start, end, wd: d.wd, order: d.order, queue: planQueue(d.order), t: -1 };
  const sch = schedule(fake); const n = sch.length;
  const avgCh = n ? (TOTAL_CH() / n) : 0;
  const avgMin = n ? Math.round(31101 * 0.15 / n) : 0;
  let h = `<div class="stack">
  <div class="field"><span>얼마 만에 완독할까요?</span>
    <div class="opt-grid" style="grid-template-columns:repeat(5,1fr)">${PERIODS.map(([id, lab]) => `<button type="button" class="opt ${d.period === id ? 'on' : ''}" data-period="${id}">${lab}</button>`).join('')}</div></div>
  <div class="custom-date"><label>시작 <input type="date" id="pl-start" value="${d.start}"></label>
    ${d.period === 'custom' ? `<label>완독 목표 <input type="date" id="pl-end" value="${end}" min="${d.start}"></label>` : `<span>→ 목표 <b style="color:var(--ink)">${fmtYMD(end)}</b></span>`}</div>
  <div class="field"><span>읽는 요일</span>
    <div class="opt-grid w7">${WD.map((w, i) => `<button type="button" class="opt ${d.wd[i] ? 'on' : ''}" data-wd="${i}" aria-pressed="${!!d.wd[i]}">${w}</button>`).join('')}</div></div>
  <div class="field"><span>읽는 순서</span><div class="opt-list">
    ${[['seq', '성경 순서', '창세기부터 요한계시록까지'], ['mix', '구약 + 신약 함께', '매일 구약과 신약을 나눠 읽기'], ['chron', '역사 순서', '사건이 일어난 순서에 가깝게 권 단위로 재배치']]
      .map(([id, lab, ds]) => `<button type="button" class="opt-wide ${d.order === id ? 'on' : ''}" data-order="${id}"><b>${lab}</b><small>${ds}</small></button>`).join('')}</div></div>
  <div class="summary">
    <div class="row-between"><span class="sub">전체 ${TOTAL_CH().toLocaleString()}장 · 읽는 날 ${n}일</span><span class="sub">하루 약 ${avgMin}분</span></div>
    <div class="big">${n ? `하루 약 ${avgCh.toFixed(1)}장` : '읽는 날이 없어요'}</div>
    <div class="pv">${sch.slice(0, 4).map(x => `<div><span>${fmtMD(x.date)}</span><span>${esc(groupLabel(x.chs))}</span></div>`).join('')}${n > 4 ? `<div><span>…</span><span>${fmtMD(sch[n - 1].date)} ${esc(groupLabel(sch[n - 1].chs))}</span></div>` : ''}</div>
  </div>
  <div class="muted small">분량은 장 수가 아니라 절 수 기준으로 고르게 나눠요 (예: 시편 119편처럼 긴 장은 그날 분량이 줄어요).</div>
  <button class="btn primary block" type="button" id="pl-go" ${n ? '' : 'disabled'}>${planObj() ? '새 계획으로 바꾸기' : '이 계획으로 시작하기'}</button>
  </div>`;
  const body = $('#plan-body'); body.innerHTML = h;
  body.onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.period) { d.period = b.dataset.period; if (d.period === 'custom' && !d.end) d.end = ymd(addDays(parseYmd(d.start), 99)); renderPlan(); }
    else if (b.dataset.wd) { const i = +b.dataset.wd; d.wd[i] = d.wd[i] ? 0 : 1; if (!d.wd.some(Boolean)) d.wd[i] = 1; renderPlan(); }
    else if (b.dataset.order) { d.order = b.dataset.order; renderPlan(); }
    else if (b.id === 'pl-go') { createPlan({ start: d.start, end, wd: d.wd, order: d.order }); toast('통독 계획을 시작했어요'); go('home'); }
  };
  $('#pl-start').onchange = e => { if (e.target.value) { d.start = e.target.value; if (d.end && d.end < d.start) d.end = ''; renderPlan(); } };
  const pe = $('#pl-end'); if (pe) pe.onchange = e => { if (e.target.value && e.target.value >= d.start) { d.end = e.target.value; renderPlan(); } };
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
    h += `<${tag} class="v ${sel.has(v) ? 'sel' : ''}" data-v="${v}"><span class="n">${v}</span><span class="t ${hl ? 'hl-' + hl : ''}">${body}</span>${bm ? '<span class="bm" aria-label="북마크"></span>' : ''}</${tag}>`;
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
let noteKey = '', noteTimer = null;
function flushNote() {
  clearTimeout(noteTimer); noteTimer = null;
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
  if (noteKey !== k || document.activeElement !== ta) {
    noteKey = k; ta.value = getV('cnote', k) || '';
    const e = DOC.cnote[k];
    $('#note-status').textContent = e && e.v ? `마지막 저장 ${relTime(e.t)}` : '입력하면 자동으로 저장돼요';
  }
  $('#note-title').textContent = `${bookName(cur.b)} ${cur.c}장 노트`;
}
function toggleNote(force) {
  flushNote();
  const open = force != null ? force : !settings().noteOpen;
  updateSettings({ noteOpen: open }); renderNote();
  if (open && innerWidth >= 700) setTimeout(() => $('#note-text').focus({ preventScroll: true }), 50);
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
const themeRow = () => `<div class="theme-row">${[['paper', '종이', '#F7F3EA', '#8A3B2E'], ['navy', '남색', '#13294B', '#2457D6'], ['green', '초록', '#1F3D2B', '#3E8E5E']]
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
  $('#note-close').onclick = () => toggleNote(false);
  $('#note-text').addEventListener('input', () => {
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
    if (!was) {
      const i = CH_IDX[k];
      const p = planObj();
      const next = p ? planNextList(p) : [];
      const wasPlanned = p && (missedDays(p).length || next.length) && (p.all || []).includes(i) && schedule(p).some(d => d.date <= todayStr() && d.chs.includes(i));
      if (wasPlanned && next.length) {
        const n = next[0];
        toast(`읽음 표시했어요 · 다음 통독: ${chLabel(n)}`);
        setTimeout(() => { sel.clear(); closeActionBar(); openRead(CH[n].b, CH[n].c); }, 700);
      } else if (wasPlanned) {
        toast('오늘 통독 분량을 모두 읽었어요');
      } else {
        toast(i < CH.length - 1 ? '읽음 표시했어요 · 다음 장으로 넘어가요' : '읽음 표시했어요');
        if (i < CH.length - 1) setTimeout(() => moveCh(1), 700);
      }
    }
  };
  $('#sheet-backdrop').onclick = closeSheet;
  $('#verses').onclick = e => {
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
}

/* ---------- 시작 ---------- */
async function start() {
  loadStore(); applySettings(); bind();
  try { await loadBible(); }
  catch (e) { $('#loading').innerHTML = `<div class="loading-title">불러오기 실패</div><div class="loading-sub">${esc(e.message)}</div>`; return; }
  $('#loading').hidden = true;
  const last = getSingle('last'); if (last && BOOKS[last.b] && BOOKS[last.b].c[last.c - 1]) cur = { b: last.b, c: last.c };
  if (LOCAL.syncCode) { if (!LOCAL.docOwner) LOCAL.docOwner = LOCAL.syncCode; enterApp(); }
  else showKeyScreen();
  setTimeout(buildFlat, 300);
  if ('serviceWorker' in navigator && location.protocol === 'https:' && !location.hostname.endsWith('claude.ai') && !location.hostname.includes('claudeusercontent')) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
}
start();
})();
