import test from 'node:test';
import assert from 'node:assert/strict';
import { parseKev, parseRss, parseDate, toText } from '../src/collect.js';
import { OTHER, analyze, createMatcher, regroup, relate, selectNew, victims } from '../src/analyze.js';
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

test('중요도 하한: 현금·자산 탈취와 금액 도난 영문 기사도 최소 주의', () => {
  // 2026-12-29 브리핑 실제 제목. 국문은 소개문의 자산 탈취로 '실제 금전 피해' 1점이 붙고도 참고였다.
  const [ko] = analyze([item('성탄절 아침 악용된 입금 처리 버그... 코인베이스, 회사 보유 현금 일부 탈취당해',
    { summary: '입금 처리 버그가 악용돼 회사 자산이 탈취됐다.' })]);
  assert.deepEqual([ko.level, ko.category], ['주의', '침해사고·유출']);
  assert.ok(ko.reasons.includes('실제 금전 피해·금융정보 유출은 최소 주의'));
  const [en] = analyze([item('Coinbase confirms security incident after $84 million stolen on Christmas Day', { region: '해외' })]);
  assert.deepEqual([en.level, en.category], ['주의', '침해사고·유출']);
  // 단순 탈취·stolen만으로는 올리지 않고, 해커 주장은 하한에서 제외한다.
  assert.equal(analyze([item('가나다사 해킹으로 계정 탈취')])[0].level, '참고');
  assert.equal(analyze([item('Acme confirms data stolen in breach', { region: '해외' })])[0].level, '참고');
  const [claim] = analyze([item('해커, 가나다사 자산 탈취 주장')]);
  assert.deepEqual([claim.level, claim.facts.status], ['참고', '해커 주장']);
});

test('분류: 정부 정책 기사와 자금 도난 해킹을 제자리에 둔다', () => {
  const of = (title) => analyze([item(title)])[0].category;
  assert.equal(of('미 국방부, 해외 해킹 그룹 공격에 민간 기업들 투입한다'), '정책·규제');
  assert.equal(of('Coinbase confirms Christmas Day exploit after $80 million in crypto withdrawals'), '침해사고·유출');
  assert.equal(of('코인베이스 입금 처리 버그로 해킹...회사 자금 일부 도난 당해'), '침해사고·유출');
  // 실제 유출 사고는 정책 표현이 섞여도 침해사고로 남는다.
  assert.equal(of('국방부 해킹으로 개인정보 유출 확인'), '침해사고·유출');
});

test('묶기: 두 글자 회사명과 조사 붙은 이름도 피해자로 인정한다', () => {
  const toss = ["토스 '2차 해킹' 피해…", '토스, 외부 업체 해킹에…', '토스도 해킹 피해…'];
  for (const title of toss) assert.ok(victims(title).has('토스'), title);
  assert.ok(sameIssue(item(toss[0]), item(toss[1])));
  assert.ok(sameIssue(item(toss[0]), item(toss[2])));
  assert.equal(analyze(toss.map((title) => item(title))).length, 1);
  assert.ok(victims('쿠팡 해킹…개인정보 유출').has('쿠팡'));
  // 위치가 분명해도 일반명사는 피해자 이름이 아니다.
  assert.deepEqual([...victims('국내 해킹 피해 급증')], []);
  assert.deepEqual([...victims('카드 정보 유출 확인')], []);
  assert.deepEqual([...victims('개인 정보 유출')], []);
  // '연세대서'의 '서'는 조사로 떼되, '보고서'는 그대로 둔다.
  assert.ok(victims('연세대서 계좌번호 등 개인정보 유출…').has('연세대'));
  assert.ok(sameIssue(item('연세대서 계좌번호 등 개인정보 유출…'), item('연세대, 해킹 정황 있더니 결국 개인정보 유출…')));
  assert.deepEqual([...victims('보고서 해킹 피해 분석')], []);
});

