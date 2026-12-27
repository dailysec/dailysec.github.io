'use strict';
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
// 저장이 막힌 브라우저에서도 나머지 기능은 동작한다.
const store = {
  get(k) { try { return localStorage.getItem(k) ?? ''; } catch { return ''; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* 무시 */ } },
};
for (const el of $$('.js')) el.hidden = false;

// 같은 제품의 여러 이름은 vendors.js의 VENDORS에 있다(사이트를 만들 때 생성).
const ALIASES = typeof VENDORS === 'undefined' ? [] : VENDORS;
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// 짧은 우리말 제품 이름은 다른 낱말의 일부일 때를 뺀다. 예: 애플리케이션, 쿠도커뮤니케이션(도커)
const SHORT = new Set(ALIASES.flat().filter((w) => /^[가-힣]{2,3}$/.test(w)));
const korean = (w) => (SHORT.has(w) ? `(?:(?<![가-힣])|(?<=한국))${w}${{ 애플: '(?!리케이션|릿)', 자바: '(?!스크립트)' }[w] ?? ''}` : escapeRe(w));
const one = (w) => (w === 'ios' ? '(?<![a-z0-9]|cisco |cisco ios and |cisco ios, )ios(?![a-z0-9]| x[er])' : /^[\x00-\x7f]+$/.test(w) ? `(?<![a-z0-9])${escapeRe(w)}${w.length > 4 ? '' : '(?![a-z0-9])'}` : korean(w));
// 우리말과 영어 기사에서 다르게 쓰는 말. 어느 쪽으로 찾아도 둘 다 나오게 한다.
const TERMS = [['랜섬웨어', '랜섬', 'ransomware'], ['피싱', 'phishing'], ['제로데이', 'zero-day', 'zeroday', '0-day'], ['공급망', 'supply chain', 'supply-chain'], ['방화벽', 'firewall'], ['취약점', 'vulnerability', 'vulnerabilities', 'flaw', 'flaws'],
  ['유출', 'breach', 'leak', 'leaks', 'leaked'], ['악성코드', 'malware'], ['인포스틸러', 'infostealer', 'infostealers', 'info-stealer', '정보탈취형', '정보 탈취형'], ['웹셸', '웹쉘', '웹 셸', '웹 쉘', 'webshell', 'web shell'], ['제로트러스트', 'zero trust', 'zero-trust'], ['디도스', 'ddos'], ['백도어', 'backdoor'], ['스파이웨어', 'spyware'], ['봇넷', 'botnet'], ['패치', 'patch'], ['북한', 'north korea'], ['중국', 'china', 'chinese'], ['러시아', 'russia']];
// 네 글자가 넘는 우리말은 띄어쓰기가 달라도 찾는다. 예: 개인정보유출, 개인정보 유출
const loose = (w) => (/^[가-힣]{4,}$/.test(w) ? [...w].join('\\s?') : one(w));
const wordRe = (w) => new RegExp((ALIASES.find((g) => g.includes(w)) ?? TERMS.find((g) => g.includes(w)) ?? [w]).map(loose).join('|'));
const matcher = (query) => { const res = query.toLowerCase().replace(/supply chain/g, '공급망').replace(/north korean?/g, '북한').replace(/zero day/g, '제로데이').trim().split(/\s+/).filter(Boolean).map(wordRe); return (t) => res.every((r) => r.test(t)); };

// 예약 실행이 멈추면 오래된 브리핑을 최신으로 착각하지 않게 알린다.
const generated = Number(document.documentElement.dataset.generated);
if (generated && $('#stale')) {
  const hours = Math.floor((Date.now() - generated) / 3600e3);
  if (hours >= 12) { $('#stale').textContent = `마지막 갱신이 ${hours}시간 전입니다. 자동 갱신이 늦어지고 있을 수 있습니다.`; $('#stale').hidden = false; }
}

// 오타 찾기: 두 단어가 몇 글자 다른지 센다.
const distance = (a, b) => {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length];
};
const describe = (w) => {
  const group = ALIASES.find((g) => g.includes(w));
  if (group?.length > 1) return `${w}: ${group.filter((x) => x !== w).slice(0, 4).join(', ')}도 함께 찾습니다.`;
  const near = !group && w.length >= 4 && ALIASES.flat().find((x) => x.length >= 4 && Math.abs(x.length - w.length) <= 2 && distance(x, w) <= (w.length > 6 ? 2 : 1));
  return near ? `${w}: 혹시 ${near}인가요?` : '';
};

