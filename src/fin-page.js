// 금융·신용 화면. 금융·경제 매체에서 직접 모은 기사(fin-briefings)와, 보안·AI 브리핑에 실린 관련 소식을 함께 보여 준다.
import { dayCalendar } from './day-calendar.js';
import { assess, cluster, createMatcher } from './ai-news.js';
import { excerpt } from './facts.js';
import { FIN_GROUPS, finGroup, finRelevant } from './fin-groups.js';
import { DAY, URL_BASE, dayTime, ext, page, shortDate } from './pages.js';
import { clip, esc, kst } from './render.js';

export { FIN_GROUPS };
const KEEP_DAYS = 30;
export const FIN_REST = '그 밖의 금융 소식';
// 기관 보도자료는 맞는 묶음이 없으면 금융 규제 묶음에 넣는다.
const REGULATION = FIN_GROUPS.find(([g]) => g.includes('규제'))[0];
const ORDER = [...FIN_GROUPS.map(([g]) => g), FIN_REST];
const lang = (s) => (/[가-힣]/.test(s) ? '' : ' lang="en"');
const weekday = (d) => new Date(dayTime(d)).toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul', month: 'long', day: 'numeric', weekday: 'long' });
const outlets = (i) => new Set(i.articles.map((a) => a.source)).size;

// 날마다 같은 소식을 묶고 묶음을 정한다. 여러 매체가 다룬 소식이 앞에 온다.
export function prepareFin(raw) {
  const days = [...raw].sort((a, b) => b.date.localeCompare(a.date)).map((d) => ({ ...d, articles: d.articles.filter(finRelevant) }));
  const same = createMatcher(days.flatMap((d) => d.articles));
  return days.map((d) => ({ ...d, issues: cluster(d.articles, same).map(assess).map((i) => ({ ...i, group: finGroup(i, true) ?? (i.articles.some((a) => a.kind === '공식') ? REGULATION : FIN_REST) }))
    .sort((a, b) => outlets(b) - outlets(a) || ORDER.indexOf(a.group) - ORDER.indexOf(b.group) || b.articles[0].time - a.articles[0].time) }));
}

// 최근 30일의 관련 소식 전체. 금융 수집, 보안 브리핑, AI 브리핑에서 모은다.
export function finItems(secDays, aiDays, finDays = [], keepDays = KEEP_DAYS) {
  const all = [...secDays, ...aiDays, ...finDays];
  if (!all.length) return [];
  const latest = Math.max(...all.map((d) => dayTime(d.date)));
  const recent = (d) => dayTime(d.date) > latest - keepDays * DAY;
  const out = [
    ...finDays.filter(recent).flatMap((d) => d.issues.filter((i) => i.group !== FIN_REST).map((i) => ({ i, group: i.group, date: d.date, from: '금융', href: `fin-${d.date}.html#f-${i.id}` }))),
    ...secDays.filter(recent).flatMap((b) => b.issues.map((i) => ({ i, date: b.date, from: '보안', href: `${b.date}.html#i-${i.id}` }))),
    ...aiDays.filter(recent).flatMap((d) => d.issues.map((i) => ({ i, date: d.date, from: 'AI', href: `ai-${d.date}.html#n-${i.id}` }))),
  ].map((r) => ({ ...r, group: r.group ?? finGroup(r.i) })).filter((r) => r.group);
  // 같은 기사가 여러 브리핑에 실렸으면 하나만 남긴다.
  const seen = new Set();
  return out.filter((r) => !r.i.articles.some((a) => seen.has(a.link)) && r.i.articles.every((a) => seen.add(a.link)))
    .sort((a, b) => b.date.localeCompare(a.date) || outlets(b.i) - outlets(a.i));
}

export const finFeed = (secDays, aiDays, raw = []) => finItems(secDays, aiDays, prepareFin(raw)).slice(0, 80).map(({ i, href, group }) => ({
  title: `[${group}] ${i.title}`, link: `${URL_BASE}${href}`, guid: `fin-${i.id}`, time: i.articles[0].time, html: `<p>${esc(clip(i.summary ?? '', 200))}</p>` }));

