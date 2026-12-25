import test from 'node:test';
import assert from 'node:assert/strict';
import { REST, analyze, createMatcher, headlines, relevant } from '../src/ai-news.js';
import { aiFiles, prepare, trends } from '../src/ai-pages.js';
import { parseRss, wanted } from '../src/collect.js';

const T = Date.parse('2026-01-05T03:00:00Z');
let n = 0;
const a = (title, o = {}) => ({ source: `매체${++n}`, region: /[가-힣]/.test(title) ? '국내' : '해외', kind: '언론', title, link: `https://x.test/${n}?a=1&b=2`, summary: '', time: T + n * 1000, ...o });
// 낱말의 드문 정도를 재려면 다른 기사도 있어야 한다.
const others = ['네이버, 쇼핑 검색에 AI 요약 도입', '삼성전자 HBM4 양산 일정 앞당겨', '정부 AI 기본법 시행령 확정', '현대차 공장에 휴머노이드 투입', 'Mistral raises new funding round', 'Apple delays Siri overhaul again', '카카오, 상담 챗봇 개편',
  '미국 법원, AI 학습 저작권 판결', 'SK하이닉스 용인 공장 착공', 'Robots learn to fold laundry with language models', '의료 AI 진단 보조 허가 늘어', '전력망 부담 키우는 데이터센터', 'AI 번역 이어폰 판매 급증', '대학가 AI 답안 논란'].map((t) => a(t));

test('AI 기사 묶기: 같은 소식은 매체와 언어가 달라도 묶고, 다른 소식은 나눈다', () => {
  const x = [a("구글, '제미나이 헬륨' 출시...비용은 3분의 1"), a("구글, 코딩 비용 낮춘 '제미나이 헬륨' 공개"), a('Gemini Helium is available today'),
    a('미 FAA, AI에 항공관제 맡기는 방안 추진'), a('FAA whistleblower says AI rollout is leaving air traffic controllers confused'), a('앤트로픽, 새 사무실 계약')];
  const all = [...x, ...others], issues = analyze(all, createMatcher([...all, ...Array.from({ length: 300 }, (_, k) => a(`아무 소식 ${k + 1000}`))]));
  const of = (i) => issues.find((g) => g.articles.some((b) => b.link === i.link)).id;
  assert.equal(of(x[0]), of(x[1]));
  assert.equal(of(x[0]), of(x[2]));
  assert.equal(of(x[3]), of(x[4]));
  assert.equal(new Set([x[0], x[3], x[5], ...others].map(of)).size, 3 + others.length);
  assert.equal(issues[0].id, of(x[0]));
});

test('AI 기사 고르기: 관계없는 글은 빼고 행사·시상은 아래로 내린다', () => {
  assert.ok(!relevant(a('영국 3분기 태양광 발전량 20% 증가')));
  assert.ok(!relevant(a('[AI카툰] 밥의 하루')));
  assert.ok(relevant(a('챗GPT 새 기능')));
  const issues = analyze([a('어느 회사, AI 혁신 유공 부총리 표창'), a('오픈AI, 새 모델 출시'), a('Claude API 요금 이야기', { kind: '커뮤니티' })]);
  assert.equal(issues.filter((i) => i.category === REST).length, 2);
  assert.deepEqual(headlines(issues).map((i) => i.title), ['오픈AI, 새 모델 출시']);
  assert.equal(headlines(analyze([a('오픈AI, 음성 모델 출시'), a('오픈AI, 브라우저 공개'), a('오픈AI, 스피커 출시 연기')])).length, 2);
});

test('AI 수집: Atom 피드를 읽고 종합 매체에서는 AI 기사만 고른다', () => {
  const s = { name: 'x', region: '해외', kind: '언론', only: 'ai' };
  const [i] = parseRss('<feed xmlns="http://www.w3.org/2005/Atom"><entry><title type="html">New AI &amp;amp; model</title><link rel="edit" href="https://x.test/e"/><link rel="alternate" href="https://x.test/1"/><updated>2026-01-05T00:00:00Z</updated><summary>s</summary></entry></feed>', s);
  assert.deepEqual([i.title, i.link, i.time], ['New AI & model', 'https://x.test/1', Date.parse('2026-01-05T00:00:00Z')]);
  assert.ok(wanted(s, { title: '오픈AI 새 모델' }) && !wanted(s, { title: '반찬 가게 해킹 사고' }) && !wanted(s, { title: 'MAIN street' }));
});