// 붙여넣는 곳에 맞춘 복사. 서식 있는 글은 Teams·메일에서 링크가 살아 있다.
const escapeHtml = (t) => t.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const formatted = (title, list, kind) => {
  if (kind === 'brief') {
    const hot = list.filter((i) => i.level === '긴급').slice(0, 3);
    return { n: hot.length, text: [`${title} 긴급 ${list.filter((i) => i.level === '긴급').length}건`, ...hot.map((i, n) => `${n + 1}. ${i.title} ${i.link}`)].join('\n') };
  }
  const md = (t) => t.replace(/([\\[\]*_`<>])/g, '\\$1');
  const line = { slack: (i) => `*[${i.level}] ${i.title.replace(/\*/g, '')}*\n${i.todo ? `${i.todo}\n` : ''}${i.link}`, md: (i) => `- **[${i.level}]** [${md(i.title)}](${i.link.replace(/[()]/g, encodeURIComponent).replace(/\(/g, '%28').replace(/\)/g, '%29')})${i.todo ? `\n  - ${md(i.todo)}` : ''}`,
    rich: (i) => `[${i.level}] ${i.title}\n${i.todo ? `${i.todo}\n` : ''}${i.link}` }[kind];
  const text = [kind === 'md' ? `## ${title}\n` : kind === 'slack' ? `*${title}*\n` : `${title}\n`, list.map(line).join(kind === 'md' ? '\n' : '\n\n')].join('\n');
  const html = kind === 'rich' && `<h3>${escapeHtml(title)}</h3><ul>${list.map((i) => `<li><b>[${i.level}]</b> <a href="${escapeHtml(i.link)}">${escapeHtml(i.title)}</a>${i.todo ? `<br>${escapeHtml(i.todo)}` : ''}</li>`).join('')}</ul>`;
  return { n: list.length, text, html };
};
const copy = async (title, list, kind) => {
  const { n, text, html } = formatted(title, list, kind);
  if (!n) { $('#status').textContent = '복사할 이슈가 없습니다.'; return; }
  try {
    if (html && self.ClipboardItem) await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([text], { type: 'text/plain' }) })]);
    else await navigator.clipboard.writeText(text);
    $('#status').textContent = `${n}건을 복사했습니다.`;
  } catch { $('#status').textContent = '브라우저가 복사를 막았습니다.'; }
};
if ($('#format')) {
  if ([...$('#format').options].some((o) => o.value === store.get('format'))) $('#format').value = store.get('format');
  $('#format').addEventListener('change', () => store.set('format', $('#format').value));
}
$('#copyweek')?.addEventListener('click', (e) => copy(e.currentTarget.dataset.title, $$('.ranked li').map((li) => ({ level: li.dataset.level, title: li.querySelector('a').textContent, link: li.dataset.link, todo: li.dataset.todo })), $('#format').value));

// 이슈별로 표시한 상태. 이 브라우저에만 저장한다.
const STATES = ['확인함', '조치 예정', '조치 완료', '해당 없음'];
const loadMarks = () => {
  try {
    const all = JSON.parse(store.get('marks') || '{}');
    return Object.fromEntries(Object.entries(all).filter(([, m]) => STATES.includes(m?.s) && (m.s === '조치 예정' || m.at > Date.now() - 120 * 86400e3)));
  } catch { return {}; }
};

const toggle = (b) => { const on = b.getAttribute('aria-pressed') !== 'true'; b.setAttribute('aria-pressed', String(on)); return on; };
const pressed = (b) => b?.getAttribute('aria-pressed') === 'true';

