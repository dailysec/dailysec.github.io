// 피드에 남아 있지 않은 지난 기사를 목록 화면과 피드 페이지 넘김으로 모은다. src/backfill.js와 src/news-backfill.js가 쓴다.
import { findCves, parseBoard, parseDate, parseRss, toText } from './collect.js';

const DAY = 86400e3;
const iso = (t) => new Date(t + 9 * 3600e3).toISOString().slice(0, 10);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function get(url) {
  let last;
  for (let n = 0; n < 3; n++) {
    if (n) await sleep(2000 * n);
    try {
      const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; SecBrief/0.2)' }, signal: AbortSignal.timeout(30000) });
      if (res.ok) return await res.text();
      last = new Error(`HTTP ${res.status}`);
      if (res.status < 500 && res.status !== 429) break;
    } catch (e) { last = e; }
  }
  throw last;
}

const article = (s, { title, link, summary = '', date, more = '' }) => {
  const t = toText(title), body = toText(summary);
  return { source: s.name, region: s.region, weight: s.weight, kind: s.kind, title: t, link, summary: body, titleCves: findCves(t), cves: findCves(`${t} ${body} ${toText(more)}`), ...parseDate(date) };
};

// 국내 매체가 많이 쓰는 기사 목록. 날짜가 없는 줄(인기 기사 등)은 버린다.
export function parseList(html, source, base, year) {
  return html.split(/<li\b|<div class="table-row"/).slice(1).flatMap((li) => {
    const link = li.match(/href="([^"]*articleView\.html\?idxno=\d+)/)?.[1];
    const title = [...li.matchAll(/<a[^>]+articleView[^>]*>([\s\S]*?)<\/a>/g)].map((m) => m[1]).find((x) => !/<img/.test(x) && toText(x));
    const d = li.match(/(?:(\d{4})[.-])?(\d\d)[.-](\d\d) (\d\d:\d\d)/);
    if (!link || !title || !d) return [];
    return [article(source, { title, link: new URL(link, base).href, summary: li.match(/<p[^>]+class="[^"]*(?:summary|lead)[^"]*"[^>]*>([\s\S]*?)<\/p>/)?.[1], date: `${d[1] ?? year}-${d[2]}-${d[3]} ${d[4]}` })];
  });
}

const WORDS = ['보안', '해킹', '개인정보', '유출', '취약점', '랜섬웨어', 'AI', '공격', '정부', '기업'];
// 하루씩 조회한다. 목록이 한 쪽만 열리는 곳은 낱말을 바꿔 가며 남은 기사를 찾는다.
const byDay = (host) => async (source, from, to) => {
  const out = new Map(), missed = [];
  for (let t = from; iso(t) <= iso(to); t += DAY) {
    const d = iso(t), found = new Map();
    const read = async (extra) => {
      const url = `https://${host}/news/articleList.html?sc_sdate=${d}&sc_edate=${d}&view_type=sm${extra}`;
      const html = await get(host === 'www.itdaily.kr' ? url.replace('https:', 'http:') : url);
      const size = found.size;
      for (const i of parseList(html, source, url, d.slice(0, 4))) if (iso(i.time) === d) found.set(i.link.match(/idxno=\d+/)[0], i);
      await sleep(250);
      return { total: Number(html.match(/total=(\d+)/)?.[1] ?? 0), added: found.size - size };
    };
    const { total } = await read('');
    for (let p = 2; p <= Math.ceil(total / 20) && found.size < total; p++) if (!(await read(`&page=${p}`)).added) break;
    for (const w of WORDS) if (found.size < total) await read(`&sc_area=A&sc_word=${encodeURIComponent(w)}`);
    if (found.size < total) missed.push([d, total - found.size]);
    for (const [k, v] of found) out.set(k, v);
  }
  return { items: [...out.values()], partial: missed.map(([d]) => d), note: missed.length ? `못 찾은 기사: ${missed.map(([d, n]) => `${d.slice(5)} ${n}건`).join(', ')}` : '' };
};

