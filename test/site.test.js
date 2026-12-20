import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { XMLParser, XMLValidator } from 'fast-xml-parser';
import { analyze } from '../src/analyze.js';
import { buildSite } from '../src/site.js';

const article = (title, n) => ({ source: 'S&P', region: '국내', weight: 0, title, link: `https://x.test/${n}?a=1&b=2`, summary: '요약 <b>', titleCves: title.match(/CVE-[\d-]+/g) ?? [], cves: title.match(/CVE-[\d-]+/g) ?? [], time: Date.parse('2026-01-01T00:00:00Z') + n * 86400e3 });

test('웹사이트: 날짜 이동, 이전 보도, 검색 자료, RSS, 게시 파일', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'site-'));
  try {
    const [from, to] = [join(dir, 'in'), join(dir, 'out')];
    mkdirSync(from);
    await assert.rejects(buildSite(from, to));
    const kev = new Map([['CVE-2026-11111', {}]]);
    for (const n of [1, 2, 3]) {
      const issues = n === 2 ? [] : analyze([article(`장비 <취약점> ${n} 실제 악용 CVE-2026-11111`, n)], { kev });
      writeFileSync(join(from, `2026-01-0${n}.json`), JSON.stringify({ date: `2026-01-0${n}`, generatedAt: Date.parse('2026-01-01T01:00:00Z') + n * 86400e3, since: 1, articleCount: issues.length, failures: [], sources: [], issues }));
    }
    writeFileSync(join(from, 'secret.txt'), 'x');
    writeFileSync(join(from, '2026-01-01.md'), 'x');
    await buildSite(from, to);
    const read = (f) => readFileSync(join(to, f), 'utf8');
    assert.deepEqual(readdirSync(to).sort(), ['.nojekyll', '2026-01-01.html', '2026-01-02.html', '2026-01-03.html', '404.html', 'about.html', 'app.js', 'archive.html',
      'domestic.xml', 'feed.xml', 'feeds', 'icon.svg', 'index.html', 'manifest.webmanifest', 'search.json', 'sector.xml', 'style.css', 'trends.html', 'urgent.xml', 'vendors.js', 'vulns.xml']);
    assert.match(read('index.html'), /<h1>1월 3일/);
    assert.match(read('index.html'), /이전 보도 <a href="2026-01-01\.html#i-/);
    assert.match(read('2026-01-02.html'), /2026-01-01\.html" rel="prev">.*2026-01-03\.html" rel="next"/);
    for (const f of readdirSync(to).filter((x) => x.endsWith('.html'))) {
      assert.match(read(f), /noindex/);
      assert.ok(!/ style=| on\w+="|<취약점>|undefined|NaN/.test(read(f)), f);
    }
    assert.equal(JSON.parse(read('search.json')).length, 2);
    for (const f of ['feed.xml', 'urgent.xml', 'domestic.xml', 'sector.xml', 'vulns.xml', 'feeds/microsoft.xml']) assert.equal(XMLValidator.validate(read(f)), true);
    assert.ok(!read('index.html').includes('조건에 맞는 이슈가 없습니다'));
    const urgent = new XMLParser().parse(read('urgent.xml')).rss.channel.item;
    assert.equal(urgent.length, 2);
    assert.match(urgent[0].link, /2026-01-03\.html#i-/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
