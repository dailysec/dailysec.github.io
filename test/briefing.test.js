import test from 'node:test';
import assert from 'node:assert/strict';
import { parseKev, parseRss, parseDate, toText } from '../src/collect.js';
import { OTHER, analyze, createMatcher, relate, selectNew } from '../src/analyze.js';
import { parseCve } from '../src/enrich.js';
import { action, conditions, excerpt, koreanNumber, readable } from '../src/facts.js';
import { toMarkdown } from '../src/render.js';
import { dayPage } from '../src/pages.js';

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
  // 본문에 닫히지 않은 HTML이 많이 섞인 피드도 읽는다(디지털데일리).
  const messy = `<rss><channel>${'<item><title>가</title><link>https://a.test/1</link><description><![CDATA[[디지털데일리 홍길동기자] 본문]]></description></item>'}<item><title>나</title><link>https://a.test/2</link><description>${'<div>'.repeat(150)}본문 둘</description></item></channel></rss>`;
  assert.deepEqual(parseRss(messy, src).map((i) => i.summary), ['본문', '본문 둘']);
});

test('날짜: 한국 시간, 날짜만 있는 경우, 잘못된 값', () => {
  assert.equal(parseDate('2026-12-19 17:40:19').time, Date.parse('2026-12-19T08:40:19Z'));
  assert.equal(parseDate('2026-12-18').time, Date.parse('2026-12-18T14:59:59.999Z'));
  assert.equal(parseDate('Fri, 18 Dec 2026 10:00:00 EST').time, Date.parse('2026-12-18T15:00:00Z'));
  assert.equal(parseDate('???').time, null);
  assert.equal(toText('a < b'), 'a < b');
});

// 단어가 얼마나 흔한지 재려면 관계없는 기사가 섞여 있어야 한다.
const noise = Array.from({ length: 200 }, (_, n) => item(`무관${'가나다라마바사아자차'[n % 10]}${'카타파하거너더러머버'[Math.floor(n / 10) % 10]} topic${n} sample${n}`));
const sameIssue = (a, b) => createMatcher([a, b, ...noise])(a, b);

test('중복 묶기: 상투적인 권고 제목은 섞지 않는다', () => {
  assert.ok(!sameIssue(item('Node.js 제품 보안 업데이트 권고'), item('Microsoft 제품 보안 업데이트 권고')));
  assert.ok(sameIssue(item('가 CVE-2026-11111'), item('B CVE-2026-11111')));
  assert.ok(sameIssue(item('Acme Corp confirms customer records breach'), item('Acme Corp confirms breach of customer records')));
  const many = ['CVE-2026-1111', 'CVE-2026-2222', 'CVE-2026-3333'];
  assert.ok(!sameIssue(item('주간 정리', { cves: many }), item('다른 글', { cves: [many[0]] })));
  assert.ok(!sameIssue(item('Oracle 원격 코드 실행 취약점(CVE-2026-1111) 긴급 업데이트'), item('Oracle 원격 코드 실행 취약점(CVE-2026-2222) 긴급 업데이트')));
  assert.ok(!sameIssue(item('SAP 넷위버 최고 위험도 취약점 실제 악용…관리자 계정 탈취'), item('포티넷 포티웹 인증 우회 취약점 실제 악용…관리자 계정 생성')));
  const same = { summary: 'Qilindra gang hit Examplecorp and 12,345 records' };
  assert.ok(sameIssue(item('Examplecorp breached by Qilindra', same), item('이그잼플 해킹', { summary: 'Qilindra 조직이 Examplecorp 자료 12,345건을 훔쳤다' })));
  assert.ok(!sameIssue(item('Examplecorp breached by Qilindra', same), item('Examplecorp breached by Qilindra again', { ...same, time: 10 * 86400e3 })));
});

test('중요도: 악용 확인 취약점이 맨 위', () => {
  const kev = new Map([['CVE-2026-11111', { ransomware: true }]]);
  const r = analyze([item('보안 컨퍼런스 개최'), item('장비 취약점 CVE-2026-11111')], { kev });
  assert.equal(r[0].level, '긴급');
  assert.equal(r[1].level, '참고');
});

