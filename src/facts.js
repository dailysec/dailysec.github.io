// 기사 제목과 소개문에서 진행 상태, 피해 규모, 유출 항목을 규칙으로 뽑고 할 일을 정한다.
// 잘못 읽을 수 있으므로 확실한 표현이 있을 때만 붙이고, 없으면 비워 둔다.

// 연합뉴스식 바이라인. '기자·특파원·통신원 =' 뒤 본문은 남긴다. 수집·소개문 정리·이슈 요약 확정에서 함께 쓴다.
export const stripByline = (s) => s.replace(/^\s*(?:\[[^\]]{2,24}\]\s*)*[\[(][^\])]{0,30}=연합뉴스[\])]\s*[^=]{0,30}(?:기자|특파원|통신원)\s*=\s*/, '');
// 매체 피드는 문단 사이 공백을 잃어버리고 소제목(■, ◆)을 본문에 이어 붙인다.
export const tidy = (s) => stripByline(s.replace(/(?<=[가-힣)”’"'])([.?!])(?=[가-힣A-Za-z“‘"▲■◆●(])/g, '$1 ')).replace(/^\s*\[?This is a Guest Diary by[^\]]{5,160}\]\s*/i, '').replace(/^\s*Written by: .{5,300}? (?=Introduction )/, '').replace(/^\s*\|\s*[^|]{2,40}기자\s*\|\s*/, '').replace(/^\s*(?:\[[^\]]{2,24}\]\s*)+/, '').replace(/\s+/g, ' ').trim();

const isEnd = (s) => /[.!?…]["”’)]?$/.test(s);
const END = /(?<=[.!?…]["”’)]?)(?<!\b(?:[A-Z]|Inc|Corp|Ltd|Co|Mr|Ms|Dr|vs|No|St)\.)\s+/;
export function sentences(text) {
  const body = tidy(text).replace(/(?<=.{40})\s*[■◆●].*$/, '');
  const list = body.split(END).filter(Boolean);
  // 피드가 중간에서 잘라 낸 마지막 문장은 뜻이 뒤집힐 수 있어 쓰지 않는다. 예: "비밀번호는 유출(되지 않았다)"
  if (list.length > 1 && !isEnd(list.at(-1))) list.pop();
  return list;
}

export function excerpt(text, max = 200) {
  let out = '';
  for (const s of sentences(text ?? '')) {
    if (out && out.length + s.length + 1 > max) break;
    out += (out ? ' ' : '') + s;
  }
  return out.length > max ? `${out.slice(0, max).replace(/\s+\S*$/, '')}…` : out;
}

const num = (s) => Number(s.replace(/,/g, ''));
// '38만9,450' → 389450
export function koreanNumber(s) {
  const m = s.match(/^(?:([\d,.]+)억)?\s?(?:([\d,.]+)만)?\s?(?:([\d,.]+)(천)?)?$/);
  if (!m || !/\d/.test(s)) return null;
  const n = (m[1] ? num(m[1]) * 1e8 : 0) + (m[2] ? num(m[2]) * 1e4 : 0) + (m[3] ? num(m[3]) * (m[4] ? 1000 : 1) : 0);
  return Number.isFinite(n) ? Math.round(n) : null;
}

const KO = /(최대|최소|약|총)?\s?((?:[\d,.]+억)?\s?(?:[\d,.]+만)?\s?(?:\d[\d,]*천?)?)\s?여?\s?(명|건|개 계정|(?<=(?:내역|정보|데이터) ?[\d,만천억 ]{3,14})개|개(?=\s?(?:보유|파일|문서|유출)))/g;
const EN = /(up to|at least|approximately|about|over|more than|nearly)?\s?(\d[\d,.]*)\s?(million|billion|k\b)?\s+(?:[a-z]+\s){0,2}?(people|users|customers|patients|individuals|accounts|records|employees|members)\b/gi;
const QUAL = { 약: '약', about: '약', approximately: '약', nearly: '약', 최대: '최대', 'up to': '최대', 최소: '최소', 'at least': '최소', 'over': '최소', 'more than': '최소' };
const UNIT = { accounts: '계정', records: '건', '개 계정': '계정' };
const LEAK = /유출|노출|침해|탈취|피해|영향|통지|breach|stolen|stole|leak|expos|impact|affect|compromis/i;

function amounts(text) {
  const out = [];
  for (const m of text.matchAll(KO)) {
    const n = koreanNumber(m[2].trim());
    // '500만여 명에게 경고를 보냈다'처럼 알림을 받은 사람 수는 피해 규모가 아니다.
    if (!n || (/^에게/.test(text.slice(m.index + m[0].length)) && !/통지/.test(text))) continue;
    out.push({ n, unit: UNIT[m[3]] ?? m[3], qual: QUAL[m[1]] ?? '' });
  }
  for (const m of text.matchAll(EN)) {
    const n = Math.round(num(m[2]) * ({ million: 1e6, billion: 1e9, k: 1e3 }[m[3]?.toLowerCase()] ?? 1));
    if (n) out.push({ n, unit: UNIT[m[4].toLowerCase()] ?? '명', qual: QUAL[m[1]?.toLowerCase()] ?? '' });
  }
  return out.filter((a) => a.n >= 100).sort((a, b) => b.n - a.n);
}
export function readable(n) {
  const [eok, man, rest] = [Math.floor(n / 1e8), Math.floor((n % 1e8) / 1e4), n % 1e4];
  return [eok && `${eok.toLocaleString('ko-KR')}억`, man && `${man.toLocaleString('ko-KR')}만`, rest && rest.toLocaleString('ko-KR')].filter(Boolean).join(' ');
}

const ITEMS = [['비밀번호', /비밀번호|passwords?\b|credentials/i], ['카드번호', /(?<!포인트)(?<!포인트 )카드 ?(?:번호|정보|보안코드)|보안코드|credit card|payment card|\b(?:CVC|CVV)\b/i], ['계좌번호', /계좌/i],
  ['주민등록번호', /주민등록번호|사회보장번호|social security/i], ['여권번호', /여권|passport/i], ['건강정보', /진료|검사 ?(?:정보|결과)|medical|health (?:data|information)/i],
  ['연락처', /전화번호|연락처|이메일|휴대전화|phone numbers?|email address/i]];
// 사고가 아니라 통계, 해설, 제품 홍보, 제재 소식인 제목. 유출 사고 목록에서 뺀다.
export const NOT_CASE = /기능 강화|기술로|공략|성과\]|\d+건 중|쇼크\]|제재$|\d%는|\d+곳서|^[“"][^”"]*[”"]$|[”"]\.{2,3} ?다크웹 시장|국제표준|주목$|이슈 진단\]|합동조사|확인 요청$|전 세계 공격/;
export const DENY = /않|미유출|없(?:다|었|는|음)|제외|아니|\bnot\b|\bno (?:evidence|indication)|n't\b/;

