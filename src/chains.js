// 한 업체의 해킹이 여러 고객사로 번진 사고를 묶는다. 기사 제목에서 '메타엠 해킹 여파'처럼 쓴 업체 이름을 찾고,
// 그 이름이 제목이나 소개문에 나온 다른 회사의 사고를 모은다.
import { sentences } from './facts.js';

const NAME = '([A-Za-z가-힣]{3,12})';
// '더존비즈온 그룹웨어 해킹 여파'에서는 제품 종류가 아니라 앞의 업체 이름을 읽는다.
const PATTERNS = [`${NAME}(?: (?:그룹웨어|서비스|서버|시스템|클라우드))? ?해킹 ?(?:여파|사태)`, `[가-힣]도 ${NAME} 해킹 피해`, `위탁 ?업체 ${NAME} 해킹`, `\\[${NAME} (?:해킹|사태)\\]`, `${NAME} 이어`].map((p) => new RegExp(p, 'g'));
const NOT_NAME = /^(?:해킹|침해|사이버|서버|시스템|홈페이지|서비스|클라우드|개인정보|랜섬웨어|계열사|그룹|은행|정부|국내|미국|일본|유출|확산|고객|회원|잇단|공급망|마이크로소프트|그룹웨어|냉장고|(?:퇴직 ?)?임?직원|퇴직자|협력사|협력업체|고객사|거래처|이용자|사용자|가맹점주?|(?:비밀|주민|주민등록|카드|계좌|전화|휴대전화)번호|.*(?:에서|까지|으로|하고|여부|월))$/;

// 여러 사고를 정리한 해설이나 정부 조사 소식은 피해 회사가 아니다.
const DIGEST = /^\[(?:이슈|[^\]]*(?:사태|해킹)\])|^(?:정부|과기정통부|개인정보위)/;

// list: [{ title, summary, ... }] 사고 목록. names: 이름을 찾을 때만 쓰는 추가 제목.
export function chains(list, names = []) {
  const found = new Set([...list.map((x) => x.title), ...names].flatMap((t) => PATTERNS.flatMap((re) => [...t.matchAll(re)].map((m) => m[1].replace(/(?:도|의)$/, '')))).filter((w) => w.length >= 3 && !NOT_NAME.test(w)));
  const out = [];
  for (const vendor of found) {
    const hit = list.filter((x) => x.title.includes(vendor) || sentences(x.summary ?? '').slice(0, 3).some((s) => s.includes(vendor)));
    const own = (x) => x.title.replace(/^\[[^\]]*\]\s*/, '').startsWith(vendor);
    const victims = hit.filter((x) => !own(x) && !DIGEST.test(x.title));
    if (victims.length >= 2) out.push({ vendor, origin: hit.find(own) ?? null, victims });
  }
  // 다른 업체 때문에 피해를 본 회사는 번진 사고의 시작점이 아니다.
  return out.filter((c) => !out.some((o) => o.victims.length > c.victims.length && o.victims.some((x) => x.title.startsWith(c.vendor)))).sort((a, b) => b.victims.length - a.victims.length);
}
