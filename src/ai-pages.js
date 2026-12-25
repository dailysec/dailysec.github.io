// AI 브리핑 화면: 오늘의 소식, 흐름, 지난 소식, 안내.
import { dayCalendar } from './day-calendar.js';
import { CATEGORY_ORDER, NAMES, REST, analyze, createMatcher, headlines } from './ai-news.js';
import { excerpt } from './facts.js';
import { finGroup } from './fin-groups.js';
import { DAY, URL_BASE, dayTime, ext, page, shortDate } from './pages.js';
import { clip, esc, kst } from './render.js';

const SHOW = 6; // 주제마다 처음부터 보이는 소식 수. 나머지는 접어 둔다.
const lang = (s) => (/[가-힣]/.test(s) ? '' : ' lang="en"');
const weekday = (d) => new Date(dayTime(d)).toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul', month: 'long', day: 'numeric', weekday: 'long' });
const anchor = (c) => `c${CATEGORY_ORDER.indexOf(c)}`;
const nameId = (name) => `t-${NAMES.findIndex(([x]) => x === name)}`;
const outlets = (i) => new Set(i.articles.map((a) => a.source)).size;

// 저장된 기사를 날마다 묶고, 앞선 사흘의 같은 소식과 잇는다. 최신 날짜가 앞에 온다.
export function prepare(raw) {
  const days = [...raw].sort((a, b) => b.date.localeCompare(a.date));
  const same = createMatcher(days.flatMap((d) => d.articles));
  const out = days.map((d) => ({ ...d, issues: analyze(d.articles, same) }));
  out.forEach((d, n) => {
    const past = out.slice(n + 1, n + 4).filter((p) => dayTime(p.date) >= dayTime(d.date) - 3 * DAY);
    for (const i of d.issues) {
      if (i.category === REST) continue;
      i.before = past.flatMap((p) => p.issues.filter((o) => o.category !== REST && o.articles.some((a) => i.articles.some((b) => same(a, b)))).slice(0, 1).map((o) => ({ date: p.date, id: o.id })));
    }
  });
  return out;
}

const translate = (i, text) => (lang(i.title) ? ext(`https://translate.google.com/?sl=en&tl=ko&op=translate&text=${encodeURIComponent(`${i.title}\n\n${text}`)}`, '번역') : '');
function card(i, { big = false } = {}) {
  const text = excerpt(i.summary, big ? 220 : 130), by = new Map();
  for (const a of i.articles) if (!by.has(a.source)) by.set(a.source, a);
  const links = [...by.values()].map((a) => ext(a.link, esc(a.source), ` title="${esc(a.title)}"`)).join(', ');
  const before = (i.before ?? []).map((b) => `<a href="ai-${b.date}.html#n-${b.id}">${shortDate(b.date)}</a>`).join(', ');
  const find = [i.title, text, ...i.names, ...i.articles.map((a) => `${a.title} ${a.source}`)].join(' ').toLowerCase();
  return `<article class="issue${big ? ' big' : ''}" id="n-${i.id}" data-text="${esc(find)}" data-kr="${i.articles.some((a) => a.region === '국내') ? 1 : 0}">
<h3${lang(i.title)}>${ext(i.articles[0].link, esc(i.title))}</h3>
${text ? `<p class="sum"${lang(text)}>${esc(text)}</p>` : ''}
<p class="meta">${[big && esc(i.category), outlets(i) > 1 && `<b>${outlets(i)}곳 보도</b>`, links, translate(i, text), before && `앞선 소식 ${before}`, finGroup(i) && `<a href="fin.html">금융·신용: ${finGroup(i)}</a>`].filter(Boolean).map((x) => `<span>${x}</span>`).join('')}</p>
${i.articles.length > 1 ? `<details class="src"><summary>묶은 기사 ${i.articles.length}건</summary><ul>${i.articles.map((a) => `<li${lang(a.title)}>${ext(a.link, esc(a.title))} <small>${esc(a.source)} · ${kst(a.time, { month: 'numeric', day: 'numeric' })}</small></li>`).join('')}</ul></details>` : ''}</article>`;
}