test('묶기: 보다폰/Vodafone 한·영 제목을 같은 사건으로 묶는다', () => {
  const ko = '英 공공·민간 잇단 사이버 공격…최대 이통사 보다폰도 뚫려';
  const en = 'UK Telecommunications Company Vodafone Says Digital Business Hit by a Cyberattack';
  const breach = 'Vodafone data breach exposes customer information';
  for (const title of [ko, en, breach]) assert.ok(victims(title).has('vodafone'), title);
  assert.ok(sameIssue(item(en, { region: '해외' }), item(ko)));
  assert.ok(sameIssue(item(breach, { region: '해외' }), item(ko)));
  assert.equal(analyze([item(en, { region: '해외' }), item(ko)]).length, 1);
  // 다른 회사의 영어 사고 제목과는 섞지 않는다.
  assert.ok(!sameIssue(item('Binance data breach exposes customer information', { region: '해외' }), item(ko)));
  assert.deepEqual([...victims('Vodafone warns of breach risks')], []);
});

test('분류: 대책·결산·핫라인·표준화 신호는 침해사고보다 먼저 본다', () => {
  const of = (title) => analyze([item(title)])[0].category;
  assert.equal(of("일 정부, 들끓는 해킹에 '사이버보안 긴급대책' 발표"), '정책·규제');
  assert.equal(of('[2026결산⑪/보안] AI發 해킹 대중화…'), '동향·수사');
  assert.equal(of('가상자산 거래소 4곳에 해킹 협박 8건…금감원 핫라인 구축'), '정책·규제');
  assert.equal(of('TTA, AI 에이전트 해킹·권한 오남용 대응 국제표준화 추진'), '정책·규제');
  // 실제 사고 기사는 정책 표현이 섞여도 침해사고로 남는다.
  assert.equal(of('쿠팡 개인정보 유출 확인…정부 긴급대책 발표'), '침해사고·유출');
  assert.equal(of('가나다사 해킹 사고…대책회의 개최'), '침해사고·유출');
  assert.equal(of('국방부 해킹으로 개인정보 유출 확인'), '침해사고·유출');
});

test('묶기·분류: 노동부 대책 기사와 금융보안원 조직개편 기사를 갈라 두지 않는다', () => {
  const labor = ['고용노동부, 개인정보 유출 급증에 12개 산하기관 긴급 보안점검', '노동부, 개인정보 유출에 산하기관 대책회의…두 달간 긴급대응'];
  for (const title of labor) {
    assert.ok(victims(title).has('노동부'), title);
    assert.equal(analyze([item(title)])[0].category, '정책·규제', title);
  }
  assert.ok(sameIssue(item(labor[0]), item(labor[1])));
  assert.equal(analyze(labor.map((title) => item(title))).length, 1);
  // 제목에 '조직개편'이 있는 금융보안원 기사는 동향·취약점·해킹 단어가 섞여도 업계 소식이다.
  for (const title of ['금융보안원, 조직개편…AI 보안 동향 대응', '금융보안원 조직개편, 취약점 점검 조직 확대', '금융보안원 조직개편…해킹 대응 조직 신설'])
    assert.equal(analyze([item(title)])[0].category, OTHER, title);
});