if ($('#q')) {
  const issues = $$('.issue');
  const buttons = $$('.levels button');
  const other = $('.other');
  const watched = new Set();
  const marks = loadMarks();
  const idOf = (el) => el.id.slice(2);
  const date = document.documentElement.dataset.date;
  const visible = (root) => [...root.querySelectorAll('.issue')].some((i) => !i.hidden);
  const levelOf = (el) => (other?.contains(el) ? '업계·기타' : el.dataset.level);

  const apply = () => {
    const on = new Set(buttons.filter(pressed).map((b) => b.dataset.level));
    const cat = $('#cat').value, region = $('#region').value, who = $('#who').value, query = $('#q').value.trim(), only = $('#only').checked && watched.size > 0;
    const fresh = pressed($('#fresh')), hide = pressed($('#hide'));
    const match = matcher(query);
    let hidden = 0;
    for (const el of issues) {
      const keep = on.has(levelOf(el)) && (!cat || el.dataset.cat === cat) && (!region || el.dataset.kr === region) && (!who || el.dataset.who === who)
        && (!fresh || el.dataset.new === '1') && match(el.dataset.text) && (!only || watched.has(el));
      const done = hide && marks[idOf(el)] && marks[idOf(el)].s !== '조치 예정';
      if (keep && done) hidden++;
      el.hidden = !keep || Boolean(done);
    }
    for (const s of $$('.level')) s.hidden = !visible(s);
    const filtering = cat || region || who || query || only || fresh;
    if (other) { other.hidden = !visible(other); if ((filtering || (on.size === 1 && on.has('업계·기타'))) && !other.hidden) other.open = true; }
    const shown = issues.filter((i) => !i.hidden).length;
    $('#none').textContent = issues.length && !shown ? '조건에 맞는 이슈가 없습니다.' : '';
    $('#none').hidden = !$('#none').textContent;
    $('#status').textContent = filtering || hidden || on.size < buttons.length ? `${shown}건 표시${hidden ? `, 처리한 ${hidden}건 숨김` : ''}` : '';
  };
  const watch = () => {
    watched.clear();
    const typed = $('#watch').value.toLowerCase().split(/[,\n]/).map((w) => w.trim()).filter(Boolean);
    const words = typed.map(wordRe);
    for (const el of issues) {
      const hit = words.some((r) => r.test(el.dataset.text));
      el.classList.toggle('watched', hit);
      if (hit) watched.add(el);
    }
    const mine = issues.filter((i) => watched.has(i));
    if ($('#mystate') && words.length) {
      const a = document.createElement('a'), more = document.createElement('a');
      more.href = 'my.html'; more.textContent = '내 점검 보기';
      if (mine.length) { a.href = `#${mine[0].id}`; a.textContent = mine[0].querySelector('h3').textContent; }
      $('#mystate').replaceChildren(...(mine.length ? [`오늘 관련 이슈 ${mine.length}건: `, a] : ['오늘은 관련 이슈가 없습니다.']), ' · ', more);
    }
    $('#known').textContent = typed.map(describe).filter(Boolean).slice(0, 4).join(' ');
    $('#only').disabled = !watched.size;
    $('#watchcount').textContent = !words.length ? '' : watched.size ? `관련 이슈 ${watched.size}건` : '이 날은 관련 이슈가 없습니다.';
    apply();
  };
  const showPlan = () => {
    const list = Object.entries(marks).filter(([, m]) => m.s === '조치 예정').sort((a, b) => a[1].at - b[1].at);
    $('#plan').hidden = !list.length;
    $('#plan ul').replaceChildren(...list.map(([id, m]) => {
      const li = document.createElement('li'), a = document.createElement('a'), span = document.createElement('span');
      a.href = `${/^\d{4}-\d\d-\d\d$/.test(m.d) ? m.d : ''}.html#i-${encodeURIComponent(id)}`;
      a.textContent = m.t;
      span.textContent = ` ${m.d}`;
      li.append(a, span);
      return li;
    }));
  };

  for (const el of issues) {
    const bar = document.createElement('div'), select = document.createElement('select'), more = document.createElement('button');
    bar.className = 'own';
    more.type = 'button'; more.className = 'expand'; more.textContent = '펼치기'; more.setAttribute('aria-expanded', 'false');
    more.addEventListener('click', () => { const open = el.classList.toggle('open'); more.textContent = open ? '접기' : '펼치기'; more.setAttribute('aria-expanded', String(open)); });
    select.setAttribute('aria-label', `내 처리 상태: ${el.querySelector('h3').textContent}`);
    select.append(new Option('처리 상태', ''), ...STATES.map((s) => new Option(s, s)));
    select.value = marks[idOf(el)]?.s ?? '';
    el.classList.toggle('marked', Boolean(select.value));
    select.addEventListener('change', () => {
      const id = idOf(el);
      if (select.value) marks[id] = { ...marks[id], s: select.value, t: el.querySelector('h3').textContent.slice(0, 120), d: date, at: Date.now() };
      else delete marks[id];
      store.set('marks', JSON.stringify(marks));
      el.classList.toggle('marked', Boolean(select.value));
      showPlan();
      apply();
    });
    bar.append(more, select);
    el.append(bar);
  }

  const setView = (compact) => {
    document.body.classList.toggle('compact', compact);
    $('#view').setAttribute('aria-pressed', String(compact));
  };
  // 휴대폰에서는 간단히 보기가 기본이다. 직접 고르면 그 선택을 따른다.
  setView(store.get('view') ? store.get('view') === 'compact' : matchMedia('(max-width:560px)').matches);
  $('#view').addEventListener('click', () => { const on = !pressed($('#view')); setView(on); store.set('view', on ? 'compact' : 'full'); });
  // 좁은 화면에서는 필터가 첫 이슈를 밀어내지 않게 접어 둔다.
  $('#fold').addEventListener('click', () => $('#fold').setAttribute('aria-expanded', String($('.tools').classList.toggle('unfolded'))));
  if (store.get('hide') === '1') $('#hide').setAttribute('aria-pressed', 'true');
  $('#hide').addEventListener('click', () => { store.set('hide', toggle($('#hide')) ? '1' : ''); apply(); });
  $('#fresh')?.addEventListener('click', () => { toggle($('#fresh')); apply(); });
  for (const b of buttons) b.addEventListener('click', () => { toggle(b); apply(); });
  for (const id of ['#cat', '#region', '#who', '#only']) $(id).addEventListener('change', apply);
  $('#q').addEventListener('input', apply);
  $('#watch').value = store.get('watch');
  $('#watch').addEventListener('input', () => { store.set('watch', $('#watch').value); watch(); });
  showPlan();
  watch();

  $('#copy').addEventListener('click', () => copy(`보안 브리핑 ${$('h1').textContent}`, issues.filter((i) => !i.hidden && i.dataset.level !== '참고')
    .map((i) => ({ level: i.dataset.level, title: i.querySelector('h3').textContent, link: i.querySelector('h3 a').href, todo: i.dataset.todo })), $('#format').value));

  const only = (level) => {
    const alone = buttons.every((b) => pressed(b) === (b.dataset.level === level));
    for (const b of buttons) b.setAttribute('aria-pressed', String(!level || alone || b.dataset.level === level));
    apply();
  };
  self.dayKeys = { 1: () => only('긴급'), 2: () => only('주의'), 3: () => only('참고'), 0: () => only(''), h: () => $('#hide').click(), v: () => $('#view').click(),
    k: () => { $('#region').value = $('#region').value === '1' ? '' : '1'; apply(); } };
}

