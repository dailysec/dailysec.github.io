// AI 브리핑: AI 기사를 같은 소식끼리 묶고 주제와 중요도를 정한다. 모두 규칙이며 유료 AI를 쓰지 않는다.
import { createHash } from 'node:crypto';
import { sameName, victims } from './analyze.js';
import { sameNumbers } from './numbers.js';

export const REST = '그 밖의 소식';
// 자주 나오는 회사·제품·주제. [화면 이름, 정규식, 종류]. 한국어와 영어 기사를 잇는 데도 쓴다.
export const NAMES = [
  ['오픈AI', /오픈 ?AI|openai|챗GPT|chatgpt|\bGPT-?\d|코덱스|\bcodex\b|샘 ?알트먼|sam altman/i, 'co'],
  ['앤트로픽', /앤트로픽|anthropic|클로드|\bclaude\b|아모데이|amodei/i, 'co'],
  ['구글', /구글|google|제미나이|\bgemini\b|딥마인드|deepmind|알파벳(?! ?순)/i, 'co'],
  ['메타', /메타(?=[,·\s의가는]|$)|\bmeta\b(?!-)|뮤즈|\bmuse\b/i, 'co'],
  ['마이크로소프트', /마이크로소프트|microsoft|\bMS\b|코파일럿|\bcopilot\b/i, 'co'],
  ['엔비디아', /엔비디아|nvidia|젠슨 ?황|jensen huang/i, 'co'],
  ['아마존', /아마존|amazon|\bAWS\b/i, 'co'],
  ['애플', /애플(?!리케이션)|\bapple\b/i, 'co'],
  ['xAI·스페이스X', /\bxAI\b|그록|\bgrok\b|스페이스X|spacex|머스크|\bmusk\b/i, 'co'],
  ['삼성', /삼성|samsung/i, 'co'],
  ['SK', /\bSK|에스케이/, 'co'],
  ['LG', /\bLG/, 'co'],
  ['네이버', /네이버|\bnaver\b/i, 'co'],
  ['카카오', /카카오|\bkakao\b/i, 'co'],
  ['현대차', /현대차|현대자동차|hyundai|보스턴 ?다이나믹스|boston dynamics/i, 'co'],
  ['중국 AI 기업', /딥시크|deepseek|알리바바|alibaba|큐원|\bqwen|문샷|moonshot|키미|\bkimi\b|화웨이|huawei|바이트댄스|bytedance|\bGLM\b|즈푸|텐센트|tencent|바이두|baidu/i, 'co'],
  ['퍼플렉시티', /퍼플렉시티|perplexity/i, 'co'],
  ['싱킹머신즈', /싱킹 ?머신|thinking machines/i, 'co'],
  ['미스트랄', /미스트랄|mistral/i, 'co'],
  ['AI 에이전트', /에이전트|에이전틱|\bagent(?:s|ic)?\b/i, 'topic'],
  ['로봇·피지컬 AI', /피지컬 ?AI|로봇|휴머노이드|physical ai|\brobot|humanoid/i, 'topic'],
  ['자율주행', /자율주행|로보택시|무인차|self-driving|robotaxi|autonomous vehicle/i, 'topic'],
  ['반도체·HBM', /HBM|반도체|AI ?칩|\bNPU\b|\bGPU\b|\bchips?\b|하이닉스|마이크론|micron/i, 'topic'],
  ['데이터센터·전력', /데이터 ?센터|전력|원전|data ?cent(?:er|re)|\bpower grid\b/i, 'topic'],
  ['AI 안전', /AI ?안전|안전성|안전장치|통제권|체르노빌|\bsafety\b|safeguard|alignment|guardrail/i, 'topic'],
  ['규제·법', /AI ?기본법|규제|법안|소송|고소|\blaw(?:s|suit)?\b|regulat|\bsues?\b|antitrust|\bFTC\b/i, 'topic'],
  ['AI 보안·해킹', /해킹|해커|사이버|보안|hack(?:er|ed|ing)|cyber/i, 'topic'],
  ['코딩', /코딩|코드(?!네임)|개발자|\bcoding\b|\bcode\b|developer/i, 'topic'],
  ['영상·이미지·음악', /영상 ?생성|이미지 ?생성|동영상|그림|음악|저작권|copyright|video (?:model|generat)|image (?:model|generat)/i, 'topic'],
  ['일자리', /일자리|고용|감원|인력 ?감축|해고|\bjobs?\b|layoffs?|workforce/i, 'topic'],
  ['투자·상장', /상장|시총|시가총액|투자 ?유치|기업가치|인수|주가|\bIPO\b|valuation|raises? \$|acqui(?:re|sition)/i, 'topic'],
];
// 한국어 기사와 영어 기사를 잇는 말. 앞은 소리대로 옮겨 쓰는 제품 이름, 뒤는 뜻이 같은 말이다.
const ALIAS = [['skydive', /스카이다이브|skydive/i], ['helium', /헬륨|helium/i], ['inkling', /잉클링|inkling/i], ['rattle', /래틀|\brattle\b/i], ['astra', /아스트라|\bastra\b/i],
  ['glimmer', /글리머|glimmer/i], ['noetra', /노에트라|noetra/i], ['gptlive', /GPT[- ]?(?:라이브|live)/i], ['waico', /AI ?협력기구|AI cooperation organi/i]];
