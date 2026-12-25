// 금융·신용 수집을 시작하기 전 날짜의 기사를 매체의 지난 기사 목록에서 채운다.
// 예: node src/fin-backfill.js --from=2026-12-01 --to=2026-12-22
// 실제로 수집한 날의 파일은 덮어쓰지 않는다.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { ARCHIVES } from './archive.js';
import { wanted } from './collect.js';
import { finRelevant } from './fin-groups.js';

const DAY = 86400e3, now = Date.now();
const at = (p) => fileURLToPath(new URL(`../${p}`, import.meta.url));
const iso = (t) => new Date(t + 9 * 3600e3).toISOString().slice(0, 10);
const opt = (n) => process.argv.find((a) => a.startsWith(`--${n}=`))?.split('=')[1];
const [from, to] = [opt('from'), opt('to')];
const valid = (d) => /^\d{4}-\d\d-\d\d$/.test(d ?? '') && !Number.isNaN(Date.parse(d));
if (!valid(from) || !valid(to) || from > to || to >= iso(now)) { console.error('--from과 --to에 어제까지의 날짜를 넣어 주세요. 예: --from=2026-12-01 --to=2026-12-22'); process.exit(2); }

const sources = JSON.parse(await readFile(at('sources-fin.json'), 'utf8')).filter((s) => ARCHIVES[s.name]);
const start = Date.parse(`${from}T00:00:00+09:00`), end = Date.parse(`${to}T00:00:00+09:00`);
const slim = ({ source, region, kind, title, link, time, summary }) => ({ source, region, kind, title, link, time, summary: (summary ?? '').slice(0, 400) });
const byDate = new Map(), report = [];
await Promise.all(sources.map(async (s) => {
  try {
    const { items, note } = await ARCHIVES[s.name](s, start, end);
    const kept = items.filter((i) => i.time && wanted(s, i) && finRelevant(i));
    for (const i of kept) { const d = iso(i.time); if (d >= from && d <= to) (byDate.get(d) ?? byDate.set(d, new Map()).get(d)).set(i.link, slim(i)); }
    report.push(`${s.name}: ${items.length}건 중 ${kept.length}건${note ? ` (${note})` : ''}`);
  } catch (e) { report.push(`${s.name}: 실패 ${e.message}`); }
}));
console.log(report.join('\n'));

await mkdir(at('fin-briefings'), { recursive: true });
for (let t = start; t <= end; t += DAY) {
  const d = iso(t), list = [...(byDate.get(d)?.values() ?? [])].sort((a, b) => b.time - a.time);
  let old = null;
  try { old = JSON.parse(await readFile(at(`fin-briefings/${d}.json`), 'utf8')); } catch {}
  if (old && !old.backfilledAt) { console.log(`${d}: 실제 수집한 날이라 그대로 둡니다.`); continue; }
  if (!list.length) continue;
  await writeFile(at(`fin-briefings/${d}.json`), JSON.stringify({ date: d, generatedAt: Date.parse(`${d}T23:59:00+09:00`), backfilledAt: now, articles: list, sources: [] }));
  console.log(`${d}: 기사 ${list.length}건`);
}