test('묶기·분류: 금융보안원 조직개편 실제 제목 3건은 업계·기타 한 이슈, 실제 사고는 따로', () => {
  // 2026-12-29 브리핑에 동향·수사 / 취약점·패치 / 침해사고·유출로 갈라 실렸던 실제 제목이다.
  const titles = [
    '금융보안원, AI 해킹 대응조직 확대…침해사고 조사팀 2배로',
    '금보원, 조직 개편...모의해킹·취약점 분석 평가 본부 신설',
    '금융보안원 2027년 조직개편, 침해조사 2팀·모의해킹 부서 승격',
  ];
  for (const title of titles) {
    assert.equal(analyze([item(title)])[0].category, OTHER, title);
    assert.deepEqual([...victims(title)], [], title);
  }
  // '본부 신설'·'부서 승격'만 있어도 조직 소식이다.
  for (const title of ['금융보안원, 모의해킹 평가 본부 신설', '금융보안원, 모의해킹 부서 승격'])
    assert.equal(analyze([item(title)])[0].category, OTHER, title);
  // 금보원은 금융보안원의 별칭이라 표현이 달라도 한 이슈로 묶인다.
  for (let i = 0; i < titles.length; i++)
    for (let j = i + 1; j < titles.length; j++) assert.ok(sameIssue(item(titles[i]), item(titles[j])), `${titles[i]} / ${titles[j]}`);
  const [one] = analyze(titles.map((title) => item(title)));
  assert.deepEqual([one.category, one.articles.length], [OTHER, 3]);
  // 옛 분류로 저장된 이슈도 다시 묶을 때 한 이슈가 된다.
  const old = ['동향·수사', '취약점·패치', '침해사고·유출'];
  const stored = titles.map((title, n) => ({ id: 'i' + n, title, summary: '', category: old[n], score: 2, level: '참고', cves: [],
    articles: [{ title, source: 'S' + n, region: '국내', link: 'https://x.test/' + n, time: 1000 + n, titleCves: [] }] }));
  const regrouped = regroup(stored, createMatcher(stored.flatMap((i) => i.articles.map((a) => ({ ...a, cves: [], summary: '', weight: 0 })))));
  assert.deepEqual(regrouped.map((i) => [i.category, i.articles.length, i.merged]), [[OTHER, 3, ['i0', 'i1', 'i2']]]);
  // 다른 기관의 조직 소식과는 문구가 같아도 묶지 않는다.
  assert.ok(!sameIssue(item(titles[0]), item('한국은행, AI 해킹 대응조직 확대…침해사고 조사팀 2배로')));
  // 실제 사고 기사는 조직 표현이 섞여도 업계·기타로 빠지지 않고, 조직 소식과도 묶이지 않는다.
  const incident = '금융보안원 해킹으로 개인정보 유출 확인…대응조직 확대';
  for (const title of [incident, '가나다사 개인정보 유출 확인, 조직 개편 발표', '가나다사 해킹 사고 후 본부 신설'])
    assert.equal(analyze([item(title)])[0].category, '침해사고·유출', title);
  assert.ok(victims('금보원 해킹으로 개인정보 유출 확인').has('금융보안원'));
  assert.ok(!sameIssue(item(titles[0]), item(incident)));
  assert.deepEqual(analyze([...titles.map((title) => item(title)), item(incident)]).map((i) => [i.category, i.articles.length]).sort(),
    [[OTHER, 3], ['침해사고·유출', 1]].sort());
});

test('분류: 간담회·긴급소집·전망·순유출·설문은 침해사고가 아니다', () => {
  // 2026-12-30 브리핑에서 전부 침해사고·유출로 실렸던 실제 제목이다.
  const of = (title) => analyze([item(title)])[0];
  assert.equal(of('잇달은 클라우드 보안 사고...과기정통부, 주요 CSP 15곳과 간담회').category, '정책·규제');
  assert.equal(of('정부, 잇단 해킹에 클라우드 업계 긴급소집…"보안 점검 강화"(종합)').category, '정책·규제');
  assert.equal(of('국정원 "내년 \'자율해킹 AI\' 확산…생활가전까지 위협"').category, '동향·수사');
  const london = of('英 런던 20년간 180만명 순유출…선진국 수도 중 최대');
  assert.deepEqual([london.category, london.level], [OTHER, '참고']);
  assert.equal(of('[아이!써치] ② AI 에이전트 이용자 73% "개인정보 유출 우려"').category, '동향·수사');
  // 실제 사고 기사는 간담회·전망·설문 표현이 섞여도 침해사고로 남는다.
  for (const title of [
    '가나다사 해킹으로 개인정보 유출 확인…정부, 업계 간담회 개최',
    '가나다사 해킹 사고…클라우드 업계 긴급소집',
    '가나다사 개인정보 유출 확인…내년에도 위협 확산 우려',
    '가나다사 이용자 개인정보 유출 확인…73% 우려',
    '가나다사 개인정보 순유출 확인',
    '동대문엽기떡볶이, 개인정보 유출 우려···주민번호·계좌번호·비밀번호 포함',
  ]) assert.equal(of(title).category, '침해사고·유출', title);
});

