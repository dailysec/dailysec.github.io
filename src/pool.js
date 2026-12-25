// 피드에는 최근 기사만 남아, 하루 한 번 읽으면 그사이 지나간 기사를 놓친다.
// 그래서 기사만 세 시간마다 data/pool.json에 모아 두고, 아침 브리핑(src/index.js)이 함께 쓴다. 사이트는 바꾸지 않는다.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { collect, wanted } from './collect.js';

const HOUR = 3600e3, KEEP = 3 * 24 * HOUR;
const at = (p) => fileURLToPath(new URL(`../${p}`, import.meta.url));

export async function loadPool(file = at('data/pool.json')) {
  try { const p = JSON.parse(await readFile(file, 'utf8')); return { savedAt: p.savedAt ?? 0, items: p.items ?? [], ai: p.ai ?? [], fin: p.fin ?? [] }; }
  catch (e) {
    if (e.code !== 'ENOENT') console.error(`모아 둔 기사를 읽지 못해 새로 시작합니다: ${e.message}`);
    return { savedAt: 0, items: [], ai: [], fin: [] };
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
  // 두 브리핑에 함께 쓰는 매체는 고르는 기사가 달라 따로 담는다. 같은 피드는 한 번만 받는다.
  const gather = async (file, old) => {
    const results = await collect(JSON.parse(await readFile(at(file), 'utf8')).filter((s) => s.type === 'rss'));
    for (const r of results) if (r.error) console.log(`실패  ${r.source.name}: ${r.error}`);
    return mergePool(old, results.flatMap((r) => r.items), now);
  };
  const items = await gather('sources.json', pool.items), ai = await gather('sources-ai.json', pool.ai), fin = await gather('sources-fin.json', pool.fin);
  await mkdir(at('data'), { recursive: true });
  await writeFile(at('data/pool.json'), JSON.stringify({ savedAt: now, items, ai, fin }));
  console.log(`모아 둔 기사 ${pool.items.length}건 → ${items.length}건, AI 기사 ${pool.ai.length}건 → ${ai.length}건, 금융 기사 ${pool.fin.length}건 → ${fin.length}건`);
}
