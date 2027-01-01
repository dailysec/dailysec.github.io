import { createHash } from 'node:crypto';
import { sameNumbers } from './numbers.js';
import { DENY, NOT_CASE, facts, sentences, stripByline } from './facts.js';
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

const VULN = /취약점|결함|악용|보안 업데이트|패치|CVE-|vulnerabilit|\bflaws?\b|\bpatch|zero[- ]?day|exploit|\bRCE\b|privilege escalation|\babused\b.{0,40}\bapi\b/i;
// 암호 알고리즘 전환 권고는 해킹 위협을 언급해도 사고가 아니라 정책·권고다.
const POLICY_SIGNAL = /(?:PQC|양자내성암호|암호화? 알고리즘|암호체계).{0,30}(?:전환|권고|지목|취약|at risk)|crypto(?:graphic)? (?:algorithms|systems).{0,30}(?:at risk|urge|deprecat)|urge[sd]? immediate action/i;
export const OTHER = '업계·기타';
// 여러 사건을 한 글에 모은 기사. 다른 기사와 묶으면 관계없는 사건까지 섞인다.
const ROUNDUP = /in other news|threatsday|weekly recap|\brecap:|threat intelligence report|week in review|more stories|주간 ?(?:정리|동향)/i;
// 실제 사고 신호. '침해조사·침해사고 조사팀·해킹 대응'처럼 조직 이름이나 대응 표현에 든 말은 사고로 보지 않는다.
const INCIDENT_SIGNAL = /유출|노출|해킹 ?(?:사고|피해|당)|침해(?!(?:조사|대응|사고\s*(?:조사|대응)))|피해 ?확인|뚫렸|뚫려|공격받아|(?:자금|자산|현금).{0,12}(?:도난|탈취)|랜섬웨어 ?(?:감염|공격)/;
// 조직 개편·신설 소식은 해킹·취약점 단어가 섞여도 업계 소식이다. 다만 실제 사고 신호가 있으면 업계로 빼지 않는다.
const ORG_NEWS = new RegExp(`^(?!.*(?:${INCIDENT_SIGNAL.source})).*(?:조직\\s*개편|조직\\s*신설|대응\\s*조직\\s*(?:확대|승격)|(?:본부|부서)\\s*(?:신설|승격))`, 'im');
// 위에서부터 먼저 맞는 분류를 쓴다.
const CATEGORIES = [
  [OTHER, ORG_NEWS],
  [OTHER, new RegExp(`${ROUNDUP.source}|침해 ?사고 대응 솔루션|혁신상품|보안 AI .*공개|빅데이터\\]|로펌ON\\]|해킹 ?(?:방어 ?)?(?:대회|시험)|\\bCTF\\b|리포트\\]|기고\\]|칼럼\\]|취재\\.txt\\]|장관상|장관 표창|수출의 탑|대상 수상|업무협약|\\bMOU\\b|(?:플랫폼|솔루션|제품|v\\d).{0,14}출시|코스닥 상장(?:[.,…]|$)|(?:세미나|설명회|학술대회|컨퍼런스).{0,4} ?(?:개최|성료)|매출 \\d|기업용 스마트 로봇|분쟁조정위원장`, 'i')],
  // 인구·자금의 순유출은 보안 사고가 아니다. 개인정보 순유출이나 확인된 유출 사고는 아래 침해사고로 남긴다.
  [OTHER, /^(?!.*(?:(?:개인정보|정보).{0,6}순유출|유출 ?확인|해킹 ?사고)).*순유출/i],
  // 대책·점검·표준화·간담회·긴급소집처럼 대응이 제목의 중심이면, 해킹·유출이라는 말이 있어도 침해사고가 아니다.
  // 다만 유출·피해가 확인된 실제 사고는 대책 표현이 섞여도 아래 침해사고 패턴으로 남긴다.
  // '개인정보 유출 급증에·유출에'처럼 배경으로 쓴 유출과, '개인정보 유출…'처럼 사고 자체를 말한 유출을 가른다.
  ['정책·규제', /^(?!.*(?:유출 ?확인|피해 ?확인|해킹 ?사고|개인정보.{0,6}유출(?=\s*(?:…|\.\.\.|,))|(?:자금|자산|현금).{0,12}(?:도난|탈취))).*(?:긴급 ?대책|대책 ?발표|대책회의|긴급대응|긴급 ?보안점검|핫라인 ?구축|국제표준화|표준화 ?(?:추진|논의)|종합 ?대책|간담회|긴급 ?소집|업계 ?소집|보안 ?점검 ?강화)/i],
  ['정책·규제', new RegExp(`^(?!.*(?:유출 ?확인|피해 ?확인|해킹 ?사고|악용 ?확인|실제 ?공격|개인정보.{0,6}유출(?=\\s*(?:…|\\.\\.\\.|,)))).*(?:${POLICY_SIGNAL.source})`, 'i')],
  // 시장 공략·약관 개정·인증 의무화·유출 부인 입장·분석 기사는 해킹·유출 단어가 있어도 침해사고가 아니다.
  // 다만 유출·피해가 확인된 실제 사고는 이런 표현이 섞여도 아래 침해사고 패턴으로 남긴다.
  [OTHER, /^(?!.*(?:유출 ?확인|피해 ?확인|해킹 ?사고|개인정보.{0,6}유출(?=\s*(?:…|\.\.\.|,)))).*(?:시장 ?공략|기업부설연구소.{0,20}재지정|우수.{0,16}재지정|(?:유출|침해).{0,4}(?:無|없다|없어|되지 ?않))/i],
  ['정책·규제', /^(?!.*(?:유출 ?확인|피해 ?확인|해킹 ?사고|개인정보.{0,6}유출(?=\s*(?:…|\.\.\.|,)))).*(?:약관.{0,14}(?:고친다|개정|변경|수정)|인증.{0,12}의무화|공시 ?의무|정보보호 공시.{0,16}(?:확대|의무))/i],
  ['동향·수사', /^(?!.*(?:유출 ?확인|피해 ?확인|해킹 ?사고|개인정보.{0,6}유출(?=\s*(?:…|\.\.\.|,)))).*(?:\[분석\]|분석한.{0,30}(?:유형|원인)|(?:도입|투자) ?우선 ?순위)/i],
  // 송년·신년 기획 시리즈는 해킹 단어가 있어도 전망·분석 기사다. 다만 공시 의무 같은 정책 신호와 확인된 사고는 위·아래 규칙이 먼저 잡는다.
  ['동향·수사', /^\[(?:송년뉴스|신년뉴스|뚫는AI 막는AI|평가와전망)[^\]]*\](?!.*(?:유출 ?확인|피해 ?확인|해킹 ?사고|개인정보.{0,6}유출(?=\s*(?:…|\.\.\.|,))))/i],
  // 내년 확산·위협 전망과 이용자 설문 우려는 동향이다. 확인된 실제 유출 사고는 전망·설문 표현이 섞여도 침해사고로 남긴다.
  ['동향·수사', /^(?!.*(?:유출 ?확인|피해 ?확인|해킹 ?사고|개인정보.{0,6}유출(?=\s*(?:…|\.\.\.|,)))).*(?:(?:내년|향후|앞으로).{0,30}(?:확산|위협|증가)|확산 ?(?:전망|우려)|위협 ?전망|설문(?:조사)?.{0,25}(?:우려|응답|%)|(?:이용자|응답자|국민).{0,25}\d+(?:\.\d+)?%.{0,20}(?:우려|응답))/i],
  ['동향·수사', /^(?!.*(?:결함|흔적|침투 정황)).*(?:결산|가장 많(?:았|이)|껑충|폭증|급증|일상화|\d배|증가세|통계|전망|실전훈련|징역|기소|체포|검거|구속|송치|\bjailed\b|sentenced|arrest(?:s|ed)\b|extradited|indicted|pleads? guilty|\bcharged\b|takedown|합동 (?:단속|수사)|제재$)/i],
  ['침해사고·유출', /해킹 사고|개인정보.{0,10}유출(?!\s*(?:방지|예방|차단))(?!.{0,12}배)|정보 ?유출 (?:확인|사고)/],
  ['침해사고·유출', /(?:서버|시스템|기능|망).{0,10}침입(?! ?(?:탐지|방지|차단))|무단 ?(?:접근|접속).{0,6}(?:확인|발견|정황)|공격받아/],
  ['정책·규제', /안내서|가이드라인|과징금|과태료|법안|개정안|시행령|종합 ?대책|범정부|특파모/i],
  // 취약점을 악용해 돈을 빼낸 사건은 패치 소식이 아니라 침해사고다.
  ['침해사고·유출', /(?:자금|자산|현금|암호화폐|가상자산).{0,12}(?:도난|탈취|빼내)|(?:도난|탈취).{0,12}(?:자금|자산|현금)|\bstolen\b.{0,30}\b(?:funds|crypto|money)\b|\b(?:funds|crypto|money)\b.{0,20}\bstolen\b|exploit\w*.{0,40}withdrawals?/i],
  // 다크웹 등장·데이터 탈취 주장은 악성코드 소식이 아니라 유출 사고 소식이다. 악성코드 자체를 다룬 기사는 제외한다.
  ['침해사고·유출', /^(?!.*악성코드).*(?:다크웹.{0,24}(?:등장|판매|게시|유출|탈취)|데이터 ?탈취)/i],
  // 해킹·침해로 정보가 새어 나간 사건은 취약점이 함께 언급돼도 패치 소식이 아니다. 유출 방지·예방 패치는 제외한다.
  ['침해사고·유출', /(?:해킹|침해|공격받|뚫렸|뚫려).{0,40}(?:유출|노출|탈취)(?!\s*(?:방지|예방|차단))|(?:유출|노출)(?!\s*(?:방지|예방)).{0,24}(?:해킹|침해)|\b(?:discloses?|confirms?|suffers?|reveals?|notifies?)\b.{0,30}\bbreach\b|\bbreach\b.{0,24}\b(?:linked|exposed|impacts|affects)\b|\bdata (?:exfiltrated|stolen|theft)\b|\bexfiltrated\b/i],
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
 active actively under against using used one two three four five six seven eight nine ten eleven twelve first second third million us u.s post appeared allows allow could lets let server servers software company week month year 2025 2026 confirms confirmed discloses disclosed reveals revealed notifies suffers suffered urge urges immediate action systems government names risk failed similar also faced employee employees social engineering disclosure ticket service solutions gain gains exposes expose enables enable gives give hits hit adds added`.split(/\s+/));

const PARTICLE = /(?:에서|으로|에게|까지|부터|이라|은|는|이|가|을|를|의|에|와|과|로|도|서)$/u;
// '서'는 '연세대서'처럼 이름 뒤에 붙을 때만 떼고, '보고서·설명서' 같은 낱말은 그대로 둔다.
// 두 글자 이름 뒤의 '도·의·에' 등은 위치와 무관하게 떼지만, '은·는·이·가'는 수식어에도 붙어 위치가 분명할 때만 뗀다.
// 받침 없는 음절 뒤의 '이'는 조사일 수 없다(조사는 '가'). '제미나이·카카오페이'처럼 이름의 일부인 '이'는 떼지 않는다.
// 쉼표 바로 앞의 '이'도 이름의 일부로 본다('동대문엽기떡볶이, 개인정보…').
const stripParticle = (w, min = 2, keepI = false) => w.replace(PARTICLE, (m, at) => {
  if (m === '이' && (keepI || (at > 0 && /[가-힣]/.test(w[at - 1]) && (w.charCodeAt(at - 1) - 0xac00) % 28 === 0))) return m;
  return (at >= min && !(m === '서' && at < 3)) || (at === 2 && /^(?:도|의|에|와|과|로)$/.test(m)) ? '' : m;
});
// 한국어 기사와 영어 기사에서 다르게 쓰는 회사 이름. 같은 토큰으로 바꿔 같은 사건으로 묶는다.
// 학술연구정보서비스는 영문 약칭 RISS에서, 구글·제미나이는 음차 표기에서 규칙으로 되돌릴 수 없어 별칭으로 둔다.
const ALIASES = { 코인베이스: 'coinbase', 바이낸스: 'binance', 업비트: 'upbit', 빗썸: 'bithumb', 크라켄: 'kraken', 카시오: 'casio', 넥시: 'nexi', 스미토모: 'sumitomo', 네이버클라우드: 'navercloud', 보다폰: 'vodafone', 고용노동부: '노동부', 금보원: '금융보안원', 구글: 'google', 제미나이: 'gemini', 학술연구정보서비스: 'riss', 페이퍼컷: 'papercut', 앤트로픽: 'anthropic', 트렐릭스: 'trellix' };
const canon = (w) => ALIASES[w] ?? w;
export const tokens = (s) => new Set((`${s} ${sameNumbers(s)}`.replace(/vm웨어/gi, 'vmware').normalize('NFKC').toLowerCase()
  .match(/[a-z][a-z0-9.+\-]*[a-z0-9]|\d[\d,.]*\d|[가-힣]{2,}/g) ?? [])
  .map((w) => canon(/^[가-힣]{3,}$/.test(w) ? stripParticle(w) : w))
  .filter((w) => !COMMON.has(w)));
// 조직 소식 제목의 앞부분에 오는 기관·회사 이름 후보. 조직 개편을 뜻하는 말과 일반명사는 이름으로 보지 않는다.
const ORG_WORDS = new Set('조직개편 조직신설 조직 개편 신설 확대 승격 본부 부서 대응조직 대응 모의해킹 침해조사 조사팀 분석 평가 센터 은행 금융 금융권 은행권 보험 증권 카드 통신 정부 공공 민간 국내 해외 올해 내년 상반기 하반기 인사 임원 대표 사장 회장 원장 배로'.split(/\s+/));
const leadNames = (title) => [...tokens(title.replace(/^\s*(?:\[[^\]]*\]\s*)+/, ''))].slice(0, 2)
  .filter((w) => !ORG_WORDS.has(w) && (/^[가-힣]{2,}$/.test(w) || /^[a-z][a-z0-9.-]{2,}$/.test(w)));

// 제목에서 사고를 당한 쪽의 이름. 첫 낱말, 쉼표·'해킹'·'개인정보' 바로 앞 낱말, 따옴표로 묶은 이름만 본다. 매체마다 다르게 쓴 같은 회사의 사고를 묶는 데 쓴다.
// 다른 회사의 사고로 피해를 본 경우('A 해킹 여파로 B…')나 여러 회사를 다룬 제목은 낱말만으로 가리기 어려워 비워 둔다.
const HIT = /해킹|유출|침해|랜섬웨어|사이버 ?공격|무단 ?접근|비인가/;
// 두 글자 이름(토스·쿠팡)도 첫 낱말·쉼표 앞처럼 위치가 분명하면 인정하되, 일반명사는 여기서 막는다.
const NOT_NAME = /^(?:\d.*|[a-z]{1,2}|.|[가-힣]{2,}서|.*(?:업체|기업|업계|플랫폼|기관|정보|번호|시스템|서버|그룹사|계열사|임직원|서비스|솔루션|사이트|페이지|이용자|회원|고객|해커|조직|은행권|금융권|정부|당국)|병원|은행|저축은행|시중은행|지방은행|카드사|보험사|증권사|금융사|금융회사|대학|대학교|학교|호텔|잇단|잇따라|알뜰폰|코리아|온라인|콘텐츠|글로벌|미국|일본|중국|영국|호주|국내|해외|전세계|보안|피해|추가|의심|정황|내부|외부|비대면|모바일|개인정보.*|테이블오더|개인|카드|계좌|이름|주소|전화|공공|민간|금융|통신|공격|사고|대응|대책|점검|회의|발표|추진|권한|인증|악성|피싱|랜섬|최대|주요|대형|이통사|통신사|회사|조직개편|조직신설|표준화|동향|환경|당했다|당해|들끓|들끓는|커지|커지는|연이|연이은|늘어나|늘어나는|계속되|계속되는|잇따르|잇따르는|위험|심각)$/;
export function victims(title) {
  // 조직 소식은 사고를 당한 쪽이 아니다. 이름만으로 실제 사고 기사와 묶지 않는다.
  if (ORG_NEWS.test(title)) return new Set();
  const t = title.normalize('NFKC').replace(/^\s*(?:\[[^\]]*\]\s*)+/, ''), m = t.match(HIT);
  const excluded = /여파|사태|위탁|모의 ?해킹|소송|손해배상|과징금|제재$|주장|(?:해킹|유출)(?:에)? 이어/.test(title);
  const bare = (w, min = 2) => stripParticle(w.toLowerCase().replace(/[‘’“”'",….]/g, ''), min, /[,…]$/.test(w));
  // 사고 단어보다 뒤에 나와도 '보다폰도 뚫려'처럼 당한 쪽이 분명한 경우와,
  // 별칭으로 아는 회사가 영어 제목 중간에 있는 경우('…Vodafone Says … Hit by a Cyberattack')를 잡는다.
  const extra = new Set();
  if (!excluded) {
    for (const hit of t.matchAll(/([가-힣]{2,})\s+(?:뚫려|뚫렸|해킹당해|공격받아|침해당해)/g)) {
      const name = bare(hit[1]);
      if (!NOT_NAME.test(name)) extra.add(canon(name));
    }
    const aliasHits = new Set();
    for (const [ko, enName] of Object.entries(ALIASES)) {
      const koAt = t.search(new RegExp(`${ko}(?:에서|으로|에게|까지|부터|은|는|이|가|을|를|의|에|와|과|로|도|서)?(?=[\\s,….…·'’”]|$)`));
      if (koAt >= 0 && m && (koAt < m.index || /뚫려|뚫렸|피해|해킹|유출|침해|공격받|당해/.test(t.slice(koAt + ko.length, koAt + ko.length + 16)))) aliasHits.add(enName);
      if (/^[a-z]+$/.test(enName) && new RegExp(`\\b${enName}\\b.{0,50}\\b(?:data breach|hit by|was hacked|breached|compromised|cyberattack)\\b`, 'i').test(t)) aliasHits.add(enName);
    }
    // 별칭 회사가 둘 이상이면 어느 쪽 사고인지 가릴 수 없어 더하지 않는다.
    if (aliasHits.size === 1) extra.add([...aliasHits][0]);
  }
  // 영어 제목은 'Coinbase confirms…'나 'Vodafone data breach…'처럼 회사 이름이 앞에 오는 모양만 본다.
  const en = t.match(/^([A-Z][A-Za-z0-9&.-]*(?: [A-Z][A-Za-z0-9&.-]*){0,2}) (?:confirms|discloses|suffers|reveals|notifies|was hacked|hit by|hacked|data breach|breach|cyberattack)\b/);
  if (en && !m) { const name = canon(en[1].toLowerCase().replace(/[^a-z0-9]/g, '')); return /^(?:government|police|hackers|researchers|officials)$/.test(name) ? extra : new Set([name, ...extra]); }
  if (!m || excluded) return excluded ? new Set() : extra;
  const lead = t.slice(0, m.index), quoted = [...lead.matchAll(/[‘'“"]([^’'”"]{2,20})[’'”"]/g)].map((q) => q[1]);
  const words = lead.split(/\s+/).filter(Boolean);
  if (words.some((w) => w.split('·').map((p) => bare(p)).filter((p) => p && !NOT_NAME.test(p)).length > 1)) return new Set();
  // 첫 낱말·쉼표 앞·'개인정보' 앞은 위치가 분명해 두 글자 이름의 조사까지 떼고, 사고 단어 앞 낱말은 보수적으로 본다.
  const near = words.map((w, n) => ({ w, clear: n === 0 || /[,…]$/.test(w) || /^개인정보/.test(words[n + 1] ?? '') }))
    .filter((x, n) => x.clear || n === words.length - 1).map((x) => bare(x.w, x.clear ? 2 : 3));
  // 별칭으로 아는 이름은 '…서비스'처럼 일반명사로 끝나는 모양이어도 피해자로 인정한다(학술연구정보서비스→riss).
  return new Set([...[...near, ...quoted.map((w) => bare(w))].filter((w) => /^[가-힣a-z0-9]+$/.test(w) && (!NOT_NAME.test(w) || ALIASES[w])).map(canon), ...extra]);
}
// 약칭은 긴 이름에서 음절을 골라 줄인 모양이다(의협←대한의사협회, 엽떡←동대문엽기떡볶이, 금보원←금융보안원).
// 짧은 이름이 긴 이름에 연속으로 들어 있으면 약칭이 아니라 다른 회사일 수 있어(삼성/삼성화재) 인정하지 않는다.
const isAbbrev = (short, long) => {
  if (short.length < 2 || short.length > 3 || long.length < short.length + 2) return false;
  if (!/^[가-힣]+$/.test(short) || !/^[가-힣]+$/.test(long) || long.includes(short)) return false;
  let at = 0;
  for (const ch of long) if (ch === short[at]) at++;
  return at === short.length;
};
export const sameName = (x, y) => x === y || (Math.min(x.length, y.length) >= 4 && /^[가-힣]/.test(x) && (x.startsWith(y) || y.startsWith(x))) || isAbbrev(x, y) || isAbbrev(y, x);

