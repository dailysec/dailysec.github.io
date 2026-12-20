// AI 브리핑 화면의 메모와 연습 기능. 적은 내용은 이 브라우저에만 저장한다.
'use strict';
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
for (const el of $$('.js')) el.hidden = false;

const load = (k) => { try { const v = JSON.parse(localStorage.getItem(k)); return v && typeof v === 'object' ? v : {}; } catch { return {}; } };
const say = (t) => { if ($('#status')) $('#status').textContent = t; };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };

const checks = load('prep-checks');
for (const el of $$('[data-check]')) {
  el.checked = checks[el.dataset.check] === true;
  el.addEventListener('change', () => { checks[el.dataset.check] = el.checked; save('prep-checks', checks); });
}

const notes = load('prep-notes');
for (const el of $$('[data-note]')) {
  el.value = typeof notes[el.dataset.note] === 'string' ? notes[el.dataset.note] : '';
  el.addEventListener('input', () => {
    notes[el.dataset.note] = el.value;
    el.nextElementSibling.textContent = (save('prep-notes', notes) ? '메모를 저장했습니다.' : '이 브라우저에서는 메모를 저장할 수 없습니다. 복사해 두세요.');
  });
}

const qs = $$('.q');
const fromHash = () => {
  const q = qs.find((x) => `#${x.id}` === location.hash);
  if (q) { q.open = true; q.scrollIntoView(); }
};
addEventListener('hashchange', fromHash);
fromHash();

$('#openall')?.addEventListener('click', (e) => {
  const open = e.currentTarget.getAttribute('aria-pressed') !== 'true';
  for (const q of qs) q.open = open;
  e.currentTarget.setAttribute('aria-pressed', String(open));
  e.currentTarget.textContent = open ? '모두 접기' : '모두 펼치기';
});

let last;
$('#pick')?.addEventListener('click', () => {
  const left = qs.filter((q) => q !== last);
  last = left[Math.floor(Math.random() * left.length)];
  for (const q of qs) q.classList.toggle('picked', q === last);
  last.open = false;
  last.scrollIntoView({ block: 'center' });
  last.querySelector('summary').focus({ preventScroll: true });
  say('뽑은 질문을 표시했습니다. 답한 뒤 펼쳐 보세요.');
});

$('#copynotes')?.addEventListener('click', async () => {
  const text = qs.map((q) => `Q. ${q.querySelector('summary').firstChild.textContent.trim()}\n${q.querySelector('textarea').value.trim() || '(메모 없음)'}`).join('\n\n');
  try { await navigator.clipboard.writeText(text); say('질문과 메모를 복사했습니다.'); } catch { say('복사하지 못했습니다. 브라우저의 복사 권한을 확인해 주세요.'); }
});

let closed = [];
addEventListener('beforeprint', () => { closed = qs.filter((q) => !q.open); for (const q of closed) q.open = true; });
addEventListener('afterprint', () => { for (const q of closed) q.open = false; closed = []; });
$('#printall')?.addEventListener('click', () => print());