const BOTH = [['airtraffic', /항공 ?관제|관제사|air traffic/i], ['quit', /사임|퇴사|resign|steps? down|\bquits?\b/i], ['sue', /소송|고소|\bsues?\b|lawsuit/i], ['ipo', /상장|\bIPO\b|goes public/i], ['limit', /제한|restrict|\blimits?\b/i],
  ['video', /영상|동영상|\bvideo\b/i], ['voice', /음성|목소리|\bvoice\b/i], ['math', /수학|\bmath/i], ['bio', /생물학|바이오|biolog/i], ['chip', /칩|반도체|\bchips?\b/i], ['police', /경찰|\bpolice\b/i], ['ads', /광고|\bads?\b|advertis/i],
  ['buy', /인수|acqui(?:re|res|red|sition)\b|\bbuys\b/i], ['layoff', /감원|해고|인력 ?감축|layoffs?|job cuts/i], ['safety', /안전|\bsafety\b/i], ['browser', /브라우저|\bbrowser\b/i], ['speaker', /스피커|\bspeaker\b/i], ['robot', /로봇|\brobot/i], ['shopping', /쇼핑|\bshopping\b/i],
  ['teen', /청소년|미성년|10대 |\bteen|\bkids\b|\bminors\b/i], ['copyright', /저작권|copyright/i], ['earnings', /실적|earnings|quarterly/i], ['research', /연구|research/i], ['datacenter', /데이터 ?센터|data ?cent/i], ['exresearcher', /전 연구원|former researchers?/i], ['agent', /에이전트|\bagents?\b/i],
  ['security', /보안|\bsecurity\b/i], ['windows', /윈도우|\bwindows\b/i], ['war', /전쟁|군사|\bwar\b|military/i], ['election', /선거|election/i], ['health', /의료|건강|medical|\bhealth\b/i], ['investor', /투자자|investors?/i], ['power', /전력|\bpower\b|electricity/i]];

