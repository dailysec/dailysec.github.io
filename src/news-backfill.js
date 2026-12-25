// AI(기본) 또는 금융·신용(--kind=fin) 수집을 시작하기 전 날짜의 기사를 매체의 지난 기사 목록과 지금 피드에서 채운다.
// 예: node src/news-backfill.js --kind=fin --from=2026-11-01 --to=2026-12-22
// 실제로 수집한 날의 파일은 건드리지 않고, 나중에 채운 날에는 빠진 기사만 보탠다. --only=매체,매체 로 일부만 읽을 수 있다.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { relevant } from './ai-news.js';
import { ARCHIVES_BY_KIND } from './archive.js';
import { collect, wanted } from './collect.js';
import { finRelevant } from './fin-groups.js';

const DAY = 86400e3, now = Date.now();
const at = (p) => fileURLToPath(new URL(`../${p}`, import.meta.url));
const iso = (t) => new Date(t + 9 * 3600e3).toISOString().slice(0, 10);
const opt = (n) => process.argv.find((a) => a.startsWith(`--${n}=`))?.split('=')[1];
const [from, to] = [opt('from'), opt('to')];
const valid = (d) => /^\d{4}-\d\d-\d\d$/.test(d ?? '') && !Number.isNaN(Date.parse(d));
if (!valid(from) || !valid(to) || from > to || to >= iso(now)) { console.error('--from과 --to에 어제까지의 날짜를 넣어 주세요. 예: --from=2026-12-01 --to=2026-12-22'); process.exit(2); }

const kind = opt('kind') ?? 'ai', K = { ai: { sources: 'sources-ai.json', dir: 'ai-briefings', keep: relevant }, fin: { sources: 'sources-fin.json', dir: 'fin-briefings', keep: finRelevant } }[kind], ARCHIVES = ARCHIVES_BY_KIND[kind];
if (!K) { console.error('--kind는 ai, fin 중 하나입니다.'); process.exit(2); }
const only = opt('only')?.split(',');
const sources = JSON.parse(await readFile(at(K.sources), 'utf8')).filter((s) => !only || only.includes(s.name));
const start = Date.parse(`${from}T00:00:00+09:00`), end = Date.parse(`${to}T00:00:00+09:00`);
const slim = ({ source, region, kind, title, link, time, summary }) => ({ source, region, kind, title, link, time, summary: (summary ?? '').slice(0, 400) });
const byDate = new Map(), report = [];
await Promise.all((await collect(sources)).map(async ({ source: s, items: live }) => {
  try {
    const { items: found, note } = ARCHIVES[s.name] ? await ARCHIVES[s.name](s, start, end) : { items: [] };
    const items = [...new Map([...live, ...found].map((i) => [i.link, i])).values()].filter((i) => i.time >= start && iso(i.time) <= to);
    const kept = items.filter((i) => wanted(s, i) && K.keep(i));
    for (const i of kept) { const d = iso(i.time); if (d >= from && d <= to) (byDate.get(d) ?? byDate.set(d, new Map()).get(d)).set(i.link, slim(i)); }
    report.push(`${s.name}: ${items.length}건 중 ${kept.length}건${note ? ` (${note})` : ''}`);
  } catch (e) { report.push(`${s.name}: 실패 ${e.message}`); }
}));
console.log(report.join('\n'));

await mkdir(at(K.dir), { recursive: true });
for (let t = start; t <= end; t += DAY) {
  const d = iso(t);
  let old = null;
  try { old = JSON.parse(await readFile(at(`${K.dir}/${d}.json`), 'utf8')); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  if (old && !old.backfilledAt) { console.log(`${d}: 실제 수집한 날이라 그대로 둡니다.`); continue; }
  const have = new Set((old?.articles ?? []).map((i) => i.link));
  const list = [...(old?.articles ?? []), ...[...(byDate.get(d)?.values() ?? [])].filter((i) => !have.has(i.link))].sort((a, b) => b.time - a.time);
  if (!list.length) continue;
  await writeFile(at(`${K.dir}/${d}.json`), JSON.stringify({ date: d, generatedAt: Date.parse(`${d}T23:59:00+09:00`), backfilledAt: now, articles: list, sources: [] }));
  console.log(`${d}: 기사 ${list.length}건${old ? ` (${list.length - old.articles.length}건 보탬)` : ''}`);
}