// 최근 7일 동안 이름마다 몇 건의 소식에 나왔는지 센다. 며칠 이어진 소식은 대표 하나만 예로 든다.
export function trends(days) {
  const week = days.filter((d) => dayTime(d.date) > dayTime(days[0].date) - 7 * DAY).reverse();
  const linked = (x, y) => (x.before ?? []).some((b) => b.id === y.id) || (y.before ?? []).some((b) => b.id === x.id);
  const rows = NAMES.map(([name, , kind]) => {
    const hits = week.map((d) => d.issues.filter((i) => i.category !== REST && i.names.includes(name)));
    const best = hits.flatMap((l, n) => l.map((i) => ({ i, date: week[n].date }))).sort((a, b) => b.i.score - a.i.score || b.date.localeCompare(a.date));
    const top = [];
    for (const x of best) if (top.length < 3 && !top.some((o) => linked(o.i, x.i))) top.push(x);
    return { name, kind, daily: hits.map((l) => l.length), total: best.length, top };
  }).filter((r) => r.total).sort((a, b) => b.total - a.total);
  return { dates: week.map((d) => d.date), rows };
}

function dayPage(d, n, days) {
  const latest = n === 0, [next, prev] = [days[n - 1]?.date, days[n + 1]?.date];
  const top = headlines(d.issues), rest = d.issues.filter((i) => !top.includes(i));
  const groups = CATEGORY_ORDER.map((c) => [c, rest.filter((i) => i.category === c)]).filter(([, l]) => l.length);
  const bad = (d.sources ?? []).filter((s) => s.error);
  // 흐름 화면은 최신 날짜 기준이라 지난 날짜에서는 보여 주지 않는다.
  const hot = latest ? trends(days) : { dates: [], rows: [] }, span = `최근 ${hot.dates.length}일`;
  const names = (kind) => hot.rows.filter((r) => r.kind === kind).slice(0, 6).map((r) => `<li><a href="ai-trends.html#${nameId(r.name)}">${esc(r.name)}</a> <span>${r.total}건</span></li>`).join('');
  const section = ([c, list]) => {
    const shown = c === REST ? 0 : SHOW;
    return `<section class="level topicsec" id="${anchor(c)}"><h2>${c} <span>${list.length}</span></h2>${list.slice(0, shown).map((i) => card(i)).join('\n')}${list.length > shown ? `<details class="rest"><summary>${shown ? `${c} 소식 ${list.length - shown}건 더 보기` : `행사·시상·사설 등 ${list.length}건 보기`}</summary>${list.slice(shown).map((i) => card(i)).join('\n')}</details>` : ''}</section>`;
  };
  const body = `
<div class="dateline"><h1>${weekday(d.date)}</h1><p>${d.backfilledAt ? '' : `${kst(d.generatedAt, { timeStyle: 'short' })} 갱신 · `}기사 ${d.articles.length}건을 소식 ${d.issues.length}건으로 정리</p>
<nav aria-label="날짜 이동">${prev ? `<a href="ai-${prev}.html" rel="prev">← ${shortDate(prev)}</a>` : ''}${next ? `<a href="ai-${next}.html" rel="next">${shortDate(next)} →</a>` : ''}${latest ? '' : '<a href="ai.html">최신</a>'}${dayCalendar(days.map((x) => ({ date: x.date, n: x.issues.length })), d.date, 'ai-')}</nav></div>
${d.backfilledAt ? '<p class="health">AI 뉴스를 시작하기 전 날짜라, 나중에 구할 수 있는 기사만 모았습니다. 빠진 소식이 있을 수 있습니다.</p>' : ''}
${bad.length ? `<p class="health">이번에 읽지 못한 곳: ${bad.map((s) => esc(s.name)).join(', ')}</p>` : ''}
<div class="tools js" hidden><label class="grow"><span class="vh">이 날의 소식에서 찾기</span><input id="q" type="search" placeholder="회사, 모델, 주제로 거르기" autocomplete="off"></label>
<label>매체 <select id="region"><option value="">전체</option><option value="1">국내 보도</option><option value="0">해외만</option></select></label><span id="status" role="status"></span></div>
<div class="cols"><div class="list">
${top.length ? `<section class="level top" id="top"><h2>주요 소식</h2>${top.map((i) => card(i, { big: true })).join('\n')}</section>` : ''}
${d.issues.length ? groups.map(section).join('\n') : '<p>새로 올라온 AI 소식이 없습니다.</p>'}
</div><aside>
${groups.length ? `<nav aria-label="주제"><h2>주제</h2><ul class="jump">${groups.map(([c, l]) => `<li><a href="#${anchor(c)}">${c}</a> <span>${l.length}건</span></li>`).join('')}</ul></nav>` : ''}
${hot.rows.length ? `<section><h2>${span} 많이 나온 회사</h2><ol class="jump">${names('co')}</ol><h2>${span} 많이 나온 주제</h2><ol class="jump">${names('topic')}</ol></section>` : ''}
</aside></div>`;
  return page({ service: 'ai', title: `${shortDate(d.date)} AI 브리핑`, current: latest ? 'ai.html' : '', date: d.date, body });
}

