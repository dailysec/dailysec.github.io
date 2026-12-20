const STOP = new Set(('제품 보안 업데이트 권고 취약점 주의 관련 the a an of to in on for and with by from via new after as at is are ' +
  'security vulnerability vulnerabilities flaw flaws attack attacks hackers').split(' '));

// [정규식, 점수]. 제목에 있으면 그대로, 본문에만 있으면 절반.
const RULES = [
  [/제로데이|zero[- ]?day|0-day/i, 4],
  [/실제 악용|악용 (?:확인|정황|중)|actively exploited|exploited in|in the wild|under attack|hackers? exploit/i, 4],
  [/긴급|critical\b|심각한/i, 2],
  [/원격 ?코드 ?실행|remote code execution|\bRCE\b|인증 ?우회|auth(?:entication)? bypass/i, 3],
  [/랜섬웨어|ransomware/i, 2],
  [/유출|침해 ?사고|정보.{0,4}침해|침해로|해킹|data breach|breach(?:ed|es)?\b|stolen|leak(?:ed|s)?\b/i, 2],
  [/개인정보.*(?:유출|노출)|(?:유출|노출).*개인정보/i, 2],
  [/카드번호|계좌(?:번호|정보)|사회보장번호|주민등록번호|credit card|social security number/i, 2],
  [/\d만.{0,8}(?:명|건)|\d million/i, 2], // 대규모 피해
  [/공급망|supply[- ]chain/i, 2],
  [/\bAPT\d*\b|라자루스|lazarus|김수키|kimsuky|북한|north korea/i, 2],
];
const CATEGORIES = [
  ['취약점·패치', /취약점|결함|악용|보안 업데이트|패치|CVE-|vulnerabilit|\bflaws?\b|\bpatch|zero[- ]?day|exploit|\bRCE\b/i],
  ['침해사고·유출', /유출|노출|침해|해킹|breach|stolen|\bleak|hacked|data theft/i],
  ['악성코드·공격', /악성|랜섬|피싱|스틸러|백도어|봇넷|APT|malware|ransom|phish|stealer|backdoor|botnet|trojan|campaign|attack|hackers/i],
];
export const CATEGORY_ORDER = [...CATEGORIES.map((c) => c[0]), '정책·산업·기타'];

export const tokens = (t) => new Set((t.toLowerCase().match(/[\p{L}\p{N}][\p{L}\p{N}.\-]*/gu) ?? [])
  .map((w) => w.replace(/[.\-]+$/, '')).filter((w) => w.length > 1 && !STOP.has(w)));

export function sameIssue(a, b) {
  const shared = (x, y) => x.some((c) => y.includes(c));
  if (shared(a.titleCves, b.titleCves)) return true;
  // 여러 CVE를 모아 다룬 기사는 서로 다른 이슈를 잇게 되므로 본문 비교에서 뺀다.
  if (a.cves.length <= 2 && b.cves.length <= 2 && shared(a.cves, b.cves)) return true;
  const [x, y] = [tokens(a.title), tokens(b.title)];
  const common = [...x].filter((w) => y.has(w)).length;
  return common >= 3 && common / (x.size + y.size - common) >= 0.5;
}

export function cluster(items) {
  const parent = items.map((_, i) => i);
  const root = (i) => (parent[i] === i ? i : (parent[i] = root(parent[i])));
  for (let i = 0; i < items.length; i++)
    for (let j = i + 1; j < items.length; j++)
      if (sameIssue(items[i], items[j])) parent[root(j)] = root(i);
  const groups = new Map();
  items.forEach((it, i) => groups.set(root(i), [...(groups.get(root(i)) ?? []), it]));
  return [...groups.values()];
}

export function assess(group, kev) {
  // 대표 기사: 국내 기사 우선, 그다음 요약이 있는 기사.
  const rank = (i) => (i.region === '국내' ? 2 : 0) + (i.summary ? 1 : 0) - (i.kev ? 1 : 0);
  const articles = [...group].sort((a, b) => rank(b) - rank(a) || b.time - a.time);
  const titles = articles.map((i) => i.title).join(' \n ');
  const bodies = articles.map((i) => i.summary).join(' \n ');
  const names = [...new Set(articles.map((i) => i.source))];
  const cves = [...new Set(articles.flatMap((i) => (i.titleCves.length ? i.titleCves : i.cves.length <= 2 ? i.cves : [])))];
  const exploited = cves.filter((c) => kev.has(c));

  let score = Math.max(...articles.map((i) => i.weight ?? 0)) + Math.min(names.length - 1, 3) * 2;
  for (const [re, pts] of RULES) score += re.test(titles) ? pts : re.test(bodies) ? pts / 2 : 0;
  if (exploited.length) score += 5;
  if (exploited.some((c) => kev.get(c).ransomware)) score += 2;

  const category = (CATEGORIES.find(([, re]) => re.test(titles)) ?? [CATEGORY_ORDER.at(-1)])[0];
  const level = score >= 7 ? '긴급' : score >= 3 ? '주의' : '참고';
  return { title: articles[0].title, summary: articles.find((i) => i.summary)?.summary ?? '',
    articles, sources: names, cves, exploited, score, level, category };
}

export function analyze(items, kev) {
  return cluster(items).map((g) => assess(g, kev)).sort((a, b) => b.score - a.score || b.articles[0].time - a.articles[0].time);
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
