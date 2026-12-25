// 웹사이트의 각 화면. 자바스크립트가 꺼져 있어도 본문은 모두 보인다.
import { dailyCharts, miniChart } from './chart.js';
import { dayCalendar } from './day-calendar.js';
import { CATEGORY_ORDER, CONFIRMED, OTHER, RULES, SCALE, THRESHOLD, byPriority } from './analyze.js';
import { action, conditions, excerpt, facts } from './facts.js';
import { finGroup } from './fin-groups.js';
import { gist } from './gist.js';
import { LEVELS, clip, count, esc, kst, others, summaryLine } from './render.js';
import { VENDORS, label, productFile, productsOf, slug } from './vendors.js';

// 클라우드에서는 GitHub Pages에 설정된 주소를 받는다. 주소를 바꿔도 코드를 고칠 필요가 없다.
export const URL_BASE = `${(process.env.SITE_URL || 'https://dailysec.github.io').replace(/^http:/, 'https:').replace(/\/+$/, '')}/`;
export const DAY = 86400e3;
// 색을 구분하기 어려워도 모양과 글자로 알 수 있게 한다.
const SHAPE = { 긴급: '▲', 주의: '◆', 참고: '●' };
const mark = (l) => `<i aria-hidden="true">${SHAPE[l]}</i>${l}`;
const CLASS = { 긴급: 'hi', 주의: 'mid', 참고: 'lo' };
export const dayTime = (d) => Date.parse(`${d}T00:00:00+09:00`);
const longDate = (d) => kst(dayTime(d), { month: 'long', day: 'numeric', weekday: 'long' });
export const shortDate = (d) => `${Number(d.slice(5, 7))}월 ${Number(d.slice(8))}일`;
const lang = (s) => (/[가-힣]/.test(s) ? '' : ' lang="en"');
export const ext = (url, text, attrs = '') => (/^https?:\/\//.test(url) ? `<a href="${esc(url)}" rel="noopener noreferrer"${attrs}>${text}</a>` : text);
const nvd = (c) => ext(`https://nvd.nist.gov/vuln/detail/${encodeURIComponent(c)}`, esc(c));

// 한 사이트에 두 서비스가 있다. 맨 위의 큰 메뉴로 오간다.
const SERVICES = {
  sec: { name: '보안 브리핑', home: './', about: '국내외 보안 이슈를 매일 모아 중요도순으로 정리합니다.', menu: [['./', '오늘'], ['my.html', '내 점검'], ['incidents.html', '유출 사고'], ['calendar.html', '일정'], ['respond.html', '사고 대응'], ['trends.html', '동향'], ['report.html', '리포트'], ['archive.html', '검색'], ['about.html', '안내']],
    foot: '기사 저작권은 각 매체에 있습니다. 제목과 소개문 일부만 싣고 원문으로 연결합니다. 중요도는 규칙으로 계산한 참고값입니다. <a href="glossary.html">용어 설명</a>' },
  ai: { name: 'AI 브리핑', home: 'ai.html', about: '국내외 AI 소식을 매일 아침 모아 주제별로 정리합니다.', menu: [['ai.html', '오늘'], ['ai-trends.html', '흐름'], ['ai-archive.html', '지난 소식'], ['ai-about.html', '안내']],
    foot: '기사 저작권은 각 매체에 있습니다. 제목과 소개문 일부만 싣고 원문으로 연결합니다. 순서와 분류는 규칙으로 정한 참고값입니다.' },
  fin: { name: '금융·신용', home: 'fin.html', about: '신용정보, 결제·전자금융, 금융 규제, 금융권 보안 소식을 매일 모아 봅니다.', menu: [['fin.html', '오늘'], ['fin-recent.html', '최근 30일'], ['fin-about.html', '안내']],
    foot: '기사 저작권은 각 매체에 있습니다. 제목과 소개문 일부만 싣고 원문으로 연결합니다. 묶음은 제목의 낱말로 정한 참고값입니다.' },
};

export function page({ title, current, body, generatedAt, date, tools = false, connect = '', service = 'sec' }) {
  const on = SERVICES[service];
  const services = Object.entries(SERVICES).map(([k, s]) => `<a href="${s.home}"${k === service ? ' aria-current="true"' : ''}>${s.name}</a>`).join('');
  const nav = on.menu
    .map(([href, label]) => `<a href="${href}"${current === href ? ' aria-current="page"' : ''}>${label}</a>`).join('');
  return `<!doctype html>
<html lang="ko"${generatedAt ? ` data-generated="${generatedAt}"` : ''}${date ? ` data-date="${date}"` : ''}>
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'self'; script-src 'self'; img-src 'self'; connect-src 'self'${connect}; manifest-src 'self'; base-uri 'none'; form-action 'none'">
<meta name="referrer" content="no-referrer"><meta name="description" content="${on.about}">
<title>${esc(title)}</title><link rel="stylesheet" href="style.css"><link rel="icon" href="icon.svg" type="image/svg+xml"><link rel="manifest" href="manifest.webmanifest">
${service === 'fin' ? '' : service === 'ai' ? '<link rel="alternate" type="application/rss+xml" title="AI 브리핑" href="ai-feed.xml"><script src="ai.js" defer></script>' : `<link rel="alternate" type="application/rss+xml" title="보안 브리핑" href="feed.xml"><link rel="alternate" type="application/rss+xml" title="보안 브리핑 긴급" href="urgent.xml">
<script src="vendors.js" defer></script><script src="app.js" defer></script>`}${tools ? '<script src="tools.js" defer></script>' : ''}${body.includes('<details class="cal">') ? '<script src="cal.js" defer></script>' : ''}</head>
<body${service === 'sec' ? '' : ` class="${service}"`}><a class="skip" href="#main">본문으로 건너뛰기</a>
<header class="bar"><div class="svc"><nav class="wrap" aria-label="서비스">${services}</nav></div><div class="wrap"><nav aria-label="${on.name} 메뉴">${nav}</nav></div></header>
<main id="main" class="wrap">${body}</main>
<footer class="wrap">${on.foot}</footer>
</body></html>`;
}

const hm = (t) => kst(t, { hour: '2-digit', minute: '2-digit', hour12: false });
const daysLeft = (due, date) => Math.round((dayTime(due) - dayTime(date)) / DAY);

// 얼마나 믿을 만한지: 공식 자료가 있는지, 몇 곳이 보도했는지.
function trust(i) {
  const official = i.articles.some((a) => a.kind === '공식') || i.cves.some((c) => i.info?.[c]?.advisory || i.info?.[c]?.kev);
  const press = new Set(i.articles.filter((a) => a.kind !== '공식').map((a) => a.source)).size;
  return { cls: official || press > 1 ? 'ok' : '', text: [official && '공식 자료 있음', press > 1 ? `${press}곳 보도` : press ? '1곳만 보도' : ''].filter(Boolean).join(' · ') };
}

function cveItem(c, d = {}) {
  const lines = [[d.product, d.versions].filter(Boolean).join(' '), conditions(d).join(' · '),
    [d.cvss != null && `CVSS ${d.cvss.toFixed(1)}`, d.epss != null && `30일 내 악용 예측 ${d.epss < 0.01 ? '1% 미만' : `${Math.round(d.epss * 100)}%`}`, d.kev && `실제 악용 확인, 미국 연방기관 조치 기한 ${shortDate(d.kev.due)}`].filter(Boolean).join(' · ')].filter(Boolean);
  return `<li>${nvd(c)}${d.advisory ? ` ${ext(d.advisory, '공식 권고')}` : ''}${lines.map((l) => `<span>${esc(l)}</span>`).join('')}${d.workaround ? `<span>임시 조치: <span lang="en">${esc(clip(d.workaround, 220))}</span></span>` : ''}</li>`;
}

function issueCard(i, { b, earlier = [], byId = new Map() } = {}) {
  const products = i.cves.map((c) => i.info?.[c]?.product ?? '');
  const text = [i.title, i.summary, ...i.articles.map((a) => a.title), ...i.cves, ...products].join(' ').toLowerCase();
  const summary = i.ai ? i.summary : excerpt(i.summary);
  const f = i.facts ?? facts(i), todo = action(i, f), sure = trust(i), first = b?.runs?.[0];
  const late = first && i.added > first;
  const badges = [late && `<span class="b new">${i.added === b.generatedAt ? '새로 추가' : `${hm(i.added)} 추가`}</span>`, i.raised && `<span class="b new">${i.raised.from}에서 올라감</span>`,
    f.status && `<span class="b">${f.status}</span>`, ...f.flags.map((x) => `<span class="b">${x}</span>`),
    f.scale && `<span class="b">${esc(f.scale.text)} <small>${f.scale.basis}</small></span>`, `<span class="b ${sure.cls}">${sure.text}</span>`].filter(Boolean).join('');
  const cves = i.cves.slice(0, 5).map((c) => cveItem(c, i.info?.[c]));
  if (i.cves.length > 5) cves.push(`<li>외 ${i.cves.length - 5}개: ${i.cves.slice(5).map(nvd).join(', ')}</li>`);
  const bySource = new Map();
  for (const a of i.articles) if (!bySource.has(a.source)) bySource.set(a.source, a);
  const links = [...bySource.values()].map((a) => ext(a.link, esc(a.source), ` title="${esc(a.title)}"`)).join(', ');
  const translate = lang(i.title) ? ext(`https://translate.google.com/?sl=en&tl=ko&op=translate&text=${encodeURIComponent(`${i.title}\n\n${summary}`)}`, '번역') : '';
  const short = gist(i);
  const pages = i.category === OTHER ? [] : productsOf(i).slice(0, 4);
  const before = earlier.map((e) => `<a href="${e.date}.html#i-${esc(e.id)}">${shortDate(e.date)}</a>`).join(', ');
  const related = (i.related ?? []).map((id) => byId.get(id)).filter(Boolean);
  const score = i.points?.length ? `<details class="why"><summary>중요도 ${i.score}점: ${i.reasons.slice(0, 3).map(esc).join(' · ')}${i.reasons.length > 3 ? ` 외 ${i.reasons.length - 3}` : ''}</summary><ul>${i.points.map(([l, n]) => `<li>${esc(l)} <b>+${n}</b></li>`).join('')}</ul><p>${i.category === OTHER ? '업계 소식은 점수와 관계없이 참고로 둡니다.' : `${THRESHOLD.긴급}점 이상 긴급, ${THRESHOLD.주의}점 이상 주의입니다.`}</p></details>`
    : i.reasons.length ? `<p class="why">근거: ${i.reasons.map(esc).join(' · ')}</p>` : '';
  const originals = `<details class="src"><summary>${i.articles.length > 1 ? `묶은 기사 ${i.articles.length}건` : '기사 정보'}</summary><ul>${i.articles.map((a) => `<li>${ext(a.link, esc(a.title))} <small>${esc(a.source)} · ${kst(a.time, { month: 'numeric', day: 'numeric' })} · ${ext(`https://web.archive.org/web/${new Date(a.time).toISOString().slice(0, 10).replace(/-/g, '')}/${a.link}`, '보관본 찾기')}</small></li>`).join('')}</ul></details>`;
  return `<article class="issue ${CLASS[i.level]}" id="i-${esc(i.id)}" data-level="${i.level}" data-cat="${esc(i.category)}" data-who="${todo?.who ?? ''}" data-kr="${i.articles.some((a) => a.region === '국내') ? 1 : 0}" data-new="${late ? 1 : 0}" data-todo="${esc(todo?.text ?? '')}" data-text="${esc(text)}">${(i.merged ?? []).filter((id) => id !== i.id).map((id) => `<span id="i-${esc(id)}"></span>`).join('')}
<h3${lang(i.title)}>${ext(i.articles[0].link, esc(i.title))}</h3>
${short ? `<p class="gist">${esc(short)}</p>\n` : ''}<p class="badges">${badges}</p>
${summary ? `<p class="sum"${lang(summary)}>${esc(summary)}</p>` : ''}
<div class="more">${todo ? `<p class="todo"><b>${todo.who}</b> ${esc(todo.text)}</p>` : ''}
${cves.length ? `<ul class="cves">${cves.join('')}</ul>` : ''}
${related.length ? `<p class="rel">관련 이슈: ${related.map((r) => `<a href="#i-${esc(r.id)}"${lang(r.title)}>${esc(clip(r.title, 50))}</a>`).join(', ')}</p>` : ''}
${score}${originals}</div>
<p class="meta">${[esc(i.category), links, translate, pages.length && `제품 ${pages.map((n) => `<a href="${productFile(n)}">${esc(label(n).replace(/\(.*\)$/, ''))}</a>`).join(', ')}`, before && `이전 보도 ${before}`, i.course && `<a href="${i.course.file}">이 사고의 보도 경과 ${i.course.n}건</a>`, finGroup(i) && `<a href="fin.html">금융·신용: ${finGroup(i)}</a>`].filter(Boolean).map((x) => `<span>${x}</span>`).join('')}</p></article>`;
}

const dueText = (due, date) => { const n = daysLeft(due, date); return n > 0 ? `${n}일 남음` : n === 0 ? '오늘까지' : '지남'; };

// 피드가 멈추거나 실패했는데 '오늘은 조용하다'고 오해하지 않게 한다.
const QUIET_DAYS = 30;
function health(b) {
  const list = b.sources ?? [];
  if (!list.length) return '';
  if (b.backfilledAt) {
    const names = (key) => list.filter((x) => x[key]).map((x) => esc(x.name)).join(', ');
    const [missing, partial] = [names('missing'), names('partial')];
    return `<p class="health">${shortDate(new Date(b.backfilledAt + 9 * 3600e3).toISOString().slice(0, 10))}에 지난 기사를 모아 만든 브리핑입니다. 악용 확인과 예측값은 ${shortDate(b.date)} 기준이고, CVSS 점수는 모은 날 기준입니다.${missing ? ` 이 날의 기사를 구하지 못한 곳: ${missing}.` : ''}${partial ? ` 일부만 구한 곳: ${partial}.` : ''}</p>`;
  }
  const bad = list.filter((x) => x.error), quiet = list.filter((x) => x.latest && x.latest < b.generatedAt - QUIET_DAYS * DAY);
  return `<p class="health">수집 ${list.length}곳 중 ${list.length - bad.length}곳 정상 · 새 기사가 있던 곳 ${list.filter((x) => x.fresh).length}곳${quiet.length ? ` · ${QUIET_DAYS}일 넘게 새 글이 없는 곳: ${quiet.map((x) => esc(x.name)).join(', ')}` : ''} <a href="about.html#sources">수집 상태</a></p>`;
}

export function dayPage(b, { prev, next, latest = true, earlier = () => [], head = '', days = [] } = {}) {
  const main = b.issues.filter((i) => i.category !== OTHER);
  const other = b.issues.filter((i) => i.category === OTHER);
  const section = (level) => {
    const list = main.filter((i) => i.level === level);
    return list.length ? `<section class="level" aria-label="${level}"><h2 class="${CLASS[level]}">${mark(level)} <span>${list.length}</span></h2>${list.map((i) => issueCard(i, { b, byId, earlier: earlier(i) })).join('\n')}</section>` : '';
  };
  const cats = CATEGORY_ORDER.filter((c) => c !== OTHER && main.some((i) => i.category === c));
  const kev = b.kevRecent ?? [];
  const byId = new Map(b.issues.map((i) => [i.id, i]));
  const late = b.runs?.length > 1 ? b.issues.filter((i) => i.added > b.runs[0]).length : 0;
  const body = `
<div class="dateline"><h1>${longDate(b.date)}</h1><p>${b.backfilledAt ? '' : `${kst(b.generatedAt, { timeStyle: 'short' })} 갱신 · `}기사 ${b.articleCount}건을 이슈 ${b.issues.length}건으로 정리 (${summaryLine(b)})</p>
<nav aria-label="날짜 이동">${prev ? `<a href="${prev}.html" rel="prev">← ${shortDate(prev)}</a>` : ''}${next ? `<a href="${next}.html" rel="next">${shortDate(next)} →</a>` : ''}${latest ? '' : '<a href="./">최신</a>'}${dayCalendar(days.map((d) => ({ date: d.date, n: d.issues.length })), b.date)}${days.length > 1 ? '<a href="trends.html#daily">일별 그래프</a>' : ''}</nav></div>
${health(b)}
<p class="notice" id="stale" hidden></p>
${head}
${b.failures.length ? `<p class="notice">수집하지 못한 곳이 있습니다: ${b.failures.map((f) => esc(f.name)).join(', ')}</p>` : ''}
${b.aiError ? `<p class="notice">AI 요약 실패: ${esc(b.aiError)}</p>` : ''}
${b.overview ? `<p class="overview">${esc(b.overview)} <small>(AI가 기사 소개문을 요약)</small></p>` : ''}
<div class="tools js" hidden>
<div class="levels" role="group" aria-label="중요도">${LEVELS.map((l) => `<button type="button" class="${CLASS[l]}" data-level="${l}" aria-pressed="true">${mark(l)} <b>${count(b, l)}</b></button>`).join('')}${other.length ? `<button type="button" class="lo" data-level="${OTHER}" aria-pressed="true">${OTHER} <b>${other.length}</b></button>` : ''}</div>
<button type="button" id="fold" aria-expanded="false">필터·복사</button>
<label>분류 <select id="cat"><option value="">전체</option>${cats.map((c) => `<option>${esc(c)}</option>`).join('')}</select></label>
<label>출처 <select id="region"><option value="">전체</option><option value="1">국내 보도</option><option value="0">해외만</option></select></label>
<label>할 일 <select id="who"><option value="">전체</option><option>담당자</option><option>이용자</option></select></label>
<label class="grow"><span class="vh">이 날의 이슈에서 찾기</span><input id="q" type="search" placeholder="제품, 회사, CVE로 거르기" autocomplete="off"></label>
${late ? `<button type="button" id="fresh" aria-pressed="false">${kst(b.runs[0], { hour: '2-digit', minute: '2-digit', hour12: false })} 이후 추가 <b>${late}</b></button>` : ''}
<button type="button" id="hide" aria-pressed="false">처리한 이슈 숨기기</button><button type="button" id="view" aria-pressed="false">간단히 보기</button>
<span class="pair"><label><span class="vh">복사 형식</span><select id="format"><option value="rich">Teams·메일용</option><option value="slack">Slack용</option><option value="md">마크다운</option><option value="brief">긴급만 짧게</option></select></label><button type="button" id="copy">복사</button></span><button type="button" id="translate" hidden>영문 번역</button>
<span id="status" role="status"></span></div>
<div class="cols"><div class="list">
${b.issues.length ? LEVELS.map(section).join('') : '<p>새로 올라온 이슈가 없습니다.</p>'}
<p id="none" hidden></p>
${other.length ? `<details class="other"><summary>${OTHER} ${other.length}건</summary>${other.map((i) => issueCard(i, { b })).join('\n')}</details>` : ''}
</div><aside>
<section class="js" id="plan" hidden><h2>조치 예정</h2><ul class="kev"></ul></section>
<section class="js" hidden><h2>내 관심 제품</h2><label for="watch">쓰고 있는 제품이나 회사를 쉼표로 적으면 관련 이슈를 표시합니다. 이 브라우저에만 저장됩니다.</label>
<input id="watch" type="text" placeholder="예: Fortinet, Exchange, 오라클" autocomplete="off" aria-describedby="known"><p id="known"></p><label class="check"><input type="checkbox" id="only"> 관심 이슈만 보기</label><p id="watchcount" role="status"></p></section>
${miniChart(days, b.date)}
${kev.length ? `<section><h2>새로 확인된 실제 악용</h2><p>최근 8일 동안 CISA 목록에 추가된 취약점입니다. 기한은 미국 연방기관 기준입니다.</p><ul class="kev">${kev.slice(0, 8).map((k) => `<li>${nvd(k.cve)} <b>${esc(k.product)}</b><span>${shortDate(k.added)} 추가 · 기한 ${shortDate(k.due)}(${dueText(k.due, b.date)})${k.ransomware ? ' · 랜섬웨어 악용' : ''}</span>${k.info ? `<span>${esc([k.info.versions, ...conditions(k.info)].filter(Boolean).join(' · '))}${k.info.advisory ? ` ${ext(k.info.advisory, '공식 권고')}` : ''}</span>` : ''}</li>`).join('')}</ul>${latest && kev.length > 8 ? `<p><a href="trends.html#kev">전체 ${kev.length}건 보기</a></p>` : ''}</section>` : ''}
${b.edits?.length ? `<section><h2>내용이 바뀐 기사</h2><p>브리핑에 실은 뒤 매체가 제목이나 소개문을 고친 기사입니다.</p><ul class="kev">${b.edits.slice(-8).reverse().map((e) => `<li>${ext(e.link, esc(e.title))}<span>${esc(e.source)}${e.date ? ` · ${shortDate(e.date)} 브리핑` : ''}</span>${e.was ? `<span>이전 제목: ${esc(e.was)}</span>` : `<span>이전 소개문: ${esc(clip(e.wasSummary, 120))}</span>`}</li>`).join('')}</ul></section>` : ''}
<section class="js" hidden><details id="keys"><summary>단축키</summary><label class="check"><input type="checkbox" id="keyson"> 단축키 사용</label><dl class="keys">${[['/', '이 화면에서 찾기'], ['1 2 3', '긴급·주의·참고만 보기'], ['0', '모두 보기'], ['k', '국내 보도만'], ['h', '처리한 이슈 숨기기'], ['v', '간단히 보기'], ['t m s d', '오늘·내 점검·검색·동향으로 이동']].map(([k, v]) => `<div><dt><kbd>${k}</kbd></dt><dd>${v}</dd></div>`).join('')}</dl></details></section>
</aside></div>`;
  return page({ title: `${shortDate(b.date)} 보안 브리핑`, current: latest ? './' : '', body, date: b.date, generatedAt: latest ? b.generatedAt : '' });
}

export function archivePage(days) {
  return page({ title: '검색 | 보안 브리핑', current: 'archive.html', connect: ' https://cveawg.mitre.org https://api.first.org', body: `<h1>검색</h1>
<p>지난 브리핑과 실제 악용된 취약점 목록(CISA)을 함께 찾습니다. CVE 번호를 끝까지 입력하면 CVE.org와 FIRST에 그 번호를 조회해 상세 정보를 보여줍니다.</p>
<div class="tools js" hidden><label class="grow"><span class="vh">검색어</span><input id="search" type="search" placeholder="제품, 회사, CVE 번호" autocomplete="off"></label></div>
<div id="cve"></div><p id="found" role="status"></p><ol id="results" class="results"></ol><div id="kevhits"></div>
<p><a href="products.html">제품별로 모아 보기</a> · <a href="actors.html">공격 조직별로 모아 보기</a></p>
<h2>날짜별</h2><table class="days"><thead><tr><th scope="col">날짜</th>${LEVELS.map((l) => `<th scope="col">${l}</th>`).join('')}<th scope="col">${OTHER}</th><th scope="col">가장 중요한 이슈</th></tr></thead><tbody>
${days.map((b) => `<tr><th scope="row"><a href="${b.date}.html">${shortDate(b.date)}</a></th>${LEVELS.map((l) => `<td>${count(b, l)}</td>`).join('')}<td>${others(b)}</td><td${b.issues[0] ? lang(b.issues[0].title) : ''}>${esc(b.issues[0]?.title ?? '')}</td></tr>`).join('')}</tbody></table>` });
}

export function trendsPage(days, earlier = () => []) {
  const latest = days[0];
  const week = days.filter((b) => dayTime(b.date) > dayTime(latest.date) - 7 * DAY);
  // 며칠에 걸쳐 보도된 같은 사건은 가장 중요했던 날의 것만 남긴다.
  const covered = new Set();
  const top = [];
  for (const { i, date } of week.flatMap((b) => b.issues.map((i) => ({ i, date: b.date }))).filter(({ i }) => i.level !== '참고').sort((a, b) => byPriority(a.i, b.i))) {
    const ids = [i.id, ...earlier(i).map((e) => e.id)];
    const known = ids.some((id) => covered.has(id));
    for (const id of ids) covered.add(id);
    if (!known) top.push({ ...i, date });
    if (top.length === 15) break;
  }
  const products = new Map();
  for (const b of days.filter((d) => dayTime(d.date) > dayTime(latest.date) - 30 * DAY)) for (const i of b.issues) for (const p of new Set(i.cves.map((c) => i.info?.[c]?.product).filter(Boolean))) {
    const e = products.get(p) ?? { n: 0, exploited: false, issue: i, date: b.date };
    products.set(p, { ...e, n: e.n + 1, exploited: e.exploited || i.exploited.length > 0 });
  }
  const rows = [...products].sort((a, b) => b[1].n - a[1].n || b[1].exploited - a[1].exploited).slice(0, 15);
  const range = week.length > 1 ? `${shortDate(week.at(-1).date)}~${shortDate(latest.date)}` : shortDate(latest.date);
  return page({ title: '동향 | 보안 브리핑', current: 'trends.html', body: `<h1>동향</h1>${dailyCharts(days)}
<h2>최근 7일 주요 이슈 <small>${range}</small></h2>${top.length ? `<div class="tools js" hidden><label><span class="vh">복사 형식</span><select id="format"><option value="rich">Teams·메일용</option><option value="slack">Slack용</option><option value="md">마크다운</option></select></label><button type="button" id="copyweek" data-title="주간 보안 이슈 ${range}">주간 보고 복사</button><span id="status" role="status"></span></div><ol class="ranked">${top.map((i) => `<li data-level="${i.level}" data-link="${esc(i.articles[0].link)}" data-todo="${esc(action(i, i.facts ?? facts(i))?.text ?? '')}"><span class="tag ${CLASS[i.level]}">${mark(i.level)}</span> <a href="${i.date}.html#i-${esc(i.id)}"${lang(i.title)}>${esc(i.title)}</a> <small>${shortDate(i.date)} · ${esc(i.category)}</small></li>`).join('')}</ol>` : '<p>긴급·주의 이슈가 없었습니다.</p>'}
${rows.length ? `<h2>취약점이 보도된 제품 <small>최근 30일</small></h2><p><a href="products.html">제품별로 이슈와 악용 취약점, 지원 종료일 보기</a></p><table><thead><tr><th scope="col">제품</th><th scope="col">이슈</th><th scope="col">실제 악용</th><th scope="col">최근 이슈</th></tr></thead><tbody>${rows.map(([p, e]) => `<tr><th scope="row">${esc(p)}</th><td>${e.n}</td><td>${e.exploited ? '확인됨' : '-'}</td><td><a href="${e.date}.html#i-${esc(e.issue.id)}"${lang(e.issue.title)}>${esc(clip(e.issue.title, 70))}</a></td></tr>`).join('')}</tbody></table>` : ''}
${latest.kevRecent?.length ? `<h2 id="kev">새로 확인된 실제 악용 <small>CISA, 최근 8일</small></h2><table class="kevs"><thead><tr><th scope="col">CVE</th><th scope="col">제품</th><th scope="col">추가</th><th scope="col">조치 기한</th><th scope="col">랜섬웨어</th><th scope="col">공격 조건</th></tr></thead><tbody>${latest.kevRecent.map((k) => `<tr><th scope="row">${nvd(k.cve)}</th><td>${esc(k.product)}</td><td>${shortDate(k.added)}</td><td>${shortDate(k.due)}</td><td>${k.ransomware ? '악용' : '-'}</td><td>${esc(conditions(k.info).join(' · ') || '-')}${k.info?.advisory ? ` ${ext(k.info.advisory, '공식 권고')}` : ''}</td></tr>`).join('')}</tbody></table>` : ''}` });
}

export function aboutPage(latest) {
  const feed = (f) => `<a href="${f}">RSS</a> <code>${esc(URL_BASE + f)}</code>`;
  const points = [['CISA 악용 확인 목록(KEV)에 있음', 6], ['랜섬웨어 조직이 악용한 취약점', 2], ['CVSS 9.0 이상 / 7.0 이상', '2 / 1'], ['30일 내 악용 예측(EPSS) 50% 이상', 1],
    ['여러 매체가 보도', '최대 3'], ['KISA·보안 기업 발표', '최대 2'], [`국내 유출 피해 확인(합계가 ${THRESHOLD.주의}점보다 낮을 때)`, CONFIRMED], ...SCALE.map(([, l, p]) => [l, p]), ...RULES.map(([l, , p]) => [`${l} 관련 표현`, p])];
  return page({ title: '안내·구독 | 보안 브리핑', current: 'about.html', body: `<h1>안내·구독</h1>
<h2>할 수 있는 일</h2><dl><dt><a href="my.html">내 점검</a></dt><dd>쓰는 제품의 악용 취약점과 지원 종료일을 확인하고, 조치할 일에 기한과 메모를 붙입니다.</dd><dt><a href="incidents.html">유출 사고</a></dt><dd>이용 중인 서비스가 유출 사고 기사에 나왔는지 찾습니다.</dd><dt><a href="calendar.html">일정</a></dt><dd>정기 패치, 지원 종료, 조치 기한을 달력에 구독합니다.</dd><dt><a href="respond.html">사고 대응</a></dt><dd>신고 기한을 계산하고 점검표와 유출 항목별 대처법을 봅니다.</dd><dt><a href="report.html">리포트</a></dt><dd>경영진 보고에 쓸 주간·월간 요약을 보고 PDF와 엑셀용 데이터로 받습니다.</dd><dt><a href="actors.html">공격 조직</a></dt><dd>랜섬웨어 조직처럼 이름이 알려진 공격자별로 보도를 모아 봅니다.</dd><dt><a href="glossary.html">용어 설명</a></dt><dd>CVE, 제로데이처럼 자주 나오는 보안 용어를 쉬운 말로 풀었습니다.</dd><dt><a href="products.html">제품별 보기</a></dt><dd>제품 하나의 최근 이슈, 악용 취약점, 지원 종료일을 모아 봅니다.</dd><dt><a href="archive.html">검색</a></dt><dd>지난 브리핑, 악용 취약점 목록, CVE 상세 정보를 찾습니다.</dd></dl>
<h2>구독</h2><p>RSS 주소를 RSS 리더나 업무용 메신저의 RSS 앱에 등록하면 새 소식을 받아볼 수 있습니다.</p>
<dl><dt>매일 브리핑</dt><dd>${feed('feed.xml')}</dd><dt>긴급 이슈만</dt><dd>${feed('urgent.xml')}</dd><dt>국내 긴급·주의</dt><dd>${feed('domestic.xml')}</dd><dt>금융·공공 관련</dt><dd>${feed('sector.xml')}</dd><dt>취약점 긴급·주의</dt><dd>${feed('vulns.xml')}</dd></dl>
<h3>제품별</h3><p>쓰고 있는 제품의 피드만 골라 등록하면 관련 이슈가 있을 때만 새 글이 올라옵니다.</p><p class="feeds">${VENDORS.map(([n, k]) => `<a href="feeds/${slug(n)}.xml">${esc(n)}${/[가-힣]/.test(k ?? '') ? ` (${esc(k)})` : ''}</a>`).join(' ')}</p>
<p>Slack이라면 RSS 앱을 추가한 채널에서 <code>/feed subscribe ${esc(URL_BASE)}urgent.xml</code>을 입력하세요.</p>
<h2>중요도를 정하는 방법</h2><p>아래 점수를 더해 ${THRESHOLD.긴급}점 이상이면 긴급, ${THRESHOLD.주의}점 이상이면 주의입니다. 제목이 아니라 소개문에만 나온 표현은 절반만 더합니다. 자동 판정이라 틀릴 수 있습니다.</p>
<table><thead><tr><th scope="col">근거</th><th scope="col">점수</th></tr></thead><tbody>${points.map(([l, p]) => `<tr><td>${esc(l)}</td><td>${p}</td></tr>`).join('')}</tbody></table>
<p>예: CISA 악용 확인(6) + CVSS 9.0 이상(2) = 8점이면 긴급입니다.</p>
<h2>표시 읽는 법</h2><dl><dt>피해 확인 / 의심·조사 중 / 해커 주장</dt><dd>기사 제목과 소개문의 표현으로 정합니다. 해커의 주장은 피해 규모 점수에 넣지 않습니다.</dd>
<dt>발표 기준 / 조사 중 / 해커 주장 / 보도 기준</dt><dd>피해 규모 숫자가 어디서 나왔는지입니다. 명, 건, 계정은 서로 다른 단위라 그대로 비교할 수 없습니다.</dd>
<dt>공식 자료 있음</dt><dd>KISA, CISA, 제조사 권고 중 하나가 연결된 이슈입니다. 기사 내용 전체를 확인했다는 뜻은 아닙니다.</dd>
<dt>담당자 / 이용자</dt><dd>할 일은 공격 조건과 유출 항목에 맞춰 고른 일반 안내입니다. 실제 조치는 공식 권고를 따르세요. 내 장비가 인터넷에 노출됐는지, 클라우드인지는 이 사이트가 알 수 없습니다.</dd></dl>
<h2 id="sources">수집하는 곳</h2><table><thead><tr><th scope="col">출처</th><th scope="col">종류</th><th scope="col">지역</th><th scope="col">최근 글</th><th scope="col">이번에 실린 기사</th><th scope="col">상태</th></tr></thead><tbody>${(latest.sources ?? []).map((s) => `<tr><th scope="row">${esc(s.name)}</th><td>${esc(s.kind ?? '')}</td><td>${esc(s.region)}</td><td>${s.latest ? kst(Math.min(s.latest, latest.generatedAt), { month: 'numeric', day: 'numeric' }) : '-'}</td><td>${s.fresh}</td><td>${s.error ? `실패: ${esc(s.error)}` : '정상'}</td></tr>`).join('')}</tbody></table>
<p>취약점 점수, 제품, 영향 버전은 CVE.org, 악용 예측은 FIRST EPSS에서 가져옵니다. EPSS는 앞으로 30일 안에 악용될 확률의 추정치입니다.</p>` });
}