function card(i) {
  const text = excerpt(i.summary ?? '', 150), by = new Map();
  for (const a of i.articles) if (!by.has(a.source)) by.set(a.source, a);
  return `<article class="issue" id="f-${i.id}">
<h3${lang(i.title)}>${ext(i.articles[0].link, esc(i.title))}</h3>
${text ? `<p class="sum"${lang(text)}>${esc(text)}</p>` : ''}
<p class="meta">${[outlets(i) > 1 && `<b>${outlets(i)}곳 보도</b>`, [...by.values()].map((a) => ext(a.link, esc(a.source), ` title="${esc(a.title)}"`)).join(', ')].filter(Boolean).map((x) => `<span>${x}</span>`).join('')}</p>
${i.articles.length > 1 ? `<details class="src"><summary>묶은 기사 ${i.articles.length}건</summary><ul>${i.articles.map((a) => `<li>${ext(a.link, esc(a.title))} <small>${esc(a.source)} · ${kst(a.time, { month: 'numeric', day: 'numeric' })}</small></li>`).join('')}</ul></details>` : ''}</article>`;
}

const li = ({ i, date, from, href }) => `<li><a href="${href}"${lang(i.title)}>${esc(clip(i.title, 110))}</a><small>${shortDate(date)} · ${from} · ${[...new Set(i.articles.map((a) => a.source))].slice(0, 3).map(esc).join(', ')} · ${ext(i.articles[0].link, '원문')}</small></li>`;

function dayPage(d, n, days, items) {
  const latest = n === 0, [next, prev] = [days[n - 1]?.date, days[n + 1]?.date];
  const groups = ORDER.map((g) => [g, d.issues.filter((i) => i.group === g)]).filter(([, l]) => l.length);
  const bad = (d.sources ?? []).filter((s) => s.error);
  const watch = items.filter((x) => x.from !== '금융' && x.date === d.date);
  const nice = latest ? items.filter((x) => x.group === FIN_GROUPS[0][0]).slice(0, 8) : [];
  const body = `
<div class="dateline"><h1>${weekday(d.date)}</h1><p>${d.backfilledAt ? '' : `${kst(d.generatedAt, { timeStyle: 'short' })} 갱신 · `}기사 ${d.articles.length}건을 소식 ${d.issues.length}건으로 정리</p>
<nav aria-label="날짜 이동">${prev ? `<a href="fin-${prev}.html" rel="prev">← ${shortDate(prev)}</a>` : ''}${next ? `<a href="fin-${next}.html" rel="next">${shortDate(next)} →</a>` : ''}${latest ? '' : '<a href="fin.html">최신</a>'}${dayCalendar(days.map((x) => ({ date: x.date, n: x.issues.length })), d.date, 'fin-')}</nav></div>
${d.backfilledAt ? '<p class="health">수집을 시작하기 전 날짜라, 나중에 구할 수 있는 기사만 모았습니다.</p>' : ''}
${bad.length ? `<p class="health">이번에 읽지 못한 곳: ${bad.map((s) => esc(s.name)).join(', ')}</p>` : ''}
<div class="cols"><div class="list">
${groups.map(([g, l]) => `<section class="level topicsec" id="g${ORDER.indexOf(g)}"><h2>${g} <span>${l.length}</span></h2>${g === FIN_REST ? `<details class="rest"><summary>${l.length}건 보기</summary>${l.map(card).join('\n')}</details>` : l.map(card).join('\n')}</section>`).join('\n') || '<p>새로 올라온 금융·신용 소식이 없습니다.</p>'}
${watch.length ? `<section class="level"><h2>보안·AI 브리핑에 실린 관련 소식 <span>${watch.length}</span></h2><ul class="plist">${watch.map(li).join('')}</ul></section>` : ''}
</div><aside>
${groups.length ? `<nav aria-label="묶음"><h2>묶음</h2><ul class="jump">${groups.map(([g, l]) => `<li><a href="#g${ORDER.indexOf(g)}">${g}</a> <span>${l.length}건</span></li>`).join('')}</ul></nav>` : ''}
${nice.length ? `<section><h2>최근 나이스 그룹 소식</h2><ul class="kev">${nice.map((x) => `<li><a href="${x.href}">${esc(clip(x.i.title, 70))}</a><span>${shortDate(x.date)} · ${x.from}</span></li>`).join('')}</ul><p><a href="fin-recent.html#g0">전체 보기</a></p></section>` : ''}
</aside></div>`;
  return page({ service: 'fin', title: `${shortDate(d.date)} 금융·신용 브리핑`, current: latest ? 'fin.html' : '', date: d.date, body });
}

