import { XMLParser } from 'fast-xml-parser';
import { stripByline } from './facts.js';

const DAY = 86400e3;
// 엔티티는 직접 푼다. 파서의 엔티티 개수 제한에 큰 피드가 걸리는 것을 피한다.
const parser = new XMLParser({ ignoreAttributes: true, processEntities: false, parseTagValue: false });
// 본문에 닫히지 않은 HTML을 그대로 넣는 피드용. 본문을 풀지 않고 글자째로 받는다.
const rawParser = new XMLParser({ ignoreAttributes: true, processEntities: false, parseTagValue: false, stopNodes: ['rss.channel.item.description', 'rss.channel.item.content:encoded'] });
const readXml = (xml) => { try { return parser.parse(xml); } catch { return rawParser.parse(xml); } };
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', hellip: '…', middot: '·',
  lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', ndash: '–', mdash: '—' };

export function decode(s) {
  return s.replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (m, e) => {
    if (e[0] !== '#') return ENT[e.toLowerCase()] ?? m;
    const n = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : Number(e.slice(1));
    return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : '';
  });
}

export function toText(v) {
  const s = decode(String(v ?? '').replace(/<!\[CDATA\[|\]\]>/g, ''));
  return decode(s.replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, ' ').replace(/<\/?[a-z!][^>]*>/gi, ' '))
    .replace(/\s+/g, ' ').trim();
}

// 시간대가 없는 날짜는 한국 시간으로 본다(국내 매체). 시각이 없으면 그날의 끝으로 본다.
export function parseDate(raw) {
  const s = String(raw ?? '').trim();
  let m = s.match(/^(\d{4}-\d\d-\d\d)$/);
  if (m) return { time: Date.parse(`${m[1]}T00:00:00+09:00`) + DAY - 1, dateOnly: true };
  m = s.match(/^(\d{4}-\d\d-\d\d)[ T](\d\d:\d\d(?::\d\d)?)$/);
  const time = Date.parse(m ? `${m[1]}T${m[2]}+09:00` : s.replace(/ EDT$/, ' -0400').replace(/ EST$/, ' -0500'));
  return { time: Number.isNaN(time) ? null : time, dateOnly: false };
}

export const findCves = (s) => [...new Set((s.match(/CVE-\d{4}-\d{4,}/gi) ?? []).map((c) => c.toUpperCase()))];

// 종합지에서 보안 기사를 고르는 말. 제목만 본다.
const SECURITY = /해킹|해커|침해 ?사고|정보.{0,10}유출|유출.{0,8}정보|^(?!.*(?:인구|인재|청년|자금)).*\d[\d,.만천여 ]*[건명].{0,4}유출|개인정보|랜섬웨어|악성코드|취약점|피싱|스미싱|사이버 ?(?:공격|보안|위협|침해|안보|범죄)|제로데이|디도스|정보보호|보안 ?(?:사고|점검|위협|패치|업데이트|관제|구멍)|백도어|스파이웨어|다크웹/;
const AI = /(?<![A-Za-z])(?:AI|AGI|LLM|sLM|GPT|HBM|NPU)(?![A-Za-z])|인공지능|챗GPT|거대 ?언어|생성형|파운데이션 모델|오픈AI|앤트로픽|클로드|제미나이|딥시크|엔비디아|코파일럿|휴머노이드|자율주행|\b(?:OpenAI|Anthropic|Claude|Gemini|DeepSeek|Qwen|Nvidia|Copilot)\b/;
// 종합지에서 금융·신용 기사를 고르는 말. 신용정보, 결제, 금융 규제, 금융권 사고처럼 나이스 그룹의 사업과 닿는 것만 고른다.
const FIN = /나이스|NICE|신용(?:평가|정보|점수|등급|조회|대출|카드)|개인신용|\bKCB\b|코리아크레딧뷰로|케이에스넷|KSNET|(?<!선)결제|\bPG\b|\bVAN\b|전자금융|카드(?:사|업계|정보|번호|론)|핀테크|페이(?:먼츠|코)?(?=[,·\s]|$)|간편결제|마이데이터|금융(?:위|감독|당국|보안|사고|데이터|플랫폼|지주|권|사|회사|소비자|규제|AI|당국)|금감원|은행(?:권|연합회)?|저축은행|인터넷은행|대출|연체|채권추심|가계부채|가상자산|스테이블코인|토큰증권|오픈뱅킹|보이스피싱|금융사기|대안신용|신용평가사/;
const ONLY = { ai: AI, fin: FIN };
export const wanted = (source, i) => !(source.skip && new RegExp(source.skip, 'i').test(i.title)) && !(source.only && !(ONLY[source.only] ?? SECURITY).test(i.title));

// Atom 피드를 RSS 모양으로 바꾼다. 주소가 속성에 있어 따로 읽는다.
const atomParser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@', processEntities: false, parseTagValue: false });
const value = (v) => (v && typeof v === 'object' ? v['#text'] : v) ?? '';
function fromAtom(xml) {
  const feed = atomParser.parse(xml)?.feed;
  return feed && { item: [feed.entry ?? []].flat().map((e) => {
    const links = [e.link ?? []].flat();
    return { title: value(e.title), link: (links.find((l) => (l['@rel'] ?? 'alternate') === 'alternate') ?? links[0])?.['@href'] ?? '', description: value(e.summary) || value(e.content), pubDate: e.published ?? e.updated };
  }) };
}