// 제목만 보고 빼는 글: 사진, 행사 안내, 시상, 연재, 상품 추천.
const DROP = /^\[(?:포토|인사|부고|게시판|표|그래픽|AI ?카툰|내면 지도|동정|알림)|\[\d+월 ?\d+일\]|내면 지도|AI ?카툰|best (?:books|gifts|deals)|gift guide|picked by wired|favorite installer|\bcoupon|promo code|포토\]/i;
const MINOR = /\[(?:사설|기고|칼럼|인터뷰|기자수첩|특징주|머니플로우|샷!|현장|혁신상품|\d{4}년.{0,8}혁신상품)|대상\]|대상 수상|(?:장관|부총리|총리) ?표창|수상$|성료|웨비나|세미나|업무협약|\bMOU\b|교육생|공모전|체험단|실습 교육|AI ?교육에|수강|홍보영상|결의안|뉴욕증시|코스피|코스닥|서학개미|순매수|\bETF\b|사전신청|기념식|봉사|후원|세탁|건조기|비스포크|가전|\d+g 대화면|이슈트렌드|ZD브리핑|신작\]/i;
const AIRE = /(?<![A-Za-z])(?:A\.?I\.?|AGI|LLM|sLM|GPT|HBM|NPU|GPU)(?![A-Za-z])|인공지능|생성형|언어 ?모델|파운데이션 모델|machine learning|language model|robot|로봇|자율주행|휴머노이드|neural|chatbot|챗봇/i;

const CATS = [
  ['연구·기술', /연구진|연구팀|논문|학계|수학|과학자|벤치마크|증명|\bpaper\b|\bresearch(?:ers)? (?:show|find|finds|found)|study (?:shows|finds)|mathemat|\bproof\b|benchmark|science|scientist|biology|평가 생태계|학술|아키텍처|트랜스포머|증류/i],
  ['정책·안전', /규제|법안|기본법|소송|고소|정부|국회|장관|부총리|의회|유엔|\bUN\b|EU|협력기구|안전|윤리|개인정보|제재|통제|저작권|사임|공청회|지자체|제한|거버넌스|기술격차|\blaw|regulat|\bsues?\b|lawsuit|congress|senate|\bFTC\b|\bDOJ\b|antitrust|safety|police|policy|government|ethic|whistleblower|copyright|해킹|사이버 ?공격|cyberattack|security/i],
  ['반도체·인프라', /HBM|반도체|AI ?칩|\bNPU\b|\bGPU\b|\bchips?\b|데이터 ?센터|data ?cent(?:er|re)|전력|원전|마이크론|하이닉스|퀄컴|엔비디아|nvidia|클라우드 인프라|서버|통신망/i],
  ['기업·투자', /상장|시총|시가총액|투자|인수|매출|수익|주가|실적|기업가치|\bIPO\b|valuation|raises?\b|funding|acqui|revenue|\$\d|감축|감원|해고|layoff|지분|제휴|전략|영업|wall street|올해의 인물|광고|부호|재산|월급|조직/i],
  ['모델·서비스', /출시|공개|선보|도입|업데이트|베타|추가|확대|무료|모델|기능|앱\b|launch|releas|introduc|announc|unveil|available|rolls? out|new model|\badds?\b|built|\bapp\b|\bAPI\b|open[- ]?(?:source|weight)/i],
];
export const CATEGORY_ORDER = ['모델·서비스', '기업·투자', '반도체·인프라', '정책·안전', '연구·기술', '산업·활용', REST];
const LAUNCH = /출시|(?:모델|기술|기능|서비스|에이전트|AI).{0,12}공개|오픈소스|launches|introducing|releases|unveils|available today/i;
const BIGLAB = new Set(['오픈AI', '앤트로픽', '구글', '메타', '마이크로소프트', '엔비디아', 'xAI·스페이스X', '애플']);

const STOP = new Set(`ai 인공지능 공개 출시 발표 기술 서비스 모델 시대 기업 정부 국내 글로벌 세계 미국 중국 한국 올해 내년 이번 위해 통해 대한 관련 기반 활용 개발 지원 확대 강화 추진 본격화 시장 경쟁 최대 최초 첫 새로운 가능 분야 사업 산업 이용자 사용자 고객 에이전트 에이전틱 데이터 시스템 플랫폼 the a an of to in on for and with by from new how why what is are its it this that your you can will has have at as be more than not but or into about model models says say could using use tool tools 있는 없는 하는 위한 따른 넘어 이어 달러 생성형 챗gpt 2026 2027 2026년 2027년`.split(/\s+/));
const PARTICLE = /(?:에서|으로|에게|까지|부터|이라|라는|은|는|이|가|을|를|의|에|와|과|로|도)$/u;
const words = (s) => (sameNumbers(s.normalize('NFKC')).toLowerCase().match(/[a-z][a-z0-9.+-]*[a-z0-9]|\d[\d,.]*(?:조|억|만|%)?(?:달러|원|명|배)?|[가-힣]{2,}/g) ?? [])
  .map((w) => (/^[가-힣]{3,}$/.test(w) ? w.replace(PARTICLE, (m, at) => (at >= 2 ? '' : m)) : w)).filter((w) => !STOP.has(w) && !/^\d$/.test(w));