// 단축키는 글자를 입력하는 중이거나 조합 키를 누를 때는 동작하지 않는다.
if ($('#keyson')) {
  $('#keyson').checked = store.get('keys') !== 'off';
  $('#keyson').addEventListener('change', () => store.set('keys', $('#keyson').checked ? '' : 'off'));
}
document.addEventListener('keydown', (e) => {
  if (store.get('keys') === 'off' || e.ctrlKey || e.metaKey || e.altKey || e.isComposing || e.target.closest?.('input,select,textarea,[contenteditable]')) return;
  // 한글 입력 상태에서도 같은 자판으로 동작하게 글자 대신 자판 위치를 본다.
  const key = e.key === '/' ? '/' : /^(?:Key|Digit|Numpad)(\w)$/.exec(e.code)?.[1].toLowerCase();
  const go = { t: './', m: 'my.html', s: 'archive.html', d: 'trends.html' }[key];
  if (key === '/') { e.preventDefault(); ($('#q') ?? $('#search'))?.focus(); }
  else if (go) location.href = go;
  else self.dayKeys?.[key]?.();
});

if ($('#q')) {
  // 크롬 데스크톱에 내장된 번역 기능. 기기 안에서 처리되며, 없는 브라우저에서는 버튼이 나타나지 않는다.
  const pair = { sourceLanguage: 'en', targetLanguage: 'ko' };
  const targets = $$('.issue h3[lang=en] a, .issue .sum[lang=en]');
  if ('Translator' in self && targets.length) {
    self.Translator.availability(pair).then((a) => { $('#translate').hidden = a === 'unavailable'; }, () => {});
    $('#translate').addEventListener('click', async (e) => {
      const button = e.currentTarget;
      button.disabled = true;
      try {
        const t = await self.Translator.create({ ...pair, monitor: (m) => m.addEventListener('downloadprogress', (p) => { $('#status').textContent = `번역 기능 내려받는 중 ${Math.round(p.loaded * 100)}%`; }) });
        for (const [n, el] of targets.entries()) {
          $('#status').textContent = `번역 중 ${n + 1}/${targets.length}`;
          const original = el.textContent;
          el.textContent = await t.translate(original);
          el.title = original;
          (el.closest('h3') ?? el).lang = 'ko';
        }
        $('#status').textContent = '기계 번역입니다. 글에 마우스를 올리면 원문이 보입니다.';
        button.hidden = true;
      } catch { $('#status').textContent = '번역하지 못했습니다. 각 이슈의 번역 링크를 이용해 주세요.'; button.disabled = false; }
    });
  }
}