test('선별: 지난 브리핑 기사는 제외, 같은 날 재실행은 포함', () => {
  const [a, b, c] = [item('a'), item('b'), item('old', { time: 1 })];
  const r = selectNew([a, a, b, c], { since: 500, now: 2000, today: 'D2', seen: { [a.link]: 'D2', [b.link]: 'D1' } });
  assert.deepEqual(r.map((i) => i.title), ['a']);
});

test('출력: 외부 HTML을 이스케이프하고 실패를 표시', () => {
  const b = { date: '2026-01-02', generatedAt: 2, since: 1, articleCount: 1, failures: [{ name: 'X', error: 'HTTP 500' }],
    issues: analyze([item('<img src=x onerror=1> "랜섬웨어" 유출', { summary: '</p><script>alert(1)</script>' })]) };
  const html = dayPage(b);
  assert.ok(!/<img|<script>|onerror=1>/.test(html));
  assert.match(html, /수집하지 못한 곳이 있습니다: X/);
  assert.match(toMarkdown(b), /수집 실패/);
});

test('중요도: 금융정보 유출은 참고로 밀리지 않는다', () => {
  const [r] = analyze([item('쇼핑몰 해킹으로 고객 개인정보 유출…카드번호까지')]);
  assert.equal(r.level, '주의');
  assert.equal(r.category, '침해사고·유출');
});

test('중요도: CVSS·EPSS 반영과 근거 표시, 업계 소식은 참고', () => {
  const info = new Map([['CVE-2026-11111', { cvss: 9.8, epss: 0.9, product: 'Acme VPN' }]]);
  const [r] = analyze([item('장비 취약점 CVE-2026-11111')], { info });
  assert.deepEqual(r.reasons, ['CVSS 9.8', '악용 예측 90%']);
  assert.equal(r.score, 3);
  const [o] = analyze([item('보안 기업 A사, 신제품 출시', { summary: '랜섬웨어 해킹으로 개인정보 유출, 실제 공격, 제로데이, 원격 코드 실행' })]);
  assert.equal(o.category, OTHER);
  assert.equal(o.level, '참고');
});

test('CVE 정보: 점수와 제품명, 빈 기록', () => {
  const rec = { containers: { cna: { affected: [{ vendor: 'Cisco', product: 'Cisco ASA' }] }, adp: [{ metrics: [{ other: {} }, { cvssV3_1: { baseScore: 9.8 } }] }] } };
  assert.deepEqual(parseCve(rec), { cvss: 9.8, product: 'Cisco ASA' });
  const full = parseCve({ containers: { cna: { affected: [{ vendor: 'Acme', product: 'VPN', versions: [{ status: 'affected', version: '1', lessThan: '2.5' }] }], references: [{ url: 'javascript:alert(1)', tags: ['vendor-advisory'] }, { url: 'https://acme.test/a', tags: ['vendor-advisory'] }], workarounds: [{ value: 'Disable  X' }] },
    adp: [{ metrics: [{ cvssV3_1: { baseScore: 9.8, vectorString: 'CVSS:3.1/AV:N/AC:L/PR:N/UI:N' } }, { other: { type: 'ssvc', content: { options: [{ Automatable: 'yes' }, { Exploitation: 'poc' }] } } }] }] } });
  assert.deepEqual([full.versions, full.advisory, full.workaround], ['2.5 미만', 'https://acme.test/a', 'Disable X']);
  assert.deepEqual(conditions(full), ['네트워크로 공격', '로그인 불필요', '자동화 공격 가능', '공격 코드 공개']);
  assert.deepEqual(parseCve({ containers: { cna: { affected: [{ vendor: 'n/a', product: 'n/a' }] } } }), { cvss: null, product: '' });
  assert.deepEqual(parseCve({}), { cvss: null, product: '' });
});

test('수집: KEV 기한과 제품, 제외할 제목', () => {
  const [k] = parseKev(JSON.stringify({ vulnerabilities: [{ cveID: 'CVE-2026-11111', vendorProject: 'Acme', product: 'Acme VPN', vulnerabilityName: 'n', shortDescription: 's', knownRansomwareCampaignUse: 'Known', dateAdded: '2026-12-18', dueDate: '2026-12-25' }] }), src);
  assert.deepEqual([k.product, k.added, k.due, k.ransomware], ['Acme VPN', '2026-12-18', '2026-12-25', true]);
  const xml = '<rss><channel><item><title>ISC Stormcast For Friday</title><link>https://a.test/1</link></item><item><title>Real</title><link>https://a.test/2</link></item></channel></rss>';
  assert.deepEqual(parseRss(xml, { ...src, skip: 'stormcast' }).map((i) => i.title), ['Real']);
});

