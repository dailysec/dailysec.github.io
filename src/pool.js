// 피드에는 최근 기사만 남아, 하루 한 번 읽으면 그사이 지나간 기사를 놓친다.
// 그래서 기사만 세 시간마다 data/pool.json에 모아 두고, 아침 브리핑(src/index.js)이 함께 쓴다. 사이트는 바꾸지 않는다.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { collect, wanted } from './collect.js';

const HOUR = 3600e3, KEEP = 3 * 24 * HOUR;
const at = (p) => fileURLToPath(new URL(`../${p}`, import.meta.url));

export async function loadPool(file = at('data/pool.json')) {
  try { const p = JSON.parse(await readFile(file, 'utf8')); return { savedAt: p.savedAt ?? 0, items: p.items ?? [] }; }
  catch (e) {
    if (e.code !== 'ENOENT') console.error(`모아 둔 기사를 읽지 못해 새로 시작합니다: ${e.message}`);
    return { savedAt: 0, items: [] };
  }
}

// 같은 기사는 나중에 읽은 내용으로 바꾼다.
export const mergePool = (old, items, now) => [...new Map([...old, ...items].map((i) => [i.link, i])).values()]
  .filter((i) => i.time && i.time > now - KEEP).map((i) => ({ ...i, summary: (i.summary ?? '').slice(0, 600) }));

// 지금 피드에 없는 기사만 보탠다. 이미 브리핑에 실은 기사와 이제 쓰지 않는 출처의 기사는 뺀다.
export function addPooled(results, pool, seen = {}) {
  return results.map((r) => {
    const links = new Set(r.items.map((i) => i.link));
    const more = pool.filter((i) => i.source === r.source.name && !links.has(i.link) && !seen[i.link] && wanted(r.source, i));
    return { ...r, items: [...r.items, ...more], pooled: more.length };
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const now = Date.now(), pool = await loadPool();
  const sources = JSON.parse(await readFile(at('sources.json'), 'utf8')).filter((s) => s.type === 'rss');
  const results = await collect(sources);
  for (const r of results) if (r.error) console.log(`실패  ${r.source.name}: ${r.error}`);
  const items = mergePool(pool.items, results.flatMap((r) => r.items), now);
  await mkdir(at('data'), { recursive: true });
  await writeFile(at('data/pool.json'), JSON.stringify({ savedAt: now, items }));
  console.log(`모아 둔 기사 ${pool.items.length}건 → ${items.length}건`);
}