test('묶기: 영어 제목 주체와 약칭·별칭으로 같은 사건을 묶는다', () => {
  // 2026-12-30 브리핑에서 따로 실렸던 실제 제목 쌍이다.
  const pairs = [
    ['PaperCut patches seven flaws exploited in zero-day attacks', 'PaperCut Rolls Out Patches for Exploited Zero-Days'],
    ["Citrix says breach exposed customers' device management credentials", 'Citrix Cloud Service Hacked via Known Apache Vulnerability'],
    ['Google Working to Identify Hacker Who Stole Gemini AI Code', '구글 클라우드 테스트 환경 해킹...제미나이 4 모델 2종 코드 유출'],
    ['의협 홈페이지도 해킹…의사 면허번호·의대까지 유출', '대한의사협회, 홈페이지 해킹으로 회원 이름·면허번호 등 유출'],
    ['의협 홈페이지도 해킹…의사 면허번호·의대까지 유출', '의협, 홈페이지 해킹에 협회원 개인정보 유출'],
    ['동대문엽기떡볶이, 개인정보 유출 우려···주민번호·계좌번호·비밀번호 포함', "'엽떡' 웹 서버 파일 업로드 공격 당했다... 개인정보 유출 가능성"],
    ['한국교육학술정보원 RISS, 개인정보 유출···악성코드 삽입 확인', '학술연구정보서비스도 해킹 피해…회원 개인정보 유출(종합)'],
  ];
  for (const [a, b] of pairs) {
    assert.ok(sameIssue(item(a), item(b)), `${a} / ${b}`);
    assert.equal(analyze([item(a), item(b)]).length, 1, `${a} / ${b}`);
  }
  // 주체가 같아도 사건 유형이 다르면, 약칭이 아닌 연속 부분 이름이면 묶지 않는다.
  assert.ok(!sameIssue(item('Microsoft patches critical flaw in Exchange'), item('Microsoft says breach exposed customer data')));
  assert.ok(!sameIssue(item('PaperCut patches seven flaws exploited in zero-day attacks'), item('Citrix patches seven flaws exploited in zero-day attacks')));
  assert.ok(!sameIssue(item('삼성 해킹으로 개인정보 유출 확인'), item('삼성화재 해킹으로 개인정보 유출 확인')));
});

