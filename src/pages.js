// 웹사이트의 각 화면. 자바스크립트가 꺼져 있어도 본문은 모두 보인다.
import { CATEGORY_ORDER, OTHER, RULES, THRESHOLD, byPriority } from './analyze.js';
import { LEVELS, clip, count, cveLine, esc, kst } from './render.js';

export const URL_BASE = process.env.SITE_URL ?? 'https://seokangsik.github.io/security-briefing/';
export const DAY = 86400e3;
const CLASS = { 긴급: 'hi', 주의: 'mid', 참고: 'lo' };
export const dayTime = (d) => Date.parse(`${d}T00:00:00+09:00`);
const longDate = (d) => kst(dayTime(d), { month: 'long', day: 'numeric', weekday: 'long' });
export const shortDate = (d) => `${Number(d.slice(5, 7))}월 ${Number(d.slice(8))}일`;
const lang = (s) => (/[가-힣]/.test(s) ? '' : ' lang="en"');
const ext = (url, text, attrs = '') => (/^https?:\/\//.test(url) ? `<a href="${esc(url)}" rel="noopener noreferrer"${attrs}>${text}</a>` : text);
const nvd = (c) => ext(`https://nvd.nist.gov/vuln/detail/${encodeURIComponent(c)}`, esc(c));

export function page({ title, current, body, generatedAt }) {
  const nav = [['./', '오늘'], ['archive.html', '검색'], ['trends.html', '동향'], ['about.html', '안내·구독']]
    .map(([href, label]) => `<a href="${href}"${current === href ? ' aria-current="page"' : ''}>${label}</a>`).join('');
  return `<!doctype html>
<html lang="ko"${generatedAt ? ` data-generated="${generatedAt}"` : ''}>
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'self'; script-src 'self'; img-src 'self'; connect-src 'self'; manifest-src 'self'; base-uri 'none'; form-action 'none'">
<meta name="referrer" content="no-referrer"><meta name="description" content="국내외 보안 이슈를 매일 모아 중요도순으로 정리합니다.">
<title>${esc(title)}</title><link rel="stylesheet" href="style.css"><link rel="icon" href="icon.svg" type="image/svg+xml"><link rel="manifest" href="manifest.webmanifest">
<link rel="alternate" type="application/rss+xml" title="보안 브리핑" href="feed.xml"><link rel="alternate" type="application/rss+xml" title="보안 브리핑 긴급" href="urgent.xml">
<script src="app.js" defer></script></head>
<body><a class="skip" href="#main">본문으로 건너뛰기</a>
<header class="bar"><div class="wrap"><a class="brand" href="./">보안 브리핑</a><nav aria-label="주 메뉴">${nav}</nav></div></header>
<main id="main" class="wrap">${body}</main>
<footer class="wrap">기사 저작권은 각 매체에 있습니다. 제목과 소개문 일부만 싣고 원문으로 연결합니다. 중요도는 규칙으로 계산한 참고값입니다.</footer>
</body></html>`;
}

function issueCard(i, earlier = []) {
  const text = [i.title, i.summary, ...i.articles.map((a) => a.title), ...i.cves, ...i.cves.map((c) => i.info?.[c]?.product ?? '')].join(' ').toLowerCase();
  const compact = i.level === '참고';
  const summary = i.ai ? i.summary : clip(i.summary);
  const cves = i.cves.slice(0, 5).map((c) => {
    const [, ...rest] = cveLine(c, i.info?.[c]);
    return `<li>${nvd(c)}${rest.length ? ` <span>${esc(rest.join(' · '))}</span>` : ''}</li>`;
  });
  if (i.cves.length > 5) cves.push(`<li>외 ${i.cves.length - 5}개</li>`);
  const links = i.articles.map((a) => ext(a.link, esc(a.source), ` title="${esc(a.title)}"`)).join(', ');
  const translate = lang(i.title) ? ext(`https://translate.google.com/?sl=en&tl=ko&op=translate&text=${encodeURIComponent(`${i.title}\n\n${summary}`)}`, '번역') : '';
  const before = earlier.map((e) => `<a href="${e.date}.html#i-${esc(e.id)}">${shortDate(e.date)}</a>`).join(', ');
  return `<article class="issue ${CLASS[i.level]}" id="i-${esc(i.id)}" data-level="${i.level}" data-cat="${esc(i.category)}" data-kr="${i.articles.some((a) => a.region === '국내') ? 1 : 0}" data-text="${esc(text)}">
<h3${lang(i.title)}>${ext(i.articles[0].link, esc(i.title))}</h3>
${!compact && summary ? `<p class="sum"${lang(summary)}>${esc(summary)}</p>` : ''}
${!compact && i.reasons.length ? `<p class="why"><b>근거</b> ${i.reasons.map(esc).join(' · ')}</p>` : ''}
${!compact && cves.length ? `<ul class="cves">${cves.join('')}</ul>` : ''}
<p class="meta">${[esc(i.category), links, translate, before && `이전 보도 ${before}`].filter(Boolean).map((x) => `<span>${x}</span>`).join('')}</p></article>`;
}

export function dayPage(b, { prev, next, latest = true, earlier = () => [] } = {}) {
  const main = b.issues.filter((i) => i.category !== OTHER);
  const other = b.issues.filter((i) => i.category === OTHER);
  const section = (level) => {
    const list = main.filter((i) => i.level === level);
    return list.length ? `<section class="level" aria-label="${level}"><h2 class="${CLASS[level]}">${level} <span>${list.length}</span></h2>${list.map((i) => issueCard(i, earlier(i))).join('\n')}</section>` : '';
  };
  const cats = CATEGORY_ORDER.filter((c) => c !== OTHER && main.some((i) => i.category === c));
  const kev = b.kevRecent ?? [];
  const body = `
<div class="dateline"><h1>${longDate(b.date)}</h1><p>${kst(b.generatedAt, { timeStyle: 'short' })} 갱신 · 기사 ${b.articleCount}건을 이슈 ${b.issues.length}건으로 정리</p>
<nav aria-label="날짜 이동">${prev ? `<a href="${prev}.html" rel="prev">← ${shortDate(prev)}</a>` : ''}${next ? `<a href="${next}.html" rel="next">${shortDate(next)} →</a>` : ''}${latest ? '' : '<a href="./">최신</a>'}</nav></div>
<p class="notice" id="stale" hidden></p>
${b.failures.length ? `<p class="notice">수집하지 못한 곳이 있습니다: ${b.failures.map((f) => esc(f.name)).join(', ')}</p>` : ''}
${b.aiError ? `<p class="notice">AI 요약 실패: ${esc(b.aiError)}</p>` : ''}
${b.overview ? `<p class="overview">${esc(b.overview)} <small>(AI가 기사 소개문을 요약)</small></p>` : ''}
<div class="tools js" hidden>
<div class="levels" role="group" aria-label="중요도">${LEVELS.map((l) => `<button type="button" class="${CLASS[l]}" data-level="${l}" aria-pressed="true">${l} <b>${main.filter((i) => i.level === l).length}</b></button>`).join('')}</div>
<label>분류 <select id="cat"><option value="">전체</option>${cats.map((c) => `<option>${esc(c)}</option>`).join('')}</select></label>
<label>출처 <select id="region"><option value="">전체</option><option value="1">국내 보도</option><option value="0">해외만</option></select></label>
<label class="grow"><span class="vh">이 날의 이슈에서 찾기</span><input id="q" type="search" placeholder="제품, 회사, CVE로 거르기" autocomplete="off"></label>
<button type="button" id="copy">주요 이슈 복사</button><button type="button" id="translate" hidden>영문 번역</button>
<span id="status" role="status"></span></div>
<div class="cols"><div class="list">
${b.issues.length ? LEVELS.map(section).join('') : '<p>새로 올라온 이슈가 없습니다.</p>'}
<p id="none" hidden>조건에 맞는 이슈가 없습니다.</p>
${other.length ? `<details class="other"><summary>${OTHER} ${other.length}건</summary>${other.map((i) => issueCard(i)).join('\n')}</details>` : ''}
</div><aside>
<section class="js" hidden><h2>내 관심 제품</h2><label for="watch">쓰고 있는 제품이나 회사를 쉼표로 적으면 관련 이슈를 표시합니다. 이 브라우저에만 저장됩니다.</label>
<input id="watch" type="text" placeholder="예: Fortinet, Exchange, 오라클" autocomplete="off"><label class="check"><input type="checkbox" id="only"> 관심 이슈만 보기</label><p id="watchcount" role="status"></p></section>
${kev.length ? `<section><h2>새로 확인된 실제 악용</h2><p>최근 8일 동안 CISA 목록에 추가된 취약점입니다. 기한은 미국 연방기관 기준입니다.</p><ul class="kev">${kev.slice(0, 8).map((k) => `<li>${nvd(k.cve)} <b>${esc(k.product)}</b><span>${shortDate(k.added)} 추가 · 기한 ${shortDate(k.due)}${k.ransomware ? ' · 랜섬웨어 악용' : ''}</span></li>`).join('')}</ul>${latest && kev.length > 8 ? `<p><a href="trends.html#kev">전체 ${kev.length}건 보기</a></p>` : ''}</section>` : ''}
</aside></div>`;
  return page({ title: `${shortDate(b.date)} 보안 브리핑`, current: latest ? './' : '', body, generatedAt: latest ? b.generatedAt : '' });
}

export function archivePage(days) {
  return page({ title: '검색 | 보안 브리핑', current: 'archive.html', body: `<h1>지난 브리핑 검색</h1>
<div class="tools js" hidden><label class="grow"><span class="vh">검색어</span><input id="search" type="search" placeholder="제품, 회사, CVE 번호" autocomplete="off"></label></div>
<p id="found" role="status"></p><ol id="results" class="results"></ol>
<h2>날짜별</h2><table class="days"><thead><tr><th scope="col">날짜</th>${LEVELS.map((l) => `<th scope="col">${l}</th>`).join('')}<th scope="col">가장 중요한 이슈</th></tr></thead><tbody>
${days.map((b) => `<tr><th scope="row"><a href="${b.date}.html">${shortDate(b.date)}</a></th>${LEVELS.map((l) => `<td>${count(b, l)}</td>`).join('')}<td${b.issues[0] ? lang(b.issues[0].title) : ''}>${esc(b.issues[0]?.title ?? '')}</td></tr>`).join('')}</tbody></table>` });
}

function chart(days) {
  const list = days.slice(0, 30).reverse();
  if (list.length < 2) return '<p>날짜별 그래프는 이틀치 이상 쌓이면 나타납니다.</p>';
  const [W, H, L, B] = [720, 220, 32, 24];
  const max = Math.max(4, ...list.map((b) => count(b, '긴급') + count(b, '주의')));
  const step = [1, 2, 5, 10, 20, 50, 100].find((s) => max / s <= 5) ?? 200;
  const top = Math.ceil(max / step) * step;
  const y = (v) => 8 + (H - B - 8) * (1 - v / top);
  const slot = (W - L) / list.length, w = Math.min(24, slot * 0.7);
  const ticks = Array.from({ length: top / step + 1 }, (_, i) => i * step);
  const grid = ticks.map((v) => `<line x1="${L}" x2="${W}" y1="${y(v)}" y2="${y(v)}" class="${v ? 'grid' : 'base'}"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${v}</text>`).join('');
  // 맨 위 조각만 위쪽 모서리를 둥글게 한다.
  const bar = (x, y1, y0, cls, round) => {
    const h = Math.max(1, y0 - y1), r = round ? Math.min(4, h, w / 2) : 0;
    return `<path class="${cls}" d="M${x} ${y1 + h}v${r - h}q0 ${-r} ${r} ${-r}h${w - 2 * r}q${r} 0 ${r} ${r}v${h - r}z"/>`;
  };
  const every = Math.ceil(list.length / 8);
  const bars = list.map((b, n) => {
    const [hi, mid] = [count(b, '긴급'), count(b, '주의')];
    const x = L + slot * n + (slot - w) / 2;
    return `<g><title>${shortDate(b.date)}: 긴급 ${hi}건, 주의 ${mid}건</title><rect x="${L + slot * n}" y="0" width="${slot}" height="${H - B}" class="hit"/>
${hi ? bar(x, y(hi), y(0), 'c-hi', !mid) : ''}${mid ? bar(x, y(hi + mid), y(hi) - (hi ? 2 : 0), 'c-mid', true) : ''}
${n % every === 0 ? `<text x="${x + w / 2}" y="${H - 6}" text-anchor="middle"${(n / every) % 2 ? ' class="minor"' : ''}>${Number(b.date.slice(5, 7))}/${Number(b.date.slice(8))}</text>` : ''}</g>`;
  }).join('');
  return `<figure><figcaption>날짜별 긴급·주의 이슈 수 <span class="key"><i class="k-hi"></i>긴급 <i class="k-mid"></i>주의</span></figcaption>
<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="최근 ${list.length}일의 날짜별 긴급, 주의 이슈 수. 같은 수치가 검색 화면의 날짜별 표에 있습니다.">${grid}${bars}</svg></figure>`;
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
  return page({ title: '동향 | 보안 브리핑', current: 'trends.html', body: `<h1>동향</h1>${chart(days)}
<h2>최근 7일 주요 이슈 <small>${range}</small></h2>${top.length ? `<ol class="ranked">${top.map((i) => `<li><span class="tag ${CLASS[i.level]}">${i.level}</span> <a href="${i.date}.html#i-${esc(i.id)}"${lang(i.title)}>${esc(i.title)}</a> <small>${shortDate(i.date)} · ${esc(i.category)}</small></li>`).join('')}</ol>` : '<p>긴급·주의 이슈가 없었습니다.</p>'}
${rows.length ? `<h2>취약점이 보도된 제품 <small>최근 30일</small></h2><table><thead><tr><th scope="col">제품</th><th scope="col">이슈</th><th scope="col">실제 악용</th><th scope="col">최근 이슈</th></tr></thead><tbody>${rows.map(([p, e]) => `<tr><th scope="row">${esc(p)}</th><td>${e.n}</td><td>${e.exploited ? '확인됨' : '-'}</td><td><a href="${e.date}.html#i-${esc(e.issue.id)}"${lang(e.issue.title)}>${esc(clip(e.issue.title, 70))}</a></td></tr>`).join('')}</tbody></table>` : ''}
${latest.kevRecent?.length ? `<h2 id="kev">새로 확인된 실제 악용 <small>CISA, 최근 8일</small></h2><table class="kevs"><thead><tr><th scope="col">CVE</th><th scope="col">제품</th><th scope="col">추가</th><th scope="col">조치 기한</th><th scope="col">랜섬웨어</th></tr></thead><tbody>${latest.kevRecent.map((k) => `<tr><th scope="row">${nvd(k.cve)}</th><td>${esc(k.product)}</td><td>${shortDate(k.added)}</td><td>${shortDate(k.due)}</td><td>${k.ransomware ? '악용' : '-'}</td></tr>`).join('')}</tbody></table>` : ''}` });
}

export function aboutPage(latest) {
  const feed = (f) => `<a href="${f}">RSS</a> <code>${esc(URL_BASE + f)}</code>`;
  const points = [['CISA 악용 확인 목록(KEV)에 있음', 6], ['랜섬웨어 조직이 악용한 취약점', 2], ['CVSS 9.0 이상 / 7.0 이상', '2 / 1'], ['30일 내 악용 예측(EPSS) 50% 이상', 1],
    ['여러 매체가 보도', '최대 3'], ['KISA·보안 기업 발표', '최대 2'], ...RULES.map(([l, , p]) => [`${l} 관련 표현`, p])];
  return page({ title: '안내·구독 | 보안 브리핑', current: 'about.html', body: `<h1>안내·구독</h1>
<h2>구독</h2><p>RSS 주소를 RSS 리더나 업무용 메신저의 RSS 앱에 등록하면 새 소식을 받아볼 수 있습니다.</p>
<dl><dt>매일 브리핑</dt><dd>${feed('feed.xml')}</dd><dt>긴급 이슈만</dt><dd>${feed('urgent.xml')}</dd></dl>
<p>Slack이라면 RSS 앱을 추가한 채널에서 <code>/feed subscribe ${esc(URL_BASE)}urgent.xml</code>을 입력하세요.</p>
<h2>중요도를 정하는 방법</h2><p>아래 점수를 더해 ${THRESHOLD.긴급}점 이상이면 긴급, ${THRESHOLD.주의}점 이상이면 주의입니다. 제목이 아니라 소개문에만 나온 표현은 절반만 더합니다. 자동 판정이라 틀릴 수 있습니다.</p>
<table><thead><tr><th scope="col">근거</th><th scope="col">점수</th></tr></thead><tbody>${points.map(([l, p]) => `<tr><td>${esc(l)}</td><td>${p}</td></tr>`).join('')}</tbody></table>
<h2>수집하는 곳</h2><table><thead><tr><th scope="col">출처</th><th scope="col">지역</th><th scope="col">이번에 실린 기사</th><th scope="col">상태</th></tr></thead><tbody>${(latest.sources ?? []).map((s) => `<tr><th scope="row">${esc(s.name)}</th><td>${esc(s.region)}</td><td>${s.fresh}</td><td>${s.error ? `실패: ${esc(s.error)}` : '정상'}</td></tr>`).join('')}</tbody></table>
<p>취약점 점수와 제품 정보는 CVE.org, 악용 예측은 FIRST EPSS에서 가져옵니다. EPSS는 앞으로 30일 안에 악용될 확률의 추정치입니다.</p>` });
}
