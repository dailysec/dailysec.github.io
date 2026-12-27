import { createHash } from 'node:crypto';
import { sameNumbers } from './numbers.js';
import { DENY, NOT_CASE, facts, sentences } from './facts.js';
import { VENDORS, vendorRe } from './vendors.js';

// [이름, 정규식, 점수]. 제목에 있으면 그대로, 소개문에만 있으면 절반. 이름은 화면의 '근거'에 그대로 나온다.
export const RULES = [
  ['제로데이', /제로데이|zero[- ]?days?\b|0-day/i, 4],
  ['실제 공격 보도', /실제 ?(?:공격|악용)|악용 ?(?:확인|정황|중|시도)|(?:actively|being|already) exploited|exploited in|exploit\w*.{0,40}in the wild|(?:targeted|abused|used) in (?:\w+ )?attacks|under (?:active )?attack|(?:hackers?|attackers?|worm|agent) (?:actively )?exploits?\b|취약점(?:을)? 악용해|(?:해킹|공격)에 악용된|active exploitation|exploitation of .{3,50}(?:surges|continues|grows)|(?:vulnerability|flaw|bug) exploited|exploited (?:\S+ ){0,4}(?:flaws?|bugs?|vulnerabilit)|(?:is|are) exploiting \w/i, 4],
  ['원격 실행·인증 우회', /원격 ?코드 ?실행|서버 코드 실행|remote code execution|\bRCE\b|인증 ?우회|auth(?:entication)? bypass|인증 없이|로그인 전/i, 3],
  ['심각도 높음', /긴급|치명적|\bcritical\b|심각한/i, 2],
  ['랜섬웨어', /랜섬웨어|ransomware/i, 2],
  ['침해·유출', /유출|침해 ?사고|정보.{0,4}침해|침해로|(?<!모의 ?)해킹|\bhack(?:ed|s)?\b|breach(?:ed|es)?\b|stolen|leak(?:ed|s)?\b/i, 2],
  ['개인정보', /개인(?:신용)?정보.*(?:유출|노출|털)|(?:유출|노출).*개인(?:신용)?정보|(?:customer|patient|personal|user) (?:data|records|information)/i, 2],
  ['금융·신분 정보', /카드번호|카드 ?보안코드|보안코드|계좌(?:번호|정보)|사회보장번호|주민등록번호|비밀번호까지|credit card|social security number|\b(?:CVC|CVV)\b/i, 2],
  ['실제 금전 피해', /포인트.{0,12}무단 ?교환|무단 ?교환|(?:자금|자산).{0,8}(?:도난|탈취)|(?:도난|탈취).{0,8}(?:자금|자산)/i, 2],
  ['공급망', /공급망|supply[- ]chain/i, 2],
  ['국가 배후', /\bAPT\d*\b|라자루스|lazarus|김수키|kimsuky|북한|north korea|국가 ?배후|state-(?:sponsored|backed)/i, 2],
];
// 피해 규모 점수. 읽어 낸 숫자가 해커의 주장이면 더하지 않는다.
export const SCALE = [[1e6, '피해 100만 이상', 3], [1e5, '피해 10만 이상', 2], [1e4, '피해 1만 이상', 1]];
// 국내에서 개인정보가 새어 나간 것이 확인된 사고. 독자가 직접 조치해야 하므로 참고에 두지 않고 주의까지만 올린다.
export const CONFIRMED = 1;
export const THRESHOLD = { 긴급: 8, 주의: 4 };

