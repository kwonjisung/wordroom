// 온라인 저장 API — 동기화 코드별로 개인 기록(형광펜·메모·북마크·읽은 장·계획)을 Netlify Blobs에 저장
import { getStore } from '@netlify/blobs';

const CODE_RE = /^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/;
const MAX_BYTES = 2 * 1024 * 1024;

async function keyFor(code) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('malsseum-seojae:' + code));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

export default async (req) => {
  const code = (new URL(req.url).searchParams.get('code') || '').toUpperCase();
  if (!CODE_RE.test(code)) return json({ error: 'bad code' }, 400);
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
    await store.setJSON(key, body.doc);
    return json({ ok: true, savedAt: Date.now() });
  }
  return json({ error: 'method' }, 405);
};

export const config = { path: '/api/sync' };