// 최신순 목록을 시작일보다 오래된 글이 나올 때까지 넘긴다.
const byPage = (url, parse, max = 60) => async (source, from) => {
  const out = new Map();
  for (let p = 1; p <= max; p++) {
    let html;
    try { html = await get(url(p)); } catch (e) { if (p === 1) throw e; return { items: [...out.values()], note: `${p}쪽부터 못 받음: ${e.message}`, since: Math.min(...[...out.values()].map((i) => i.time ?? Infinity)) }; }
    const list = parse(html, source, url(p)), size = out.size;
    for (const i of list) out.set(i.link, i);
    // 위쪽에 고정된 오래된 공지 하나 때문에 멈추지 않게 새로 나온 글이 모두 오래됐을 때 멈춘다.
    if (out.size === size || Math.max(...list.map((i) => i.time ?? 0)) < from) break;
    await sleep(250);
  }
  return { items: [...out.values()] };
};
const feed = (url) => byPage((p) => `${url}${url.includes('?') ? '&' : '?'}paged=${p}`, parseRss);
const merge = (...runs) => async (...a) => ({ items: [...new Map((await Promise.all(runs.map((r) => r(...a)))).flatMap((r) => r.items).map((i) => [i.link, i])).values()] });

const etnews = (html, s) => html.split(/<li>/).slice(1).flatMap((li) => {
  const a = li.match(/<strong><a href="(\/\d+)"[^>]*>([\s\S]*?)<\/a>/), d = li.match(/class="date">([\d-]+ [\d:]+)/)?.[1];
  return a && d ? [article(s, { title: a[2], link: `https://www.etnews.com${a[1]}`, summary: li.match(/class="summary">([\s\S]*?)<\/p>/)?.[1], date: d })] : [];
});
export const zdnet = (html, s) => html.split('<div class="newsPost">').slice(1).flatMap((b) => {
  const no = b.match(/\/view\/\?no=(\d+)/)?.[1], title = b.match(/<h3>([\s\S]*?)<\/h3>/)?.[1], d = b.match(/(\d{4})\.(\d\d)\.(\d\d) (AM|PM) (\d\d):(\d\d)/);
  if (!no || !title || !d) return [];
  const h = (Number(d[5]) % 12) + (d[4] === 'PM' ? 12 : 0);
  return [article(s, { title, link: `https://zdnet.co.kr/view/?no=${no}`, summary: b.match(/<\/h3>\s*<p>([\s\S]*?)<\/p>/)?.[1], date: `${d[1]}-${d[2]}-${d[3]} ${String(h).padStart(2, '0')}:${d[6]}` })];
});
const kisa = (html, s) => html.split('<tr>').slice(1).flatMap((tr) => {
  const id = tr.match(/nttId=(\d+)"[^>]*>([\s\S]*?)<\/a>/), d = tr.match(/class="date">\s*([\d-]{10})/)?.[1];
  return id && d ? [article(s, { title: id[2], link: `https://www.boho.or.kr/kr/bbs/view.do?searchCnd=&bbsId=B0000133&searchWrd=&menuNo=205020&pageIndex=1&categoryCode=&nttId=${id[1]}`, date: d })] : [];
});
const blogger = (xml, s) => xml.split('<entry>').slice(1).flatMap((e) => {
  const link = e.match(/<link rel=['"]alternate['"][^>]*href=['"]([^'"]+)/)?.[1], full = e.match(/<(?:content|summary)[^>]*>([\s\S]*?)<\/(?:content|summary)>/)?.[1] ?? '';
  return link ? [article(s, { title: e.match(/<title[^>]*>([\s\S]*?)<\/title>/)?.[1], link, summary: toText(full).slice(0, 600), more: full, date: e.match(/<published>([^<]+)/)?.[1] })] : [];
});
const sans = (html, s) => html.split('<div class="isc-card">').slice(1).flatMap((c) => {
  const a = c.match(/<h2 class="card-title"><a href="([^"]+)">([\s\S]*?)<\/a>/), d = c.match(/Published: (\d{4}-\d\d-\d\d)/)?.[1];
  return a && d ? [article(s, { title: a[2], link: new URL(a[1], 'https://isc.sans.edu/x/').href, summary: toText(c.slice(c.indexOf('card-content'))).replace(/^[^>]*>/, '').slice(0, 600), date: d })] : [];
});
// 목록이 화면에서만 만들어지는 곳이라, 사이트맵에서 최근 고친 글을 골라 하나씩 읽는다.
const theRecord = async (source, from) => {
  const map = await get('https://therecord.media/sitemaps/page-1.xml');
  const links = [...map.matchAll(/<loc>([^<]+)<\/loc>\s*<lastmod>([^<]+)/g)].filter((m) => Date.parse(m[2]) >= from).map((m) => m[1]);
  const items = [];
  const worker = async () => {
    for (let link; (link = links.pop());) {
      const h = await get(link).catch(() => ''), meta = (n) => h.match(new RegExp(`<meta property="og:${n}" content="([^"]*)"`))?.[1];
      const date = h.match(/"datePublished":"([^"]+)"/)?.[1];
      if (date && meta('title')) items.push(article(source, { title: meta('title'), link, summary: meta('description'), date }));
      await sleep(250);
    }
  };
  await Promise.all([worker(), worker()]);
  return { items };
};

const etnewsList = (id1, id2) => byPage((p) => `https://www.etnews.com/news/section.html?id1=${id1}&id2=${id2}&page=${p}`, etnews, 250);
const zdnetKeys = (...words) => merge(...words.map((k) => byPage((p) => `https://zdnet.co.kr/newskey/?lstcode=${encodeURIComponent(k)}&page=${p}`, zdnet, 100)));
const board = (url) => byPage((p) => `${url}${p}`, (html, s) => parseBoard(html, s), 40);

// 여기 없는 곳은 지금 피드에 담긴 글만 쓴다. 지난 목록을 자동으로 읽지 말라고 한 곳(robots.txt: 디지털투데이, SecurityWeek, The Decoder, Securelist)은 넣지 않는다.
export const ARCHIVES = {
  AI타임스: byDay('www.aitimes.com'), 인공지능신문: byDay('www.aitimes.kr'), 대한금융신문: byDay('www.kbanker.co.kr'), 인사이트코리아: byDay('www.insightkorea.co.kr'),
  보안뉴스: byDay('www.boannews.com'), 데일리시큐: byDay('www.dailysecu.com'), 블로터: byDay('www.bloter.net'), 아이티데일리: byDay('www.itdaily.kr'),
  데이터넷: byDay('www.datanet.co.kr'), 내외경제TV: byDay('www.nbntv.co.kr'), 녹색경제신문: byDay('www.greened.kr'),
  전자신문: etnewsList('04', '045'),
  지디넷코리아: zdnetKeys('보안', '해킹', '개인정보'),
  'KISA 보호나라': byPage((p) => `https://www.boho.or.kr/kr/bbs/list.do?menuNo=205020&bbsId=B0000133&pageIndex=${p}`, kisa, 15),
  바이라인네트워크: feed('https://byline.network/feed/'),
  'The Hacker News': byPage((p) => `https://thehackernews.com/feeds/posts/default?max-results=50&start-index=${(p - 1) * 50 + 1}`, blogger, 10),
  CyberScoop: feed('https://cyberscoop.com/feed/'), 'Microsoft Security': feed('https://www.microsoft.com/en-us/security/blog/feed/'),
  'Unit 42': feed('https://unit42.paloaltonetworks.com/feed/'), 'AhnLab ASEC': feed('https://asec.ahnlab.com/ko/feed/'),
  'The Record': theRecord,
  'SANS ISC': async (s, from, to) => ({ items: (await Promise.all([...new Set([from, to].map((t) => iso(t).slice(0, 7)))].map((m) => get(`https://isc.sans.edu/diaryarchive.html?year=${m.slice(0, 4)}&month=${Number(m.slice(5))}`)))).flatMap((h) => sans(h, s)) }),
  TechCrunch: feed('https://techcrunch.com/category/artificial-intelligence/feed/'), 'Ars Technica': feed('https://arstechnica.com/ai/feed/'), NVIDIA: feed('https://blogs.nvidia.com/feed/'),
  'MIT Technology Review': feed('https://www.technologyreview.com/topic/artificial-intelligence/feed'), 'Microsoft Research': feed('https://www.microsoft.com/en-us/research/feed/'),
  금융위원회: board('https://www.fsc.go.kr/no010101?curPage='), 금융감독원: board('https://www.fss.or.kr/fss/bbs/B0000188/list.do?menuNo=200218&pageIndex='),
};
// 종합 IT 매체는 브리핑마다 보는 면이 다르다.
export const ARCHIVES_BY_KIND = {
  ai: { ...ARCHIVES, 전자신문: etnewsList('04', '046'), 지디넷코리아: zdnetKeys('인공지능') },
  fin: { ...ARCHIVES, 전자신문: merge(etnewsList('02', '027'), etnewsList('04', '045')), 지디넷코리아: zdnetKeys('금융', '결제', '해킹') },
};
