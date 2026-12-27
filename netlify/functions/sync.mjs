// 온라인 저장 API — 내 키별로 개인 기록(형광펜·메모·북마크·읽은 장·계획)을 Netlify Blobs에 저장
import { getStore } from '@netlify/blobs';

// 내 키: 8~64자, 사용자가 정함. 서버에는 키 원문이 아니라 해시만 저장 위치로 씀
const keyOk = k => k.length >= 8 && k.length <= 64 && !/[\u0000-\u001f]/.test(k);
const MAX_BYTES = 2 * 1024 * 1024;

async function keyFor(code) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('malsseum-seojae:' + code));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

const SINGLES = ['plan', 'settings', 'last'];
function mergeDocs(a, b) {
  const out = {};
  for (const k of new Set([...Object.keys(a || {}), ...Object.keys(b || {})])) {
    const x = (a || {})[k], y = (b || {})[k];
    if (SINGLES.includes(k)) { out[k] = !x ? y || null : !y ? x : ((y.t || 0) > (x.t || 0) ? y : x); continue; }
    if (typeof x !== 'object' && typeof y !== 'object') continue;
    out[k] = Object.assign({}, x || {});
    for (const [i, e] of Object.entries(y || {})) if (!out[k][i] || (e && (e.t || 0) > (out[k][i].t || 0))) out[k][i] = e;
  }
  return out;
}

export default async (req) => {
  let code = '';
  try { code = decodeURIComponent(req.headers.get('x-record-key') || '').normalize('NFC').trim(); } catch { code = ''; }
  if (!keyOk(code)) return json({ error: 'bad key' }, 400);
  const store = getStore('bible-records');
  const key = await keyFor(code);

  if (req.method === 'GET') {
    const doc = await store.get(key, { type: 'json' });
    return doc ? json({ doc }) : json({ error: 'not found' }, 404);
  }
  if (req.method === 'PUT') {
    const text = await req.text();
    if (text.length > MAX_BYTES) return json({ error: 'too large' }, 413);
    let body; try { body = JSON.parse(text); } catch { return json({ error: 'bad json' }, 400); }
    if (!body || typeof body.doc !== 'object') return json({ error: 'no doc' }, 400);
    // 서버에서도 항목 단위로 합쳐서 저장 — 예전 버전 앱이 모르는 항목(통독 계획 등)을 보내지 않아도 지워지지 않음
    const prev = (await store.get(key, { type: 'json' })) || {};
    await store.setJSON(key, mergeDocs(prev, body.doc));
    return json({ ok: true, savedAt: Date.now() });
  }
  return json({ error: 'method' }, 405);
};

export const config = { path: '/api/sync' };