const VULN = /취약점|결함|악용|보안 업데이트|패치|CVE-|vulnerabilit|\bflaws?\b|\bpatch|zero[- ]?day|exploit|\bRCE\b|privilege escalation/i;
export const OTHER = '업계·기타';
// 여러 사건을 한 글에 모은 기사. 다른 기사와 묶으면 관계없는 사건까지 섞인다.
const ROUNDUP = /in other news|threatsday|weekly recap|\brecap:|threat intelligence report|week in review|more stories|주간 ?(?:정리|동향)/i;
// 위에서부터 먼저 맞는 분류를 쓴다.
const CATEGORIES = [
  [OTHER, new RegExp(`${ROUNDUP.source}|침해 ?사고 대응 솔루션|혁신상품|보안 AI .*공개|빅데이터\\]|로펌ON\\]|해킹 ?(?:방어 ?)?(?:대회|시험)|\\bCTF\\b|리포트\\]|기고\\]|칼럼\\]|취재\\.txt\\]|장관상|장관 표창|수출의 탑|대상 수상|업무협약|\\bMOU\\b|(?:플랫폼|솔루션|제품|v\\d).{0,14}출시|코스닥 상장(?:[.,…]|$)|(?:세미나|설명회|학술대회|컨퍼런스).{0,4} ?(?:개최|성료)|매출 \\d|기업용 스마트 로봇|분쟁조정위원장`, 'i')],
  ['동향·수사', /^(?!.*(?:결함|흔적|침투 정황)).*(?:가장 많(?:았|이)|껑충|폭증|급증|일상화|\d배|증가세|통계|전망|실전훈련|징역|기소|체포|검거|구속|송치|\bjailed\b|sentenced|arrest(?:s|ed)\b|extradited|indicted|pleads? guilty|\bcharged\b|takedown|합동 (?:단속|수사)|제재$)/i],
  ['침해사고·유출', /해킹 사고|개인정보.{0,10}유출(?!.{0,12}배)|정보 ?유출 (?:확인|사고)/],
  ['침해사고·유출', /(?:서버|시스템|기능|망).{0,10}침입(?! ?(?:탐지|방지|차단))|무단 ?(?:접근|접속).{0,6}(?:확인|발견|정황)|공격받아/],
  ['정책·규제', /안내서|가이드라인|과징금|과태료|법안|개정안|시행령|종합 ?대책|범정부|특파모/i],
  // 취약점을 악용해 돈을 빼낸 사건은 패치 소식이 아니라 침해사고다.
  ['침해사고·유출', /(?:자금|자산|암호화폐|가상자산).{0,12}(?:도난|탈취|빼내)|(?:도난|탈취).{0,12}(?:자금|자산)|\bstolen\b.{0,30}\b(?:funds|crypto|money)\b|\b(?:funds|crypto|money)\b.{0,20}\bstolen\b|exploit\w*.{0,40}withdrawals?/i],
  ['취약점·패치', VULN],
  // 해킹에 대응하는 정부 정책은 해킹이라는 말이 있어도 침해사고가 아니다.
  ['정책·규제', /(?:국방부|정부|당국).{0,30}(?:민간 기업|투입|사이버 ?전략|종합 ?대책)|민간 기업.{0,12}투입/i],
  ['침해사고·유출', /유출|노출|침해|해킹|breach|stolen|stole\b|\bleak|\bhacked|data theft|cyberattack|사이버 ?공격|보안 사고|security (?:incident|threat)|개인정보 판매/i],
  ['악성코드·공격', /악성|랜섬|피싱|스미싱|스틸러|백도어|봇넷|APT|malware|ransom|phish|stealer|backdoor|botnet|trojan|wiper|spyware|\bworm\b|campaign|attack|hack|hijack|extortion|scam|해커|탈취|다크웹|takeover|variant|supply[- ]chain (?:attack|hack)|threat landscape|\bAPT|espionage|botnets?|겨냥한 (?:AI |사이버 ?)?공격|공격 시도에/i],
  ['정책·규제', /정책|규제|법안|개정|가이드|안내서|과징금|개인정보위|금감원|금융위|과기정통부|국정원|sanction|regulat|\blaw\b|\bbill\b|policy|\bcourt\b|fined\b|settlement|\bFTC\b/i],
];
export const CATEGORY_ORDER = ['취약점·패치', '침해사고·유출', '악성코드·공격', '정책·규제', '동향·수사', OTHER];