export function parseRss(xml, source) {
  const channel = readXml(xml)?.rss?.channel ?? (/<feed[\s>]/.test(xml.slice(0, 2000)) ? fromAtom(xml) : null);
  if (!channel) throw new Error('RSS 형식이 아님');
  return [channel.item ?? []].flat().map((it) => {
    const title = toText(it.title);
    const body = stripByline(toText(it.description || it['content:encoded']))
      .replace(/^\[디지털데일리 [^\]]{2,20}기자\]\s*/, '').replace(/^\|\s*[^|]{2,40}기자\s*\|\s*/, '').replace(/\s*The post .{0,300}? appeared first on .{0,80}$/, '').replace(/\s*\[(?:\.\.\.|…)\]\s*$/, '…');
    const full = toText(it['content:encoded']);
    return {
      source: source.name, region: source.region, weight: source.weight, title,
      link: decode(String(it.link ?? '')).trim().replace(/\?section=[\w/-]+$/, ''),
      summary: body, kind: source.kind, titleCves: findCves(title), cves: findCves(`${title} ${body} ${full}`),
      ...parseDate(it.pubDate ?? it['dc:date']),
    };
  }).filter((i) => i.title && /^https?:\/\//.test(i.link) && !(source.skip && new RegExp(source.skip, 'i').test(i.title)));
}

export function parseKev(text, source) {
  const list = JSON.parse(text).vulnerabilities;
  if (!Array.isArray(list)) throw new Error('KEV 형식이 아님');
  return list.map((v) => ({
    source: source.name, region: source.region, weight: source.weight, kind: source.kind,
    title: `${v.vulnerabilityName} (${v.cveID})`,
    link: `https://nvd.nist.gov/vuln/detail/${v.cveID}`,
    summary: v.shortDescription ?? '', titleCves: [v.cveID], cves: [v.cveID], kev: true,
    product: `${v.vendorProject} ${v.product}`.replace(/^(\S+) \1\b/, '$1'), added: v.dateAdded, due: v.dueDate,
    advisory: v.notes?.match(/https?:\/\/[^\s;]+/)?.[0],
    ransomware: v.knownRansomwareCampaignUse === 'Known', ...parseDate(v.dateAdded),
  }));
}

// 한 번 실행하는 동안 보안과 AI가 함께 쓰는 피드는 한 번만 받는다.
const got = new Map();
const download = (url) => { if (!got.has(url)) got.set(url, fetchText(url)); return got.get(url); };
async function fetchText(url) {
  let last;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': 'Mozilla/5.0 (compatible; SecBrief/0.1)' },
        signal: AbortSignal.timeout(20000),
      });
      if (res.ok) return await res.text();
      last = new Error(`HTTP ${res.status}`);
      if (res.status < 500 && res.status !== 429) break;
    } catch (e) { last = e; }
    if (attempt === 0) await new Promise((r) => setTimeout(r, 1500));
  }
  throw last;
}

// 피드가 없는 기관의 보도자료 게시판. 날짜만 있으므로 그날 23:59에 올린 것으로 본다(저장할 때 지금 시각을 넘지 않게 줄인다).
const BOARDS = {
  fsc: { split: '<div class="subject">', link: /href="(\/no010101\/\d+)[^"]*" title="([^"]*)"/, day: /<div class="day">\s*(\d{4}-\d\d-\d\d)/, dept: /담당부서 : ([^<]+)/, base: 'https://www.fsc.go.kr' },
  fss: { split: '<td class="title">', link: /href="(\/fss\/bbs\/B0000188\/view\.do\?nttId=\d+&menuNo=\d+)[^"]*">([^<]*)</, day: /(\d{4}-\d\d-\d\d)/, dept: /<\/td>\s*<td>([^<\d][^<]*)<\/td>/, base: 'https://www.fss.or.kr' },
};
export function parseBoard(html, source) {
  const b = BOARDS[source.board];
  if (!b) throw new Error(`모르는 게시판: ${source.board}`);
  return html.split(b.split).slice(1).flatMap((part) => {
    const a = part.match(b.link), day = part.match(b.day)?.[1];
    if (!a || !day) return [];
    const link = `${b.base}${a[1].replace(/&amp;/g, '&')}`, dept = part.match(b.dept)?.[1]?.trim();
    return [{ source: source.name, region: source.region, kind: source.kind, weight: source.weight ?? 0, title: decode(a[2]).trim(), link, time: Date.parse(`${day}T23:59:00+09:00`), summary: dept ? `${source.name} ${dept} 보도자료` : '', cves: [] }];
  });
}

// 한 사이트가 실패해도 나머지로 브리핑을 만들고, 실패는 결과에 남긴다.
export async function collect(sources) {
  return Promise.all(sources.map(async (source) => {
    try {
      const read = async (url) => { const text = await download(url); return source.type === 'kev' ? parseKev(text, source) : source.type === 'board' ? parseBoard(text, source) : parseRss(text, source); };
      // 면별 피드가 여러 개인 매체는 일부만 열려도 받은 것으로 쓴다. 같은 기사가 여러 면에 실리기도 한다.
      const got = await Promise.allSettled([source.url, ...(source.also ?? [])].map(read));
      if (got.every((r) => r.status === 'rejected')) throw got[0].reason;
      const all = [...new Map(got.flatMap((r) => r.value ?? []).map((i) => [i.kev ? i.cves[0] : i.link, i])).values()];
      if (!all.length) throw new Error('기사가 0건 (피드 구조 변경 가능성)');
      // 종합지는 보안 기사만 고른다. 고른 기사가 없는 것은 정상이다.
      const items = all.filter((i) => wanted(source, i));
      return { source, items, latest: Math.max(0, ...all.map((i) => i.time ?? 0)) || null };
    } catch (e) {
      return { source, items: [], error: e.message };
    }
  }));
}