function trendsPage(days) {
  const { dates, rows } = trends(days), max = Math.max(1, ...rows.map((r) => r.total));
  const list = (kind) => `<div class="flow">${rows.filter((r) => r.kind === kind).map((r) => `<section id="${nameId(r.name)}"><h3>${esc(r.name)} <small>${r.total}건</small></h3>
<svg class="half" viewBox="0 0 200 4" aria-hidden="true"><rect class="c-one" width="${(r.total / max * 200).toFixed(1)}" height="4" rx="1"/></svg>
<p class="fine">${dates.map((d, n) => `${shortDate(d)} ${r.daily[n]}`).join(' · ')}</p>
<ul>${r.top.map(({ i, date }) => `<li><a href="ai-${date}.html#n-${i.id}"${lang(i.title)}>${esc(clip(i.title, 90))}</a></li>`).join('')}</ul></section>`).join('\n')}</div>`;
  return page({ service: 'ai', title: '흐름 | AI 브리핑', current: 'ai-trends.html', body: `<h1>흐름</h1>
<p>${dates.length > 1 ? `${shortDate(dates[0])}부터 ${shortDate(dates.at(-1))}까지` : shortDate(dates[0])} 어떤 회사와 주제가 소식에 많이 나왔는지 봅니다. 같은 날 여러 매체가 다룬 소식은 한 건으로 셉니다.</p>
<p><a href="#co">회사</a> · <a href="#topic">주제</a></p>
<h2 id="co">회사</h2>${list('co')}<h2 id="topic">주제</h2>${list('topic')}` });
}

const archivePage = (days) => page({ service: 'ai', title: '지난 소식 | AI 브리핑', current: 'ai-archive.html', body: `<h1>지난 소식</h1>
<div class="tools js" hidden><label class="grow"><span class="vh">검색어</span><input id="search" type="search" placeholder="회사, 모델, 주제" autocomplete="off"></label></div>
<p id="found" role="status"></p><ol id="results" class="results"></ol>
<h2>날짜별</h2><table class="days"><thead><tr><th scope="col">날짜</th><th scope="col">소식</th><th scope="col">첫 번째 주요 소식</th></tr></thead><tbody>
${days.map((d) => { const [h] = headlines(d.issues, 1); return `<tr><th scope="row"><a href="ai-${d.date}.html">${shortDate(d.date)}</a></th><td>${d.issues.length}</td><td>${h ? `<span${lang(h.title)}>${esc(h.title)}</span>` : ''}</td></tr>`; }).join('\n')}</tbody></table>` });

