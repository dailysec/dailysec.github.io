// 임원 보고용 리포트의 집계. 화면은 report-page.js가 그린다.
import { industry } from './industry.js';
import { OTHER, byPriority } from './analyze.js';
import { conditions, facts, sentences } from './facts.js';
import { incidents } from './tools.js';
import { DAY, dayTime } from './pages.js';

const iso = (t) => new Date(t + 9 * 3600e3).toISOString().slice(0, 10);
export const shift = (d, n) => iso(dayTime(d) + n * DAY);
const korean = (s) => /[가-힣]/.test(s);
const RANSOM = /랜섬웨어|ransomware/i;
// 뉴스가 아니라 홍보·행사 소식. 저장된 지난 브리핑에는 다른 분류로 남아 있을 수 있다.
const PROMO = /표창|수상\b|수상[.… ]|컨퍼런스|세미나|참가기업|모집$|해킹 ?(?:방어 ?)?(?:대회|시험)/;
const major = (i) => i.level !== '참고' && i.category !== OTHER && !PROMO.test(i.title);

// 최근 7일, 달, 끝난 주(월~일) 순서. 하루뿐인 기간은 만들지 않는다.
export function periods(days) {
  const last = days[0].date, first = days.at(-1).date;
  const out = [{ key: 'report', kind: '최근 7일', from: shift(last, -6), to: last, live: true }];
  for (let m = last.slice(0, 7); m >= first.slice(0, 7); m = shift(`${m}-01`, -1).slice(0, 7)) {
    const end = shift(`${shift(`${m}-28`, 4).slice(0, 7)}-01`, -1);
    out.push({ key: `report-${m}`, kind: '월간', from: `${m}-01`, to: end < last ? end : last, live: end >= last });
  }
  const weekday = (new Date(`${last}T00:00:00Z`).getUTCDay() + 6) % 7;
  for (let mon = shift(last, -weekday - 7); shift(mon, 6) >= first; mon = shift(mon, -7)) out.push({ key: `report-${mon}`, kind: '주간', from: mon, to: shift(mon, 6) });
  return out.filter((p) => days.filter((b) => b.date >= p.from && b.date <= p.to).length > 1);
}

// 며칠에 걸쳐 보도되거나 같은 취약점을 다룬 이슈를 한 건으로 묶는다.
// 묶음끼리 다시 이어 붙이지 않는다. 여러 취약점을 다룬 기사 하나 때문에 관계없는 것까지 합쳐지기 때문이다.
export function group(days, earlier) {
  const rest = days.flatMap((b) => b.issues.filter(major).map((i) => ({ i, date: b.date, ids: new Set([i.id, ...earlier(i).map((e) => e.id)]) }))).sort((a, b) => byPriority(a.i, b.i));
  const same = (a, b) => (a.i.cves.length && b.i.cves.length ? a.i.cves.some((c) => b.i.cves.includes(c)) : a.ids.has(b.i.id) || b.ids.has(a.i.id));
  const out = [];
  for (const x of rest) {
    const g = out.find((o) => same(o.list[0], x));
    if (g) g.list.push(x); else out.push({ list: [x] });
  }
  return out.map(({ list }) => ({ ...list[0], list, title: titleOf(list) }));
}

const clean = (t) => t.replace(/^\s*\[(?:긴급|단독|속보|종합|주의|이슈체크|이슈)\]\s*/, '');
// 한국어 제목이 있으면 그것을, 없으면 제품 이름으로 만든 제목을 쓴다.
function titleOf(list) {
  const found = list.flatMap(({ i }) => [i.title, ...i.articles.map((a) => a.title)]).find(korean);
  if (found) return clean(found);
  const { i } = list[0], c = i.cves.find((x) => i.info?.[x]?.product);
  if (i.category === '취약점·패치' && c) return `${i.info[c].product} 취약점${i.exploited.length ? ', 실제 악용 확인' : ''} (${c}${i.cves.length > 1 ? ' 등' : ''})`;
  return i.title;
}