test('사실 추출: 상태, 규모와 기준, 부정문, 잘린 문장', () => {
  assert.deepEqual(['38만9,450', '2만6000', '1,848만', '4만9천', '7,173', '1억 2000만'].map(koreanNumber), [389450, 26000, 18480000, 49000, 7173, 120000000]);
  assert.equal(readable(389450), '38만 9,450');
  const f = (title, summary = '') => analyze([item(title, { summary })])[0];
  const a = f('A사, 1만5,602명 개인정보 유출 확인');
  assert.deepEqual([a.facts.status, a.facts.scale.n, a.facts.scale.basis], ['피해 확인', 15602, '발표 기준']);
  const b = f('다크웹에 해커 “파일 20만여 개 보유” 주장', 'A사 정보 유출 자료라고 했다.');
  assert.ok(!b.reasons.some((x) => x.startsWith('피해 ')));
  assert.equal(f('B사 서버 해킹 의심…개인정보 유출 가능성', '조사에 착수했다. 규모는 확인되지 않았다.').facts.status, '의심·조사 중');
  assert.equal(f('가나증권·다라증권 해킹…각각 2859명·1727명 개인정보 유출 확인').facts.scale, null);
  assert.equal(f('가나페이 개인정보 유출', '유출 규모는 결제내역 6만2659개, 가맹점 정보 141건 등이다.').facts.scale.text, '6만 2,659개');
  assert.equal(f('주정부, 개인정보 노출 인정', '주민 500만여명에게 개인정보 노출 사고를 알렸다.').facts.scale, null);
  assert.deepEqual(f('C사 개인정보 유출', '이메일이 유출됐다. 카드번호는 유출되지 않았다. 비밀번호는 유출').facts.leaked, ['연락처']);
  assert.equal(f('Acme breach impacts up to 2.24 million accounts').facts.scale.text, '최대 224만 계정');
  assert.equal(f('금융권 해킹 피해 급증, 작년보다 9.7배').category, '동향·수사');
  assert.equal(excerpt('첫 문장이다.둘째 문장이다. 잘린 문'), '첫 문장이다. 둘째 문장이다.');
  assert.equal(excerpt('유출됐다.e-hon은 밝혔다.'), '유출됐다. e-hon은 밝혔다.');
  assert.equal(excerpt('ASP.NET을 쓴다.'), 'ASP.NET을 쓴다.');
});

test('할 일: 담당자와 이용자를 나누고, 악용되지 않았다는 문장은 점수에 넣지 않는다', () => {
  const info = new Map([['CVE-2026-11111', { cvss: 9.8, vector: 'CVSS:3.1/AV:N/AC:L/PR:N/UI:N' }]]);
  const [v] = analyze([item('장비 취약점 CVE-2026-11111', { summary: '실제 공격은 확인되지 않았다.' })], { info });
  assert.ok(!v.reasons.includes('실제 공격 보도'));
  assert.match(action({ ...v, info: Object.fromEntries(info) }, v.facts).text, /로그인 없이/);
  const [u] = analyze([item('쇼핑몰 해킹으로 개인정보 유출 확인…카드번호까지')]);
  assert.equal(action(u, u.facts).who, '이용자');
});

test('묶기: 같은 날 추가된 같은 제품의 KEV는 한 이슈, 모음 기사는 따로', () => {
  const kevItem = (n) => item(`Flaw (CVE-2026-1111${n})`, { kev: true, product: 'Acme VPN', added: '2026-12-18' });
  const r = analyze([kevItem(1), kevItem(2)], { kev: new Map([['CVE-2026-11111', {}], ['CVE-2026-11112', {}]]) });
  assert.equal(r.length, 1);
  assert.match(r[0].title, /^Acme VPN 취약점 2건/);
  const s = { summary: 'Qilindra gang hit Examplecorp and 12,345 records' };
  assert.ok(!sameIssue(item('Examplecorp breached by Qilindra', s), item('In Other News: Examplecorp breached by Qilindra', s)));
});

