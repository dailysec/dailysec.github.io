// briefings/*.json으로 정적 웹사이트(_site)를 만든다.
import { cp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { OTHER, createMatcher, regroup, restore } from './analyze.js';
import { action, facts } from './facts.js';
import { actorsPage } from './actors.js';
import { glossaryPage } from './glossary.js';
import { gist } from './gist.js';
import { clip, count, esc } from './render.js';
import { schedule, toIcs } from './reference.js';
import { aiFiles, prepare } from './ai-pages.js';
import { finFeed, finFiles } from './fin-page.js';
import { headlines } from './ai-news.js';
import { productFiles } from './products.js';
import { caseFile, caseFiles, timeline } from './case-pages.js';
import { cases } from './report.js';
import { reportFiles } from './report-page.js';
import { calendarPage, headline, incidents, incidentsPage, myPage, respondPage, spread } from './tools.js';
import { VENDORS, slug, vendorRe } from './vendors.js';
import { DAY, URL_BASE, aboutPage, archivePage, dayPage, dayTime, page, shortDate, trendsPage } from './pages.js';

const SECTOR = /은행|금융|금감원|카드사|보험|증권|농협|저축|거래소|공사|공단|정부|행안부|시청|도청|교육청|법무부|국무부|국세청|지자체|\bbanks?\b|financial|\bgovernment\b|ministry|federal|\bagency\b/i;

const rss = (title, file, items, about = '국내외 보안 이슈 브리핑') => `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom"><channel><title>${esc(title)}</title><link>${esc(URL_BASE)}</link><description>${esc(about)}</description><language>ko</language>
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

export async function buildSite(from, to, ref = {}, ai = [], fin = []) {
  const names = (await readdir(from)).filter((f) => /^\d{4}-\d\d-\d\d\.json$/.test(f)).sort().reverse();
  if (!names.length) throw new Error('게시할 브리핑이 없습니다.');
  const days = await Promise.all(names.map(async (f) => JSON.parse(await readFile(join(from, f), 'utf8'))));
  // 읽는 규칙을 고치면 지난 브리핑에도 적용되게 다시 읽는다.
  const same = createMatcher(days.flatMap((b) => b.issues.flatMap(restore)));
  for (const b of days) {
    b.issues = regroup(b.issues, same);
    for (const i of b.issues) i.facts = facts(i);
  }
  const earlier = linkEarlier(days);
  const events = schedule({ today: days[0].date, eol: ref.eol, kev: ref.kev });
  const out = new Map();
  // 브리핑과 리포트의 사고에서 보도 경과 화면으로 갈 수 있게 주소를 붙여 둔다.
  const all = cases(days, earlier);
  for (const e of all.filter(caseFile)) { const t = timeline(e); for (const x of t) x.i.course = { file: caseFile(e), n: t.length }; }
  days.forEach((b, n) => out.set(`${b.date}.html`, dayPage(b, { prev: days[n + 1]?.date, next: days[n - 1]?.date, earlier, days, latest: n === 0, head: n === 0 ? headline(b, events) : '' })));
  out.set('index.html', out.get(`${days[0].date}.html`));
  out.set('archive.html', archivePage(days));
  out.set('trends.html', trendsPage(days, earlier));
  for (const [name, body] of reportFiles(days, earlier, ref, events)) out.set(name, body);
  for (const [name, body] of productFiles(days, ref)) out.set(name, body);
  out.set('about.html', aboutPage(days[0]));
  out.set('actors.html', actorsPage(days));
  out.set('glossary.html', glossaryPage(days));
  out.set('my.html', myPage(ref));
  for (const [name, body] of caseFiles(all)) out.set(name, body);
  out.set('incidents.html', incidentsPage(all, spread(incidents(days, earlier), days)));
  out.set('calendar.html', calendarPage(events, days[0].date));
  out.set('calendar.ics', toIcs(events, days[0].generatedAt));
  out.set('respond.html', respondPage());
  for (const [name, body] of aiFiles(ai, rss)) out.set(name, body);
  const aiDays = prepare(ai);
  for (const [name, body] of finFiles(days, aiDays, fin)) out.set(name, body);
  // 두 서비스의 첫 화면 옆 칸에 다른 서비스의 오늘 주요 소식을 짧게 보여 준다.
  const box = (title, href, more, list) => list.length ? `<section><h2>${title}</h2><ul class="kev">${list.map(([h, t]) => `<li><a href="${h}"${/[가-힣]/.test(t) ? '' : ' lang="en"'}>${esc(clip(t, 80))}</a></li>`).join('')}</ul><p><a href="${href}">${more}</a></p></section>` : '';
  const addBox = (file, html) => { if (html && out.get(file)?.includes('</aside></div>')) out.set(file, out.get(file).replace('<aside>', () => `<aside>\n${html}`)); };
  if (aiDays[0]) {
    const html = box('오늘의 AI 주요 소식', 'ai.html', 'AI 브리핑 보기', headlines(aiDays[0].issues, 3).map((i) => [`ai-${aiDays[0].date}.html#n-${i.id}`, i.title]));
    for (const f of ['index.html', `${days[0].date}.html`]) addBox(f, html);
    const sec = days[0].issues.filter((i) => i.level === '긴급' && i.category !== OTHER).slice(0, 3);
    const html2 = box('오늘의 보안 긴급 이슈', './', '보안 브리핑 보기', sec.map((i) => [`${days[0].date}.html#i-${i.id}`, i.title]));
    for (const f of ['ai.html', `ai-${aiDays[0].date}.html`]) addBox(f, html2);
  }
  out.set('fin-feed.xml', rss('금융·신용 업계 소식', 'fin-feed.xml', finFeed(days, aiDays, fin), '보안·AI 브리핑 가운데 신용정보·결제·금융 소식'));
  out.set('kev.json', JSON.stringify(ref.kev ?? []));
  out.set('eol.json', JSON.stringify(ref.eol ?? []));
  // 없는 주소는 경로 깊이를 알 수 없어 기준 주소를 박아 둔다.
  out.set('404.html', page({ title: '없는 페이지 | 보안 브리핑', body: '<h1>없는 페이지입니다</h1><p>브리핑은 180일 동안 보관됩니다. <a href="./">최신 브리핑 보기</a></p>' })
    .replace("base-uri 'none'", `base-uri ${new URL(URL_BASE).origin}`).replace('<title>', `<base href="${esc(URL_BASE)}"><title>`));
  out.set('search.json', JSON.stringify(days.flatMap((b) => b.issues.map((i) => ({ d: b.date, i: i.id, l: i.level, c: i.category, t: i.title, s: clip(i.summary, 120), v: i.cves,
    p: [...new Set(i.cves.map((c) => i.info?.[c]?.product).filter(Boolean))], o: i.sources, g: gist(i) || undefined, k: i.course?.file })))));
  // 나중에 채운 지난 날짜는 구독자에게 새 글로 보내지 않는다.
  const live = days.filter((b) => !b.backfilledAt);
  const list = (issues) => `<ul>${issues.map((i) => `<li>[${i.level}] <a href="${esc(i.articles[0].link)}">${esc(i.title)}</a></li>`).join('')}</ul>`;
  out.set('feed.xml', rss('보안 브리핑', 'feed.xml', live.slice(0, 30).map((b) => ({ title: `${shortDate(b.date)}: 긴급 ${count(b, '긴급')}건, 주의 ${count(b, '주의')}건`,
    link: `${URL_BASE}${b.date}.html`, guid: `briefing-${b.date}`, time: b.generatedAt, html: list(b.issues.filter((i) => i.level !== '참고').slice(0, 15)) }))));
  out.set('urgent.xml', rss('보안 브리핑: 긴급', 'urgent.xml', live.slice(0, 14).flatMap((b) => b.issues.filter((i) => i.level === '긴급').map((i) => ({ title: i.title,
    link: `${URL_BASE}${b.date}.html#i-${i.id}`, guid: `issue-${i.id}`, time: Math.min(b.generatedAt, i.articles[0].time),
    html: `<p>${esc(clip(i.summary))}</p><p>${esc(action(i, i.facts ?? facts(i))?.text ?? '')}</p><p>근거: ${esc(i.reasons.join(', '))}</p>` })))));
  // 골라 받는 피드. 정적 사이트라 사용자별 주소 대신 주제별·제품별로 미리 만든다.
  const recent = live.slice(0, 30).flatMap((b) => b.issues.filter((i) => i.category !== OTHER).map((i) => ({ b, i })));
  const topic = (title, file, keep) => out.set(file, rss(title, file, recent.filter(({ i }) => keep(i)).slice(0, 50).map(({ b, i }) => {
    const todo = action(i, i.facts ?? facts(i));
    return { title: `[${i.level}] ${i.title}`, link: `${URL_BASE}${b.date}.html#i-${i.id}`, guid: `issue-${i.id}`, time: Math.min(b.generatedAt, i.articles[0].time),
      html: `<p>${esc(clip(i.summary))}</p>${todo ? `<p>${esc(todo.text)}</p>` : ''}` };
  })));
  const major = (i) => i.level !== '참고', titles = (i) => i.articles.map((a) => a.title).join(' ');
  topic('보안 브리핑: 국내 긴급·주의', 'domestic.xml', (i) => major(i) && i.articles.some((a) => a.region === '국내'));
  topic('보안 브리핑: 금융·공공', 'sector.xml', (i) => SECTOR.test(titles(i)));
  topic('보안 브리핑: 취약점 긴급·주의', 'vulns.xml', (i) => major(i) && i.category === '취약점·패치');
  for (const names of VENDORS) {
    const re = vendorRe(names);
    topic(`보안 브리핑: ${names[0]}`, `feeds/${slug(names[0])}.xml`, (i) => re.test([titles(i), ...i.cves.map((c) => i.info?.[c]?.product ?? '')].join(' ')));
  }
  out.set('vendors.js', `'use strict';\nconst VENDORS = ${JSON.stringify(VENDORS)};\n`);
  out.set('.nojekyll', '');

  await rm(to, { recursive: true, force: true });
  for (const dir of ['feeds', 'report-data']) await mkdir(join(to, dir), { recursive: true });
  await cp(fileURLToPath(new URL('../web', import.meta.url)), to, { recursive: true });
  // 검색 화면이 CVE 기록을 같은 규칙으로 읽도록 서버 코드를 그대로 쓴다.
  await mkdir(join(to, 'lib'));
  for (const f of ['enrich.js', 'facts.js']) await cp(fileURLToPath(new URL(f, import.meta.url)), join(to, 'lib', f));
  await Promise.all([...out].map(([name, body]) => writeFile(join(to, name), body)));
  return days.map((b) => b.date);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const at = (p) => fileURLToPath(new URL(`../${p}`, import.meta.url));
  let ref = {};
  try { ref = JSON.parse(await readFile(at('data/reference.json'), 'utf8')); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  // 기사 파일 하나가 깨져 있어도 나머지 사이트는 나오게 한다.
  const load = async (dir) => {
    const list = [];
    for (const f of await readdir(at(dir)).catch(() => [])) if (/^\d{4}-\d\d-\d\d\.json$/.test(f)) {
      try { list.push(JSON.parse(await readFile(at(`${dir}/${f}`), 'utf8'))); } catch (e) { console.error(`${dir}/${f}을 읽지 못해 뺐습니다: ${e.message}`); }
    }
    return list;
  };
  const [ai, fin] = [await load('ai-briefings'), await load('fin-briefings')];
  const days = await buildSite(at('briefings'), at('_site'), ref, ai, fin);
  console.log(`웹사이트 생성: ${days.length}일치, 최신 ${days[0]}, AI 브리핑 ${ai.length}일치, 금융·신용 ${fin.length}일치`);
}