const make = (tag, text, props = {}) => Object.assign(document.createElement(tag), text === undefined ? {} : { textContent: text }, props);
const getJson = (url) => fetch(url, { referrerPolicy: 'no-referrer' }).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); });
const nvdLink = (c) => make('a', c, { href: `https://nvd.nist.gov/vuln/detail/${c}`, rel: 'noopener noreferrer' });
let kevList;
const loadKev = () => (kevList ??= getJson('kev.json').catch((e) => { kevList = undefined; throw e; }));
const kevTable = (rows) => {
  const t = make('table'), head = make('tr'), body = make('tbody');
  head.append(...['CVE', '제품', '취약점', '목록 추가', '랜섬웨어'].map((x) => make('th', x, { scope: 'col' })));
  t.append(make('thead'), body);
  t.tHead.append(head);
  for (const k of rows) {
    const tr = make('tr'), th = make('th', undefined, { scope: 'row' });
    th.append(nvdLink(k.c));
    tr.append(th, make('td', k.p), make('td', k.n, { lang: 'en' }), make('td', k.a), make('td', k.r ? '악용' : '-'));
    body.append(tr);
  }
  return t;
};

if ($('#search')) {
  const kevSearch = async (match, mine, turn) => {
    let rows = [];
    try { rows = (await loadKev()).filter((k) => match(`${k.c} ${k.p} ${k.n}`.toLowerCase())); } catch { /* 지난 브리핑 결과만 보인다 */ }
    if (mine !== turn()) return;
    $('#kevhits').replaceChildren(...(rows.length ? [make('h2', `실제 악용된 취약점 ${rows.length}건${rows.length > 30 ? ' 중 최근 30건' : ''}`), kevTable(rows.slice(0, 30))] : []));
  };
  // CVE 번호를 끝까지 입력했을 때만, 잠시 기다렸다가 조회한다.
  let timer;
  const lookup = (q, mine, turn) => {
    clearTimeout(timer);
    const id = /^cve-\d{4}-\d{4,7}$/i.test(q) ? q.toUpperCase() : '';
    $('#cve').replaceChildren();
    if (!id) return;
    timer = setTimeout(async () => {
      $('#cve').replaceChildren(make('p', `${id} 조회 중…`));
      const [record, epss, kev, lib, cond] = await Promise.all([getJson(`https://cveawg.mitre.org/api/cve/${id}`).catch((e) => ({ error: e.message })),
        getJson(`https://api.first.org/data/v1/epss?cve=${id}`).then((r) => r.data?.[0]?.epss, () => undefined), loadKev().catch(() => []), import('./lib/enrich.js'), import('./lib/facts.js')]);
      if (mine !== turn()) return;
      const box = make('section', undefined, { className: 'panel' }), title = make('h2');
      title.append(nvdLink(id));
      box.append(title);
      if (record.error) { box.append(make('p', record.error === '404' ? '아직 공개되지 않았거나 없는 번호입니다.' : 'CVE.org에서 정보를 받지 못했습니다. 잠시 후 다시 시도하세요.')); $('#cve').replaceChildren(box); return; }
      const d = lib.parseCve(record), hit = kev.find((k) => k.c === id);
      const rows = [['제품', [d.product, d.versions].filter(Boolean).join(' ')], ['실제 악용', hit ? `CISA가 확인(${hit.a})${hit.r ? ', 랜섬웨어에 악용' : ''}` : 'CISA 목록에 없음'], ['CVSS', d.cvss], ['30일 내 악용 예측', epss === undefined ? '' : `${Math.min(99.9, Number(epss) * 100).toFixed(1)}%`],
        ['공격 조건', cond.conditions(d).join(' · ')], ['임시 조치', d.workaround]].filter(([, v]) => v);
      const dl = make('dl', undefined, { className: 'facts' });
      for (const [k, v] of rows) { const div = make('div'); div.append(make('dt', k), make('dd', String(v))); dl.append(div); }
      box.append(dl, make('p', (record.containers?.cna?.descriptions ?? []).find((x) => x.lang?.startsWith('en'))?.value?.slice(0, 600) ?? '', { lang: 'en' }));
      if (d.advisory) { const p = make('p'); p.append(make('a', '공식 권고 보기', { href: d.advisory, rel: 'noopener noreferrer' })); box.append(p); }
      $('#cve').replaceChildren(box);
    }, 400);
  };
  let data;
  const load = () => (data ??= fetch('search.json').then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); }).catch((e) => { data = undefined; throw e; }));
  let turn = 0;
  const run = async () => {
    const q = $('#search').value.trim(), mine = ++turn;
    history.replaceState(null, '', q ? `?q=${encodeURIComponent(q)}` : location.pathname);
    lookup(q, mine, () => turn);
    if (q.length < 2) { $('#results').replaceChildren(); $('#kevhits').replaceChildren(); $('#found').textContent = q ? '두 글자 이상 입력하세요.' : ''; return; }
    let rows;
    try { rows = await load(); } catch { $('#found').textContent = '검색 자료를 불러오지 못했습니다. 잠시 후 다시 입력해 주세요.'; return; }
    if (mine !== turn) return;
    const match = matcher(q);
    const hits = rows.filter((r) => match([r.t, r.s, r.g, ...r.v, ...r.p].join(' ').toLowerCase()));
    kevSearch(match, mine, () => turn);
    $('#found').textContent = hits.length ? '지난 브리핑 ' + `${hits.length}건${hits.length > 100 ? ' 중 100건 표시' : ''}` : '지난 브리핑에는 없습니다.';
    $('#results').replaceChildren(...hits.slice(0, 100).map((r) => {
      const li = document.createElement('li'), a = document.createElement('a'), p = document.createElement('p');
      a.href = `${r.d}.html#i-${r.i}`;
      a.textContent = r.t;
      p.textContent = [r.d, r.l, r.c, r.g, r.o.join(', ')].filter(Boolean).join(' · ');
      if (/^case-\w+\.html$/.test(r.k)) { const k = document.createElement('a'); k.href = r.k; k.textContent = '보도 경과'; p.append(' · ', k); }
      li.append(a, p);
      return li;
    }));
  };
  $('#search').value = new URLSearchParams(location.search).get('q') ?? '';
  $('#search').addEventListener('input', run);
  run();
}

