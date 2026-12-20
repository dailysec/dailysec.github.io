import { XMLParser } from 'fast-xml-parser';

const DAY = 86400e3;
// 엔티티는 직접 푼다. 파서의 엔티티 개수 제한에 큰 피드가 걸리는 것을 피한다.
const parser = new XMLParser({ ignoreAttributes: true, processEntities: false, parseTagValue: false });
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
  const s = decode(String(v ?? ''));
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

export function parseRss(xml, source) {
  const channel = parser.parse(xml)?.rss?.channel;
  if (!channel) throw new Error('RSS 형식이 아님');
  return [channel.item ?? []].flat().map((it) => {
    const title = toText(it.title);
    const body = toText(it.description || it['content:encoded'])
      .replace(/\s*The post .{0,300}? appeared first on .{0,80}$/, '').replace(/\s*\[(?:\.\.\.|…)\]\s*$/, '…');
    const full = toText(it['content:encoded']);
    return {
      source: source.name, region: source.region, weight: source.weight, title,
      link: decode(String(it.link ?? '')).trim(),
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

async function download(url) {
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

// 한 사이트가 실패해도 나머지로 브리핑을 만들고, 실패는 결과에 남긴다.
export async function collect(sources) {
  return Promise.all(sources.map(async (source) => {
    try {
      const text = await download(source.url);
      const all = source.type === 'kev' ? parseKev(text, source) : parseRss(text, source);
      if (!all.length) throw new Error('기사가 0건 (피드 구조 변경 가능성)');
      // 종합지는 보안 기사만 고른다. 고른 기사가 없는 것은 정상이다.
      const items = source.only ? all.filter((i) => new RegExp(source.only, 'i').test(i.title)) : all;
      return { source, items, latest: Math.max(0, ...all.map((i) => i.time ?? 0)) || null };
    } catch (e) {
      return { source, items: [], error: e.message };
    }
  }));
}
