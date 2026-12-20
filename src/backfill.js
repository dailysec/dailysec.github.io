// 지난 날짜의 브리핑을 만든다. 예: node src/backfill.js --from=2026-12-01 --to=2026-12-19
// 실제로 운영한 날의 브리핑은 덮어쓰지 않는다.
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { analyze, createMatcher, relate } from './analyze.js';
import { ARCHIVES } from './archive.js';
import { collect } from './collect.js';
import { fetchCveInfo } from './enrich.js';
import { pack, toMarkdown } from './render.js';

const DAY = 86400e3;
const at = (p) => fileURLToPath(new URL(`../${p}`, import.meta.url));
const iso = (t) => new Date(t + 9 * 3600e3).toISOString().slice(0, 10);
const opt = (n) => process.argv.find((a) => a.startsWith(`--${n}=`))?.split('=')[1];
const [from, to] = [opt('from'), opt('to')];
const valid = (d) => /^\d{4}-\d\d-\d\d$/.test(d ?? '') && !Number.isNaN(Date.parse(d));
if (!valid(from) || !valid(to) || from > to || to >= iso(Date.now())) { console.error('--from과 --to에 어제까지의 날짜를 넣어 주세요. 예: --from=2026-12-01 --to=2026-12-19'); process.exit(2); }

// 평소 마지막 갱신 시각(17:37)을 하루의 경계로 삼는다.
const close = (d) => Date.parse(`${d}T17:37:00+09:00`);
const load = async (d) => { try { return JSON.parse(await readFile(at(`briefings/${d}.json`), 'utf8')); } catch (e) { if (e.code === 'ENOENT') return null; throw e; } };
await mkdir(at('briefings'), { recursive: true });
const made = (await Promise.all((await readdir(at('briefings'))).filter((f) => /^\d{4}-\d\d-\d\d\.json$/.test(f)).map((f) => load(f.slice(0, 10))))).filter((b) => b && !b.backfilledAt);

const sources = JSON.parse(await readFile(at('sources.json'), 'utf8'));
const start = close(from) - DAY;
const feeds = await collect(sources);
const all = [], coverage = new Map(), partial = new Map();
await Promise.all(feeds.map(async ({ source, items, error }) => {
  let found = [], note = '', since = items.length ? Math.min(...items.map((i) => i.time ?? Infinity)) : Infinity;
  if (ARCHIVES[source.name]) {
    try {
      const r = await ARCHIVES[source.name](source, start, close(to));
      found = r.items; note = r.note ?? ''; partial.set(source.name, r.partial ?? []);
      if (found.length) since = r.since ?? start;
    } catch (e) { note = `지난 목록 실패: ${e.message}`; }
  } else if (error) note = `실패: ${error}`;
  const keep = [...new Map([...found, ...items].map((i) => [i.link, i])).values()]
    .filter((i) => i.time && !(source.skip && new RegExp(source.skip, 'i').test(i.title)) && !(source.only && !new RegExp(source.only, 'i').test(i.title)));
  coverage.set(source.name, since);
  all.push(...keep);
  console.log(`${source.name}: ${keep.filter((i) => i.time >= start && iso(i.time) <= to).length}건${note ? ` (${note})` : ''}`);
}));

const kevAll = all.filter((i) => i.kev);
const corpus = all.filter((i) => i.time > start - DAY && (!i.kev || i.time > start - 30 * DAY));
const same = createMatcher(corpus);
const taken = new Set(made.flatMap((b) => b.issues.flatMap((i) => i.articles.map((a) => a.link))));

for (let t = Date.parse(from); t <= Date.parse(to); t += DAY) {
  const date = iso(t);
  if (made.some((b) => b.date === date)) { console.log(`${date}: 이미 운영한 날이라 건너뜀`); continue; }
  const next = made.find((b) => b.date === iso(t + DAY));
  const since = close(date) - DAY, until = next ? Math.min(Math.max(next.since, since), close(date)) : close(date);
  const items = all.filter((i) => !taken.has(i.link) && (i.dateOnly ? iso(i.time) === date : i.time >= since && i.time < until));
  for (const i of items) taken.add(i.link);
  // 그날까지 알려진 악용 정보와 그날의 예측값만 쓴다.
  const known = kevAll.filter((i) => i.added <= date), kev = new Map(known.map((i) => [i.cves[0], i]));
  const recentKev = known.filter((i) => i.time > until - 8 * DAY).sort((a, b) => b.time - a.time);
  const ctx = { kev, same };
  const { info, failed } = await fetchCveInfo([...analyze(items, ctx).flatMap((i) => i.cves), ...recentKev.map((i) => i.cves[0])], date);
  ctx.info = info;
  const issues = analyze(items, ctx);
  relate(issues, corpus.filter((i) => !i.kev));
  const b = { date, generatedAt: until, backfilledAt: Date.now(), since, failures: [], articleCount: items.length, edits: [], issues: pack(issues, { info, kev }),
    sources: sources.map((s) => ({ name: s.name, region: s.region, kind: s.kind, fresh: items.filter((i) => i.source === s.name).length, ...(coverage.get(s.name) > until ? { missing: true } : partial.get(s.name)?.includes(date) ? { partial: true } : {}) })),
    kevRecent: recentKev.map((i) => ({ cve: i.cves[0], product: i.product, added: i.added, due: i.due, ransomware: i.ransomware, info: { ...info.get(i.cves[0]), advisory: info.get(i.cves[0])?.advisory ?? i.advisory } })) };
  await writeFile(at(`briefings/${date}.json`), JSON.stringify(b));
  await writeFile(at(`briefings/${date}.md`), toMarkdown(b));
  const n = (l) => b.issues.filter((i) => i.level === l).length;
  console.log(`${date}: 기사 ${items.length}건, 이슈 ${issues.length}건 (긴급 ${n('긴급')}, 주의 ${n('주의')})${failed ? `, CVE 조회 실패 ${failed}건` : ''}`);
}
