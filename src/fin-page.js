// 금융·신용 업계 화면: 보안·AI 브리핑에 이미 실린 소식 가운데 신용정보, 결제, 금융 데이터와 관련된 것만 다시 모은다. 새로 수집하지 않는다.
import { DAY, URL_BASE, dayTime, ext, page, shortDate } from './pages.js';
import { clip, esc } from './render.js';
import { FIN_GROUPS, finGroup } from './fin-groups.js';

export { FIN_GROUPS };

const KEEP_DAYS = 30;

export function finItems(secDays, aiDays) {
  const latest = Math.max(...[...secDays, ...aiDays].map((d) => dayTime(d.date)));
  const recent = (d) => dayTime(d.date) > latest - KEEP_DAYS * DAY;
  const rows = [
    ...secDays.filter(recent).flatMap((b) => b.issues.map((i) => ({ i, date: b.date, from: '보안', href: `${b.date}.html#i-${i.id}` }))),
    ...aiDays.filter(recent).flatMap((d) => d.issues.map((i) => ({ i, date: d.date, from: 'AI', href: `ai-${d.date}.html#n-${i.id}` }))),
  ];
  const out = [];
  for (const r of rows) {
    const group = finGroup(r.i);
    if (group) out.push({ ...r, group });
  }
  return out.sort((a, b) => b.date.localeCompare(a.date) || (b.i.articles.length - a.i.articles.length));
}

// RSS에 넣을 항목. 사이트 주소로 연결한다.
export const finFeed = (secDays, aiDays) => finItems(secDays, aiDays).slice(0, 60).map(({ i, date, href, group }) => ({ title: `[${group}] ${i.title}`, link: `${URL_BASE}${href}`, guid: `fin-${i.id}`, time: i.articles[0].time, html: `<p>${esc(clip(i.summary ?? '', 200))}</p>` }));

const lang = (s) => (/[가-힣]/.test(s) ? '' : ' lang="en"');
export function finPage(secDays, aiDays) {
  const items = finItems(secDays, aiDays);
  const groups = FIN_GROUPS.map(([g]) => [g, items.filter((x) => x.group === g)]).filter(([, l]) => l.length);
  const li = ({ i, date, from, href }) => `<li><a href="${href}"${lang(i.title)}>${esc(clip(i.title, 110))}</a><small>${shortDate(date)} · ${from} 브리핑 · ${[...new Set(i.articles.map((a) => a.source))].slice(0, 3).map(esc).join(', ')} · ${ext(i.articles[0].link, '원문')}</small></li>`;
  const days = [...new Set(items.map((x) => x.date))].slice(0, 14);
  const daily = `<h2>날짜별 건수</h2><table class="days"><thead><tr><th scope="col">날짜</th>${groups.map(([g]) => `<th scope="col">${g}</th>`).join('')}</tr></thead><tbody>${days.map((d) => `<tr><th scope="row">${shortDate(d)}</th>${groups.map(([g]) => `<td>${items.filter((x) => x.date === d && x.group === g).length}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  return page({ service: 'fin', title: '금융·신용 업계 | 브리핑', current: 'fin.html', body: `<h1>금융·신용 업계 소식</h1>
<p>최근 ${KEEP_DAYS}일 동안 보안 브리핑과 AI 브리핑에 실린 소식 가운데 신용정보, 결제·전자금융, 금융 규제, 금융권 보안·AI와 관련된 것만 모았습니다. 제목에 나온 말로 고르므로 빠지거나 덜 관련된 소식이 섞일 수 있습니다.</p>
${groups.length ? `<p class="toc">${groups.map(([g, l], n) => `<a href="#g${n}">${g} ${l.length}</a>`).join('')}</p>
${groups.map(([g, l], n) => `<section id="g${n}"><h2>${g} <small>${l.length}건</small></h2><ul class="plist">${l.slice(0, 40).map(li).join('')}</ul>${l.length > 40 ? `<details><summary>${l.length - 40}건 더 보기</summary><ul class="plist">${l.slice(40).map(li).join('')}</ul></details>` : ''}</section>`).join('\n')}` : '<p>아직 해당하는 소식이 없습니다.</p>'}
${days.length ? daily : ''}
<p class="fine"><a href="fin-feed.xml">RSS</a> <code>${esc(URL_BASE)}fin-feed.xml</code></p>` });
}