test('관련 이슈: 합치지 않은 같은 회사 소식을 연결', () => {
  const r = relate(analyze([item('한국예시공사 개인정보 유출 확인'), item('다크웹에 해커 “한국예시공사 자료 보유” 주장'), item('전혀다른회사 랜섬웨어 감염')]), noise);
  const of = (t) => r.find((i) => i.title.includes(t));
  if (of('유출 확인') !== of('자료 보유')) assert.deepEqual(of('유출 확인').related, [of('자료 보유').id]);
  assert.deepEqual(of('전혀다른회사').related, []);
});

test('묶기: 한국어·영어 표기가 다른 회사 이름도 같은 사건으로 묶는다', () => {
  const ko = item('코인베이스 입금 처리 버그로 해킹...회사 자금 일부 도난 당해', { summary: '해커는 코인베이스 입금 처리 과정의 버그를 악용해 자금을 빼냈다.' });
  const en = item('Coinbase confirms Christmas Day exploit after $80 million in crypto withdrawals', { region: '해외', summary: 'Coinbase has confirmed that threat actors exploited a vulnerability to steal corporate funds.' });
  assert.ok(sameIssue(ko, en));
  assert.equal(analyze([ko, en]).length, 1);
  // 다른 거래소 사고와는 섞지 않는다.
  const other = item('바이낸스 입금 처리 버그로 해킹...회사 자금 일부 도난 당해', { summary: '해커는 바이낸스 입금 처리 과정의 버그를 악용해 자금을 빼냈다.' });
  assert.ok(!sameIssue(other, en));
});

test('중요도 하한: 제목 CVSS 9점 이상과 실제 금전 피해는 최소 주의', () => {
  const [adminer] = analyze([item('DB 관리도구 어드미너, 로그인 전 서버 코드 실행 취약점 수정…CVSS 9.8')]);
  assert.equal(adminer.level, '주의');
  assert.ok(adminer.reasons.includes('원격 실행·인증 우회'));
  const [only] = analyze([item('가나다 장비 취약점…CVSS 9.1')]);
  assert.equal(only.level, '주의');
  const [nexi] = analyze([item('이탈리아 결제 업체 넥시 해킹......카드 보안코드도 일부 유출')]);
  assert.deepEqual([nexi.level, nexi.category], ['주의', '침해사고·유출']);
  const [sumitomo] = analyze([item('일본 스미토모생명 위탁 시스템 침해…회원 2만9,000명 정보 유출, 9,000명 포인트 무단 교환')]);
  assert.equal(sumitomo.level, '주의');
  const [points] = analyze([item('가나다몰 해킹…포인트 무단 교환 확인')]);
  assert.equal(points.level, '주의');
});

test('분류: 정부 정책 기사와 자금 도난 해킹을 제자리에 둔다', () => {
  const of = (title) => analyze([item(title)])[0].category;
  assert.equal(of('미 국방부, 해외 해킹 그룹 공격에 민간 기업들 투입한다'), '정책·규제');
  assert.equal(of('Coinbase confirms Christmas Day exploit after $80 million in crypto withdrawals'), '침해사고·유출');
  assert.equal(of('코인베이스 입금 처리 버그로 해킹...회사 자금 일부 도난 당해'), '침해사고·유출');
  // 실제 유출 사고는 정책 표현이 섞여도 침해사고로 남는다.
  assert.equal(of('국방부 해킹으로 개인정보 유출 확인'), '침해사고·유출');
});

test('소개문: 바이라인을 떼어 낸다', () => {
  const xml = '<rss><channel><item><title>가</title><link>https://a.test/1</link><description>| 내외경제TV=정동진 기자 | 개인정보가 유출됐다.</description></item></channel></rss>';
  assert.equal(parseRss(xml, src)[0].summary, '개인정보가 유출됐다.');
  assert.equal(excerpt('| 내외경제TV=정동진 기자 | 개인정보가 유출됐다.'), '개인정보가 유출됐다.');
});