function aboutPage(latest) {
  const list = latest?.sources ?? [];
  return page({ service: 'ai', title: '안내 | AI 브리핑', current: 'ai-about.html', body: `<h1>안내</h1>
<p>국내외 매체와 AI 회사의 공식 발표를 매일 아침 8시에 모아, 같은 소식끼리 묶고 주제별로 나눕니다.</p>
<h2>순서를 정하는 방법</h2><ul><li>여러 매체가 함께 다룬 소식일수록 위에 둡니다.</li><li>주요 AI 기업, 새 모델·기능, 회사 공식 발표, 큰 금액, 정책·안전 쟁점이면 점수를 더합니다.</li><li>주요 소식은 한 회사에 두 건까지만 싣습니다.</li><li>행사, 시상, 사설, 증시 시황, 가전 신제품, 개발자 커뮤니티 글은 '${REST}'에 모아 둡니다.</li></ul>
<p>규칙으로 자동 정리하므로 묶음과 분류가 틀릴 수 있습니다. 설명 글은 매체가 제공한 소개문의 일부입니다.</p>
<h2>구독</h2><p><a href="ai-feed.xml">RSS</a> <code>${esc(URL_BASE)}ai-feed.xml</code></p>
${list.length ? `<h2 id="sources">모으는 곳</h2><table><thead><tr><th scope="col">출처</th><th scope="col">종류</th><th scope="col">지역</th><th scope="col">이번에 실린 기사</th><th scope="col">상태</th></tr></thead><tbody>${list.map((s) => `<tr><th scope="row">${esc(s.name)}</th><td>${esc(s.kind)}</td><td>${esc(s.region)}</td><td>${s.fresh}</td><td>${s.error ? `실패: ${esc(s.error)}` : '정상'}</td></tr>`).join('')}</tbody></table>` : ''}` });
}

export function aiFiles(raw, rss) {
  const days = prepare(raw), out = new Map();
  if (days.length) {
    days.forEach((d, n) => out.set(`ai-${d.date}.html`, dayPage(d, n, days)));
    out.set('ai.html', out.get(`ai-${days[0].date}.html`));
    out.set('ai-trends.html', trendsPage(days));
  } else {
    const empty = (title, current) => page({ service: 'ai', title: `${title} | AI 브리핑`, current, body: `<h1>${title}</h1><p>아직 모은 AI 소식이 없습니다. 다음 갱신은 아침 8시입니다.</p>` });
    out.set('ai.html', empty('오늘의 AI 소식', 'ai.html'));
    out.set('ai-trends.html', empty('흐름', 'ai-trends.html'));
  }
  out.set('ai-archive.html', archivePage(days));
  out.set('ai-about.html', aboutPage(days[0]));
  out.set('ai-search.json', JSON.stringify(days.flatMap((d) => d.issues.map((i) => ({ d: d.date, i: i.id, t: i.title, s: clip(i.summary, 120), c: i.category, o: [...new Set(i.articles.map((a) => a.source))], n: i.names })))));
  out.set('ai-feed.xml', rss('AI 브리핑', 'ai-feed.xml', days.filter((d) => !d.backfilledAt).slice(0, 30).map((d) => {
    const top = headlines(d.issues);
    return { title: `${shortDate(d.date)} AI 브리핑: ${top[0]?.title ?? `소식 ${d.issues.length}건`}`, link: `${URL_BASE}ai-${d.date}.html`, guid: `ai-${d.date}`, time: d.generatedAt,
      html: `<ul>${top.map((i) => `<li><a href="${esc(i.articles[0].link)}">${esc(i.title)}</a></li>`).join('')}</ul>` };
  }), 'AI 최신 소식과 흐름'));
  return out;
}