export const namesIn = (s) => NAMES.filter(([, re]) => re.test(s)).map(([n]) => n);

// 드문 낱말이 제목에서 많이 겹칠수록 같은 소식으로 본다.
export function createMatcher(corpus) {
  const cache = new Map();
  const feat = (i) => {
    let f = cache.get(i);
    if (!f) {
      const co = NAMES.filter(([, re, kind]) => kind === 'co' && re.test(i.title)).map(([n]) => n);
      const alias = ALIAS.filter(([, re]) => re.test(i.title)).map(([n]) => `#${n}`);
      const both = BOTH.filter(([, re]) => re.test(i.title)).map(([n]) => `=${n}`);
      const latin = (i.title.match(/[A-Z][A-Za-z0-9.]{2,}/g) ?? []).map((w) => w.toLowerCase()).filter((w) => !STOP.has(w));
      cache.set(i, f = { co, alias, hit: victims(i.title), cross: new Set([...alias, ...both, ...co, ...latin]), title: new Set([...words(i.title), ...alias, ...co]), all: new Set([...words(`${i.title} ${(i.summary ?? '').slice(0, 260)}`), ...alias, ...co, ...both, ...latin]), ko: /[가-힣]/.test(i.title) });
    }
    return f;
  };
  const df = new Map();
  for (const i of corpus) for (const w of feat(i).all) df.set(w, (df.get(w) ?? 0) + 1);
  const weight = (w) => Math.log((corpus.length + 1) / (df.get(w) ?? 1));
  const sum = (list, p = 1) => list.reduce((s, w) => s + weight(w) ** p, 0);
  const norm = (set) => Math.sqrt(sum([...set], 2)) || 1;
  const cos = (x, y) => sum([...x].filter((w) => y.has(w)), 2) / (norm(x) * norm(y));
  return (a, b) => {
    if (Math.abs(a.time - b.time) > 2.5 * 86400e3) return false;
    const [x, y] = [feat(a), feat(b)];
    if ([...x.hit].some((v) => [...y.hit].some((w) => sameName(v, w)))) return true;
    if (x.co.length && y.co.length && !x.co.some((c) => y.co.includes(c))) return false;
    if (x.alias.some((n) => y.alias.includes(n)) && (x.ko !== y.ko || cos(x.all, y.all) >= 0.1)) return true;
    if (x.ko !== y.ko) {
      // 회사나 고유한 이름이 같고, 뜻이 같은 말이 둘 이상 겹쳐야 같은 소식으로 본다.
      const c = [...x.cross].filter((w) => y.cross.has(w)), said = c.filter((w) => w[0] === '=');
      return (said.length >= 2 && c.length >= 3 && sum(c) >= 8) || (said.length >= 1 && c.some((w) => /^[a-z]/.test(w)) && sum(c) >= 7.5);
    }
    const common = [...x.title].filter((w) => y.title.has(w));
    if (common.length < 2) return false;
    const t = cos(x.title, y.title), all = cos(x.all, y.all);
    return t >= 0.42 || (t >= 0.17 && all >= 0.13 && sum(common) >= 8) || (t >= 0.1 && all >= 0.27);
  };
}