test('묶기·분류·등급: 2026-12-31 브리핑 실사례', () => {
  // 구글 제미나이 중복 2건은 기존 수정안(피해자 google)이 이미 묶는다.
  assert.ok(sameIssue(item('구글 시험환경 침해로 제미나이 4 모델 2종 코드 유출'), item('구글 해킹으로 제미나이 4 모델 2종 코드 유출')));
  // PaperCut 긴급 2건·주의 1건은 영문 첫 낱말과 페이퍼컷 음차 별칭으로 한 이슈가 된다.
  const papercut = ['PaperCut NG/MF 취약점 3건, 실제 악용 확인', 'PaperCut MF 취약점, 실제 악용 확인 (CVE-2026-160619)',
    '페이퍼컷 인쇄관리 서버서 취약점 연계 공격 확인…보안 결함 7건 긴급 수정'];
  assert.equal(analyze(papercut.map((title) => item(title))).length, 1);
  // 주체가 같아도 사건 유형이 다르면 묶지 않는다.
  assert.ok(!sameIssue(item('PaperCut 취약점 3건, 실제 악용 확인'), item('페이퍼컷 해킹으로 개인정보 유출 확인')));
  const of = (title, extra) => analyze([item(title, extra)])[0];
  // 안랩 출시 기사는 기존 수정안이 이미 업계·기타로 잡는다.
  assert.equal(of("안랩, 피지컬 AI 시대 로봇 보안 시장 공략…‘안랩 EPS for ROS’ 출시").category, OTHER);
  assert.equal(of('시큐어링크, AI 기반 개인정보보호·정보유출방지 시장 공략').category, OTHER);
  assert.equal(of("네이버·카카오 등 '정보유출·서비스 장애 면책' 약관 고친다").category, '정책·규제');
  assert.equal(of('대학 연쇄 해킹에 홍익대, 통합로그인 이중인증 전면 의무화').category, '정책·규제');
  assert.equal(of('마인드로직 "대학 멀티LLM 개인정보 유출 無, 별도 DB 분리"').category, OTHER);
  assert.equal(of('[분석] 잇따른 국내 해킹, 원인은 무엇인가…KISA가 분석한 랜섬웨어·정보유출 5대 침해 유형').category, '동향·수사');
  assert.equal(of('AI 해킹 시대, 보안 솔루션 도입 우선 순위는?…').category, '동향·수사');
  // 실제 유출 기사는 시장 공략·약관·의무화·분석 표현이 섞여도 침해사고로 남는다.
  for (const title of [
    '가나다사 개인정보 유출 확인…보안 시장 공략 나선다',
    '가나다사 해킹 사고…정보유출 면책 약관 고친다',
    '가나다대 개인정보 유출…통합로그인 이중인증 전면 의무화',
    '[분석] 가나다사 개인정보 유출 확인, 원인은 무엇인가',
    '가나다사 개인정보 유출 확인…솔루션 도입 우선 순위는',
  ]) assert.equal(of(title).category, '침해사고·유출', title);
  // 대규모 영향과 해킹 끝 운영 종료는 최소 주의다.
  assert.deepEqual([of('이탈리아 금융권 IT 위탁사 해킹…금융사 약 30곳 영향 추정').level], ['주의']);
  assert.equal(of('두 달 새 해킹만 세 차례…이니시아, 결국 블록체인 운영 종료').level, '주의');
  assert.equal(of('가나다사 해킹…피해액 680만달러').level, '주의');
  // 소규모 영향, 해킹 없는 운영 종료, 해커 주장만으로는 올리지 않는다.
  assert.equal(of('가나다 위탁사 해킹…금융사 약 3곳 영향 추정').level, '참고');
  assert.equal(of('가나다사, 결국 블록체인 운영 종료').level, '참고');
  assert.equal(of('해커, 가나다사 680만달러 피해 주장').level, '참고');
});

