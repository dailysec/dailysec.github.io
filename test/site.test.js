import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildSite } from '../src/site.js';
import { toHtml } from '../src/render.js';

test('웹사이트: 최신이 첫 화면, 이전·다음 링크, 검색 제외, 다른 파일은 게시 안 함', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'site-'));
  try {
    const [from, to] = [join(dir, 'in'), join(dir, 'out')];
    mkdirSync(from);
    await assert.rejects(buildSite(from, to));
    for (const today of ['2026-01-01', '2026-01-02', '2026-01-03'])
      writeFileSync(join(from, `${today}.html`), toHtml({ today, now: 2, since: 1, articleCount: 0, failures: [], issues: [] }));
    writeFileSync(join(from, 'secret.txt'), 'x');
    await buildSite(from, to);
    const read = (f) => readFileSync(join(to, f), 'utf8');
    assert.deepEqual(readdirSync(to).sort(), ['.nojekyll', '2026-01-01.html', '2026-01-02.html', '2026-01-03.html', 'archive.html', 'index.html']);
    assert.match(read('index.html'), /보안 브리핑 2026-01-03/);
    assert.match(read('2026-01-02.html'), /2026-01-01\.html">← 이전.*2026-01-03\.html">다음/);
    for (const f of ['index.html', 'archive.html']) assert.match(read(f), /noindex/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
