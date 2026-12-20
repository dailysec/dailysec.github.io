// _site의 리포트 화면을 크롬으로 인쇄해 PDF로 저장한다. 크롬이 없거나 실패하면 그 리포트의 PDF 버튼만 뺀다.
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, open, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { URL_BASE } from './pages.js';

const site = fileURLToPath(new URL('../_site', import.meta.url));
const chrome = [process.env.CHROME_PATH, '/usr/bin/google-chrome', '/usr/bin/chromium', 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find((p) => p && existsSync(p));
const names = (await readdir(site)).filter((f) => /^report(-[\d-]+)?\.html$/.test(f));

// 파일 안의 링크가 이 컴퓨터가 아니라 공개된 사이트를 가리키게 바꿔서 보여준다. 스크립트는 쓰지 않는다.
const TYPES = { html: 'text/html; charset=utf-8', css: 'text/css', svg: 'image/svg+xml' };
const server = createServer(async (req, res) => {
  const file = req.url.slice(1);
  if (!names.includes(file) && !['style.css', 'icon.svg'].includes(file)) { res.writeHead(404).end(); return; }
  let body = await readFile(join(site, file), 'utf8');
  if (file.endsWith('.html')) body = body.replace(/<script[^>]*><\/script>/g, '').replace(/<a href="(?!https?:|#)(?:\.\/)?/g, `<a href="${URL_BASE}`);
  res.writeHead(200, { 'Content-Type': TYPES[file.split('.').pop()] }).end(body);
});
await new Promise((done) => { server.listen(0, '127.0.0.1', done); });

const profile = await mkdtemp(join(tmpdir(), 'report-pdf-'));
let failed = 0;
for (const name of names) {
  const html = join(site, name), pdf = html.replace(/html$/, 'pdf');
  if (!(await readFile(html, 'utf8')).includes('class="pdf"')) continue;
  try {
    if (!chrome) throw new Error('크롬을 찾지 못함');
    await rm(pdf, { force: true });
    await promisify(execFile)(chrome, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-pdf-header-footer', `--user-data-dir=${profile}`, `--print-to-pdf=${pdf}`, `http://127.0.0.1:${server.address().port}/${name}`], { timeout: 60000 });
    const f = await open(pdf), { buffer } = await f.read(Buffer.alloc(5), 0, 5);
    await f.close();
    if (buffer.toString() !== '%PDF-') throw new Error('PDF가 아님');
  } catch (e) {
    failed++;
    await rm(pdf, { force: true });
    await writeFile(html, (await readFile(html, 'utf8')).replace(/<a class="pdf".*?<\/a>/, ''));
    console.log(`::warning::${name} PDF 생성 실패: ${String(e.message).split('\n')[0]}`);
  }
}
server.close();
await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }).catch(() => {});
console.log(`리포트 PDF: ${names.length - failed}/${names.length}개`);
