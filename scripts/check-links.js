// 만들어진 사이트의 내부 링크가 모두 열리는지, 이동할 위치(#...)가 있는지, 한 화면에 같은 id가 두 번 있는지 확인한다.
// 사용: node scripts/check-links.js [폴더]. 문제가 있으면 종료 코드 1.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

// 배포할 때 나중에 만들어지는 파일.
const LATER = /^report[\w-]*\.pdf$/;

export function checkLinks(dir) {
  const pages = new Map(readdirSync(dir).filter((f) => f.endsWith('.html')).map((f) => [f, readFileSync(join(dir, f), 'utf8')]));
  const ids = new Map([...pages].map(([f, html]) => [f, [...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1])]));
  const bad = [];
  let links = 0;
  for (const [f, html] of pages) {
    const twice = ids.get(f).filter((x, n, all) => all.indexOf(x) !== n);
    if (twice.length) bad.push(`${f}: 같은 id가 두 번 있음 ${[...new Set(twice)].slice(0, 3).join(', ')}`);
    for (const [, raw] of html.matchAll(/\s(?:href|src)="([^"]*)"/g)) {
      if (/^(?:https?:|mailto:|data:)/.test(raw)) continue;
      links++;
      const [path, hash] = raw.replace(/&#38;/g, '&').split('#');
      const name = path.split('?')[0].replace(/^\.\/$/, 'index.html') || f;
      if (!existsSync(join(dir, name))) { if (!LATER.test(name)) bad.push(`${f}: 없는 파일 ${raw}`); continue; }
      if (hash && ids.has(name) && !ids.get(name).includes(decodeURIComponent(hash))) bad.push(`${f}: 없는 위치 ${raw}`);
    }
  }
  return { pages: pages.size, links, bad };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { pages, links, bad } = checkLinks(process.argv[2] ?? '_site');
  console.log(`화면 ${pages}개, 내부 링크 ${links}개, 문제 ${bad.length}건`);
  for (const b of bad.slice(0, 40)) console.log(`- ${b}`);
  if (bad.length) process.exitCode = 1;
}