const CLAIM = /주장|판매 ?(?:게시물|글)|보유하고 있다는 글|판매한다는 글|\bclaim(?:s|ed)?\b|alleged/i;
const SUSPECT = /의심|정황|가능성|조사 ?중|조사에 착수|확인되지 않|investigat|suspected|possible|\bmay have\b/i;
const CONFIRM = /유출(?:됐|되|된)|확인(?:했|됐|돼)|(?<!개)인정|사과|통지|confirm(?:s|ed)?\b|disclos(?:es|ed)\b|\bbreach (?:impacts|exposes|affects)|notif(?:y|ies|ied)|suffers?\b.*breach|was hacked|led to .*breach/i;
const FOLLOW = /처음 공개|뒤늦게|(?:또|피해) 확대|정정|신고 내역|지난 ?(?:달|\d+월).{0,12}(?:발생한|공개한)|previously disclosed|disclosed in \w+/i;
const NOTICE = /통지|공시|notif(?:y|ies|ied|ication)|\bSEC filing/i;
const DOWN = /(?:사이트|홈페이지|서비스|서버|시스템).{0,12}(?:폐쇄|중단|차단된 상태)|사이트 폐쇄|offline|outage|shut(?:s|ting)? down/i;

export function facts(issue) {
  const incident = issue.category === '침해사고·유출';
  const titles = issue.articles.map((a) => a.title);
  const lead = sentences(issue.summary ?? '');
  const title = titles.join(' \n ');
  const text = [...titles, ...lead].join(' \n ');
  const out = { status: '', flags: [], scale: null, leaked: [] };

  if (incident) {
    // 제목이 가장 믿을 만하다. 제목에 없으면 소개문 앞부분을 본다.
    const read = (s) => (CLAIM.test(s) ? '해커 주장' : /(?:진위|여부).{0,4}(?:확인|파악)|(?:확인|파악) ?필요/.test(s) ? '의심·조사 중' : /확인|(?<!개)인정/.test(s) ? '피해 확인' : SUSPECT.test(s) ? '의심·조사 중' : CONFIRM.test(s) ? '피해 확인' : '');
    out.status = read(title) || read(lead.slice(0, 3).join(' '));
    // 제목에 피해 인원까지 나오면 '가능성'은 일부 항목 이야기일 때가 많다. 소개문에서 집계·통지가 끝났으면 확인으로 본다.
    if (out.status === '의심·조사 중' && amounts(title).length && /집계|통지|유출됐다고/.test(lead.slice(0, 2).join(' ')) && !/확인되지 않/.test(text)) out.status = '피해 확인';
    if (FOLLOW.test(text)) out.flags.push('후속 보도');
    if (NOTICE.test(text)) out.flags.push('통지·공시');
    if (DOWN.test(text)) out.flags.push('서비스 중단');

    const inTitle = titles.filter((t) => LEAK.test(t) || /해킹|hack/i.test(t)).flatMap(amounts).sort((a, b) => b.n - a.n);
    // '두 회사에서 각각 2859명·1727명'은 어느 회사의 숫자인지 알 수 없다.
    const several = titles.some((t) => /각각 ?[\d,.]+[만천억]* ?[명건]/.test(t));
    const found = several ? [] : inTitle.length ? inTitle : lead.filter((s) => LEAK.test(s)).flatMap(amounts);
    if (found.length) {
      const [a] = found;
      const basis = out.status === '해커 주장' ? '해커 주장' : out.status === '의심·조사 중' ? '조사 중' : out.status === '피해 확인' ? '발표 기준' : '보도 기준';
      out.scale = { n: a.n, text: `${a.qual ? `${a.qual} ` : ''}${readable(a.n)}${a.unit === '계정' ? ' 계정' : a.unit}`, basis };
    }
    const named = [...titles, ...lead].filter((s) => LEAK.test(s) && !DENY.test(s)).join(' ');
    out.leaked = ITEMS.filter(([, re]) => re.test(named)).map(([l]) => l);
  }
  return out;
}

