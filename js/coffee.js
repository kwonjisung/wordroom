/* 커피 버튼 = 화면 꺼짐 방지 (Screen Wake Lock)
 * 켜면 커피가 채워진 컵, 끄면 빈 컵. 이 기기에서만 기억함. */
(() => {
  const LS = 'malsseum-seojae-coffee';
  const CUP = full => `<svg viewBox="0 0 24 24" aria-hidden="true" class="cup">
    ${full ? '<path class="steam" d="M8 2.5c-.8 1 .8 1.6 0 2.6M11.5 2.5c-.8 1 .8 1.6 0 2.6M15 2.5c-.8 1 .8 1.6 0 2.6"/>' : ''}
    ${full ? '<path class="coffee" d="M5 9.5h13v3.5a6 6 0 0 1-6 6h-1a6 6 0 0 1-6-6z" stroke="none"/>' : ''}
    <path d="M4 7.5h15v5.5a7 7 0 0 1-7 7h-1a7 7 0 0 1-7-7z"/><path d="M19 9.5h1.2a2.3 2.3 0 0 1 0 4.6H18.6"/></svg>`;
  let lock = null, on = false;
  try { on = localStorage.getItem(LS) === '1'; } catch (e) {}
  const supported = 'wakeLock' in navigator;
  function say(msg) {
    const t = document.getElementById('toast'); if (!t) return;
    t.textContent = msg; t.classList.add('show'); clearTimeout(say.t); say.t = setTimeout(() => t.classList.remove('show'), 2200);
  }
  function paint() {
    document.querySelectorAll('[data-coffee]').forEach(b => {
      b.innerHTML = CUP(on && !!lock);
      b.classList.toggle('on', on && !!lock);
      b.setAttribute('aria-pressed', String(on && !!lock));
      b.setAttribute('aria-label', on && lock ? '화면 꺼짐 방지 켜짐 (누르면 끄기)' : '화면 꺼짐 방지 꺼짐 (누르면 켜기)');
      b.title = '화면 꺼짐 방지';
    });
  }
  async function acquire() {
    if (!supported || document.visibilityState !== 'visible') return false;
    try { lock = await navigator.wakeLock.request('screen'); lock.addEventListener('release', () => { lock = null; paint(); }); paint(); return true; }
    catch (e) { lock = null; paint(); return false; }
  }
  async function toggle() {
    if (!supported) { say('이 브라우저는 화면 꺼짐 방지를 지원하지 않아요'); return; }
    on = !on; try { localStorage.setItem(LS, on ? '1' : '0'); } catch (e) {}
    if (on) {
      const ok = await acquire();
      if (ok) say('☕ 화면 꺼짐 방지 켬 — 읽는 동안 화면이 꺼지지 않아요');
      else { on = false; try { localStorage.setItem(LS, '0'); } catch (e) {} say('지금은 화면 꺼짐 방지를 켤 수 없어요'); }
    } else {
      try { if (lock) await lock.release(); } catch (e) {}
      lock = null; say('화면 꺼짐 방지 끔 — 평소처럼 화면이 꺼져요');
    }
    paint();
  }
  document.addEventListener('click', e => { if (e.target.closest('[data-coffee]')) toggle(); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && on && !lock) acquire(); });
  document.addEventListener('DOMContentLoaded', () => { paint(); if (on) acquire(); });
  if (document.readyState !== 'loading') { paint(); if (on) acquire(); }
})();
