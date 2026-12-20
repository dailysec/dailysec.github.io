// briefings/의 HTML로 웹사이트 폴더를 만든다: index.html(최신), 날짜별 페이지, archive.html(목록).
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export async function buildSite(from, to) {
  const days = (await readdir(from)).map((f) => f.match(/^(\d{4}-\d\d-\d\d)\.html$/)?.[1]).filter(Boolean).sort().reverse();
  if (!days.length) throw new Error('게시할 브리핑이 없습니다.');
  await rm(to, { recursive: true, force: true });
  await mkdir(to, { recursive: true });

  const head = '<meta charset="utf-8"><meta name="robots" content="noindex,nofollow">';
  const pages = new Map();
  for (const [i, day] of days.entries()) {
    const link = (d, label) => (d ? `<a href="${d}.html">${label}</a>` : '');
    const nav = `<nav class="sub">${[link(days[i + 1], '← 이전'), link(days[i - 1], '다음 →'), i ? '<a href="./">최신</a>' : '',
      '<a href="archive.html">지난 브리핑</a>'].filter(Boolean).join(' · ')}</nav>`;
    const html = (await readFile(join(from, `${day}.html`), 'utf8'))
      .replace('<meta charset="utf-8">', head).replace('<h1>', () => `${nav}<h1>`);
    if (!html.includes(nav) || !html.includes(head)) throw new Error(`${day}.html 형식이 예상과 다릅니다.`);
    pages.set(`${day}.html`, html);
  }
  const latest = pages.get(`${days[0]}.html`);
  pages.set('index.html', latest);
  const style = latest.match(/<style>[\s\S]*?<\/style>/)[0];
  pages.set('archive.html', `<!doctype html><html lang="ko">${head}<meta name="viewport" content="width=device-width,initial-scale=1">
<title>지난 보안 브리핑</title>${style}<nav class="sub"><a href="./">최신 브리핑</a></nav><h1>지난 브리핑</h1>
<ul>${days.map((d) => `<li><a href="${d}.html">${d}</a></li>`).join('')}</ul></html>`);
  pages.set('.nojekyll', '');
  await Promise.all([...pages].map(([name, body]) => writeFile(join(to, name), body)));
  return days;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const at = (p) => fileURLToPath(new URL(`../${p}`, import.meta.url));
  const days = await buildSite(at('briefings'), at('_site'));
  console.log(`웹사이트 생성: ${days.length}일치, 최신 ${days[0]}`);
}