// 왜 중요한지 짧은 근거. 점수가 아니라 확인된 사실만 쓴다.
function why({ i, list }) {
  const infos = list.flatMap((x) => x.i.cves.map((c) => x.i.info?.[c] ?? {})), f = i.facts ?? facts(i);
  const cvss = Math.max(0, ...infos.map((d) => d.cvss ?? 0)), points = new Set(list.flatMap((x) => x.i.reasons));
  const out = i.category === '침해사고·유출' ? [f.status, f.scale && `${f.scale.text}(${f.scale.basis})`, f.leaked.length && `${f.leaked.join('·')} 포함`]
    : [list.some((x) => x.i.exploited.length) ? '실제 악용 확인(CISA)' : points.has('실제 공격 보도') && '공격 보도 있음', infos.some((d) => d.kev?.ransomware) && '랜섬웨어 공격에 사용',
      infos.some((d) => conditions(d).includes('로그인 불필요')) && '로그인 없이 공격 가능', cvss >= 7 && `CVSS ${cvss.toFixed(1)}`];
  const press = new Set(list.flatMap((x) => x.i.articles.map((a) => a.source))).size;
  return [...out, press > 1 && `${press}개 매체 보도`].filter(Boolean);
}

// 국내 매체는 해외 사고도 많이 다룬다. 제목과 첫 문장에 나온 나라로 국내 사고를 가린다.
const ABROAD = /팬박스|님블바이츠|해킹 포럼|지엘아이넷|MS 웹서버|부킹닷컴|깃허브|퍼플렉시티|파페치|네슬레|액센츄어|넷플릭스|도어대시|패스워드 매니저|일본|미국|영국|호주|캐나다|중국|대만|홍콩|인도(?!네|적)|독일|프랑스|스페인|이탈리아|네덜란드|스위스|스웨덴|노르웨이|폴란드|러시아|우크라이나|이스라엘|이란|브라질|멕시코|싱가포르|베트남|태국|필리핀|인도네시아|유럽|글로벌 (?:보안|기업)|[美日英中獨佛]/;
const HOME = /국내|한국(?!고고)|개인정보보호위|개인정보위|KISA|한국인터넷진흥원|금융감독원|금감원|행안부|과기정통부|경찰청/;
export function atHome({ i }) {
  if (!i.articles.some((a) => a.region === '국내') || i.articles.some((a) => a.region === '해외')) return false;
  // 공격자의 국적이나 함께 언급된 해외 계열사는 피해를 본 곳이 아니다.
  const attacker = /(?:중국|러시아|북한|이란)(?:[·,] ?(?:중국|러시아|북한|이란))* ?(?:해커|해킹|공격자)\S*/g;
  if (ABROAD.test(i.title.replace(attacker, ''))) return false;
  const lead = sentences(i.summary ?? '').slice(0, 2).join(' ').replace(attacker, '').replace(/(?:일본|미국|중국) 계열사/g, '');
  return !ABROAD.test(lead) || HOME.test(`${i.title} ${lead}`);
}

