// 말씀 노트 첨부 파일 API — 내 키(해시) 칸 안에만 저장·조회. 공개 주소 없음.
// POST   /api/files?name=..&type=..   (본문: 파일 바이트)  → { id, name, type, size }
// GET    /api/files?id=..                                   → 파일 바이트
// DELETE /api/files?id=..
import { getStore } from '@netlify/blobs';

const keyOk = k => k.length >= 8 && k.length <= 64 && !/[\u0000-\u001f]/.test(k);
const MAX_BYTES = 5.5 * 1024 * 1024;
const TYPES = /^(application\/pdf|image\/(jpeg|png|webp|gif|heic|heif))$/;

async function space(code) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('malsseum-seojae:' + code));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

export default async (req) => {
  let code = '';
  try { code = decodeURIComponent(req.headers.get('x-record-key') || '').normalize('NFC').trim(); } catch { code = ''; }
  if (!keyOk(code)) return json({ error: 'bad key' }, 400);
  const url = new URL(req.url);
  const store = getStore('bible-files');
  const ns = await space(code);

  if (req.method === 'POST') {
    const type = (url.searchParams.get('type') || '').toLowerCase();
    const name = (url.searchParams.get('name') || 'file').slice(0, 120);
    if (!TYPES.test(type)) return json({ error: 'type' }, 415);
    const data = await req.arrayBuffer();
    if (!data.byteLength) return json({ error: 'empty' }, 400);
    if (data.byteLength > MAX_BYTES) return json({ error: 'too large' }, 413);
    const id = crypto.randomUUID();
    await store.set(`${ns}/${id}`, data, { metadata: { name, type, size: data.byteLength } });
    return json({ id, name, type, size: data.byteLength });
  }
  const id = url.searchParams.get('id') || '';
  if (!/^[0-9a-f-]{36}$/.test(id)) return json({ error: 'bad id' }, 400);
  if (req.method === 'GET') {
    const r = await store.getWithMetadata(`${ns}/${id}`, { type: 'arrayBuffer' });
    if (!r) return json({ error: 'not found' }, 404);
    return new Response(r.data, { headers: { 'Content-Type': r.metadata.type || 'application/octet-stream', 'Cache-Control': 'private, no-store' } });
  }
  if (req.method === 'DELETE') { await store.delete(`${ns}/${id}`); return json({ ok: true }); }
  return json({ error: 'method' }, 405);
};

export const config = { path: '/api/files' };