// 그래프 막대에 마우스나 초점이 오면 수치를 보여준다.
if ($('svg a')) {
  const tip = document.createElement('div');
  tip.className = 'tip';
  tip.hidden = true;
  document.body.append(tip);
  for (const a of $$('svg a')) {
    a.querySelector('title')?.remove();
    const show = () => {
      const [day, values] = a.getAttribute('aria-label').split(': '), head = document.createElement('b');
      head.textContent = day;
      const keys = a.closest('svg').dataset.keys.split(' '), rows = values.split(', ').map((text, n) => {
        const row = document.createElement('span'), num = document.createElement('strong'), at = text.lastIndexOf(' ');
        if (keys.length > 1) { const key = document.createElement('i'); key.className = keys[n]; row.append(key); }
        num.textContent = text.slice(at + 1);
        row.append(num, ` ${text.slice(0, at)}`);
        return row;
      });
      if (rows.length > 1) {
        const sum = document.createElement('span');
        sum.textContent = `합계 ${values.match(/\d+(?=건)/g).reduce((n, v) => n + Number(v), 0)}건`;
        rows.push(sum);
      }
      tip.replaceChildren(head, ...rows);
      tip.hidden = false;
      const r = a.getBoundingClientRect(), half = tip.offsetWidth / 2, width = document.documentElement.clientWidth;
      tip.style.left = `${Math.max(8, Math.min(width - 2 * half - 8, r.left + r.width / 2 - half))}px`;
      tip.style.top = `${r.top + scrollY - tip.offsetHeight - 6}px`;
    };
    const hide = () => { tip.hidden = true; };
    a.addEventListener('pointerenter', show);
    a.addEventListener('focus', show);
    a.addEventListener('pointerleave', hide);
    a.addEventListener('blur', hide);
  }
  addEventListener('keydown', (e) => { if (e.key === 'Escape') tip.hidden = true; });
}

$('#print')?.addEventListener('click', () => print());

// 접힌 '업계·기타' 안의 이슈로 바로 들어온 경우 펼친다.
const reveal = () => {
  const target = document.getElementById(location.hash.slice(1));
  if (target?.closest('details')) { target.closest('details').open = true; target.scrollIntoView(); }
};
addEventListener('hashchange', reveal);
reveal();