// 보안 기사라면 흔히 나오는 말. 겹쳐도 같은 사건이라는 근거가 되지 않는다.
const COMMON = new Set(`제품 보안 업데이트 권고 취약점 주의 관련 패치 공격 악용 실제 확인 해킹 유출 침해 침해사고 개인정보 정보 고객 회원 노출 가능성 가능한 피해
 관리자 계정 탈취 위협 생성 인증 우회 인증정보 최고 위험도 이용자 임직원 admin account accounts access root 인증 없이 원격 코드 실행 긴급 위험 단독 발표 공개 사이버 해커 악성코드 랜섬웨어 서비스 시스템 홈페이지 국내 미국 기업 정부 개최 세미나 kisa kisia cisa kev cve
 the a an of to in on for and with by from via new after as at is are its it this that into over more than how why what your you be can may has have had not was were will their
 security vulnerability vulnerabilities flaw flaws bug bugs attack attacks attackers attacker hackers hacker hack hacked hacking exploit exploits exploited exploitation exploiting critical
 high-severity severity zero-day patch patches patched update updates fix fixes fixed warn warns warning flags says data breach breaches breached leak malware ransomware campaign threat
 threats actor actors cyber cyberattack cyberattacks targeting targets targeted target users user customer customers remote code execution rce authentication bypass privilege escalation
 active actively under against using used two three first second third million us u.s post appeared allows allow could lets let server servers software company week month year 2025 2026`.split(/\s+/));

const PARTICLE = /(?:에서|으로|에게|까지|부터|이라|은|는|이|가|을|를|의|에|와|과|로|도)$/u;
// 한국어 기사와 영어 기사에서 다르게 쓰는 회사 이름. 같은 토큰으로 바꿔 같은 사건으로 묶는다.
const ALIASES = { 코인베이스: 'coinbase', 바이낸스: 'binance', 업비트: 'upbit', 빗썸: 'bithumb', 크라켄: 'kraken', 카시오: 'casio', 넥시: 'nexi', 스미토모: 'sumitomo', 네이버클라우드: 'navercloud' };
const canon = (w) => ALIASES[w] ?? w;
export const tokens = (s) => new Set((`${s} ${sameNumbers(s)}`.normalize('NFKC').toLowerCase()
  .match(/[a-z][a-z0-9.+\-]*[a-z0-9]|\d[\d,.]*\d|[가-힣]{2,}/g) ?? [])
  .map((w) => canon(/^[가-힣]{3,}$/.test(w) ? w.replace(PARTICLE, (m, at) => (at >= 2 ? '' : m)) : w))
  .filter((w) => !COMMON.has(w)));