// 취약점을 공격하는 데 필요한 조건. CVSS 벡터와 CISA 평가(SSVC)에서 읽는다.
export function conditions(d = {}) {
  const v = d.vector ?? '';
  return [/AV:N/.test(v) ? '네트워크로 공격' : /AV:A/.test(v) ? '인접 네트워크 필요' : /AV:[LP]/.test(v) ? '기기 접근 권한 필요' : '',
    /PR:N/.test(v) ? '로그인 불필요' : /PR:[LH]/.test(v) ? '로그인 필요' : '', /UI:[RPA]/.test(v) ? '사용자가 열어야 함' : '',
    d.automatable ? '자동화 공격 가능' : '', d.poc ? '공격 코드 공개' : ''].filter(Boolean);
}

const SERVICE = { 비밀번호: '같은 비밀번호를 쓰는 다른 서비스까지 비밀번호를 바꾸세요', 카드번호: '카드사에 재발급을 문의하고 결제 내역을 확인하세요', 계좌번호: '계좌 거래 알림을 켜세요',
  주민등록번호: '명의도용 여부를 확인하세요' };

// 누가 무엇을 해야 하는지. 기사에 적힌 지시가 아니라 조건에 따라 고른 일반 안내다.
export function action(issue, f) {
  if (issue.category === '취약점·패치') {
    const infos = issue.cves.map((c) => issue.info?.[c] ?? {});
    const open = infos.some((d) => /AV:N/.test(d.vector ?? '') && /PR:N/.test(d.vector ?? '') && !/UI:[RPA]/.test(d.vector ?? ''));
    if (issue.exploited.length || issue.points?.some(([l, p]) => l === '실제 공격 보도' && p >= 4)) return { who: '담당자', text: `${issue.exploited.length ? '실제 공격에 쓰이고 있습니다' : '공격 또는 공격 시도가 보도됐습니다'}. 이 제품을 쓰면 먼저 패치하고 침해 흔적도 확인하세요.${open ? ' 바로 패치하기 어렵다면 외부 접속부터 막으세요.' : ''}` };
    if (open) return { who: '담당자', text: '로그인 없이 네트워크로 공격할 수 있습니다. 외부에서 접속되는 장비부터 패치하세요.' };
    return { who: '담당자', text: issue.cves.length ? '이 제품을 쓰면 공식 권고에서 수정 버전을 확인하세요.' : '이 제품을 쓰면 제조사 공지를 확인하세요.' };
  }
  if (issue.category === '침해사고·유출' && f.status && f.status !== '해커 주장') {
    const steps = f.leaked.map((l) => SERVICE[l]).filter(Boolean).slice(0, 3);
    return { who: '이용자', text: `이 서비스를 이용했다면 ${[...steps, '회사를 사칭한 문자와 메일에 주의하세요'].join('. ')}.` };
  }
  return null;
}