// 한 기사가 이미 묶인 기사의 절반 이상과 같아야 들어간다. 비슷한 글이 꼬리를 물고 이어지는 것을 막는다.
export function cluster(items, same = createMatcher(items)) {
  const groups = [];
  for (const i of [...items].sort((a, b) => a.time - b.time)) {
    const g = groups.map((list) => [list, list.filter((x) => same(x, i)).length / list.length]).filter(([, r]) => r >= 0.5).sort((a, b) => b[1] - a[1])[0];
    if (g) g[0].push(i); else groups.push([i]);
  }
  return groups;
}

export const relevant = (i) => !DROP.test(i.title) && (i.kind !== '언론' || AIRE.test(`${i.title} ${(i.summary ?? '').slice(0, 300)}`) || namesIn(i.title).length > 0);

export function assess(group) {
  const rank = (i) => (i.region === '국내' ? 4 : 0) + (i.kind === '공식' ? 1 : 0) + (i.summary ? 2 : 0) - (MINOR.test(i.title) ? 3 : 0);
  const articles = [...group].sort((a, b) => rank(b) - rank(a) || a.time - b.time);
  const titles = articles.map((i) => i.title).join('\n'), [head] = articles;
  const outlets = new Set(articles.map((i) => i.source)), names = namesIn(titles);
  const minor = articles.every((i) => MINOR.test(i.title) || i.kind === '커뮤니티');
  const reasons = [];
  let score = 0;
  const add = (why, n) => { score += n; reasons.push([why, n]); };
  if (outlets.size > 1) add(`${outlets.size}곳 보도`, Math.min(outlets.size - 1, 5) * 2);
  if (articles.some((i) => i.kind === '공식')) add('회사 공식 발표', 1);
  if (names.some((n) => BIGLAB.has(n))) add('주요 AI 기업', 2);
  if (LAUNCH.test(titles)) add('새 모델·기능', 1);
  if (/조 ?(?:달러|원)|\d억 ?달러|billion|trillion/i.test(titles)) add('큰 금액', 1);
  if (/소송|규제|기본법|안전|lawsuit|regulat|safety/i.test(titles)) add('정책·안전 쟁점', 1);
  if (minor) score = Math.min(score, 1);
  const find = (s) => CATS.find(([, re]) => re.test(s))?.[0];
  const first = articles.reduce((m, i) => (i.time < m.time ? i : m));
  return { id: createHash('sha256').update(first.link).digest('hex').slice(0, 10), title: head.title, summary: ((articles.find((i) => i.summary) ?? head).summary ?? '').replace(/^\([^)]{0,30}=연합뉴스\)[^=]{0,30}=\s*/, ''),
    category: minor ? REST : find(head.title) ?? find(titles) ?? '산업·활용', score, reasons: reasons.map(([w]) => w), names,
    articles: articles.map(({ source, region, kind, title, link, time, summary }) => ({ source, region, kind, title, link, time, summary: (summary ?? '').slice(0, 400) })) };
}

export const byScore = (a, b) => b.score - a.score || b.articles.length - a.articles.length || b.articles[0].time - a.articles[0].time;
export const analyze = (items, same) => cluster(items.filter(relevant), same).map(assess).sort(byScore);

const overlap = (a, b) => { const w = new Set(words(b)); return new Set(words(a).filter((x) => w.has(x))).size; };
// 맨 위에 보일 소식. 한 회사 소식만 늘어서지 않게 회사마다 두 건까지만 뽑는다.
export function headlines(issues, max = 6) {
  const used = new Map(), out = [];
  for (const i of issues) {
    const co = i.names.find((n) => BIGLAB.has(n));
    if (i.category === REST || i.score < 2 || (i.score < 3 && new Set(i.articles.map((a) => a.source)).size < 2) || (co && (used.get(co) ?? 0) >= 2) || out.some((o) => overlap(o.title, i.title) >= 3)) continue;
    if (co) used.set(co, (used.get(co) ?? 0) + 1);
    out.push(i);
    if (out.length === max) break;
  }
  return out;
}
