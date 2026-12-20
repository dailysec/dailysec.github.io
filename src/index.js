import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { collect } from './collect.js';
import { analyze, selectNew } from './analyze.js';
import { toHtml, toMarkdown } from './render.js';

const DAY = 86400e3;
const at = (p) => fileURLToPath(new URL(`../${p}`, import.meta.url));
const now = Date.now();
const today = new Date(now + 9 * 3600e3).toISOString().slice(0, 10);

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
const kev = new Map(all.filter((i) => i.kev).map((i) => [i.cves[0], i]));
const items = selectNew(all, { since, now, seen: state.seen, today });
const briefing = { today, now, since, failures, articleCount: items.length, issues: analyze(items, kev) };

await mkdir(at('briefings'), { recursive: true });
await mkdir(at('data'), { recursive: true });

// AI 요약은 유료라서 --ai를 붙일 때만 호출한다. 실패해도 기본 브리핑은 그대로 나온다.
if (briefing.issues.length && process.argv.includes('--ai')) {
  const { createClient, explain, summarize } = await import('./ai.js');
  try {
    const client = await createClient(at('data/api-key.txt'));
    if (client) {
      const r = await summarize(briefing.issues, kev, { client, cacheFile: at('data/ai-cache.json') });
      Object.assign(briefing, { issues: r.issues, overview: r.overview, aiError: r.errors.join(', ') });
      const u = r.usage;
      console.log(u.calls ? `AI 요약: ${u.models.join(', ')}, 입력 ${u.input} / 출력 ${u.output} 토큰${u.cost === null ? '' : `, 약 $${u.cost.toFixed(3)}`}`
        : r.errors.length ? 'AI 요약: 실패' : 'AI 요약: 이전 결과 재사용 (추가 비용 없음)');
    } else console.log('AI 요약: 건너뜀 (API 키 없음)');
  } catch (e) { briefing.aiError = explain(e); }
  if (briefing.aiError) console.error(`AI 요약 오류: ${briefing.aiError}`);
}

await writeFile(at(`briefings/${today}.md`), toMarkdown(briefing));
await writeFile(at(`briefings/${today}.html`), toHtml(briefing));

for (const i of items) state.seen[i.link] ??= today;
state.runs[today] = now;
const cutoff = new Date(now - 30 * DAY).toISOString().slice(0, 10);
for (const key of ['seen', 'runs'])
  state[key] = Object.fromEntries(Object.entries(state[key]).filter(([k, v]) => (key === 'runs' ? k : v) >= cutoff));
await writeFile(at('data/state.json'), JSON.stringify(state));
console.log(`\n이슈 ${briefing.issues.length}건 / 기사 ${items.length}건 → briefings/${today}.html, briefings/${today}.md`);
