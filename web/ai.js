// AI 브리핑 화면의 거르기와 검색.
'use strict';
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
for (const el of $$('.js')) el.hidden = false;
const words = (q) => q.trim().toLowerCase().split(/\s+/).filter(Boolean);

if ($('#q')) {
  const wasOpen = new Map();
  const run = () => {
    const ws = words($('#q').value), kr = $('#region').value, on = ws.length > 0 || kr !== '';
    let n = 0;
    for (const el of $$('.issue')) {
      const ok = ws.every((w) => el.dataset.text.includes(w)) && (kr === '' || el.dataset.kr === kr);
      el.hidden = !ok;
      if (ok) n++;
    }
    // 거르는 동안에는 접어 둔 소식도 펼쳐서 보여 주고, 끝나면 원래대로 돌린다.
    for (const d of $$('.rest')) {
      if (on && !wasOpen.has(d)) wasOpen.set(d, d.open);
      if (on) d.open = true;
      else if (wasOpen.has(d)) { d.open = wasOpen.get(d); wasOpen.delete(d); }
      d.hidden = ![...d.querySelectorAll('.issue')].some((x) => !x.hidden);
    }
    for (const s of $$('.level')) s.hidden = ![...s.querySelectorAll('.issue')].some((x) => !x.hidden);
    $('#status').textContent = on ? (n ? `${n}건` : '맞는 소식이 없습니다.') : '';
  };
  $('#q').addEventListener('input', run);
  $('#region').addEventListener('change', run);
  run();
}

if ($('#search')) {
  let data, turn = 0;
  const load = () => (data ??= fetch('ai-search.json').then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); }).catch((e) => { data = undefined; throw e; }));
  const run = async () => {
    const q = $('#search').value.trim(), mine = ++turn;
    history.replaceState(null, '', q ? `?q=${encodeURIComponent(q)}` : location.pathname);
    if (q.length < 2) { $('#results').replaceChildren(); $('#found').textContent = q ? '두 글자 이상 입력하세요.' : ''; return; }
    let rows;
    try { rows = await load(); } catch { if (mine === turn) $('#found').textContent = '검색 자료를 불러오지 못했습니다. 잠시 후 다시 입력해 주세요.'; return; }
    if (mine !== turn) return;
    const ws = words(q), hits = rows.filter((r) => { const t = [r.t, r.s, r.c, ...r.o, ...r.n].join(' ').toLowerCase(); return ws.every((w) => t.includes(w)); });
    $('#found').textContent = hits.length ? `${hits.length}건${hits.length > 100 ? ' 중 100건 표시' : ''}` : '맞는 소식이 없습니다.';
    $('#results').replaceChildren(...hits.slice(0, 100).map((r) => {
      const li = document.createElement('li'), a = document.createElement('a'), p = document.createElement('p');
      a.href = `ai-${r.d}.html#n-${r.i}`;
      a.textContent = r.t;
      p.textContent = [r.d, r.c, r.o.join(', ')].join(' · ');
      li.append(a, p);
      return li;
    }));
  };
  $('#search').value = new URLSearchParams(location.search).get('q') ?? '';
  $('#search').addEventListener('input', run);
  run();
}

// 접어 둔 소식으로 바로 들어오면 펼친다.
const reveal = () => {
  const el = document.getElementById(location.hash.slice(1)), box = el?.closest('.rest');
  if (box) { box.open = true; el.scrollIntoView(); }
};
addEventListener('hashchange', reveal);
reveal();
