import test from 'node:test';
import assert from 'node:assert/strict';
import { parseRss, parseDate, toText } from '../src/collect.js';
import { analyze, sameIssue, selectNew } from '../src/analyze.js';
import { toHtml, toMarkdown } from '../src/render.js';

const src = { name: 'S', source: 'S', region: '국내', weight: 0 };
const item = (title, extra = {}) => {
  const cves = title.match(/CVE-\d+-\d+/g) ?? [];
  return { ...src, title, link: `https://x.test/${encodeURIComponent(title)}`, summary: '', titleCves: cves, cves, time: 1000, ...extra };
};

test('RSS: CDATA, 엔티티, 잘못된 링크 처리', () => {
  const r = parseRss(`<rss><channel><item><title><![CDATA[ A &amp; B ]]></title><link>https://a.test/?x=1&amp;y=2</link>
    <description>&lt;p&gt;본문 CVE-2026-12345&lt;/p&gt;</description><pubDate>2026-12-19 17:40:19</pubDate></item>
    <item><title>bad</title><link>javascript:alert(1)</link></item></channel></rss>`, src);
  assert.equal(r.length, 1);
  assert.equal(r[0].title, 'A & B');
  assert.equal(r[0].link, 'https://a.test/?x=1&y=2');
  assert.equal(r[0].summary, '본문 CVE-2026-12345');
  assert.deepEqual(r[0].cves, ['CVE-2026-12345']);
  assert.throws(() => parseRss('<html></html>', src));
});

test('날짜: 한국 시간, 날짜만 있는 경우, 잘못된 값', () => {
  assert.equal(parseDate('2026-12-19 17:40:19').time, Date.parse('2026-12-19T08:40:19Z'));
  assert.equal(parseDate('2026-12-18').time, Date.parse('2026-12-18T14:59:59.999Z'));
  assert.equal(parseDate('Fri, 18 Dec 2026 10:00:00 EST').time, Date.parse('2026-12-18T15:00:00Z'));
  assert.equal(parseDate('???').time, null);
  assert.equal(toText('a < b'), 'a < b');
});

test('중복 묶기: 상투적인 권고 제목은 섞지 않는다', () => {
  assert.ok(!sameIssue(item('Node.js 제품 보안 업데이트 권고'), item('Microsoft 제품 보안 업데이트 권고')));
  assert.ok(sameIssue(item('가 CVE-2026-11111'), item('B CVE-2026-11111')));
  assert.ok(sameIssue(item('Acme Corp confirms customer records breach'), item('Acme Corp confirms breach of customer records')));
  const many = ['CVE-2026-1111', 'CVE-2026-2222', 'CVE-2026-3333'];
  assert.ok(!sameIssue(item('주간 정리', { cves: many }), item('다른 글', { cves: [many[0]] })));
});

test('중요도: 악용 확인 취약점이 맨 위', () => {
  const kev = new Map([['CVE-2026-11111', { ransomware: true }]]);
  const r = analyze([item('보안 컨퍼런스 개최'), item('장비 취약점 CVE-2026-11111')], kev);
  assert.equal(r[0].level, '긴급');
  assert.equal(r[1].level, '참고');
});

test('선별: 지난 브리핑 기사는 제외, 같은 날 재실행은 포함', () => {
  const [a, b, c] = [item('a'), item('b'), item('old', { time: 1 })];
  const r = selectNew([a, a, b, c], { since: 500, now: 2000, today: 'D2', seen: { [a.link]: 'D2', [b.link]: 'D1' } });
  assert.deepEqual(r.map((i) => i.title), ['a']);
});

test('출력: 외부 HTML을 이스케이프하고 실패를 표시', () => {
  const b = { today: 'D', now: 2, since: 1, articleCount: 1, failures: [{ name: 'X', error: 'HTTP 500' }],
    issues: analyze([item('<img src=x onerror=1> 랜섬웨어 유출')], new Map()) };
  assert.ok(!toHtml(b).includes('<img'));
  assert.match(toHtml(b), /HTTP 500/);
  assert.match(toMarkdown(b), /수집 실패/);
});

test('중요도: 금융정보 유출은 참고로 밀리지 않는다', () => {
  const [r] = analyze([item('쇼핑몰 해킹으로 고객 개인정보 유출…카드번호까지')], new Map());
  assert.equal(r.level, '주의');
  assert.equal(r.category, '침해사고·유출');
});