// 제목 맨 앞에 나오는 회사 이름. 같은 회사의 후속 기사를 한 사고로 묶는 데 쓴다.
const GENERIC = /^(?:\d.*|또|랜섬웨어|해킹.*|다크웹.*|개인정보.*|고객.*|회원.*|글로벌|온라인|국내|해외|정부|금융.*|은행|사이버.*|보안.*|서버|홈페이지|플랫폼|게임.*|조직|데이터|이용자.*|공급망|the|hackers?|attackers?|data|breach|cyber.*|ransomware|new|fake|medical|british|polish|japan.*|canad.*|german.*|greece|texas|thai|five|over|us)$/i;
export function company(title) {
  // 'A 해킹 여파로 B…'에서 사고를 당한 곳은 B다.
  const words = clean(title).replace(/^\[[^\]]*\]\s*/, '').replace(/^\S+ 해킹 여파\S*/, (all) => all.split(/…|\.{2,}/).slice(1).join(' ')).split(/[\s,，…·‘’“”"'()]+|\.{2,}/).filter(Boolean);
  const w = words.slice(0, 4).find((x) => !GENERIC.test(x) && !ABROAD.test(x));
  const name = w?.replace(/(?:에서|은|는|을|를|의|도)$/u, '') ?? '';
  return name.length >= (korean(name) ? 4 : 5) ? name : '';
}

// 따옴표로 묶은 서비스 이름. 이름이 짧아 company()가 놓치는 것을 잡는다.
const quoted = (title) => [...title.matchAll(/(?<!도구 ?|웜 ?|조직 ?)[‘“'"]([가-힣A-Za-z]{2,10})[’”'"]/g)].map((m) => m[1]).filter((w) => !GENERIC.test(w) && !/^(?:비상|이름|고객번호|외부시스템)$/.test(w));

// '티오더 해킹', 'LF몰, 외부…'처럼 사고를 당한 쪽으로 쓰인 이름. 다른 회사로 번진 원인으로 나온 이름은 뺀다.
export function subject(title) {
  const t = clean(title).replace(/^\[[^\]]*\]\s*/, '');
  for (const m of t.matchAll(/([A-Za-z0-9가-힣]{2,12})(?:,| (?:또 )?(?:해킹|개인정보|침해|사이버))(?! ?(?:여파|사고 여파))/g)) {
    if (GENERIC.test(m[1]) || /위탁 ?업체 $|[가-힣]도 $/.test(t.slice(0, m.index)) || /^(?:.*(?:업체|기업|플랫폼|기관|정보|번호|시스템|서버|그룹|임직원|잇단|미국|일본|추가|덮친|서비스|유출|클라우드|리전|해커|사고|피해|[명건곳만])|[\d]+.*)$/.test(m[1])) continue;
    return m[1].replace(/(?:에서|은|는|을|를|의|도)$/u, '').toLowerCase();
  }
  return '';
}

// 사고는 회사별로 한 건. 피해 규모가 나온 기사를 대표로 삼는다.
export function cases(days, earlier, from = '') {
  const size = (e) => (e.f.status === '해커 주장' ? 0 : e.f.scale?.n ?? 0), sure = (e) => (e.f.status === '피해 확인' ? 1 : 0);
  const out = [];
  for (const e of incidents(days, earlier).filter((x) => !PROMO.test(x.i.title)).sort((a, b) => sure(b) - sure(a) || size(b) - size(a) || byPriority(a.i, b.i))) {
    const name = company(e.i.title).toLowerCase(), before = earlier(e.i).map((x) => x.date).filter((d) => d < from).sort()[0];
    // 표기가 조금 달라도(롯데온, 롯데ON) 앞 글자와 피해 규모가 같으면 같은 사고로 본다.
    const head = clean(e.i.title).slice(0, 2), n = size(e);
    const who = subject(e.i.title);
    const home = atHome(e);
    const g = out.find((o) => (who.length >= 2 && who === o.who && home === o.home) || (n >= 1000 && n % 1000 && n === size(o)) || (name && o.name && (o.name.startsWith(name) || name.startsWith(o.name))) || (n >= 1000 && n === size(o) && o.title.startsWith(head))
      || quoted(e.i.title).some((w) => o.title.includes(w)) || quoted(o.title).some((w) => e.i.title.includes(w)));
    if (!g) { out.push({ ...e, name, who, before, home, industry: industry(e.i), title: titleOf([{ i: e.i }]), leaked: new Set(e.f.leaked), more: [] }); continue; }
    g.more.push(e);
    for (const l of e.f.leaked) g.leaked.add(l);
    if (e.since < g.since) g.since = e.since;
    g.before ??= before;
  }
  return out.map((e) => ({ ...e, leaked: [...e.leaked] })).sort((a, b) => size(b) - size(a) || byPriority(a.i, b.i));
}

// 기간 하나의 집계.
export function totals(days, earlier, kev, { from, to }) {
  const inside = days.filter((b) => b.date >= from && b.date <= to);
  const groups = group(inside, earlier).map((g) => ({ ...g, why: why(g) })), all = cases(inside, earlier, from);
  const exploited = kev.filter((k) => k.added >= from && k.added <= to);
  return { from, to, days: inside, groups, cases: all, exploited, missing: Math.round((dayTime(to) - dayTime(from)) / DAY) + 1 - inside.length,
    kpi: { urgent: groups.filter((g) => g.i.level === '긴급').length, exploited: exploited.length, home: all.filter((e) => e.home && e.f.status === '피해 확인').length,
      ransom: groups.filter((g) => g.list.some((x) => [x.i.title, ...x.i.articles.map((a) => a.title)].some((t) => RANSOM.test(t)))).length } };
}