// 제목에서 사고를 당한 쪽의 이름. 첫 낱말, 쉼표·'해킹'·'개인정보' 바로 앞 낱말, 따옴표로 묶은 이름만 본다. 매체마다 다르게 쓴 같은 회사의 사고를 묶는 데 쓴다.
// 다른 회사의 사고로 피해를 본 경우('A 해킹 여파로 B…')나 여러 회사를 다룬 제목은 낱말만으로 가리기 어려워 비워 둔다.
const HIT = /해킹|유출|침해|랜섬웨어|사이버 ?공격|무단 ?접근|비인가/;
const NOT_NAME = /^(?:\d.*|[a-z]{1,2}|.{0,2}|.*(?:업체|기업|업계|플랫폼|기관|정보|번호|시스템|서버|그룹사|계열사|임직원|서비스|솔루션|사이트|페이지|이용자|회원|고객|해커|조직|은행권|금융권|정부|당국)|병원|은행|저축은행|시중은행|지방은행|카드사|보험사|증권사|금융사|금융회사|대학|대학교|학교|호텔|잇단|잇따라|알뜰폰|코리아|온라인|콘텐츠|글로벌|미국|일본|중국|영국|호주|국내|해외|전세계|보안|피해|추가|의심|정황|내부|외부|비대면|모바일|개인정보.*|테이블오더)$/;
export function victims(title) {
  const t = title.normalize('NFKC').replace(/^\s*(?:\[[^\]]*\]\s*)+/, ''), m = t.match(HIT);
  // 영어 제목은 'Coinbase confirms…'처럼 회사 이름 뒤에 확인·공개 동사가 오는 모양만 본다.
  const en = t.match(/^([A-Z][A-Za-z0-9&.-]*(?: [A-Z][A-Za-z0-9&.-]*){0,2}) (?:confirms|discloses|suffers|reveals|notifies|was hacked|hit by|hacked)\b/);
  if (en && !m) { const name = canon(en[1].toLowerCase().replace(/[^a-z0-9]/g, '')); return /^(?:government|police|hackers|researchers|officials)$/.test(name) ? new Set() : new Set([name]); }
  if (!m || /여파|사태|위탁|모의 ?해킹|소송|손해배상|과징금|제재$|주장|(?:해킹|유출)(?:에)? 이어/.test(title)) return new Set();
  const lead = t.slice(0, m.index), quoted = [...lead.matchAll(/[‘'“"]([^’'”"]{3,20})[’'”"]/g)].map((q) => q[1]);
  const words = lead.split(/\s+/).filter(Boolean), bare = (w) => w.toLowerCase().replace(/[‘’“”'",….]/g, '').replace(PARTICLE, (p, at) => (at >= 3 ? '' : p));
  if (words.some((w) => w.split('·').map(bare).filter((p) => p && !NOT_NAME.test(p)).length > 1)) return new Set();
  const near = words.filter((w, n) => n === 0 || /[,…]$/.test(w) || n === words.length - 1 || /^개인정보/.test(words[n + 1] ?? ''));
  return new Set([...near, ...quoted].map(bare).filter((w) => /^[가-힣a-z0-9]+$/.test(w) && !NOT_NAME.test(w)).map(canon));
}
export const sameName = (x, y) => x === y || (Math.min(x.length, y.length) >= 4 && /^[가-힣]/.test(x) && (x.startsWith(y) || y.startsWith(x)));

const VENDOR_RES = VENDORS.map(vendorRe);
const vendorsIn = (title) => VENDOR_RES.filter((re) => re.test(title));

// 드문 단어가 겹칠수록 같은 사건으로 본다(TF-IDF). corpus는 단어의 흔한 정도를 재는 기사 모음이다.
export function createMatcher(corpus) {
  const cache = new Map();
  const features = (i) => {
    let f = cache.get(i);
    if (!f) cache.set(i, f = { title: tokens(i.title), all: tokens(`${i.title} ${(i.summary ?? '').slice(0, 500)}`), hit: victims(i.title), vendors: vendorsIn(i.title), korean: /[가-힣]/.test(i.title) });
    return f;
  };
  const df = new Map();
  for (const i of corpus) for (const w of features(i).all) df.set(w, (df.get(w) ?? 0) + 1);
  const weight = (w) => Math.log((corpus.length + 1) / (df.get(w) ?? 1));
  const shared = (a, b) => [...a].filter((w) => b.has(w));
  const sum = (ws, power = 1) => ws.reduce((s, w) => s + weight(w) ** power, 0);
  const norm = (f) => (f.norm ??= Math.sqrt(sum([...f.all], 2)) || 1);

  return (a, b) => {
    const overlap = (x, y) => x.some((c) => y.includes(c));
    if (overlap(a.titleCves, b.titleCves)) return true;
    // CISA가 같은 날 올린 같은 제품의 취약점은 한 이슈로 본다.
    if (a.kev && b.kev) return a.product === b.product && a.added === b.added;
    if (ROUNDUP.test(a.title) || ROUNDUP.test(b.title)) return false;
    // 제목에 서로 다른 CVE가 적혀 있으면 문구가 비슷해도 다른 이슈다.
    if (a.titleCves.length && b.titleCves.length) return false;
    if (Math.abs((a.time ?? 0) - (b.time ?? 0)) > 5 * 86400e3) return false;
    const [x, y] = [features(a), features(b)];
    if (Math.abs((a.time ?? 0) - (b.time ?? 0)) <= 2 * 86400e3 && [...x.hit].some((v) => [...y.hit].some((w) => sameName(v, w)))) return true;
    const common = shared(x.all, y.all).filter((w) => !w.startsWith('cve-'));
    // 제목에 같은 회사가 나오고 본문의 CVE도 겹치면 나라와 문구가 달라도 같은 취약점이다.
    if (a.cves.length <= 4 && b.cves.length <= 4 && overlap(a.cves, b.cves) && VULN.test(a.title) && VULN.test(b.title) && x.vendors.some((v) => y.vendors.includes(v))) return true;
    // 본문의 CVE는 지나가는 언급일 수 있어, 하나만 다룬 기사끼리 다른 단어도 겹칠 때만 근거로 쓴다.
    if (a.cves.length === 1 && b.cves.length === 1 && a.cves[0] === b.cves[0] && sum(common) >= (x.korean === y.korean ? 8 : 4)) return true;
    if (x.korean !== y.korean) {
      // 한국어 기사와 영어 기사는 원어 이름과 구체적인 숫자로만 비교한다.
      const strong = common.filter((w) => weight(w) >= 4 && (/^[a-z]/.test(w) ? w.length >= 4 : /\d,\d{3}/.test(w)));
      return strong.length >= 2 && sum(strong) >= 10;
    }
    return sum(shared(x.title, y.title)) >= 8 && sum(common, 2) / (norm(x) * norm(y)) >= 0.2;
  };
}

export function cluster(items, same = createMatcher(items)) {
  const parent = items.map((_, i) => i);
  const root = (i) => (parent[i] === i ? i : (parent[i] = root(parent[i])));
  for (let i = 0; i < items.length; i++)
    for (let j = i + 1; j < items.length; j++)
      if (root(i) !== root(j) && same(items[i], items[j])) parent[root(j)] = root(i);
  const groups = new Map();
  items.forEach((it, i) => groups.set(root(i), [...(groups.get(root(i)) ?? []), it]));
  return [...groups.values()];
}

// 대표 기사의 제목으로 정하고, 모르겠으면 나머지 제목까지 본다.
export const categorize = (articles) => (CATEGORIES.find(([, re]) => re.test(articles[0].title)) ?? CATEGORIES.find(([, re]) => re.test(articles.map((i) => i.title).join(' \n '))) ?? [OTHER])[0];
// 업계 소식은 소개문에 사고 이야기가 섞여 있어도 위로 올리지 않는다.
const levelOf = (category, score) => (category === OTHER ? '참고' : score >= THRESHOLD.긴급 ? '긴급' : score >= THRESHOLD.주의 ? '주의' : '참고');

// ctx.kev: 악용 확인 목록(Map), ctx.info: CVE별 CVSS·EPSS(Map). 둘 다 없어도 된다.
export function assess(group, { kev = new Map(), info = new Map() } = {}) {
  // 대표 기사: 국내 기사 우선, 그다음 소개문이 있는 기사, 그다음 최신.
  const rank = (i) => (i.region === '국내' ? 2 : 0) + (i.summary ? 1 : 0) - (i.kev ? 1 : 0);
  const articles = [...group].sort((a, b) => rank(b) - rank(a) || b.time - a.time);
  const titles = articles.map((i) => i.title).join(' \n ');
  // '악용 사례는 확인되지 않았다' 같은 문장이 점수를 올리지 않게 부정문은 뺀다.
  const bodies = articles.flatMap((i) => sentences((i.summary ?? '').slice(0, 400)).filter((s) => !DENY.test(s))).join(' \n ');
  const sources = [...new Set(articles.map((i) => i.source))];
  // 본문의 CVE는 다른 취약점을 언급한 것일 수 있어, 제목에 CVE가 있는 기사가 없을 때만 쓴다.
  const inTitles = articles.flatMap((i) => i.titleCves);
  const cves = [...new Set(inTitles.length ? inTitles : articles.flatMap((i) => (i.cves.length <= 2 && VULN.test(i.title) ? i.cves : [])))];
  const exploited = cves.filter((c) => kev.has(c));

  let score = Math.max(...articles.map((i) => i.weight ?? 0));
  const reasons = [];
  const add = (label, points) => { score += points; reasons.push([label, points]); };
  if (exploited.length) add('CISA 악용 확인', 6);
  if (exploited.some((c) => kev.get(c).ransomware)) add('랜섬웨어 조직이 악용', 2);
  // 제목에 적힌 CVSS도 본다. CVE 번호가 없어 조회하지 못한 취약점(어드미너 등)이 참고로 밀리지 않게 한다.
  const titleCvss = Math.max(0, ...[...titles.matchAll(/CVSS\s*(\d+(?:\.\d+)?)/gi)].map((m) => Number(m[1])));
  const cvss = Math.max(titleCvss, ...cves.map((c) => info.get(c)?.cvss ?? 0));
  const epss = Math.max(0, ...cves.map((c) => info.get(c)?.epss ?? 0));
  if (cvss >= 7) add(`CVSS ${cvss.toFixed(1)}`, cvss >= 9 ? 2 : 1);
  if (epss >= 0.5) add(`악용 예측 ${Math.round(epss * 100)}%`, 1);
  if (sources.length > 1) add(`${sources.length}개 매체 보도`, Math.min(sources.length - 1, 3));
  for (const [label, re, points] of RULES) {
    if (re.test(titles)) add(label, points);
    else if (re.test(bodies)) add(label, points / 2);
  }
  const category = categorize(articles);
  const title = articles.every((i) => i.kev) && articles[0].product ? `${articles[0].product} 취약점${cves.length > 1 ? ` ${cves.length}건` : ''}, 실제 악용 확인 (${cves[0]}${cves.length > 1 ? ' 등' : ''})` : articles[0].title;
  const summary = articles.find((i) => i.summary)?.summary ?? '';
  const found = facts({ category, articles, summary });
  const big = found.scale && found.status !== '해커 주장' && SCALE.find(([n]) => found.scale.n >= n);
  if (big) add(big[1], big[2]);
  if (score < THRESHOLD.주의 && found.status === '피해 확인' && articles[0].region === '국내' && (found.leaked.length || reasons.some(([l]) => l === '개인정보')) && !NOT_CASE.test(title)) add('국내 유출 피해 확인', CONFIRMED);
  // 표현이 달라도 놓치지 않게 하한을 둔다. 업계 소식과 해커 주장은 올리지 않는다.
  const money = /카드 ?보안코드|보안코드|\b(?:CVC|CVV)\b|포인트.{0,12}무단 ?교환|무단 ?교환/i.test(`${titles}\n${bodies}`);
  if (score < THRESHOLD.주의 && category !== OTHER && titleCvss >= 9) add('제목 CVSS 9점 이상은 최소 주의', THRESHOLD.주의 - score);
  else if (score < THRESHOLD.주의 && category === '침해사고·유출' && found.status !== '해커 주장' && money) add('실제 금전 피해·금융정보 유출은 최소 주의', THRESHOLD.주의 - score);
  reasons.sort((a, b) => b[1] - a[1]);

  const level = levelOf(category, score);
  const first = articles.reduce((m, i) => (i.time < m.time || (i.time === m.time && i.link < m.link) ? i : m));
  return { id: createHash('sha256').update(first.link).digest('hex').slice(0, 10),
    title, summary, facts: found,
    articles, sources, cves, exploited, score, reasons: reasons.map((r) => r[0]), points: reasons, level, category };
}

export const LEVEL_ORDER = [...Object.keys(THRESHOLD), '참고'];
export const byPriority = (a, b) => LEVEL_ORDER.indexOf(a.level) - LEVEL_ORDER.indexOf(b.level)
  || b.score - a.score || b.articles[0].time - a.articles[0].time;

// 합칠 만큼 확실하지는 않지만 같은 회사나 조직을 다룬 이슈를 서로 연결한다.
export function relate(issues, corpus) {
  const text = (i) => `${i.title} ${(i.summary ?? '').slice(0, 300)}`;
  // 영어는 소문자로 쓰인 적이 없는 단어만 이름으로 본다.
  const common = new Set(corpus.flatMap((i) => text(i).match(/(?<![A-Za-z])[a-z]{5,}/g) ?? []));
  const name = (w) => (/^[가-힣]/.test(w) ? w.length >= 4 && !/(?:번호|정보|서비스|서버|플랫폼|시스템|홈페이지|사이트)$/.test(w) : /^[a-z]/.test(w) && w.length >= 5 && !common.has(w));
  const names = (s) => [...tokens(s)].filter(name);
  const df = new Map();
  for (const i of corpus) for (const w of names(text(i))) df.set(w, (df.get(w) ?? 0) + 1);
  const rare = (w) => (df.get(w) ?? 1) <= Math.max(5, corpus.length / 80);
  const own = issues.filter((i) => i.category !== OTHER).map((i) => ({ i, title: new Set([i.title, ...i.articles.map((a) => a.title)].flatMap(names).filter(rare)),
    code: new Set(names(text(i)).filter((w) => /[a-z]{3}\d/.test(w) && rare(w))) }));
  for (const i of issues) i.related = [];
  for (const a of own) a.i.related = own.filter((b) => b !== a && ([...a.title].some((w) => b.title.has(w)) || [...a.code].some((w) => b.code.has(w)))).map((b) => b.i.id).slice(0, 4);
  return issues;
}

export function analyze(items, ctx = {}) {
  return cluster(items, ctx.same).map((g) => assess(g, ctx)).sort(byPriority);
}

// 묶고 나누는 규칙을 고치면 저장된 지난 브리핑에도 적용한다. 기사를 다시 받지 않고 저장된 기사만 쓴다.
// 취약점 이슈는 그날의 점수를 지키려고 건드리지 않는다.
// 저장된 기사에는 소개문과 본문 CVE가 없다. 소개문은 이슈의 대표 기사 것이다.
export const restore = (i) => i.articles.map((a, n) => ({ weight: 0, ...a, titleCves: a.titleCves ?? [], cves: a.titleCves ?? [], summary: a.summary ?? (n ? '' : i.summary ?? '') }));
export function regroup(issues, same) {
  const open = (i) => !i.ai && !i.cves.length && !i.articles.some((a) => a.source === 'CISA KEV');
  const parts = new Map(issues.map((i) => [i, open(i) ? restore(i) : []]));
  const incident = (i) => open(i) && i.category === '침해사고·유출';
  const out = [];
  for (const i of issues) {
    const g = incident(i) && out.find((o) => incident(o.list[0]) && o.list.some((x) => parts.get(x).some((a) => parts.get(i).some((c) => same(a, c)))));
    if (g) g.list.push(i); else out.push({ list: [i] });
  }
  return out.map(({ list }) => {
    const [first] = list;
    if (first.ai) return first;
    // 취약점은 저장된 점수를 그대로 두고 분류만 다시 본다.
    if (!open(first)) { const category = categorize(first.articles); return category === first.category ? first : { ...first, category, level: levelOf(category, first.score) }; }
    let next = assess(list.flatMap((i) => parts.get(i)));
    if (list.length === 1 && next.category === first.category && next.score <= first.score) return first;
    // 묶었다고 중요도가 원래보다 내려가지는 않게 한다.
    const top = [...list].sort((a, b) => b.score - a.score)[0];
    if (top.score > next.score) next = { ...next, score: top.score, level: levelOf(next.category, top.score), reasons: top.reasons, points: top.points };
    const added = list.map((i) => i.added).filter(Boolean).sort((a, b) => a - b)[0];
    return { ...first, ...next, id: first.id, ...(added && { added }), related: [...new Set(list.flatMap((i) => i.related ?? []))].filter((id) => !list.some((i) => i.id === id)), merged: list.map((i) => i.id) };
  }).sort(byPriority);
}

// 이전 브리핑에서 다룬 기사는 빼되, 같은 날 다시 실행하면 같은 결과가 나오게 한다.
export function selectNew(items, { since, now, seen, today }) {
  const links = new Set();
  return items.filter((i) => {
    if (i.time === null || i.time < since || i.time > now + 86400e3) return false;
    if (seen[i.link] && seen[i.link] !== today) return false;
    return !links.has(i.link) && links.add(i.link);
  });
}