// 제목 첫 낱말이 회사·제품 이름인 모양(PaperCut patches…, Citrix says…, Google Working…).
// 뒤에 한국어가 와도(PaperCut NG/MF 취약점…) 첫 낱말이 영문 이름이면 주체로 보고,
// 한국어 음차 이름(페이퍼컷…)은 별칭으로 아는 경우에만 주체로 본다.
// 일반명사·행위자·수식어는 주체로 보지 않는다. 주체만으로는 묶지 않고 사건 유형까지 겹칠 때만 묶는다.
const EN_STOP = new Set('hackers hacker attackers attacker researchers researcher officials government police critical new security zero-day how why what the a an us uk north south chinese russian american british global major top first second weekly daily report study survey warning alert update updates patch patches flaw flaws vulnerability vulnerabilities malware ransomware phishing threat threats cyber data breach breaches leak leaks exposed'.split(/\s+/));
const leadSubject = (title) => {
  const t = title.replace(/^\s*(?:\[[^\]]*\]\s*)+/, '');
  const ko = t.match(/^([가-힣]{2,})(?=[\s,….…·'’”]|$)/);
  if (ko && ALIASES[ko[1]]) return ALIASES[ko[1]];
  if (/[가-힣]/.test(t) && !/^[A-Z]/.test(t)) return null;
  const m = t.match(/^([A-Z][A-Za-z0-9&.-]*)\b/);
  if (!m || EN_STOP.has(m[1].toLowerCase())) return null;
  const name = m[1].toLowerCase().replace(/[^a-z0-9]/g, '');
  return name.length >= 3 ? canon(name) : null;
};
// 제목이 말하는 사건 유형. 같은 주체라도 패치 소식과 침해 사고처럼 유형이 다르면 주체만으로 묶지 않는다.
const eventClasses = (title) => new Set([
  ...(VULN.test(title) ? ['vuln'] : []),
  ...(/breach|\bhack(?:ed|ing|s)?\b|stole|stolen|leak|exposed|compromised|exfiltrat|cyberattack|유출|해킹|침해|공격받|탈취/i.test(title) ? ['incident'] : []),
  ...(/악용|exploit|abused|실제 ?공격|공격에 ?쓰/i.test(title) ? ['exploit'] : []),
  ...(POLICY_SIGNAL.test(title) ? ['policy'] : []),
]);

const VENDOR_RES = VENDORS.map(vendorRe);
const vendorsIn = (title) => VENDOR_RES.filter((re) => re.test(title));

// 드문 단어가 겹칠수록 같은 사건으로 본다(TF-IDF). corpus는 단어의 흔한 정도를 재는 기사 모음이다.
export function createMatcher(corpus) {
  const cache = new Map();
  const features = (i) => {
    let f = cache.get(i);
    if (!f) cache.set(i, f = { title: tokens(i.title), all: tokens(`${i.title} ${(i.summary ?? '').slice(0, 500)}`), hit: victims(i.title), vendors: vendorsIn(i.title), korean: /[가-힣]/.test(i.title), org: ORG_NEWS.test(i.title), incident: INCIDENT_SIGNAL.test(i.title), lead: leadNames(i.title), subject: leadSubject(i.title), classes: eventClasses(i.title) });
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
    // 같은 기관의 조직 개편 소식은 표현이 달라도 한 이슈다. 다른 기관의 조직 소식이나 실제 사고 기사와는 섞지 않는다.
    if (x.org && y.org) {
      if (x.lead.some((w) => y.lead.includes(w))) return true;
      if (x.lead.length && y.lead.length) return false;
    }
    if (x.org !== y.org && (x.org ? y.incident : x.incident)) return false;
    if (Math.abs((a.time ?? 0) - (b.time ?? 0)) <= 2 * 86400e3 && [...x.hit].some((v) => [...y.hit].some((w) => sameName(v, w)))) return true;
    // 영어 제목의 주체(PaperCut·Citrix·Google)가 같거나 상대 기사 피해자와 같고, 사건 유형까지 겹치면 같은 사건이다.
    if (Math.abs((a.time ?? 0) - (b.time ?? 0)) <= 2 * 86400e3
      && ((x.subject && (x.subject === y.subject || y.hit.has(x.subject))) || (y.subject && x.hit.has(y.subject)))
      && [...x.classes].some((c) => y.classes.has(c))) return true;
    // 제목에 드문 영문 이름·제품명이 겹치고 사건 유형까지 겹치면 같은 사건이다(CISA 8건, NSA PQC, HaloPSA).
    // 흔한 회사명(google·microsoft)은 본문까지 세어 자주 나오면 근거로 쓰지 않는다.
    const sharedTitle = shared(x.title, y.title).filter((w) => /^[a-z]/.test(w) && !w.startsWith('cve-') && (df.get(w) ?? 99) <= 4);
    if (Math.abs((a.time ?? 0) - (b.time ?? 0)) <= 2 * 86400e3
      && [...x.classes].some((c) => y.classes.has(c))
      && (sharedTitle.some((w) => w.length >= 4) || sharedTitle.length >= 2)) return true;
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
  const summary = stripByline(articles.find((i) => i.summary)?.summary ?? '');
  const found = facts({ category, articles, summary });
  const big = found.scale && found.status !== '해커 주장' && SCALE.find(([n]) => found.scale.n >= n);
  if (big) add(big[1], big[2]);
  if (score < THRESHOLD.주의 && found.status === '피해 확인' && articles[0].region === '국내' && (found.leaked.length || reasons.some(([l]) => l === '개인정보')) && !NOT_CASE.test(title)) add('국내 유출 피해 확인', CONFIRMED);
  // 표현이 달라도 놓치지 않게 하한을 둔다. 업계 소식과 해커 주장은 올리지 않는다.
  // 자금·자산·현금의 도난·탈취와 금액·자금이 도난당한 영문 표현도 실제 금전 피해다. 단순 '탈취·stolen'만으로는 올리지 않는다.
  const money = /카드 ?보안코드|보안코드|\b(?:CVC|CVV)\b|포인트.{0,12}무단 ?교환|무단 ?교환|(?:자금|자산|현금).{0,8}(?:도난|탈취)|(?:도난|탈취).{0,8}(?:자금|자산|현금)|\bstolen\b.{0,30}\b(?:funds|crypto|money)\b|\b(?:funds|crypto|money)\b.{0,20}\bstolen\b|\$[\d,.]+\s*(?:million|billion|trillion)?\s+(?:was\s+)?stolen\b|\bstolen\b.{0,20}\$[\d,.]+|[\d,.]+\s*(?:만|억)?\s*달러.{0,10}피해|피해액.{0,14}[\d,.]+\s*(?:만|억)?\s*달러/i.test(`${titles}\n${bodies}`);
  // 수십 곳이 한꺼번에 영향을 받거나 해킹 끝에 운영을 접은 사고도 참고에 두지 않는다.
  const wide = /(?:[1-9]\d|\d{3,})\s*곳.{0,10}(?:영향|피해)/.test(titles)
    || (/(?:해킹|침해|유출)/.test(titles) && /(?:운영|서비스|사업)(?:을)? ?종료/.test(titles));
  if (score < THRESHOLD.주의 && category !== OTHER && titleCvss >= 9) add('제목 CVSS 9점 이상은 최소 주의', THRESHOLD.주의 - score);
  else if (score < THRESHOLD.주의 && category === '침해사고·유출' && found.status !== '해커 주장' && (money || wide)) add('실제 금전 피해·금융정보 유출은 최소 주의', THRESHOLD.주의 - score);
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
  // 저장된 분류는 옛 규칙으로 정해졌을 수 있어, 조직 소식은 제목으로 다시 가린다. 사고와 조직 소식은 섞어 묶지 않는다.
  // 저장된 분류는 옛 규칙일 수 있어 제목으로 다시 가리고, 같은 분류끼리만 다시 묶는다. 조직 소식은 업계·기타와 섞지 않는다.
  const kind = (i) => (!open(i) ? '' : i.articles.some((a) => ORG_NEWS.test(a.title)) && categorize(i.articles) === OTHER ? '조직' : categorize(i.articles));
  const clean = (i) => { const summary = stripByline(i.summary ?? ''); return summary === (i.summary ?? '') ? i : { ...i, summary }; };
  const out = [];
  for (const i of issues) {
    const k = kind(i);
    // 다리 역할을 하는 기사가 나중에 오면 이미 갈라진 두 그룹도 하나로 합친다(NSA 한·영 3건).
    const hits = k ? out.filter((o) => kind(o.list[0]) === k && o.list.some((x) => parts.get(x).some((a) => parts.get(i).some((c) => same(a, c))))) : [];
    if (hits.length) { hits[0].list.push(...hits.slice(1).flatMap((o) => o.list), i); for (const o of hits.slice(1)) out.splice(out.indexOf(o), 1); }
    else out.push({ list: [i] });
  }
  return out.map(({ list }) => {
    const [first] = list;
    if (first.ai) return clean(first);
    // 취약점은 저장된 점수를 그대로 두고 분류만 다시 본다.
    if (!open(first)) { const category = categorize(first.articles); return clean(category === first.category ? first : { ...first, category, level: levelOf(category, first.score) }); }
    let next = assess(list.flatMap((i) => parts.get(i)));
    if (list.length === 1 && next.category === first.category && next.score <= first.score) return clean(first);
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