test('묶기·분류: 2027-01-01 브리핑 실사례', () => {
  // 라이브에서 확인한 실제 제목이다. 영어끼리 일부는 기존 수정안도 묶었지만 한·영 연결은 못 했다.
  const groups = [
    ['CISA Flags 8 Actively Exploited Flaws in Trellix HX, VMware vCenter, and PaperCut',
      '트렐릭스·페이퍼컷·VM웨어 결함 실제 공격에 쓰였다... CISA, 8건 조치 기한 못박아',
      'Third VMware vCenter Flaw Flagged as Exploited in Two Months'],
    ['구글 이어 앤트로픽도 해킹 표적... 아모데이 CEO “내년 보안을 최우선으로”',
      'Anthropic confirms failed cyberattacks amid Google AI breach',
      'Anthropic Also Faced Cyberattack Similar to One That Led to Google’s Gemini 4 Code Theft'],
    ['美 NSA, “P-256·DSA 등 조속히 PQC 전환해야”... AI 해킹 위협에 취약한 암호화 알고리즘 지목',
      'US Government Names Crypto Algorithms at Risk From AI Discoveries',
      'NSA, CISA Urge Immediate Action on 3 Cryptographic Systems After AI Discoveries'],
    ['Zoho confirms data breach after hackers compromise employee accounts',
      'Zoho Customer Data Exfiltrated in Social Engineering Attack'],
    ['Halo Service Solutions HaloPSA Authentication Bypass Vulnerability (CVE-2026-160777)',
      'AI-Assisted Hackers Abused HaloPSA Ticket API Weeks Before Halo2Shell Disclosure'],
  ];
  for (const titles of groups) assert.equal(analyze(titles.map((title) => item(title))).length, 1, titles.join(' / '));
  // 주체가 같아도 패치 소식과 유출 사고는 묶지 않고, 흔한 동사만 겹쳐도 묶지 않는다.
  for (const [a, b] of [
    ['Microsoft patches critical flaw in Exchange', 'Microsoft says breach exposed customer data'],
    ['Zoho patches critical flaw', 'Zoho confirms data breach after hackers compromise employee accounts'],
    ['Acme confirms data breach', 'Globex confirms data breach'],
  ]) assert.ok(!sameIssue(item(a), item(b)), `${a} / ${b}`);
  const of = (title) => analyze([item(title)])[0].category;
  assert.equal(of(groups[2][0]), '정책·규제');
  assert.equal(of(groups[2][1]), '정책·규제');
  assert.equal(of(groups[2][2]), '정책·규제');
  assert.equal(of('[송년뉴스⑮] “북한, 시스템 아닌 사람 ‘신뢰’ 해킹한다”'), '동향·수사');
  assert.equal(of('[뚫는AI 막는AI] ⑤ AI 해커는 AI로 잡는다…사이버 방어 대전환'), '동향·수사');
  assert.equal(of('[뚫는AI 막는AI] ① 제조업 해킹 공포…반도체 공장 멈추면 시간당 1천억대 손실'), '동향·수사');
  // 금융 결산은 기존 수정안의 결산 패턴이 이미 동향·수사로 잡는다.
  assert.equal(of('[2026 금융 결산] 수장 교체·AI 해킹·금리 3연속 인상… ‘3중 파고’ 맞은 2026 금융권'), '동향·수사');
  assert.equal(of(groups[3][1]), '침해사고·유출');
  assert.equal(of('[단독] 현대차·기아 협력사, 다크웹에 등장…해커 “5.3TB 데이터 탈취” 주장'), '침해사고·유출');
  assert.equal(of('동대문엽기떡볶이 웹서버 해킹…치명적 IIS 취약점 악용, 주민등록번호 유출 가능성'), '침해사고·유출');
  assert.equal(of('ZeroTier Discloses Breach Linked to Suspected Zero-Day, Urges Users to Recreate Networks'), '침해사고·유출');
  assert.equal(of('에프원시큐리티, 과기정통부 ‘우수 기업부설연구소’ 재지정…AI 보안 기술 개발 확대'), OTHER);
  assert.equal(of('[송년뉴스㉓] 정보보호 공시 의무, 전체 상장사로 확대 ··· 보안 거버넌스 강화'), '정책·규제');
  assert.equal(of(groups[4][1]), '취약점·패치');
  // 실제 유출·악용 기사는 정책·기획·수상 표현이 섞여도 제자리에 남는다.
  for (const [title, category] of [
    ['가나다사 개인정보 유출 확인…PQC 전환 권고', '침해사고·유출'],
    ['암호 알고리즘 취약점 악용 확인…실제 공격', '취약점·패치'],
    ['[송년뉴스] 가나다사 개인정보 유출 확인', '침해사고·유출'],
    ['[뚫는AI 막는AI] 가나다사 해킹 사고 확인', '침해사고·유출'],
    ['가나다사 개인정보 유출 확인…우수 기업부설연구소 재지정', '침해사고·유출'],
    ['Microsoft patches flaw that could lead to data breach', '취약점·패치'],
    ['가나다사 해킹 방지 패치…개인정보 유출 방지', '취약점·패치'],
    ['아이폰 정보탈취 악성코드 ‘P7’, 로고에 공격 서버 주소 숨겨', '악성코드·공격'],
    ['데이터 탈취 악성코드 분석', '악성코드·공격'],
  ]) assert.equal(of(title), category, title);
  // 옛 분류로 저장된 이슈도 다시 묶을 때 한 이슈가 되고, 바이라인이 남은 요약도 정리된다.
  const stored = groups[2].map((title, n) => ({ id: 'n' + n, title, summary: '(서울=연합뉴스) 홍길동 기자 = 본문이다.',
    category: ['침해사고·유출', OTHER, OTHER][n], score: 2, level: '참고', cves: [],
    articles: [{ title, source: 'S' + n, region: '국내', link: 'https://x.test/n' + n, time: 1000 + n, titleCves: [] }] }));
  const regrouped = regroup(stored, createMatcher(stored.flatMap((i) => i.articles.map((a) => ({ ...a, cves: [], summary: '', weight: 0 })))));
  assert.deepEqual(regrouped.map((i) => [i.category, i.articles.length, i.summary]), [['정책·규제', 3, '본문이다.']]);
});

