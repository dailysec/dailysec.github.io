// briefings/*.json으로 정적 웹사이트(_site)를 만든다.
import { cp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createMatcher } from './analyze.js';
import { clip, count, esc } from './render.js';
import { DAY, URL_BASE, aboutPage, archivePage, dayPage, dayTime, page, shortDate, trendsPage } from './pages.js';

const rss = (title, file, items) => `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom"><channel><title>${esc(title)}</title><link>${esc(URL_BASE)}</link><description>국내외 보안 이슈 브리핑</description><language>ko</language>
<atom:link href="${esc(URL_BASE + file)}" rel="self" type="application/rss+xml"/>
${items.map((i) => `<item><title>${esc(i.title)}</title><link>${esc(i.link)}</link><guid isPermaLink="false">${esc(i.guid)}</guid><pubDate>${new Date(i.time).toUTCString()}</pubDate><description>${esc(i.html)}</description></item>`).join('\n')}
</channel></rss>`;

// 지난 14일 안의 같은 사건을 찾는다.
function linkEarlier(days) {
  const flat = days.flatMap((b) => b.issues.map((i) => ({ issue: i, at: dayTime(b.date), date: b.date, title: i.title, summary: i.summary, cves: i.cves,
    titleCves: [...new Set(i.articles.flatMap((a) => a.titleCves ?? []))], time: i.articles[0].time })));
  const same = createMatcher(flat);
  const by = new Map(flat.map((f) => [f.issue, f]));
  return (issue) => {
    if (issue.level === '참고') return [];
    const me = by.get(issue);
    return flat.filter((f) => f.at < me.at && f.at >= me.at - 14 * DAY && same(f, me)).slice(0, 3).map((f) => ({ date: f.date, id: f.issue.id }));
  };
}

export async function buildSite(from, to) {
  const names = (await readdir(from)).filter((f) => /^\d{4}-\d\d-\d\d\.json$/.test(f)).sort().reverse();
  if (!names.length) throw new Error('게시할 브리핑이 없습니다.');
  const days = await Promise.all(names.map(async (f) => JSON.parse(await readFile(join(from, f), 'utf8'))));
  const earlier = linkEarlier(days);
  const out = new Map();
  days.forEach((b, n) => out.set(`${b.date}.html`, dayPage(b, { prev: days[n + 1]?.date, next: days[n - 1]?.date, earlier, latest: n === 0 })));
  out.set('index.html', out.get(`${days[0].date}.html`));
  out.set('archive.html', archivePage(days));
  out.set('trends.html', trendsPage(days, earlier));
  out.set('about.html', aboutPage(days[0]));
  // 없는 주소는 경로 깊이를 알 수 없어 기준 주소를 박아 둔다.
  out.set('404.html', page({ title: '없는 페이지 | 보안 브리핑', body: '<h1>없는 페이지입니다</h1><p>브리핑은 90일 동안 보관됩니다. <a href="./">최신 브리핑 보기</a></p>' })
    .replace("base-uri 'none'", `base-uri ${new URL(URL_BASE).origin}`).replace('<title>', `<base href="${esc(URL_BASE)}"><title>`));
  out.set('search.json', JSON.stringify(days.flatMap((b) => b.issues.map((i) => ({ d: b.date, i: i.id, l: i.level, c: i.category, t: i.title, s: clip(i.summary, 120), v: i.cves,
    p: [...new Set(i.cves.map((c) => i.info?.[c]?.product).filter(Boolean))], o: i.sources })))));
  const list = (issues) => `<ul>${issues.map((i) => `<li>[${i.level}] <a href="${esc(i.articles[0].link)}">${esc(i.title)}</a></li>`).join('')}</ul>`;
  out.set('feed.xml', rss('보안 브리핑', 'feed.xml', days.slice(0, 30).map((b) => ({ title: `${shortDate(b.date)}: 긴급 ${count(b, '긴급')}건, 주의 ${count(b, '주의')}건`,
    link: `${URL_BASE}${b.date}.html`, guid: `briefing-${b.date}`, time: b.generatedAt, html: list(b.issues.filter((i) => i.level !== '참고').slice(0, 15)) }))));
  out.set('urgent.xml', rss('보안 브리핑: 긴급', 'urgent.xml', days.slice(0, 14).flatMap((b) => b.issues.filter((i) => i.level === '긴급').map((i) => ({ title: i.title,
    link: `${URL_BASE}${b.date}.html#i-${i.id}`, guid: `issue-${i.id}`, time: Math.min(b.generatedAt, i.articles[0].time),
    html: `<p>${esc(clip(i.summary))}</p><p>근거: ${esc(i.reasons.join(', '))}</p>` })))));
  out.set('.nojekyll', '');

  await rm(to, { recursive: true, force: true });
  await mkdir(to, { recursive: true });
  await cp(fileURLToPath(new URL('../web', import.meta.url)), to, { recursive: true });
  await Promise.all([...out].map(([name, body]) => writeFile(join(to, name), body)));
  return days.map((b) => b.date);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const at = (p) => fileURLToPath(new URL(`../${p}`, import.meta.url));
  const days = await buildSite(at('briefings'), at('_site'));
  console.log(`웹사이트 생성: ${days.length}일치, 최신 ${days[0]}`);
}