function recentPage(items, current = 'fin-recent.html') {
  const groups = FIN_GROUPS.map(([g]) => [g, items.filter((x) => x.group === g)]).filter(([, l]) => l.length);
  const days = [...new Set(items.map((x) => x.date))].slice(0, 14);
  const daily = `<h2>날짜별 건수</h2><table class="days"><thead><tr><th scope="col">날짜</th>${groups.map(([g]) => `<th scope="col">${g}</th>`).join('')}</tr></thead><tbody>${days.map((d) => `<tr><th scope="row">${shortDate(d)}</th>${groups.map(([g]) => `<td>${items.filter((x) => x.date === d && x.group === g).length}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  return page({ service: 'fin', title: '최근 30일 | 금융·신용 브리핑', current, body: `<h1>최근 30일 금융·신용 소식</h1>
<p>금융·경제 매체에서 모은 기사와 보안·AI 브리핑에 실린 소식 가운데 신용정보, 결제·전자금융, 금융 규제, 금융권 보안·AI와 관련된 것을 묶음별로 모았습니다. 제목에 나온 말로 고르므로 빠지거나 덜 관련된 소식이 섞일 수 있습니다.</p>
${groups.length ? `<p class="toc">${groups.map(([g, l], n) => `<a href="#g${n}">${g} ${l.length}</a>`).join('')}</p>
${groups.map(([g, l], n) => `<section id="g${n}"><h2>${g} <small>${l.length}건</small></h2><ul class="plist">${l.slice(0, 40).map(li).join('')}</ul>${l.length > 40 ? `<details><summary>${l.length - 40}건 더 보기</summary><ul class="plist">${l.slice(40).map(li).join('')}</ul></details>` : ''}</section>`).join('\n')}` : '<p>아직 해당하는 소식이 없습니다.</p>'}
${days.length ? daily : ''}
<p class="fine"><a href="fin-feed.xml">RSS</a> <code>${esc(URL_BASE)}fin-feed.xml</code></p>` });
}

function aboutPage(latest) {
  const list = latest?.sources ?? [];
  return page({ service: 'fin', title: '안내 | 금융·신용 브리핑', current: 'fin-about.html', body: `<h1>안내</h1>
<p>금융 전문지와 경제지에서 신용정보, 결제·전자금융, 금융 규제, 금융권 사고와 관련된 기사를 매일 아침 8시에 모읍니다. 종합 매체는 제목에 관련 낱말이 있는 기사만 씁니다. 증시 시황, 인사, 행사 기사는 뺍니다.</p>
<h2>묶음</h2><ul>${FIN_GROUPS.map(([g]) => `<li>${g}</li>`).join('')}<li>${FIN_REST}: 위 어디에도 맞지 않는 금융 기사</li></ul>
${list.length ? `<h2 id="sources">모으는 곳</h2><table><thead><tr><th scope="col">출처</th><th scope="col">이번에 실린 기사</th><th scope="col">상태</th></tr></thead><tbody>${list.map((s) => `<tr><th scope="row">${esc(s.name)}</th><td>${s.fresh}</td><td>${s.error ? `실패: ${esc(s.error)}` : '정상'}</td></tr>`).join('')}</tbody></table>` : ''}` });
}

export function finFiles(secDays, aiDays, raw = []) {
  const days = prepareFin(raw), items = finItems(secDays, aiDays, days), out = new Map();
  if (days.length) {
    days.forEach((d, n) => out.set(`fin-${d.date}.html`, dayPage(d, n, days, items)));
    out.set('fin.html', out.get(`fin-${days[0].date}.html`));
  } else out.set('fin.html', recentPage(items, 'fin.html'));
  out.set('fin-recent.html', recentPage(items));
  out.set('fin-about.html', aboutPage(days[0]));
  return out;
}