test('소개문: 바이라인을 떼어 낸다', () => {
  const xml = '<rss><channel><item><title>가</title><link>https://a.test/1</link><description>| 내외경제TV=정동진 기자 | 개인정보가 유출됐다.</description></item></channel></rss>';
  assert.equal(parseRss(xml, src)[0].summary, '개인정보가 유출됐다.');
  assert.equal(excerpt('| 내외경제TV=정동진 기자 | 개인정보가 유출됐다.'), '개인정보가 유출됐다.');
  // 연합뉴스식 바이라인은 수집·표시·이슈 요약에서 모두 떼고, '기자 =' 뒤 본문은 남긴다.
  const yonhap = '(서울=연합뉴스) 홍길동 기자 = 개인정보가 유출됐다. 회사는 조사 중이다.';
  const xml2 = `<rss><channel><item><title>가</title><link>https://a.test/1</link><description>${yonhap}</description></item></channel></rss>`;
  assert.equal(parseRss(xml2, src)[0].summary, '개인정보가 유출됐다. 회사는 조사 중이다.');
  assert.equal(excerpt(yonhap), '개인정보가 유출됐다. 회사는 조사 중이다.');
  assert.equal(excerpt('(부산=연합뉴스) 김철수·이영희 기자 = 피해액은 1+1=2억원으로 집계됐다.'), '피해액은 1+1=2억원으로 집계됐다.');
  assert.equal(analyze([item('가나다사 개인정보 유출 확인', { summary: yonhap })])[0].summary, '개인정보가 유출됐다. 회사는 조사 중이다.');
  // 특파원·통신원 형태도 뗀다(2026-12-31 브리핑 잔존 사례).
  for (const byline of ['(샌프란시스코=연합뉴스) 권영전 특파원 = ', '(파리=연합뉴스) 김정은 특파원 = ', '(서울=연합뉴스) 홍길동 통신원 = '])
    assert.equal(excerpt(`${byline}개인정보가 유출됐다.`), '개인정보가 유출됐다.', byline);
  // 2027-01-01 라이브에 남은 형태(여러 기자 이름, 특파원)도 떼고, 대괄호·앞머리 태그 변형도 뗀다.
  for (const byline of ['(서울=연합뉴스) 송정은 임성호 기자 = ', '(서울=연합뉴스) 한지훈 채새롬 이도흔 기자 = ',
    '(브뤼셀=연합뉴스) 현윤경 특파원 = ', '[서울=연합뉴스] 홍길동 기자 = ', '[종합] (서울=연합뉴스) 홍길동 기자 = '])
    assert.equal(excerpt(`${byline}개인정보가 유출됐다.`), '개인정보가 유출됐다.', byline);
});
