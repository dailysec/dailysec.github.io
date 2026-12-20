'use strict';
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
// 저장이 막힌 브라우저에서도 나머지 기능은 동작한다.
const store = {
  get(k) { try { return localStorage.getItem(k) ?? ''; } catch { return ''; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* 무시 */ } },
};
for (const el of $$('.js')) el.hidden = false;

// 국내 기사와 해외 기사가 같은 제품을 다르게 적으므로 함께 찾는다.
const ALIASES = [['microsoft', '마이크로소프트', 'ms'], ['windows', '윈도우', '윈도'], ['exchange', '익스체인지'], ['fortinet', '포티넷', 'fortigate', 'fortiweb', 'fortios'],
  ['cisco', '시스코'], ['oracle', '오라클'], ['sonicwall', '소닉월'], ['vmware', '브이엠웨어'], ['apache', '아파치'], ['barracuda', '바라쿠다'], ['adobe', '어도비'],
  ['google', '구글'], ['chrome', '크롬'], ['apple', '애플'], ['samsung', '삼성'], ['citrix', '시트릭스'], ['ivanti', '이반티'], ['palo alto', '팔로알토'], ['linux', '리눅스'],
  ['android', '안드로이드'], ['wordpress', '워드프레스'], ['drupal', '드루팔'], ['gitlab', '깃랩'], ['github', '깃허브'], ['acronis', '아크로니스'], ['check point', '체크포인트']];
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const one = (w) => (/^[\x00-\x7f]+$/.test(w) ? `(?<![a-z0-9])${escapeRe(w)}${w.length > 3 ? '' : '(?![a-z0-9])'}` : escapeRe(w));
const wordRe = (w) => new RegExp((ALIASES.find((g) => g.includes(w)) ?? [w]).map(one).join('|'));
const matcher = (query) => { const res = query.toLowerCase().trim().split(/\s+/).filter(Boolean).map(wordRe); return (t) => res.every((r) => r.test(t)); };

// 예약 실행이 멈추면 오래된 브리핑을 최신으로 착각하지 않게 알린다.
const generated = Number(document.documentElement.dataset.generated);
if (generated && $('#stale')) {
  const hours = Math.floor((Date.now() - generated) / 3600e3);
  if (hours >= 20) { $('#stale').textContent = `마지막 갱신이 ${hours}시간 전입니다. 자동 갱신이 늦어지고 있을 수 있습니다.`; $('#stale').hidden = false; }
}

if ($('#q')) {
  const issues = $$('.issue');
  const buttons = $$('.levels button');
  const other = $('.other');
  const watched = new Set();
  const visible = (root) => [...root.querySelectorAll('.issue')].some((i) => !i.hidden);

  const apply = () => {
    const on = new Set(buttons.filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.dataset.level));
    const cat = $('#cat').value, region = $('#region').value, query = $('#q').value.trim(), only = $('#only').checked && watched.size > 0;
    const match = matcher(query);
    for (const el of issues) {
      el.hidden = !((other?.contains(el) || on.has(el.dataset.level)) && (!cat || el.dataset.cat === cat) && (!region || el.dataset.kr === region)
        && match(el.dataset.text) && (!only || watched.has(el)));
    }
    for (const s of $$('.level')) s.hidden = !visible(s);
    const filtering = cat || region || query || only;
    if (other) { other.hidden = !visible(other); if (filtering && !other.hidden) other.open = true; }
    const shown = issues.filter((i) => !i.hidden).length;
    $('#none').hidden = shown > 0;
    $('#status').textContent = filtering || on.size < 3 ? `${shown}건 표시` : '';
  };
  const watch = () => {
    watched.clear();
    const words = $('#watch').value.toLowerCase().split(/[,\n]/).map((w) => w.trim()).filter(Boolean).map(wordRe);
    for (const el of issues) {
      const hit = words.some((r) => r.test(el.dataset.text));
      el.classList.toggle('watched', hit);
      if (hit) watched.add(el);
    }
    $('#only').disabled = !watched.size;
    $('#watchcount').textContent = !words.length ? '' : watched.size ? `관련 이슈 ${watched.size}건` : '이 날은 관련 이슈가 없습니다.';
    apply();
  };
  for (const b of buttons) b.addEventListener('click', () => { b.setAttribute('aria-pressed', String(b.getAttribute('aria-pressed') !== 'true')); apply(); });
  for (const id of ['#cat', '#region', '#only']) $(id).addEventListener('change', apply);
  $('#q').addEventListener('input', apply);
  $('#watch').value = store.get('watch');
  $('#watch').addEventListener('input', () => { store.set('watch', $('#watch').value); watch(); });
  watch();

  $('#copy').addEventListener('click', async () => {
    const list = issues.filter((i) => !i.hidden && i.dataset.level !== '참고');
    const text = [`보안 브리핑 ${$('h1').textContent}`, ...list.map((i) => `[${i.dataset.level}] ${i.querySelector('h3').textContent}\n${i.querySelector('h3 a').href}`)].join('\n\n');
    try { await navigator.clipboard.writeText(text); $('#status').textContent = `긴급·주의 ${list.length}건을 복사했습니다.`; }
    catch { $('#status').textContent = '브라우저가 복사를 막았습니다.'; }
  });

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

if ($('#search')) {
  let data;
  const load = () => (data ??= fetch('search.json').then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); }).catch((e) => { data = undefined; throw e; }));
  let turn = 0;
  const run = async () => {
    const q = $('#search').value.trim(), mine = ++turn;
    history.replaceState(null, '', q ? `?q=${encodeURIComponent(q)}` : location.pathname);
    if (q.length < 2) { $('#results').replaceChildren(); $('#found').textContent = q ? '두 글자 이상 입력하세요.' : ''; return; }
    let rows;
    try { rows = await load(); } catch { $('#found').textContent = '검색 자료를 불러오지 못했습니다. 잠시 후 다시 입력해 주세요.'; return; }
    if (mine !== turn) return;
    const match = matcher(q);
    const hits = rows.filter((r) => match([r.t, r.s, ...r.v, ...r.p].join(' ').toLowerCase()));
    $('#found').textContent = hits.length ? `${hits.length}건${hits.length > 100 ? ' 중 100건 표시' : ''}` : '찾은 이슈가 없습니다.';
    $('#results').replaceChildren(...hits.slice(0, 100).map((r) => {
      const li = document.createElement('li'), a = document.createElement('a'), p = document.createElement('p');
      a.href = `${r.d}.html#i-${r.i}`;
      a.textContent = r.t;
      p.textContent = [r.d, r.l, r.c, r.o.join(', ')].join(' · ');
      li.append(a, p);
      return li;
    }));
  };
  $('#search').value = new URLSearchParams(location.search).get('q') ?? '';
  $('#search').addEventListener('input', run);
  run();
}

// 접힌 '업계·기타' 안의 이슈로 바로 들어온 경우 펼친다.
const target = document.getElementById(location.hash.slice(1));
if (target?.closest('details')) { target.closest('details').open = true; target.scrollIntoView(); }
