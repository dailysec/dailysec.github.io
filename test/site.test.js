import { addPooled, mergePool } from '../src/pool.js';
import { plan } from '../scripts/when.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { XMLParser, XMLValidator } from 'fast-xml-parser';
import { analyze } from '../src/analyze.js';
import { schedule, slimEol, toIcs } from '../src/reference.js';
import { parseList, zdnet } from '../src/archive.js';
import { finGroup } from '../src/fin-groups.js';
import { chains } from '../src/chains.js';
import { LEVEL_SERIES, plot } from '../src/chart.js';
import { industry } from '../src/industry.js';
import { gist } from '../src/gist.js';
import { incidentsPage } from '../src/tools.js';
import { atHome, cases, company, group, periods } from '../src/report.js';
import { csv } from '../src/report-page.js';
import { checkLinks } from '../scripts/check-links.js';
import { categorize, createMatcher, regroup, victims } from '../src/analyze.js';
import { parseRss, wanted } from '../src/collect.js';
import { excerpt } from '../src/facts.js';
import { activity } from '../src/actors.js';
import { caseFiles, timeline } from '../src/case-pages.js';
import { productFiles } from '../src/products.js';
import { label, productsOf } from '../src/vendors.js';
import { buildSite } from '../src/site.js';
import { dayCalendar } from '../src/day-calendar.js';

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
    assert.deepEqual(checkLinks(to).bad, []);
    const read = (f) => readFileSync(join(to, f), 'utf8');
    assert.deepEqual(readdirSync(to).sort(), ['.nojekyll', '2026-01-01.html', '2026-01-02.html', '2026-01-03.html', '404.html', 'about.html', 'actors.html', 'ai-about.html', 'ai-archive.html', 'ai-feed.xml', 'ai-search.json', 'ai-trends.html', 'ai.html', 'ai.js', 'app.js', 'archive.html', 'cal.js', 'calendar.html', 'calendar.ics',
      'domestic.xml', 'eol.json', 'feed.xml', 'feeds', 'fin-about.html', 'fin-feed.xml', 'fin-recent.html', 'fin.html', 'glossary.html', 'icon.svg', 'incidents.html', 'index.html', 'kev.json', 'lib', 'manifest.webmanifest', 'my.html', 'products.html', 'report-2026-01.html', 'report-data', 'report.html', 'respond.html', 'search.json', 'sector.xml', 'style.css', 'tools.js', 'trends.html', 'urgent.xml', 'vendors.js', 'vulns.xml']);
    assert.match(read('index.html'), /<h1>1월 3일/);
    assert.match(read('index.html'), /이전 보도 <a href="2026-01-01\.html#i-/);
    assert.match(read('2026-01-02.html'), /2026-01-01\.html" rel="prev">.*2026-01-03\.html" rel="next"/);
    // 날짜 화면에는 달력이 있고, 달력을 움직이는 파일을 함께 부른다.
    assert.match(read('index.html'), /<a href="2026-01-01\.html" aria-label="1월 1일 목요일, 1건">1<\/a>/);
    assert.match(read('index.html'), /src="cal\.js"/);
    assert.ok(!read('about.html').includes('cal.js'));
    for (const f of readdirSync(to).filter((x) => x.endsWith('.html'))) {
      assert.match(read(f), /noindex/);
      assert.ok(!/ style=| on\w+="|<취약점>|undefined|NaN/.test(read(f)), f);
    }
    // 두 서비스를 오가는 메뉴는 모든 화면에 있다.
    for (const f of readdirSync(to).filter((x) => x.endsWith('.html'))) assert.match(read(f), new RegExp(f.startsWith('ai') ? 'href="ai\\.html" aria-current="true">AI 브리핑' : f.startsWith('fin') ? 'href="fin\\.html" aria-current="true">금융·신용' : 'href="\\./" aria-current="true">보안 브리핑'), f);
    assert.equal(JSON.parse(read('search.json')).length, 2);
    // 리포트: 이틀에 걸친 같은 취약점은 한 건이고, 화면과 내려받는 자료의 숫자가 같다.
    const report = JSON.parse(read('report-data/report.json'));
    assert.deepEqual([report.summary['긴급 이슈'], report.issues.length, report.daily.length], [1, 1, 3]);
    assert.match(read('report.html'), /<dt>긴급 이슈<\/dt><dd>1<small>/);
    assert.match(read('report.html'), /class="pdf" href="report\.pdf" download="보안동향보고_2025-12-28_2026-01-03\.pdf"/);
    assert.match(read('report-data/report-issues.csv'), /^\ufeff"중요도",/);
    // 그래프: 이슈가 없는 날도 자리를 차지하고, 막대는 그날 브리핑으로 연결된다.
    assert.match(read('trends.html'), /<a href="2026-01-01\.html" aria-label="1월 1일[^"]*: 긴급 1건, 주의 0건"/);
    assert.match(read('2026-01-02.html'), /aria-label="1월 2일[^"]*: 긴급 0건, 주의 0건" aria-current="date"/);
    assert.match(read('report.html'), /<table class="counts">/);
    for (const f of ['feed.xml', 'urgent.xml', 'domestic.xml', 'sector.xml', 'vulns.xml', 'feeds/microsoft.xml']) assert.equal(XMLValidator.validate(read(f)), true);
    assert.ok(!read('index.html').includes('조건에 맞는 이슈가 없습니다'));
    assert.match(read('index.html'), /긴급 취약점/);
    assert.ok(!read('2026-01-01.html').includes('먼저 할 일'));
    // 외부 조회는 검색 화면에서만 허용한다.
    for (const f of readdirSync(to).filter((x) => x.endsWith('.html'))) assert.equal(read(f).includes('cveawg.mitre.org'), f === 'archive.html', f);
    const urgent = new XMLParser().parse(read('urgent.xml')).rss.channel.item;
    assert.equal(urgent.length, 2);
    assert.match(urgent[0].link, /2026-01-03\.html#i-/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('지난 기사 목록 읽기: 날짜, 제목, 소개문', () => {
  const source = { name: 'A', region: '국내', weight: 0, kind: '언론' };
  const li = (inner) => `<li class="item"><a href="/news/articleView.html?idxno=7"><img src="x"></a><h2><a href="/news/articleView.html?idxno=7">장비 취약점 &amp; CVE-2026-11111</a></h2><p class="altlist-summary">소개문</p>${inner}</li>`;
  const [a, ...rest] = parseList(`<ul>${li('<em>12-08 19:45</em>')}${li('')}</ul>`, source, 'https://x.test/news/articleList.html', '2026');
  assert.equal(rest.length, 0);
  assert.deepEqual([a.title, a.summary, a.link, a.time, a.cves], ['장비 취약점 & CVE-2026-11111', '소개문', 'https://x.test/news/articleView.html?idxno=7', Date.parse('2026-12-08T19:45:00+09:00'), ['CVE-2026-11111']]);
  const [z] = zdnet('<div class="newsPost"><a href="/view/?no=20261208120000"><h3>제목</h3> <p>글</p></a><p class="byline"><span>2026.12.08 AM 12:10</span></p>', source);
  assert.equal(z.time, Date.parse('2026-12-08T00:10:00+09:00'));
});

test('리포트: 기간, 묶기, 국내외 구분, CSV', () => {
  const days = Array.from({ length: 20 }, (_, n) => ({ date: `2026-12-${String(20 - n).padStart(2, '0')}`, issues: [] }));
  assert.deepEqual(periods(days).map((p) => [p.key, p.from, p.to]), [['report', '2026-12-14', '2026-12-20'], ['report-2026-12', '2026-12-01', '2026-12-20'], ['report-2026-12-07', '2026-12-07', '2026-12-13'], ['report-2026-11-30', '2026-11-30', '2026-12-06']]);
  const issue = (id, cves, score) => ({ id, title: id, cves, score, level: '긴급', category: '취약점·패치', articles: [{ title: id, time: 1 }] });
  // 여러 취약점을 다룬 기사가 서로 다른 취약점을 한 건으로 이어 붙이지 않는다.
  const list = group([{ date: '2026-12-02', issues: [issue('a', ['C1'], 9), issue('b', ['C2'], 8)] }, { date: '2026-12-01', issues: [issue('c', ['C1', 'C2'], 7)] }], () => []);
  assert.deepEqual(list.map((g) => g.list.length), [2, 1]);
  const at = (title, summary = '', region = '국내') => atHome({ i: { title, summary, articles: [{ region }] } });
  assert.ok(at('국내 화장품 쇼핑몰 해킹 정황…중국 해커 주장'));
  assert.ok(at('NHN 자회사 와플랫도 해킹', '일본 계열사 테코러스에 이어 와플랫도 해킹됐다.'));
  assert.ok(!at('NHN 일본 계열사 테코러스도 해킹'));
  assert.deepEqual([at('가나다몰 해킹'), at('일본 서점 해킹'), at('가나다 해킹', '미국 법인 서버가 뚫렸다.'), at('Acme breach', '', '해외')], [true, false, false, false]);
  const list2 = ['크레버스, 위탁업체 메타엠 해킹으로 개인정보 유출', '그린피스도 메타엠 해킹 피해', '메타엠 해킹 추가 공지', '소개팅 앱 아만다 해킹 피해 확대', '아만다, 비회원 정보까지 유출'].map((title) => ({ title, summary: '' }));
  const [c, ...others] = chains(list2);
  assert.deepEqual([c.vendor, c.victims.length, c.origin.title, others.length], ['메타엠', 2, '메타엠 해킹 추가 공지', 0]);
  assert.equal(company('티머니모빌리티도 해킹…결제내역 유출'), '티머니모빌리티');
  assert.equal(csv([['=1+1', 'a"b', -3]]), '\ufeff"\'=1+1","a""b","-3"\r\n');
});

test('일정: 정기 패치 날짜, 지원 종료, 조치 기한, 달력 파일', () => {
  const eol = slimEol([{ name: 'php', label: 'PHP', category: 'lang', aliases: [], releases: [{ label: '8.2', eolFrom: '2026-12-31', eoesFrom: null, isEol: false }, { label: '5.2', eolFrom: '2011-01-06', isEol: true }] },
    { name: 'windows-server', label: 'Microsoft Windows Server', category: 'os', releases: [{ label: '2016', eolFrom: '2027-01-12', eoesFrom: '2030-01-08', isEol: false }, { label: '2012', eolFrom: '2023-10-10', eoesFrom: '2026-10-13', isEol: true }] },
    { name: 'iphone', label: 'iPhone', category: 'device', releases: [{ label: 'X', eolFrom: '2027-01-01', isEol: false }] }]);
  assert.deepEqual(eol.map((p) => [p.n, p.r.length]), [['php', 1], ['windows-server', 2]]);
  const list = schedule({ today: '2026-12-20', days: 60, eol, kev: [{ c: 'CVE-1', p: 'Acme', d: '2026-12-25' }, { c: 'CVE-2', p: 'Acme', d: '2026-12-19' }] });
  // 미국 1월 둘째 화요일은 12일, 셋째 화요일은 19일이다.
  assert.deepEqual(list.map((e) => [e.date, e.type]), [['2026-12-25', 'CISA 조치 기한'], ['2026-12-31', '지원 종료'], ['2027-01-12', '지원 종료'], ['2027-01-13', '정기 패치'], ['2027-01-20', '정기 패치'], ['2027-02-10', '정기 패치'], ['2027-02-17', '정기 패치']]);
  assert.match(list[4].title, /분기/);
  assert.match(list[6].title, /월간/);
  const ics = toIcs(list, Date.parse('2026-12-20T00:00:00Z'));
  assert.ok(ics.split('\r\n').every((l) => Buffer.byteLength(l) <= 75));
  assert.equal(ics.match(/BEGIN:VEVENT/g).length, 7);
  assert.equal(new Set(ics.replace(/\r\n /g, '').match(/UID:.*/g)).size, 7);
  assert.deepEqual(schedule({ today: '2026-12-20', days: 10 }), []);
});

test('영어 제목의 우리말 설명은 확인된 값만 쓰고, 취약한 제품이 아닌 회사는 적지 않는다', () => {
  const v = (title, more = {}) => gist({ title, category: '취약점·패치', cves: [], exploited: [], reasons: [], ...more });
  assert.equal(v('SonicWall Fixes SMA 1000 Flaw After Suspected Attacks'), '소닉월 취약점, 패치 나옴');
  assert.equal(v('Google Finds Critical Linux Kernel Flaw', { exploited: ['x'] }), '리눅스 취약점, 실제 공격에 쓰인 것 확인');
  assert.equal(v('Cisco Finesse Server-Side Request Forgery Vulnerability'), '');
  assert.equal(v('Apache Warns of Critical Submarine Vulnerability With No Patch Planned'), '');
  assert.equal(v('소닉월 취약점 패치'), '');
  const b = (title) => gist({ title, category: '침해사고·유출', facts: { status: '피해 확인', scale: { text: '1,450만명', basis: '발표 기준' } } });
  assert.equal(b('Abbott Data Breach Impacts 14.5 Million People'), 'Abbott 해킹·유출 사고, 피해 확인, 1,450만명(발표 기준)');
  assert.equal(b('Japanese cybersecurity giant Confirms Breach'), '');
});

test('다른 회사 해킹의 여파로 피해를 본 회사를 그 회사와 합치지 않는다', () => {
  assert.equal(company('나이스정보통신 해킹 여파…온통대전 카드정보 유출'), '온통대전');
  assert.notEqual(company('NHN클라우드 해킹 여파 확산…페이코 606만명 유출'), 'NHN클라우드');
});

test('유출 사고 화면은 같은 회사의 후속 기사를 한 줄에 묶는다', () => {
  const mk = (id, title) => ({ id, title, summary: '', category: '침해사고·유출', level: '주의', score: 5, cves: [], exploited: [], reasons: [], facts: { status: '피해 확인', flags: [], scale: null, leaked: [] }, articles: [{ title, link: 'https://a.kr/' + id, region: '국내' }] });
  const days = [{ date: '2026-12-02', issues: [mk('b', '테이블오더 1위 티오더 해킹... 점주 계정 유출')] }, { date: '2026-12-01', issues: [mk('a', '티오더 해킹, 가맹점 비밀번호 유출'), mk('c', '풀무원 해킹, 개인정보 유출')] }];
  const list = cases(days, () => []);
  assert.equal(list.length, 2);
  const html = incidentsPage(list);
  assert.equal(html.split('<tr data-status').length - 1, 2);
  assert.match(html, /이어진 소식 1건/);
  assert.match(html, /2026-12-01\.html#i-a/);
  assert.match(html, /2026-12-02\.html#i-b/);
});

test('업종은 피해를 본 곳을 기준으로 나누고, 모르면 미분류로 둔다', () => {
  const of = (title, summary = '') => industry({ title, summary });
  assert.deepEqual(['현대카드, 개인정보 유출 정황', '풀무원 해킹…계좌번호 유출', '숭실대, NHN클라우드 해킹 여파로 유출', '그린피스도 메타엠 해킹 피해', '바른손카드 또 털렸다... 축의금 계좌번호 유출', '삼성화재 위탁업체 메타엠 해킹'].map((x) => of(x)),
    ['금융·결제', '유통·소비재', '교육', '종교·시민단체', '유통·소비재', '금융·결제']);
  assert.equal(of('가나다 해킹', '가나다에서 개인정보가 유출됐다.'), '미분류');
  assert.equal(of('가나다 해킹', '알뜰폰 사업자 가나다에서 개인정보가 유출됐다.'), 'IT·통신');
});

test('검색은 띄어쓰기와 우리말·영어 표기가 달라도 찾는다', () => {
  const code = readFileSync(new URL('../web/app.js', import.meta.url), 'utf8');
  const part = code.slice(code.indexOf('const escapeRe'), code.indexOf('\n', code.indexOf('const matcher')));
  const matcher = new Function('ALIASES', `${part}; return matcher;`)([['microsoft', '마이크로소프트', 'ms', '엠에스'], ['apple', '애플'], ['samsung', '삼성']]);
  assert.ok(matcher('개인정보유출')('롯데온 개인정보 유출'));
  assert.ok(matcher('랜섬웨어')('new ransomware attack'));
  assert.ok(matcher('phishing')('피싱 메일 주의'));
  assert.ok(matcher('MS 취약점')('microsoft fixes critical flaws'));
  assert.ok(matcher('supply chain')('공급망 공격'));
  assert.ok(!matcher('ms')('problems found'));
  assert.ok(!matcher('ms')('효성에프엠에스 해킹') && !matcher('apple')('erp 애플리케이션 서버') && matcher('apple')('애플, 보안 업데이트'));
  assert.ok(matcher('삼성')('삼성증권 고객정보 유출') && matcher('유출')('고객정보유출 확인'));
  assert.ok(!matcher('개인정보유출')('개인정보 보호'));
});

test('제품별 페이지: 이슈, 악용 취약점, 지원 종료일을 모으고 알려 줄 것이 없는 제품은 만들지 않는다', () => {
  const issue = { id: 'x1', title: '포티넷 <장비> 취약점', level: '긴급', category: '취약점·패치', cves: [], exploited: [], reasons: [], articles: [{ title: '포티넷 <장비> 취약점' }] };
  const ref = { kev: [{ c: 'CVE-2026-1', p: 'Cisco IOS', a: '2026-12-01', d: '2026-12-20', r: 1 }], eol: [{ n: 'fortios', l: 'FortiOS', r: [['7.2', '2027-03-31', '', 0], ['6.0', '2020-01-01', '', 1]] }] };
  const files = new Map(productFiles([{ date: '2026-12-20', issues: [issue] }], ref));
  assert.deepEqual([...files.keys()].sort(), ['product-cisco.html', 'product-fortinet.html', 'products.html']);
  assert.match(files.get('product-fortinet.html'), /2026-12-20\.html#i-x1">포티넷 &#60;장비&#62; 취약점/);
  assert.match(files.get('product-fortinet.html'), /FortiOS 7\.2<\/th><td>2027-03-31<\/td><td>101일/);
  assert.ok(!files.get('product-fortinet.html').includes('FortiOS 6.0'));
  assert.match(files.get('product-cisco.html'), /CVE-2026-1<\/a><\/th><td>Cisco IOS<\/td><td>2026-12-01<\/td><td>악용/);
  assert.equal(label(['fortinet', '포티넷']), '포티넷(Fortinet)');
  const of = (title) => productsOf({ articles: [{ title }], cves: [] }).map((n) => n[0]);
  assert.deepEqual([of('Cisco IOS and IOS XE 취약점'), of('iOS 27 업데이트'), of('가나다 해킹'), of('ERP 애플리케이션 서버, 쿠도커뮤니케이션·효성에프엠에스·삼성증권 해킹'), of('한국엠에스 윈도우, 삼성 갤럭시')], [['cisco'], ['apple'], [], [], ['microsoft', 'windows', 'samsung']]);
});

test('사고 경과: 오래된 보도부터 늘어놓고 규모가 다르면 알리며, 보도가 하나뿐이면 만들지 않는다', () => {
  const issue = (id, title, n) => ({ id, title, summary: '', cves: [], exploited: [], reasons: [], category: '침해사고·유출', articles: [{ title, source: '매체', link: 'https://x.test/' + id, time: n }], facts: { status: '피해 확인', flags: [], leaked: ['연락처'], scale: { text: n + '만 명', basis: '회사 발표', n: n * 1e4 } } });
  const make = (i, date) => ({ i, date, since: date, f: i.facts, title: i.title, leaked: ['연락처'], home: true, industry: '유통', seen: [{ i, date }], more: [] });
  const e = make(issue('b', '가나몰 <해킹> 20만 명', 20), '2026-12-20');
  e.more.push(make(issue('a', '가나몰 해킹 10만 명', 10), '2026-12-18'));
  assert.deepEqual(timeline(e).map((x) => x.i.id), ['a', 'b']);
  const [[name, html], ...rest] = caseFiles([e, make(issue('c', '다라사 해킹', 1), '2026-12-19')]);
  assert.deepEqual([name, rest.length], ['case-a.html', 0]);
  assert.match(html, /규모가 다릅니다: 10만 명, 20만 명/);
  assert.ok(!html.includes('<해킹>') && !/ style=|undefined|NaN/.test(html));
});

test('공격 조직: 이름이 나온 기사만 모으고 비슷한 낱말은 잡지 않는다', () => {
  const day = (...titles) => [{ date: '2026-12-20', issues: titles.map((title, n) => ({ id: 'i' + n, title, summary: '', category: '침해사고·유출', articles: [{ title }] })) }];
  assert.deepEqual(activity(day('Akira ransomware gang', '랜섬웨어 조직 아키라 단속')).map((a) => [a.name, a.list.length]), [['아키라(Akira)', 2]]);
  assert.deepEqual(activity(day('Google Play Store 악성 앱', '의료기관 병원 건라벨 오류', 'Eclopse tool')), []);
});

test('링크 검사: 없는 파일, 없는 위치, 겹친 id를 찾는다', () => {
  const dir = mkdtempSync(join(tmpdir(), 'links-'));
  writeFileSync(join(dir, 'a.html'), '<p id="x"></p><p id="x"></p><a href="b.html#y">1</a><a href="c.html">2</a><a href="#x">3</a><a href="https://x.test/">4</a><a href="report.pdf">5</a>');
  writeFileSync(join(dir, 'b.html'), '<p id="z"></p>');
  const { links, bad } = checkLinks(dir);
  assert.deepEqual([links, bad.length], [4, 3]);
});

test('같은 회사의 사고는 제목이 달라도 묶고, 이름 조각이나 여파 기사는 묶지 않는다', () => {
  const art = (title, n, source = '가') => ({ title, source, region: '국내', kind: '언론', link: 'https://x.test/' + n, time: 1e12 + n, titleCves: [] });
  const of = (title, n) => analyze([{ ...art(title, n), summary: '', cves: [], weight: 0 }])[0];
  const run = (...titles) => { const list = titles.map(of); return regroup(list, createMatcher(list.flatMap((i) => i.articles.map((a) => ({ ...a, cves: [] }))))).map((i) => i.articles.length).sort(); };
  assert.deepEqual(run('코웨이 해킹으로 고객 개인정보 유출', '코웨이, 고객 7만8000명 개인정보 유출'), [2]);
  assert.deepEqual(run('한미약품 해킹으로 개인정보 유출', '한미약품그룹, 해킹으로 주주 정보 유출'), [2]);
  assert.deepEqual(run('DHL코리아, 두 차례 해킹 피해', '레고랜드 코리아, 추가 해킹 피해 확인'), [1, 1]);
  assert.deepEqual(run('숭실대, NHN클라우드 해킹 여파로 개인정보 유출', 'NHN클라우드 해킹 여파 인크로스도 피해'), [1, 1]);
  assert.deepEqual([...victims('테이블오더 1위 티오더 해킹... 점주 계정 유출')], ['티오더']);
  assert.deepEqual(run('한국가나공사, 1만5,602명 개인정보 유출 확인', '한국가나공사, 고객·임직원 정보 유출...전산시스템 3곳 뚫려'), [2]);
  assert.equal(victims('가나은행·다라은행 개인정보 유출').size, 0);
  for (const t of ['TeamCity Vulnerability Exploited One Day After Disclosure', 'Vendor Details Eight Exploited MiCollab Flaws', 'Azure Flaws Under Active Exploitation']) assert.ok(of(t, 5).reasons.includes('실제 공격 보도'), t);
  assert.ok(!of('Exploits and vulnerabilities in Q3 2026', 6).reasons.includes('실제 공격 보도'));
  // 묶어도 중요도가 내려가지 않고, 옛 주소를 기억한다.
  const a = { ...of('가나다몰 해킹으로 개인정보 유출', 1), score: 9, level: '긴급' }, b = of('가나다몰, 고객 정보 유출', 2);
  const [one] = regroup([a, b], () => true);
  assert.deepEqual([one.level, one.id, one.merged], ['긴급', a.id, [a.id, b.id]]);
  assert.equal(of('미 특허상표청, 서버 침입 확인', 3).category, '침해사고·유출');
  assert.equal(of('가나다, 침입탐지 시스템 출시', 4).category, '업계·기타');
});

test('종합지에서 보안 기사만 고르고, 면마다 다른 주소 꼬리표를 떼어 낸다', () => {
  const pick = (title, s = { only: true }) => wanted(s, { title });
  assert.ok(pick('한수원, 직원 정보 일부 유출') && pick('고객·임직원 정보 유출...전산시스템 3곳 뚫려') && pick('우리금융, 정보보호센터 신설'));
  assert.ok(!pick('반도체 핵심 기술 유출한 일당') && !pick('하늘길 뚫려 관광객 급증') && !pick('[표] 해킹 관련주', { only: true, skip: '^\\[표' }));
  const xml = '<rss><channel><item><title>가</title><link>https://www.yna.co.kr/view/AKR1?section=industry/all</link></item></channel></rss>';
  assert.equal(parseRss(xml, {})[0].link, 'https://www.yna.co.kr/view/AKR1');
});

test('분류: 수상·행사·정리 기사는 업계 소식, 상장사 해킹과 취약점 공격은 제자리', () => {
  const of = (title) => categorize([{ title }]);
  for (const t of ['가나다, 과기정통부 장관상 수상', '⚡ Recap: IIS 0-Day, iPhone Spyware and More', '가나다, 11일 코스닥 상장... 공모 흥행']) assert.equal(of(t), '업계·기타', t);
  assert.equal(of('[단독] 코스닥 상장사 가나다 해킹…개인정보 유출'), '침해사고·유출');
  assert.equal(of('닷넷 결함 공격 하루 새 5배로'), '취약점·패치');
  assert.equal(of('Microsoft Patch Tuesday: December 2026'), '취약점·패치');
  assert.equal(of('Police Seize 300 Servers in Ransomware Takedown'), '동향·수사');
});

test('국내 유출이 확인되면 주의까지만 올리고, 나라가 달라도 회사와 CVE가 같으면 묶는다', () => {
  const art = (title, over = {}) => ({ title, source: '가', region: '국내', kind: '언론', link: 'https://x.test/' + title, time: 1e12, titleCves: [], cves: [], summary: '', weight: 0, ...over });
  const [a] = analyze([art('가나다교육 해킹 확인, 개인정보 유출')]);
  assert.deepEqual([a.level, a.score], ['주의', 4]);
  assert.equal(analyze([art('라마바 해킹 주장, 휴대전화번호 유출')])[0].level, '참고');
  const ko = art('바라쿠다 이메일 장비 취약점 악용', { cves: ['CVE-2026-1111', 'CVE-2026-2222'] }), en = art('Barracuda flaw lets attackers gain root', { region: '해외', source: '나', cves: ['CVE-2026-1111'] });
  const other = art('Cisco flaw lets attackers gain root', { region: '해외', source: '다', cves: ['CVE-2026-1111'] });
  assert.deepEqual(analyze([ko, en, other]).map((i) => i.articles.length).sort(), [1, 2]);
});

test('소개문 앞의 기고자 안내와 매체 이름은 떼어 낸다', () => {
  assert.equal(excerpt("[This is a Guest Diary by Mishal Thomas, an ISC intern as part of the SANS.edu BACS program] Scanners look for servers."), 'Scanners look for servers.');
  assert.equal(excerpt('[라스베이거스(미국)=한정호 기자] 보안 서비스를 고도화한다.'), '보안 서비스를 고도화한다.');
});

test('다음 갱신은 한국 시간 아침 8시', () => {
  const at = (s) => Date.parse(s + '+09:00'), p = (now, last, step = 60) => plan(at(now), at(last), step);
  assert.deepEqual(p('2026-12-20T20:30', '2026-12-20T20:15'), { mode: 'wait', seconds: 0 });
  assert.deepEqual(p('2026-12-21T07:30', '2026-12-20T20:15'), { mode: 'go', seconds: 1800 });
  assert.equal(p('2026-12-21T08:03', '2026-12-21T08:01').mode, 'wait');
  // 8시 갱신이 빠졌거나 실패했으면 다음 날까지 기다리지 않는다.
  assert.equal(p('2026-12-21T08:03', '2026-12-20T20:15').mode, 'retry');
});

test('미리 모아 둔 기사: 피드에서 사라진 것만 보태고, 이미 실은 기사와 오래된 기사는 뺀다', () => {
  const now = 1e12, a = (n, over) => ({ source: '가', link: 'https://x.test/' + n, title: '해킹 ' + n, summary: '', time: now - 3600e3, ...over });
  const pool = mergePool([a(1), a(2, { title: '옛 제목' }), a(3, { time: now - 4 * 864e5 })], [a(2), a(4), a(5, { source: '없어진 곳' })], now);
  assert.deepEqual(pool.map((i) => i.title), ['해킹 1', '해킹 2', '해킹 4', '해킹 5']);
  const [r] = addPooled([{ source: { name: '가' }, items: [a(2)] }], pool, { 'https://x.test/4': '2026-12-19' });
  assert.deepEqual([r.items.map((i) => i.title), r.pooled], [['해킹 2', '해킹 1'], 1]);
  // 피드가 실패한 날에도 모아 둔 기사는 쓰고, 실패 표시는 남긴다.
  const [f] = addPooled([{ source: { name: '가' }, items: [], error: 'HTTP 500' }], pool);
  assert.deepEqual([f.items.length, f.error], [3, 'HTTP 500']);
});

test('날짜 달력: 요일 자리, 기록 있는 날만 링크, 여러 달', () => {
  const html = dayCalendar([{ date: '2026-12-25', n: 3 }, { date: '2026-12-01', n: 0 }, { date: '2026-11-30', n: 2 }], '2026-12-01', 'fin-');
  assert.equal(html.match(/<table/g).length, 2);
  // 2026년 12월 1일은 화요일이라 앞에 빈칸이 둘이다.
  assert.match(html, /data-month="2026-12" data-on>.*?<tbody><tr><td><\/td><td><\/td><td><a href="fin-2026-12-01\.html" aria-label="12월 1일 화요일, 0건" aria-current="date">1<\/a>/);
  assert.match(html, /aria-label="12월 25일 금요일, 3건, 최신"/);
  assert.match(html, /<td><span>2<\/span><\/td>/);
  for (const row of html.match(/<tr>(?:<td>.*?<\/td>)+<\/tr>/g)) assert.equal(row.match(/<td>/g).length, 7);
  assert.equal(dayCalendar([{ date: '2026-12-25', n: 3 }], '2026-12-25'), '');
});

test('지난 기사 목록: 표 모양으로 쓰는 매체도 줄마다 읽는다', () => {
  const row = (n, t) => `<div class="table-row"><div class="list-titles table-cell"><small class="list-section">[경제]</small><a href="/news/articleView.html?idxno=${n}" class="links"><strong>${t}</strong></a></div><div class="list-dated table-cell">기자 | 2026-11-05 22:2${n}</div></div>`;
  const list = parseList(`<li><a href="/">처음</a></li>${row(1, '첫 기사')}${row(2, '둘째 기사')}`, { name: 'x' }, 'https://example.com/news/', '2026');
  assert.deepEqual(list.map((i) => [i.title, i.link]), [['첫 기사', 'https://example.com/news/articleView.html?idxno=1'], ['둘째 기사', 'https://example.com/news/articleView.html?idxno=2']]);
});

test('나이스 그룹: 편입한 계열사와 NICE만 쓴 제목도 묶고, 영어 낱말 nice는 묶지 않는다', () => {
  const g = (title) => finGroup({ title, articles: [] }, true);
  assert.equal(g('KIS정보통신서도 개인정보 유출'), '나이스 그룹');
  assert.equal(g('PEF 끌어들인 NICE의 셈법'), '나이스 그룹');
  assert.equal(g('NHN KCP, 블록체인 특허 등록'), '동종 업계');
  assert.notEqual(g('A nice bank breach'), '나이스 그룹');
});

test('날짜별 그래프: 최근 날짜에 눈금이 붙고 막대는 상한을 넘지 않는다', () => {
  const day = (n) => ({ date: new Date(Date.UTC(2026, 0, n)).toISOString().slice(0, 10), issues: [{ level: '긴급' }, { level: '주의' }] });
  const draw = (length) => plot(Array.from({ length }, (_, n) => day(length - n)), { series: LEVEL_SERIES, name: '시험', size: [720, 220] });
  assert.match(draw(30), />1\/30<\/text><\/svg>$/);
  assert.match(draw(30), /data-keys="c-hi c-mid"/);
  // 너비 16 = 모서리 4 + 윗변 8 + 모서리 4
  assert.match(draw(7), /q0 -4 4 -4h8q4 0 4 4/);
});

test('번진 사고: 임직원·그룹웨어 같은 일반 낱말은 업체 이름이 아니다', () => {
  const list = [
    '소노스테이션 해킹 피해 확대…협력사 임직원 이어 일반 회원 개인정보도 유출',
    '홈플러스, 사내 시스템 뚫려…임직원 8천800명 정보 유출',
    '대웅제약 그룹사 ERP 시스템 침해…임직원 개인정보 유출 가능성',
    '이민정책연구원, 더존비즈온 그룹웨어 해킹 여파…개인정보 11개 항목 유출 가능성',
    'KT클라우드, 기업용 그룹웨어 해킹으로 개인정보 유출',
    '재원푸드, 더존비즈온 해킹 여파로 가맹점주 개인정보 유출 가능성',
  ].map((title) => ({ title, summary: '' }));
  assert.deepEqual(chains(list).map((c) => [c.vendor, c.victims.length]), [['더존비즈온', 2]]);
});
