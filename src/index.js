import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { collect } from './collect.js';
import { LEVEL_ORDER, analyze, createMatcher, relate, selectNew } from './analyze.js';
import { fetchCveInfo } from './enrich.js';
import { excerpt } from './facts.js';
import { fetchEol, slimKev } from './reference.js';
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

// 같은 날 앞서 만든 브리핑. 무엇이 새로 들어왔는지 비교하는 데 쓴다.
let before = null;
try { before = JSON.parse(await readFile(at(`briefings/${today}.json`), 'utf8')); }
catch (e) { if (e.code !== 'ENOENT') throw e; }
const seenAt = new Map((before?.issues ?? []).flatMap((i) => i.articles.map((a) => [a.link, a.at ?? before.generatedAt])));

// 기본은 최근 24시간. 며칠 쉬었다면 마지막 실행 이후부터(최대 7일) 모은다.
const previous = Object.entries(state.runs).filter(([d]) => d < today).map(([, t]) => t);
const since = hours ? now - hours * 3600e3
  : Math.max(now - 7 * DAY, Math.min(now - DAY, previous.length ? Math.max(...previous) : now - DAY, before?.since ?? Infinity));

const results = await collect(sources);
for (const r of results) console.log(`${r.error ? '실패' : '성공'}  ${r.source.name}: ${r.error ?? `${r.items.length}건`}`);
const failures = results.filter((r) => r.error).map((r) => ({ name: r.source.name, error: r.error }));
if (failures.length === sources.length) { console.error('모든 소스 수집에 실패해 브리핑을 만들지 않았습니다.'); process.exit(1); }

const all = results.flatMap((r) => r.items);
const kevList = all.filter((i) => i.kev);
const kev = new Map(kevList.map((i) => [i.cves[0], i]));
const fresh = selectNew(all, { since, now, seen: state.seen, today });
// 피드는 최근 글 몇 개만 담고 있어, 오늘 앞서 실은 기사가 다음 갱신 때 사라지지 않게 이어서 싣는다.
const links = new Set(fresh.map((i) => i.link));
const items = [...fresh, ...(state.today?.date === today ? state.today.items : []).filter((i) => !links.has(i.link))];
for (const i of items) i.at = seenAt.get(i.link) ?? now;

// 이미 실은 기사의 제목이나 첫 문장이 바뀌었는지 본다.
const brief = (i) => ({ t: i.title, s: excerpt(i.summary, 160) });
const edits = before?.edits ?? [];
state.text ??= {};
for (const i of all) {
  const old = state.text[i.link], cur = !i.kev && brief(i);
  if (!old || !cur || (old.t === cur.t && old.s === cur.s)) continue;
  edits.push({ at: now, date: state.seen[i.link], source: i.source, link: i.link, title: i.title, was: old.t === cur.t ? '' : old.t, wasSummary: old.s === cur.s ? '' : old.s });
  state.text[i.link] = cur;
}
const recentKev = kevList.filter((i) => i.time > now - 8 * DAY).sort((a, b) => b.time - a.time);
const ctx = { kev, same: createMatcher(all.filter((i) => !i.kev || i.time > now - 30 * DAY)) };
const { info, failed } = await fetchCveInfo([...analyze(items, ctx).flatMap((i) => i.cves), ...recentKev.map((i) => i.cves[0])]);
ctx.info = info;
if (info.size || failed) console.log(`CVE 정보: ${info.size}건 조회${failed ? `, ${failed}건 실패` : ''}`);
const briefing = { date: today, generatedAt: now, runs: [...(before?.runs ?? (before ? [before.generatedAt] : [])), now], since, failures, articleCount: items.length, edits,
  issues: analyze(items, ctx) };

// 기사가 더 붙어도 이슈 번호(링크, 사용자가 표시한 상태)가 바뀌지 않게 하고 앞선 갱신과 달라진 점을 적는다.
const earlierIssue = new Map((before?.issues ?? []).flatMap((i) => i.articles.map((a) => [a.link, i])));
const used = new Set();
for (const i of briefing.issues) {
  const old = i.articles.map((a) => earlierIssue.get(a.link)).find((o) => o && !used.has(o.id));
  if (old) { i.id = old.id; used.add(old.id); }
  i.added = Math.min(...i.articles.map((a) => a.at));
  i.raised = old && LEVEL_ORDER.indexOf(i.level) < LEVEL_ORDER.indexOf(old.level) ? { from: old.level, at: now } : old?.raised;
}
relate(briefing.issues, all.filter((i) => !i.kev));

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
  info: Object.fromEntries(i.cves.map((c) => [c, { ...info.get(c), advisory: info.get(c)?.advisory ?? kev.get(c)?.advisory, kev: kevOf(c) }])),
  articles: i.articles.map(({ source, region, kind, title, link, time, at, titleCves }) => ({ source, region, kind, title, link, time, at, titleCves })) }));
briefing.sources = results.map((r) => ({ name: r.source.name, region: r.source.region, kind: r.source.kind, error: r.error, latest: r.latest, fresh: items.filter((i) => i.source === r.source.name).length }));
briefing.kevRecent = recentKev
  .map((i) => ({ cve: i.cves[0], product: i.product, added: i.added, due: i.due, ransomware: i.ransomware, info: { ...info.get(i.cves[0]), advisory: info.get(i.cves[0])?.advisory ?? i.advisory } }));
// 점검 화면에 쓰는 기준 자료. 하루 한 번만 새로 받고, 실패하면 지난번 것을 쓴다.
let reference = {};
try { reference = JSON.parse(await readFile(at('data/reference.json'), 'utf8')); }
catch (e) { if (e.code !== 'ENOENT') console.error(`기준 자료를 읽지 못해 새로 만듭니다: ${e.message}`); }
if (kevList.length) Object.assign(reference, { kev: slimKev(kevList), kevAt: today });
if (reference.eolAt !== today || !reference.eol) {
  try { Object.assign(reference, { eol: await fetchEol(), eolAt: today }); console.log(`지원 종료 자료: ${reference.eol.length}개 제품`); }
  catch (e) { console.error(`지원 종료 자료 실패: ${e.message}${reference.eolAt ? ` (${reference.eolAt} 자료 사용)` : ''}`); }
}
await writeFile(at('data/reference.json'), JSON.stringify(reference));

await writeFile(at(`briefings/${today}.json`), JSON.stringify(briefing));
await writeFile(at(`briefings/${today}.md`), toMarkdown(briefing));

for (const i of items) {
  state.seen[i.link] ??= today;
  if (!i.kev) state.text[i.link] ??= brief(i);
}
state.today = { date: today, items: items.map((i) => ({ ...i, summary: i.summary.slice(0, 600) })) };
state.runs[today] = now;
const cutoff = day(now - 30 * DAY);
for (const key of ['seen', 'runs'])
  state[key] = Object.fromEntries(Object.entries(state[key]).filter(([k, v]) => (key === 'runs' ? k : v) >= cutoff));
state.text = Object.fromEntries(Object.entries(state.text).filter(([link]) => state.seen[link]));
await writeFile(at('data/state.json'), JSON.stringify(state));
console.log(`\n이슈 ${briefing.issues.length}건 / 기사 ${items.length}건 → briefings/${today}.md`);
