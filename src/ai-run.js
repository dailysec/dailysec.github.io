// AI 기사(기본) 또는 금융·신용 기사(--kind=fin)를 모아 날짜별 JSON에 저장한다. 보안 브리핑(src/index.js)과 따로 실행해, 한쪽이 실패해도 다른 쪽은 나온다.
// 기사만 저장하고 묶기·분류는 사이트를 만들 때 한다. 규칙을 고치면 지난 날짜에도 적용된다.
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { relevant } from './ai-news.js';
import { finRelevant } from './fin-groups.js';
import { selectNew } from './analyze.js';
import { collect } from './collect.js';
import { addPooled, loadPool } from './pool.js';

const DAY = 86400e3, SEED_DAYS = 3, SEED_MIN = 20;
const at = (p) => fileURLToPath(new URL(`../${p}`, import.meta.url));
const day = (t) => new Date(t + 9 * 3600e3).toISOString().slice(0, 10);
const json = async (file, empty) => {
  try { return JSON.parse(await readFile(at(file), 'utf8')); } catch (e) { if (e.code !== 'ENOENT') throw e; return empty; }
};
const now = Date.now(), today = day(now);
const KINDS = { ai: { sources: 'sources-ai.json', dir: 'ai-briefings', state: 'data/ai-state.json', keep: relevant },
  fin: { sources: 'sources-fin.json', dir: 'fin-briefings', state: 'data/fin-state.json', keep: finRelevant } };
const kind = process.argv.find((a) => a.startsWith('--kind='))?.slice(7) ?? 'ai', K = KINDS[kind];
if (!K) { console.error(`--kind는 ${Object.keys(KINDS).join(', ')} 중 하나입니다.`); process.exit(2); }
const slim = ({ source, region, kind, title, link, time, summary }) => ({ source, region, kind, title, link, time: Math.min(time, now), summary: (summary ?? '').slice(0, 400) });

const sources = JSON.parse(await readFile(at(K.sources), 'utf8'));
const state = await json(K.state, { runs: {}, seen: {} });
const before = await json(`${K.dir}/${today}.json`, null);
await mkdir(at(K.dir), { recursive: true });
await mkdir(at('data'), { recursive: true });

const results = addPooled(await collect(sources), (await loadPool())[kind], state.seen);
for (const r of results) console.log(`${r.error ? '실패' : '성공'}  ${r.source.name}: ${r.error ?? `${r.items.length}건`}${r.pooled ? ` (미리 모아 둔 ${r.pooled}건 포함)` : ''}`);
if (results.every((r) => r.error)) { console.error('모든 출처 수집에 실패해 브리핑을 만들지 않았습니다.'); process.exit(1); }
const all = results.flatMap((r) => r.items).filter((i) => i.time && K.keep(i));
const save = (date, data) => writeFile(at(`${K.dir}/${date}.json`), JSON.stringify({ date, ...data }));

// 처음 실행할 때는 피드에 남아 있는 지난 며칠을 날짜별로 채운다.
const first = !Object.keys(state.runs).length && !(await readdir(at(K.dir))).some((f) => f.endsWith('.json'));
if (first) for (let n = SEED_DAYS; n >= 1; n--) {
  const date = day(now - n * DAY), list = selectNew(all.filter((i) => day(i.time) === date), { since: 0, now, seen: state.seen, today: date });
  if (list.length < SEED_MIN) continue;
  for (const i of list) state.seen[i.link] = date;
  await save(date, { generatedAt: Date.parse(`${date}T23:59:00+09:00`), backfilledAt: now, articles: list.map(slim), sources: [] });
  console.log(`지난 날짜 ${date}: 기사 ${list.length}건`);
}

// 새로 넣은 출처는 피드에 남은 지난 며칠 기사를 제 날짜 파일에 보탠다. 처음 한 번만 한다.
const known = new Set();
for (const f of (await readdir(at(K.dir))).filter((f) => /^\d{4}-\d\d-\d\d\.json$/.test(f)).sort().slice(-7)) for (const s of (await json(`${K.dir}/${f}`, {})).sources ?? []) known.add(s.name);
const added = known.size ? results.filter((r) => !known.has(r.source.name)).flatMap((r) => r.items).filter((i) => i.time && K.keep(i)) : [];
for (let n = SEED_DAYS; n >= 1 && added.length; n--) {
  const date = day(now - n * DAY), old = await json(`${K.dir}/${date}.json`, null);
  if (!old) continue;
  const have = new Set(old.articles.map((i) => i.link));
  const more = selectNew(added.filter((i) => day(i.time) === date && !have.has(i.link)), { since: 0, now, seen: state.seen, today: date });
  if (!more.length) continue;
  for (const i of more) state.seen[i.link] = date;
  await save(date, { ...old, articles: [...old.articles, ...more.map(slim)] });
  console.log(`새 출처의 지난 기사 ${date}: ${more.length}건`);
}

// 기본은 최근 24시간. 며칠 쉬었다면 마지막 실행 이후부터(최대 7일) 모은다. 같은 날 다시 실행하면 앞서 실은 기사를 이어서 싣는다.
const previous = Object.entries(state.runs).filter(([d]) => d < today).map(([, t]) => t);
const since = Math.max(now - 7 * DAY, Math.min(now - DAY, previous.length ? Math.max(...previous) : now - DAY, before?.since ?? Infinity));
const fresh = selectNew(all, { since, now, seen: state.seen, today }).map(slim), links = new Set(fresh.map((i) => i.link));
const articles = [...fresh, ...(before?.articles ?? []).filter((i) => !links.has(i.link))];
await save(today, { generatedAt: now, since, articles,
  sources: results.map((r) => ({ name: r.source.name, region: r.source.region, kind: r.source.kind, error: r.error, latest: r.latest, fresh: articles.filter((i) => i.source === r.source.name).length })) });

for (const i of articles) state.seen[i.link] ??= today;
state.runs[today] = now;
const cutoff = day(now - 30 * DAY);
state.seen = Object.fromEntries(Object.entries(state.seen).filter(([, d]) => d >= cutoff));
state.runs = Object.fromEntries(Object.entries(state.runs).filter(([d]) => d >= cutoff));
await writeFile(at(K.state), JSON.stringify(state));
console.log(`\n기사 ${articles.length}건 → ${K.dir}/${today}.json`);