test('AI 화면: 날짜별 화면, 앞선 소식, 흐름, 위험한 글자 처리', () => {
  const day = (date, articles, o) => ({ date, generatedAt: Date.parse(`${date}T08:00:00+09:00`), articles, sources: [], ...o });
  const raw = [day('2026-01-05', [a("구글, '제미나이 헬륨' 출시"), ...others], { backfilledAt: T }),
    day('2026-01-06', [a("구글 '제미나이 헬륨' 출시 하루 만에 <script>", { time: T + 86400e3, summary: '"><img src=x>' }), a('javascript link AI', { link: 'javascript:alert(1)' })])];
  const days = prepare(raw);
  assert.deepEqual(days.map((d) => d.date), ['2026-01-06', '2026-01-05']);
  assert.equal(days[0].issues.find((i) => /헬륨/.test(i.title)).before[0].date, '2026-01-05');
  assert.equal(trends(days).rows.find((r) => r.name === '구글').total, 2);
  const files = aiFiles(raw, (title, file, items) => JSON.stringify(items));
  assert.equal(JSON.parse(files.get('ai-feed.xml')).length, 1);
  assert.equal(files.get('ai.html'), files.get('ai-2026-01-06.html'));
  for (const [f, html] of files) if (f.endsWith('.html')) assert.ok(!/ style=| on\w+="|<img|하루 만에 <script|href="javascript|undefined|NaN/.test(html), f);
  assert.match(aiFiles([], () => '').get('ai.html'), /아직 모은 AI 소식이 없습니다/);
});

test('금융·신용 묶음: 계열사, 사고, 연예 기사 구분', async () => {
  const { finGroup, finRelevant } = await import('../src/fin-groups.js');
  const g = (title, collected) => finGroup({ title, articles: [{ title }] }, collected);
  assert.equal(g('나이스평가정보, 대안신용평가 모델 공개'), '나이스 그룹');
  assert.equal(g('KG이니시스 거래액 늘어'), '동종 업계');
  assert.equal(g('개인사업자 대출 연체율 첫 1% 돌파'), '신용평가·신용정보');
  assert.equal(g('은행연합회 해킹사고…정보 유출'), '정보보호·유출 사고');
  assert.equal(g('은행연합회, 대출모집인 조회 시스템 침해…5만9000여명 유출', true), '정보보호·유출 사고');
  assert.equal(g('케이에스넷, 카드번호 3,066건 유출'), '동종 업계');
  assert.equal(g('대학 홈페이지 해킹'), undefined);
  assert.equal(g('대학 홈페이지 해킹', true), undefined);
  assert.equal(g('저축은행 고객정보 유출', true), '정보보호·유출 사고');
  assert.equal(g('"선결제 왜 안 해?" 가수 SNS 도배'), undefined);
  assert.ok(!finRelevant({ title: '[인사] 어느 은행' }) && finRelevant({ title: '카드사 수수료 개편' }));
});

test('다르게 쓴 수와 같은 피해 회사로 기사 묶기', async () => {
  const { sameNumbers } = await import('../src/numbers.js');
  for (const s of ['5만9천여명', '5만 9000명', '5.9만명', '5만9,243명', '59,243명']) assert.equal(sameNumbers(s), '59000명', s);
  for (const s of ['3명', '2026년 5명', '10대 3명', '500명']) assert.equal(sameNumbers(s), s);
  assert.equal(sameNumbers('1조 2천억원'), '1200000000000원');
  const { cluster } = await import('../src/ai-news.js');
  const now = Date.now(), a = (title, n) => ({ title, link: `https://x/${n}`, source: `s${n}`, time: now - n * 60e3, summary: '' });
  const g = cluster([a('은행연합회 해킹사고…대출모집인 5만9천명 정보 유출', 1), a('은행연합회도 해킹에 뚫려…주민번호 등 유출', 2), a('은행연합회서 대출모집인 5만9000명 정보 유출…"깊이 사과"', 3), a('우리은행 고객 1만4000건 정보 유출', 4)]);
  assert.deepEqual(g.map((x) => x.length).sort(), [1, 3]);
});

test('기관 보도자료 게시판 읽기', async () => {
  const { parseBoard } = await import('../src/collect.js');
  const fsc = '<div class="subject"><a href="/no010101/88463?srchCtgry=&curPage=" title="새도약기금 &amp; 대부업">x</a></div><div class="info"><span>담당부서 : 서민금융과</span></div><div class="day">2026-12-24</div>';
  const [a] = parseBoard(fsc, { name: '금융위원회', board: 'fsc', region: '국내', kind: '공식' });
  assert.equal(a.title, '새도약기금 & 대부업');
  assert.equal(a.link, 'https://www.fsc.go.kr/no010101/88463');
  assert.equal(a.time, Date.parse('2026-12-24T23:59:00+09:00'));
  assert.match(a.summary, /서민금융과/);
  const fss = '<td class="title"><a href="/fss/bbs/B0000188/view.do?nttId=250642&menuNo=200218&pageIndex=1">워크아웃 제도</a></td>\n<td>서민금융보호국</td>\n<td>\n2026-12-23\n</td>';
  const [b] = parseBoard(fss, { name: '금융감독원', board: 'fss', region: '국내', kind: '공식' });
  assert.equal(b.link, 'https://www.fss.or.kr/fss/bbs/B0000188/view.do?nttId=250642&menuNo=200218');
  assert.equal(b.time, Date.parse('2026-12-23T23:59:00+09:00'));
  assert.match(b.summary, /서민금융보호국/);
  assert.throws(() => parseBoard('', { board: 'nope' }));
});
