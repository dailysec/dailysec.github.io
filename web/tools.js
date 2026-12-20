// 내 점검, 유출 사고, 일정, 사고 대응 화면의 동작. 공통 함수는 app.js에 있다.
'use strict';
const saved = (k, fallback) => { try { return JSON.parse(store.get(k)) ?? fallback; } catch { return fallback; } };
const save = (k, v) => store.set(k, JSON.stringify(v));
const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
const daysTo = (d) => Math.round((Date.parse(d) - Date.parse(today)) / 86400e3);
const watchList = () => [...new Set(store.get('watch').toLowerCase().split(/[,\n]/).map((w) => w.trim()).filter(Boolean))];
// 취약점 목록은 영문이라 낱말이 정확히 맞을 때만 센다. 예: office가 OfficeScan에 걸리지 않게 한다.
const exactRe = (words) => new RegExp(words.map((w) => (w === 'ios' ? one(w) : `(?<![a-z0-9])${escapeRe(w)}(?![a-z0-9])`)).join('|'));
const group = (w) => ALIASES.find((g) => g.includes(w)) ?? [w];
const download = (name, type, text) => {
  const a = make('a', undefined, { href: URL.createObjectURL(new Blob([text], { type })), download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
};

if ($('#my')) {
  const say = (t) => { $('#status').textContent = t; };
  let kev = [], eol = [], news = [];
  let versions = saved('versions', {}), done = saved('kevdone', {});
  if (typeof versions !== 'object' || Array.isArray(versions)) versions = {};
  if (typeof done !== 'object' || Array.isArray(done)) done = {};
  const yearAgo = new Date(Date.parse(today) - 365 * 86400e3).toISOString().slice(0, 10);

  const inspect = (word) => {
    const names = group(word);
    // CISA 목록은 서버와 PC용 윈도우를 나누지 않는다.
    const kevRe = exactRe(names.includes('windows server') ? [...names, 'windows'] : names);
    const hits = kev.filter((k) => kevRe.test(`${k.p} ${k.n}`.toLowerCase()));
    const re = exactRe(names);
    const named = (test) => eol.filter((p) => [p.l, p.n, p.n.replace(/-/g, ' ')].some((x) => test.test(x.toLowerCase())));
    // 적은 이름 그대로인 제품이 있으면 그것만, 없으면 다른 이름까지 넓혀 찾는다.
    const own = named(exactRe([word]));
    const products = (own.length ? own : named(re)).sort((a, b) => a.l.length - b.l.length).slice(0, 25);
    const chosen = (Array.isArray(versions[word]) ? versions[word] : []).map((key) => {
      const [n, label] = String(key).split('|');
      const p = eol.find((x) => x.n === n), r = p?.r.find((x) => x[0] === label);
      return { key, ...state(p, r, label) };
    });
    const recent = hits.filter((k) => k.a >= yearAgo);
    const nre = wordRe(word);
    return { word, hits, recent, open: recent.filter((k) => !done[k.c]), products, chosen, issues: news.filter((i) => nre.test([i.t, ...i.p].join(' ').toLowerCase())) };
  };
  const state = (p, r, label) => {
    if (!r) return { name: label, level: '', text: '지금 자료에 없는 버전입니다.' };
    const [, end, longer, ended] = r;
    const name = label.startsWith(p.l.replace(/^Microsoft /, '')) ? label : `${p.l} ${label}`;
    const extra = longer && longer >= today ? ` 연장 지원은 ${longer}까지이며 별도 계약이나 조건이 필요할 수 있습니다.` : '';
    if (end ? end < today : ended) return { name, level: '종료', text: `지원이 끝났습니다${end ? `(${end})` : ''}.${extra}` };
    if (!end) return { name, level: '', text: '종료일이 정해지지 않았습니다.' };
    const n = daysTo(end);
    return { name, level: n <= 180 ? '임박' : '', text: `${end}에 지원이 끝납니다(${n}일 뒤).${extra}` };
  };

  const card = (a) => {
    const box = make('section', undefined, { className: 'asset' }), head = make('div', undefined, { className: 'assethead' });
    const remove = make('button', '삭제', { type: 'button' });
    remove.setAttribute('aria-label', `${a.word} 삭제`);
    remove.addEventListener('click', () => { store.set('watch', watchList().filter((w) => w !== a.word).join(', ')); delete versions[a.word]; save('versions', versions); render(); say(`목록에서 지웠습니다: ${a.word}`); $('#product').focus(); });
    head.append(make('h2', a.word), remove);
    box.append(head);

    for (const v of a.chosen) {
      const p = make('p', undefined, { className: 'ver' }), x = make('button', '빼기', { type: 'button' });
      x.setAttribute('aria-label', `${v.name} 빼기`);
      x.addEventListener('click', () => { versions[a.word] = versions[a.word].filter((k) => k !== v.key); save('versions', versions); render(); });
      if (v.level) p.append(make('span', v.level === '종료' ? '▲지원 종료' : '◆곧 종료', { className: `tag ${v.level === '종료' ? 'hi' : 'mid'}` }), ' ');
      p.append(make('b', v.name), ` ${v.text} `, x);
      box.append(p);
    }
    if (a.products.length) {
      const label = make('label', a.chosen.length ? '버전 더 추가 ' : '쓰는 버전을 고르면 지원 종료일을 확인합니다 '), select = make('select');
      select.append(new Option('버전 선택', ''));
      for (const p of a.products) {
        const g = make('optgroup', undefined, { label: p.l });
        g.append(...p.r.map((r) => new Option(r[0], `${p.n}|${r[0]}`)));
        select.append(g);
      }
      select.addEventListener('change', () => { versions[a.word] = [...new Set([...(versions[a.word] ?? []), select.value])]; save('versions', versions); render(); });
      label.append(select);
      box.append(label);
    }

    const total = make('p');
    if (a.hits.length) {
      total.append(`실제 공격에 쓰인 취약점: 최근 1년 ${a.recent.length}건, 확인하지 않은 것 `, make('b', `${a.open.length}건`), '. ', make('a', `전체 ${a.hits.length}건 보기`, { href: `archive.html?q=${encodeURIComponent(a.word === 'windows server' ? 'windows' : a.word)}` }));
    } else total.textContent = 'CISA의 악용 취약점 목록에 이 이름이 없습니다.';
    box.append(total);
    if (a.open.length) {
      const list = make('ul', undefined, { className: 'kevtodo' });
      const tick = (ks, text) => { for (const k of ks) done[k.c] = 1; save('kevdone', done); render(); say(text); };
      for (const k of a.open.slice(0, 6)) {
        const li = make('li'), l = make('label', undefined, { className: 'check' }), c = make('input', undefined, { type: 'checkbox' });
        c.setAttribute('aria-label', `${k.c} 확인함`);
        c.addEventListener('change', () => tick([k], `${k.c}를 확인함으로 표시했습니다.`));
        l.append(c);
        const body = make('div');
        body.append(nvdLink(k.c), ' ', make('span', k.n, { lang: 'en' }), make('small', `${k.a} 악용 확인${k.r ? ' · 랜섬웨어에 악용' : ''}`));
        li.append(l, body);
        list.append(li);
      }
      const all = make('button', `${a.open.length}건 모두 확인함으로 표시`, { type: 'button' });
      all.addEventListener('click', () => tick(a.open, `${a.open.length}건을 확인함으로 표시했습니다.`));
      box.append(list, all);
    }
    if (a.issues.length) {
      const ul = make('ul', undefined, { className: 'plain' });
      for (const i of a.issues.slice(0, 4)) { const li = make('li'); li.append(make('a', i.t, { href: `${i.d}.html#i-${encodeURIComponent(i.i)}` }), make('small', ` ${i.d} ${i.l}`)); ul.append(li); }
      box.append(make('p', `브리핑에 나온 이슈 ${a.issues.length}건`), ul);
    }
    return box;
  };

  let current = [];
  const render = () => {
    current = watchList().map(inspect);
    const open = new Set(current.flatMap((a) => a.open.map((k) => k.c))).size;
    const count = (l) => current.flatMap((a) => a.chosen).filter((v) => v.level === l).length;
    $('#starter').hidden = current.length > 0;
    const boxes = current.map(card);
    if (current.length) boxes.unshift(make('p', `제품 ${current.length}개 · 확인할 악용 취약점 ${open}건 · 지원 종료 ${count('종료')}개 · 180일 안에 종료 ${count('임박')}개`, { className: 'sumline' }));
    $('#assets').replaceChildren(...boxes);
  };
  const add = (name) => {
    const w = name.toLowerCase().replace(/[,\n]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);
    if (!w) return;
    const list = watchList();
    if (list.some((x) => group(x).includes(w))) { say(`${w}: 이미 목록에 있습니다.`); return; }
    store.set('watch', [...list, w].join(', '));
    $('#product').value = '';
    render();
    say([`추가했습니다: ${w}.`, describe(w)].filter(Boolean).join(' '));
  };
  $('#addform').addEventListener('submit', (e) => { e.preventDefault(); add($('#product').value); });
  for (const b of $$('[data-add]')) b.addEventListener('click', () => add(b.dataset.add));

  // 조치 목록: 브리핑에서 고른 처리 상태에 기한과 메모를 붙인다.
  const marks = loadMarks();
  const planned = () => Object.entries(marks).filter(([, m]) => m.s === '조치 예정' || m.s === '조치 완료')
    .sort(([, a], [, b]) => (a.s === b.s ? (a.u || '9').localeCompare(b.u || '9') || a.at - b.at : a.s === '조치 예정' ? -1 : 1));
  const tasks = () => {
    const list = planned();
    $('#notasks').hidden = list.length > 0;
    const table = make('table'), body = make('tbody'), tr0 = make('tr');
    tr0.append(...['이슈', '상태', '기한', '메모'].map((x) => make('th', x, { scope: 'col' })));
    table.append(make('thead'), body);
    table.tHead.append(tr0);
    for (const [id, m] of list) {
      const tr = make('tr'), th = make('th', undefined, { scope: 'row' }), cells = [make('td'), make('td'), make('td')];
      const day = /^\d{4}-\d\d-\d\d$/.test(m.d) ? m.d : '';
      th.append(day ? make('a', m.t, { href: `${day}.html#i-${encodeURIComponent(id)}` }) : String(m.t), make('small', day));
      const s = make('select'), u = make('input', undefined, { type: 'date', value: m.u ?? '' }), memo = make('input', undefined, { type: 'text', value: m.m ?? '', maxLength: 300, placeholder: '담당자, 진행 상황' });
      s.append(...STATES.map((x) => new Option(x, x)));
      s.value = m.s;
      for (const [el, name] of [[s, '상태'], [u, '기한'], [memo, '메모']]) el.setAttribute('aria-label', `${name}: ${m.t}`);
      const keep = () => save('marks', marks);
      s.addEventListener('change', () => { m.s = s.value; keep(); tasks(); });
      u.addEventListener('change', () => { m.u = u.value; keep(); tasks(); });
      memo.addEventListener('input', () => { m.m = memo.value; keep(); });
      cells[0].append(s); cells[1].append(u); cells[2].append(memo);
      if (m.s === '조치 예정' && m.u && m.u < today) cells[1].append(make('small', '기한이 지났습니다', { className: 'late' }));
      tr.append(th, ...cells);
      body.append(tr);
    }
    $('#tasks').replaceChildren(...(list.length ? [table] : []));
  };

  // 표 계산 프로그램이 수식으로 실행하지 않도록 첫 글자를 막는다.
  const cell = (v) => `"${String(v ?? '').replace(/^[=+\-@\t\r]/, "'$&").replace(/"/g, '""')}"`;
  $('#csv').addEventListener('click', () => {
    const rows = [['구분', '제품', '항목', '내용', '날짜', '상태', '메모']];
    for (const a of current) {
      for (const v of a.chosen) rows.push(['지원 종료', a.word, v.name, v.text, '', v.level || '정상', '']);
      for (const k of a.recent) rows.push(['악용 취약점', a.word, k.c, k.n, k.a, done[k.c] ? '확인함' : '미확인', k.r ? '랜섬웨어에 악용' : '']);
    }
    for (const [, m] of planned()) rows.push(['조치', '', m.t, '', m.u ?? '', m.s, m.m ?? '']);
    if (rows.length === 1) { say('내보낼 내용이 없습니다. 제품을 먼저 추가하세요.'); return; }
    download(`보안점검-${today}.csv`, 'text/csv;charset=utf-8', `\ufeff${rows.map((r) => r.map(cell).join(',')).join('\r\n')}\r\n`);
    say(`${rows.length - 1}줄을 저장했습니다.`);
  });
  const KEYS = ['watch', 'versions', 'kevdone', 'marks', 'checks', 'view', 'hide', 'format', 'keys'];
  $('#backup').addEventListener('click', () => { download(`보안브리핑-백업-${today}.json`, 'application/json', JSON.stringify({ app: 'security-briefing', at: today, data: Object.fromEntries(KEYS.map((k) => [k, store.get(k)])) }, null, 1)); say('백업 파일을 저장했습니다.'); });
  $('#restore').addEventListener('click', () => $('#restorefile').click());
  $('#restorefile').addEventListener('change', async () => {
    const file = $('#restorefile').files[0];
    $('#restorefile').value = '';
    if (!file) return;
    try {
      const b = JSON.parse(await file.text());
      if (b.app !== 'security-briefing' || typeof b.data !== 'object' || !KEYS.every((k) => b.data[k] === undefined || typeof b.data[k] === 'string')) throw new Error('형식');
      if (!confirm('지금 목록과 조치 기록을 백업 내용으로 바꿀까요?')) return;
      for (const k of KEYS) if (b.data[k] !== undefined) store.set(k, b.data[k]);
      location.reload();
    } catch { say('이 사이트에서 만든 백업 파일이 아닙니다.'); }
  });

  tasks();
  say('자료를 불러오는 중…');
  Promise.allSettled([loadKev(), getJson('eol.json'), getJson('search.json')]).then((r) => {
    [kev, eol, news] = r.map((x) => x.value ?? []);
    $('#names').append(...[...new Set([...ALIASES.map((g) => g[0]), ...eol.map((p) => p.l.toLowerCase())])].map((x) => new Option(x)));
    render();
    say(r.some((x) => x.status === 'rejected') || !kev.length || !eol.length ? '일부 자료를 불러오지 못해 결과가 빠질 수 있습니다. 잠시 후 새로고침해 주세요.' : '');
  });
}

// 표나 목록에서 조건에 맞는 것만 남긴다.
const filterRows = (rows, test, empty) => {
  let n = 0;
  for (const r of rows) { r.hidden = !test(r); if (!r.hidden) n++; }
  $('#status').textContent = n === rows.length ? '' : n ? `${n}건 표시` : empty;
};
if ($('#incq')) {
  const run = () => {
    const match = matcher($('#incq').value), s = $('#incs').value, h = $('#inch').value, d = $('#inci').value;
    filterRows($$('.incidents tbody tr'), (r) => match(r.dataset.text) && (!s || r.dataset.status === s) && (!h || r.dataset.home === h) && (!d || r.dataset.ind === d), '이 기록에는 없습니다. 유출되지 않았다는 뜻은 아니니 회사 공지도 확인하세요.');
  };
  $('#incq').addEventListener('input', run);
  $('#incs').addEventListener('change', run);
  $('#inch').addEventListener('change', run);
  $('#inci').addEventListener('change', run);
}

// 제품 화면의 "내 점검에 추가". 같은 제품의 다른 이름이 이미 있으면 등록된 것으로 본다.
if ($('#keep')) {
  const b = $('#keep'), word = b.dataset.word, has = () => watchList().some((w) => group(word).includes(w));
  const show = () => { b.textContent = has() ? '내 점검에서 빼기' : '내 점검에 추가'; };
  b.addEventListener('click', () => {
    const on = has();
    store.set('watch', (on ? watchList().filter((w) => !group(word).includes(w)) : [...watchList(), word]).join(', '));
    show();
    $('#status').textContent = on ? '내 점검에서 뺐습니다.' : has() ? '추가했습니다. 브리핑에서 관련 이슈를 표시하고, 내 점검에서 악용 취약점과 지원 종료를 함께 보여 줍니다.' : '이 브라우저가 저장을 막았습니다.';
  });
  show();
}

if ($('#termq')) {
  $('#termq').addEventListener('input', (e) => {
    const match = matcher(e.target.value);
    filterRows($$('.terms dl>div'), (r) => match(r.dataset.text), '여기에는 없는 용어입니다.');
    for (const s of $$('.terms')) s.hidden = !s.querySelector('dl>div:not([hidden])');
  });
}

if ($('#prodq')) {
  $('#prodq').addEventListener('input', (e) => {
    const match = matcher(e.target.value);
    filterRows($$('.prods tbody tr'), (r) => match(r.dataset.text), '여기에는 없습니다. 검색에서 찾아보세요.');
  });
}

if ($('#evt')) {
  $('#icsurl').textContent = new URL('calendar.ics', location.href).href;
  const words = watchList().map((w) => exactRe(group(w)));
  $('#mine').disabled = !words.length;
  if (!words.length) $('#mine').closest('label').title = '내 점검에 제품을 등록하면 쓸 수 있습니다.';
  const run = () => {
    const t = $('#evt').value, mine = $('#mine').checked;
    filterRows($$('.events li'), (r) => (!t || r.dataset.type === t) && (!mine || words.some((w) => w.test(r.dataset.text))), '조건에 맞는 일정이 없습니다.');
    for (const m of $$('.month')) m.hidden = ![...m.querySelectorAll('li')].some((x) => !x.hidden);
  };
  $('#evt').addEventListener('change', run);
  $('#mine').addEventListener('change', run);
}

if ($('#deadline')) {
  const form = $('#deadline'), boxes = [...form.querySelectorAll('[type=checkbox]')], at = $('#known-at');
  const local = (t) => new Date(t - new Date(t).getTimezoneOffset() * 60e3).toISOString().slice(0, 16);
  const old = saved('incident', {});
  const fresh = Date.parse(old.at) > Date.now() - 30 * 86400e3;
  at.value = fresh ? old.at : local(Date.now());
  for (const b of boxes) b.checked = fresh && Array.isArray(old.v) && old.v.includes(b.value);
  const when = (t) => new Date(t).toLocaleString('ko-KR', { month: 'long', day: 'numeric', weekday: 'short', hour: 'numeric', minute: '2-digit' });
  const dues = () => {
    const on = new Set(boxes.filter((b) => b.checked).map((b) => b.value)), list = [];
    if (on.has('service')) list.push(['침해사고 신고', 24, '과학기술정보통신부 또는 한국인터넷진흥원']);
    if (on.has('service') && (on.has('leak') || on.has('maybe') || on.has('down'))) list.push(['이용자에게 침해사고 통지', 0, '해당 서비스 이용자']);
    if (on.has('leak')) list.push(['정보주체에게 유출 통지', 72, '유출된 정보주체 전원']);
    else if (on.has('maybe')) list.push(['유출 가능성 통지', 72, '유출 가능성이 있는 정보주체 전원']);
    if (on.has('leak') && on.has('big')) list.push(['개인정보 유출 신고', 72, '개인정보보호위원회 또는 한국인터넷진흥원']);
    return list;
  };
  const run = () => {
    const t = Date.parse(at.value);
    if (!t) { $('#dues').textContent = '사고를 알게 된 시각을 입력하세요.'; return; }
    if (t > Date.now() + 60e3) { $('#dues').textContent = '알게 된 시각이 미래로 되어 있습니다.'; return; }
    const list = dues();
    if (!list.length) { $('#dues').textContent = '고른 내용으로는 아래 표의 기한에 해당하는 것이 없습니다. 판단이 어려우면 118에 문의하세요.'; return; }
    const ul = make('ul', undefined, { className: 'plain' });
    for (const [what, h, who] of list) {
      const li = make('li'), end = t + h * 3600e3, left = end - Date.now();
      const text = !h ? '지체 없이' : left < 0 ? `${when(end)}에 기한이 지났습니다. 지금 바로 하세요.` : `${when(end)}까지, ${left >= 3600e3 ? `${Math.floor(left / 3600e3)}시간` : `${Math.max(1, Math.floor(left / 60e3))}분`} 남음`;
      li.append(make('b', what), ` ${text}`, make('small', who));
      if (h && left < 12 * 3600e3) li.className = 'late';
      ul.append(li);
    }
    $('#dues').replaceChildren(ul);
  };
  const change = () => { save('incident', { at: at.value, v: boxes.filter((b) => b.checked).map((b) => b.value) }); run(); };
  form.addEventListener('change', change);
  form.addEventListener('submit', (e) => e.preventDefault());
  run();
  setInterval(run, 60e3);
  $('#draft').addEventListener('click', async () => {
    const t = Date.parse(at.value), leak = boxes.some((b) => b.checked && (b.value === 'leak' || b.value === 'maybe'));
    const text = ['[침해사고 신고 초안]', `1. 사고를 알게 된 일시: ${t ? when(t) : ''}`, '2. 사고 발생 일시(추정 포함):', '3. 원인(확인 중이면 "확인 중"):', '4. 피해 내용(대상 시스템, 범위):', '5. 조치 사항과 대응 현황:', '6. 담당 부서와 연락처:',
      ...(leak ? ['', '[개인정보 유출 통지·신고에 더 필요한 내용]', '7. 유출되었거나 가능성이 있는 개인정보 항목:', '8. 유출 시점과 경위:', '9. 정보주체가 피해를 줄이기 위해 할 수 있는 방법:', '10. 회사의 대응 조치와 피해 구제 절차:', '11. 피해 신고 접수 부서와 연락처:', '12. 손해배상·법정손해배상 청구와 분쟁조정 방법(정보주체 통지에 포함):'] : []),
      '', '확인되지 않은 내용은 비워 두지 말고 "확인 중"으로 적고, 확인되는 대로 추가로 알립니다.'].join('\n');
    try { await navigator.clipboard.writeText(text); $('#status').textContent = '초안을 복사했습니다.'; } catch { $('#status').textContent = '브라우저가 복사를 막았습니다.'; }
  });

  const checks = new Set([].concat(saved('checks', [])));
  const inputs = $$('[data-check]');
  for (const c of inputs) {
    c.checked = checks.has(c.dataset.check);
    c.addEventListener('change', () => { checks[c.checked ? 'add' : 'delete'](c.dataset.check); save('checks', [...checks]); });
  }
  $('#clearchecks').addEventListener('click', () => { checks.clear(); save('checks', []); for (const c of inputs) c.checked = false; });

  const picks = $$('[data-leak]');
  const from = (new URLSearchParams(location.search).get('leak') ?? '').split(',');
  const pick = () => {
    const on = picks.filter(pressed).map((b) => b.dataset.leak);
    for (const g of $$('.guide')) g.hidden = on.length > 0 && !on.includes(g.dataset.item);
  };
  for (const b of picks) { b.setAttribute('aria-pressed', String(from.includes(b.dataset.leak))); b.addEventListener('click', () => { toggle(b); pick(); }); }
  pick();
}
