import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { collect } from './collect.js';
import { analyze, createMatcher, selectNew } from './analyze.js';
import { fetchCveInfo } from './enrich.js';
import { toMarkdown } from './render.js';

const DAY = 86400e3;
const at = (p) => fileURLToPath(new URL(`../${p}`, import.meta.url));
const now = Date.now();
const day = (t) => new Date(t + 9 * 3600e3).toISOString().slice(0, 10);
const today = day(now);

const arg = process.argv.find((a) => a.startsWith('--hours='));
const hours = arg ? Number(arg.split('=')[1]) : null;
if (arg && !(hours > 0)) { console.error('--hours에는 0보다 큰 숫자를 넣어 주세요. 예: --hours=48'); process.exit(2); }

const sources = JSON.parse(await readFile(at('sources.json'), 'utf8'));
let state = { runs: {}, seen: {} };
try { state = JSON.parse(await readFile(at('data/state.json'), 'utf8')); }
catch (e) { if (e.code !== 'ENOENT') throw e; }

// 기본은 최근 24시간. 며칠 쉬었다면 마지막 실행 이후부터(최대 7일) 모은다.
const previous = Object.entries(state.runs).filter(([d]) => d < today).map(([, t]) => t);
const since = hours ? now - hours * 3600e3
  : Math.max(now - 7 * DAY, Math.min(now - DAY, previous.length ? Math.max(...previous) : now - DAY));

const results = await collect(sources);
for (const r of results) console.log(`${r.error ? '실패' : '성공'}  ${r.source.name}: ${r.error ?? `${r.items.length}건`}`);
const failures = results.filter((r) => r.error).map((r) => ({ name: r.source.name, error: r.error }));
if (failures.length === sources.length) { console.error('모든 소스 수집에 실패해 브리핑을 만들지 않았습니다.'); process.exit(1); }

const all = results.flatMap((r) => r.items);
const kevList = all.filter((i) => i.kev);
const kev = new Map(kevList.map((i) => [i.cves[0], i]));
const items = selectNew(all, { since, now, seen: state.seen, today });
const ctx = { kev, same: createMatcher(all.filter((i) => !i.kev || i.time > now - 30 * DAY)) };
const { info, failed } = await fetchCveInfo(analyze(items, ctx).flatMap((i) => i.cves));
ctx.info = info;
if (info.size || failed) console.log(`CVE 정보: ${info.size}건 조회${failed ? `, ${failed}건 실패` : ''}`);
const briefing = { date: today, generatedAt: now, since, failures, articleCount: items.length, issues: analyze(items, ctx) };

await mkdir(at('briefings'), { recursive: true });
await mkdir(at('data'), { recursive: true });

// AI 요약은 유료라서 --ai를 붙일 때만 호출한다. 실패해도 기본 브리핑은 그대로 나온다.
if (briefing.issues.length && process.argv.includes('--ai')) {
  const { createClient, explain, summarize } = await import('./ai.js');
  try {
    const client = await createClient(at('data/api-key.txt'));
    if (client) {
      const r = await summarize(briefing.issues, ctx, { client, cacheFile: at('data/ai-cache.json') });
      Object.assign(briefing, { issues: r.issues, overview: r.overview, aiError: r.errors.join(', ') });
      const u = r.usage;
      console.log(u.calls ? `AI 요약: ${u.models.join(', ')}, 입력 ${u.input} / 출력 ${u.output} 토큰${u.cost === null ? '' : `, 약 $${u.cost.toFixed(3)}`}`
        : r.errors.length ? 'AI 요약: 실패' : 'AI 요약: 이전 결과 재사용 (추가 비용 없음)');
    } else console.log('AI 요약: 건너뜀 (API 키 없음)');
  } catch (e) { briefing.aiError = explain(e); }
  if (briefing.aiError) console.error(`AI 요약 오류: ${briefing.aiError}`);
}

// 웹사이트는 이 JSON만으로 만든다. 화면을 바꾸면 지난 브리핑에도 적용된다.
const kevOf = (c) => (kev.has(c) ? { due: kev.get(c).due, ransomware: kev.get(c).ransomware } : undefined);
briefing.issues = briefing.issues.map((i) => ({ ...i, summary: i.ai ? i.summary : i.summary.slice(0, 300),
  info: Object.fromEntries(i.cves.map((c) => [c, { ...info.get(c), kev: kevOf(c) }])),
  articles: i.articles.map(({ source, region, title, link, time, titleCves }) => ({ source, region, title, link, time, titleCves })) }));
briefing.sources = results.map((r) => ({ name: r.source.name, region: r.source.region, error: r.error, fresh: items.filter((i) => i.source === r.source.name).length }));
briefing.kevRecent = kevList.filter((i) => i.time > now - 8 * DAY).sort((a, b) => b.time - a.time)
  .map((i) => ({ cve: i.cves[0], product: i.product, added: i.added, due: i.due, ransomware: i.ransomware }));
await writeFile(at(`briefings/${today}.json`), JSON.stringify(briefing));
await writeFile(at(`briefings/${today}.md`), toMarkdown(briefing));

for (const i of items) state.seen[i.link] ??= today;
state.runs[today] = now;
const cutoff = day(now - 30 * DAY);
for (const key of ['seen', 'runs'])
  state[key] = Object.fromEntries(Object.entries(state[key]).filter(([k, v]) => (key === 'runs' ? k : v) >= cutoff));
await writeFile(at('data/state.json'), JSON.stringify(state));
console.log(`\n이슈 ${briefing.issues.length}건 / 기사 ${items.length}건 → briefings/${today}.md`);
