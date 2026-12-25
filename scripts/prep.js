// 사이트에 모인 기록 전체로 PC에 둘 준비 자료를 만든다. 결과는 prep/ 폴더에만 쓰고 올리지 않는다(.gitignore).
// 사용: node scripts/prep.js            → 저장소의 data 브랜치에서 최신 기록을 받아 만든다
//       node scripts/prep.js --local    → 이 PC의 briefings/, ai-briefings/, fin-briefings/ 를 그대로 쓴다
//       --no-search                     → 뉴스 검색(아래 SEARCH)을 건너뛴다
// 뉴스 검색 결과는 이 PC의 자료에만 넣고 사이트에는 싣지 않는다.
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { prepare, trends } from '../src/ai-pages.js';
import { collect, decode, parseRss } from '../src/collect.js';
import { headlines } from '../src/ai-news.js';
import { excerpt } from '../src/facts.js';
import { FIN_GROUPS } from '../src/fin-groups.js';
import { FIN_REST, finItems, prepareFin } from '../src/fin-page.js';

const OUT = 'prep', DATE = /^\d{4}-\d\d-\d\d\.json$/;
const URL = (process.env.SITE_URL || 'https://dailysec.github.io').replace(/\/+$/, '');

// 기록 읽기: data 브랜치(기본) 또는 이 PC의 폴더.
function load() {
  const dirs = ['briefings', 'ai-briefings', 'fin-briefings'];
  if (process.argv.includes('--local')) {
    return dirs.map((d) => { try { return readdirSync(d).filter((f) => DATE.test(f)).map((f) => JSON.parse(readFileSync(join(d, f), 'utf8'))); } catch { return []; } });
  }
  execFileSync('git', ['fetch', '-q', '--depth', '1', 'origin', 'data'], { stdio: 'inherit' });
  const files = execFileSync('git', ['ls-tree', '-r', '--name-only', 'FETCH_HEAD'], { encoding: 'utf8' }).split('\n');
  const show = (p) => JSON.parse(execFileSync('git', ['show', `FETCH_HEAD:${p}`], { encoding: 'utf8', maxBuffer: 64e6 }));
  return dirs.map((d) => files.filter((f) => f.startsWith(`${d}/`) && DATE.test(f.slice(d.length + 1))).map(show));
}

const [sec, aiRaw, finRaw] = load();
sec.sort((a, b) => b.date.localeCompare(a.date));
const ai = prepare(aiRaw), fin = prepareFin(finRaw);
const items = finItems(sec, ai, fin, 3650);
const all = [...sec, ...aiRaw, ...finRaw].map((d) => d.date).sort();
const period = all.length ? `${all[0]} ~ ${all.at(-1)}` : '기록 없음';
const md = (s) => String(s ?? '').replace(/\s+/g, ' ').replace(/([[\]|*_`<>])/g, '\\$1').trim();
const sources = (i) => [...new Set(i.articles.map((a) => a.source))].join(', ');
const line = ({ i, date, from }) => {
  const s = excerpt(i.summary ?? '', 220);
  return `- **${date}** [${md(i.title)}](${i.articles[0].link}) · ${md(sources(i))} · ${from}${i.articles.length > 1 ? ` · 기사 ${i.articles.length}건` : ''}${s ? `\n  - ${md(s)}` : ''}`;
};
const head = (title, note) => `# ${title}\n\n기간: ${period} · 만든 시각: ${new Date().toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' })}\n\n${note}\n`;

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
const files = [];
const write = (name, text, what) => { writeFileSync(join(OUT, name), `${text.trim()}\n`); files.push([name, what]); };

// 금융·신용 묶음별 파일
const byGroup = (g) => items.filter((x) => x.group === g);
const groupFile = (n, groups, title, note) => {
  const body = groups.map((g) => { const l = byGroup(g); return `## ${g} (${l.length}건)\n\n${l.map(line).join('\n') || '- 아직 없음'}`; }).join('\n\n');
  write(`${n}-${title.replace(/[\\/:*?"<>|·]/g, '_')}.md`, `${head(title, note)}\n${body}`, `${title}: ${groups.map((g) => byGroup(g).length).reduce((a, b) => a + b, 0)}건`);
};
const G = FIN_GROUPS.map(([g]) => g);
groupFile('01', [G[0]], '나이스 그룹 소식', '나이스 그룹 계열사 이름이 제목에 나온 소식입니다. 날짜가 최신인 것이 위에 옵니다.');
groupFile('02', [G[1]], '동종 업계와 경쟁사', '신용평가·신용정보·결제(VAN/PG) 업계의 다른 회사 소식입니다.');
groupFile('03', [G[2], G[5]], '신용정보와 금융 규제', '신용평가, 신용정보, 연체·채무조정, 마이데이터, 금융 당국의 규제 소식입니다.');
groupFile('04', [G[4]], '결제와 전자금융', '결제, PG·VAN, 카드, 간편결제, 가상자산·토큰증권 소식입니다.');
groupFile('05', [G[3]], '금융권 정보보호와 유출 사고', '금융·결제와 관련된 해킹, 정보 유출, 피싱 소식입니다.');
groupFile('06', [G[6], G[7]], '금융권 AI·디지털과 업계 동향', '금융사의 AI·디지털 전환과 은행·보험·증권 업계 소식입니다.');

// 회사 이름으로 뉴스를 검색한다. 사이트의 출처에 없는 매체 기사까지 모은다.
// 같은 이름의 시상식·광고, 자동으로 쓴 주가 기사는 뺀다.
const SKIP = /어워즈|에이판|시상식|레드카펫|드라마|엔터테인먼트|장중수급|특징주|\[(?:포토|S포토|인사|부고)|순매수|주가 ?[+-]|급등|급락|강세|약세|상한가|자기주식|주식 [\d,]+주/;
const SEARCH = [
  ['나이스 그룹', ['나이스홀딩스', '나이스평가정보', 'NICE평가정보', '나이스신용평가', '나이스정보통신', '나이스페이먼츠', '나이스디앤비', '나이스씨엠에스', '나이스피앤아이', '나이스그룹']],
  ['신용정보 업계', ['코리아크레딧뷰로', 'KCB 신용평가', '한국기업평가', '한국신용평가', '한국신용데이터', '개인신용평가', '대안신용평가', '신용정보법', '마이데이터']],
  ['결제 업계', ['KG이니시스', 'NHN KCP', '토스페이먼츠', 'KICC 한국정보통신', '스마트로', '다날', '헥토파이낸셜', 'PG사', 'VAN사']],
];
// 한꺼번에 찾으면 막히므로(HTTP 429) 하나씩 천천히 찾는다. 막히면 멈추고, 지난번까지 찾아 둔 기사를 쓴다.
const FOUND = 'data/prep-search.json';
async function search() {
  let old = {}, stop = false;
  try { old = JSON.parse(readFileSync(FOUND, 'utf8')); } catch { /* 처음 실행 */ }
  const out = [], limit = Date.now() - 90 * 86400e3;
  for (const [group, words] of SEARCH) {
    const seen = new Map();
    const add = (x) => { const key = x.title.replace(/[^\p{L}\p{N}]/gu, ''); if (!SKIP.test(x.title) && !seen.has(key)) seen.set(key, x); };
    for (const w of words) {
      if (stop) break;
      try {
        const r = await fetch(`https://news.google.com/rss/search?q=${encodeURIComponent(`"${w}" when:90d`)}&hl=ko&gl=KR&ceid=KR:ko`, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; news-reader)' }, signal: AbortSignal.timeout(20000) });
        if (r.status === 429) stop = true;
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        for (const i of parseRss(await r.text(), { name: '검색', region: '국내', kind: '언론' })) {
          const m = i.title.match(/^(.*) - ([^-]+)$/);
          add({ word: w, title: (m?.[1] ?? i.title).trim(), source: m?.[2]?.trim() ?? '', link: i.link, time: i.time });
        }
      } catch (e) { console.error(`검색 '${w}' 실패: ${e.message}${stop ? ' (검색을 멈추고 지난 결과를 씁니다)' : ''}`); }
      await new Promise((r) => setTimeout(r, 400));
    }
    for (const x of old[group] ?? []) if (words.includes(x.word) && (x.time ?? 0) > limit) add(x);
    out.push([group, [...seen.values()].sort((a, b) => (b.time ?? 0) - (a.time ?? 0))]);
  }
  mkdirSync('data', { recursive: true });
  writeFileSync(FOUND, JSON.stringify(Object.fromEntries(out)));
  return out;
}
if (!process.argv.includes('--no-search')) {
  const found = await search();
  const day = (t) => (t ? new Date(t + 9 * 3600e3).toISOString().slice(0, 10) : '');
  const body = found.map(([g, l]) => `## ${g} (${l.length}건)\n\n${SEARCH.find(([n]) => n === g)[1].map((w) => {
    const hits = l.filter((x) => x.word === w);
    return hits.length ? `### ${w} (${hits.length}건)\n\n${hits.map((x) => `- **${day(x.time)}** [${md(x.title)}](${x.link}) · ${md(x.source)}`).join('\n')}` : '';
  }).filter(Boolean).join('\n\n')}`).join('\n\n');
  write('09-검색 기사.md', `${head('회사 이름으로 찾은 기사', '최근 90일 뉴스 검색 결과입니다. 사이트에 모이지 않은 매체의 기사도 있습니다. 같은 제목은 한 번만 적었습니다. 이 PC에만 둡니다.')}\n${body}`, `회사 이름으로 찾은 기사: ${found.reduce((n, [, l]) => n + l.length, 0)}건`);
}

// GitHub 서버의 요청을 받지 않아 사이트에는 싣지 못하는 매체. 이 PC에서 공개 RSS만 읽고, 피드에서 사라진 기사도 남도록 data/에 쌓아 둔다.
const EXTRA = [{ name: '디지털데일리', url: 'https://www.ddaily.co.kr/rss.xml' }], KEPT = 'data/prep-extra.json';
if (!process.argv.includes('--no-search')) {
  const kinds = [['금융·신용', 'fin'], ['보안', true], ['AI', 'ai']];
  let kept = [];
  try { kept = JSON.parse(readFileSync(KEPT, 'utf8')); } catch { /* 처음 실행 */ }
  const seen = new Map(kept.map((i) => [i.link, i]));
  for (const [kind, only] of kinds) for (const r of await collect(EXTRA.map((s) => ({ ...s, type: 'rss', region: '국내', kind: '언론', only })))) {
    if (r.error) console.error(`${r.source.name} 실패: ${r.error}`);
    // 한 기사는 먼저 맞는 묶음에 한 번만 둔다.
    for (const i of r.items) if (!seen.has(i.link)) seen.set(i.link, { kind, title: i.title, link: i.link, source: i.source, time: i.time, summary: excerpt(i.summary, 220) });
  }
  const list = [...seen.values()].sort((a, b) => (b.time ?? 0) - (a.time ?? 0));
  mkdirSync('data', { recursive: true });
  writeFileSync(KEPT, JSON.stringify(list));
  const day = (t) => (t ? new Date(t + 9 * 3600e3).toISOString().slice(0, 10) : '');
  write('12-추가 매체 기사.md', `${head('추가 매체 기사', '사이트에 싣지 못하는 매체의 기사입니다. 자료를 만들 때마다 쌓입니다. 이 PC에만 둡니다.')}\n${kinds.map(([k]) => { const l = list.filter((i) => i.kind === k); return `## ${k} (${l.length}건)\n\n${l.map((i) => `- **${day(i.time)}** [${md(i.title)}](${i.link}) · ${md(i.source)}${i.summary ? `\n  - ${md(i.summary)}` : ''}`).join('\n') || '- 아직 없음'}`; }).join('\n\n')}`, `추가 매체 기사: ${list.length}건`);
}

// 금융보안원의 안내서·연구·보고서 목록. 자주 올라오지 않으므로 매일 모으지 않고 자료를 만들 때 전체를 받는다.
const FSEC = [['222', '가이드(안내서)'], ['241', '조사·연구'], ['244', '인텔리전스 보고서'], ['221', '보안원 소식']];
async function fsec() {
  const out = [];
  for (const [menu, name] of FSEC) {
    try {
      const r = await fetch('https://www.fsec.or.kr/bbs/list', { method: 'POST', headers: { 'Content-Type': 'application/json; charset=UTF-8', 'User-Agent': 'Mozilla/5.0 (compatible; news-reader)' },
        body: JSON.stringify({ menuNo: menu, pagingSearchDto: { page: 1, pageSize: '40', searchContents: '' } }), signal: AbortSignal.timeout(20000) });
      const j = await r.json();
      if (j.resultCode !== '00') throw new Error(j.resultMsg ?? '응답 오류');
      out.push([name, j.resultData.map((x) => ({ title: decode(String(x.title)).trim(), date: x.regDate, link: `https://www.fsec.or.kr/bbs/detail?menuNo=${menu}&bbsNo=${x.bbsNo}` }))]);
    } catch (e) { console.error(`금융보안원 ${name} 실패: ${e.message}`); }
  }
  return out;
}
if (!process.argv.includes('--no-search')) {
  const lists = await fsec();
  if (lists.length) write('10-금융보안원 자료.md', `${head('금융보안원 자료', '금융보안원이 낸 금융권 보안 안내서, 연구, 위협 보고서, 소식의 최근 목록입니다.')}\n${lists.map(([n, l]) => `## ${n} (${l.length}건)\n\n${l.map((x) => `- **${x.date}** [${md(x.title)}](${x.link})`).join('\n')}`).join('\n\n')}`, `금융보안원 자료: ${lists.reduce((n, [, l]) => n + l.length, 0)}건`);
}

// 보안 브리핑: 긴급·주의 이슈 날짜별
const secBody = sec.map((b) => {
  const top = b.issues.filter((i) => i.level !== '참고' && i.category !== '업계·기타');
  return top.length ? `## ${b.date} (긴급 ${top.filter((i) => i.level === '긴급').length} · 주의 ${top.filter((i) => i.level === '주의').length})\n\n${top.map((i) => `- [${i.level}] [${md(i.title)}](${i.articles[0].link}) · ${md(i.category)} · ${md(i.sources.join(', '))}${i.reasons?.length ? ` · 근거: ${md(i.reasons.slice(0, 3).join(', '))}` : ''}`).join('\n')}` : '';
}).filter(Boolean).join('\n\n');
write('07-보안 주요 이슈.md', `${head('보안 주요 이슈', '보안 브리핑의 긴급·주의 이슈를 날짜별로 모았습니다.')}\n${secBody}`, `보안 주요 이슈: ${sec.length}일치`);

// AI 브리핑: 흐름과 날짜별 주요 소식
const t = ai.length ? trends(ai) : { rows: [], dates: [] };
const aiBody = `## 최근 7일 많이 나온 회사·주제\n\n| 이름 | 건수 | 대표 소식 |\n|---|---|---|\n${t.rows.slice(0, 25).map((r) => `| ${md(r.name)} | ${r.total} | ${r.top.map(({ i }) => md(i.title)).join(' / ')} |`).join('\n')}\n\n${ai.map((d) => `## ${d.date}\n\n${headlines(d.issues).map((i) => `- [${md(i.title)}](${i.articles[0].link}) · ${md(i.category)} · ${md(sources(i))}`).join('\n')}`).join('\n\n')}`;
write('08-AI 흐름.md', `${head('AI 흐름', 'AI 브리핑의 회사·주제별 흐름과 날짜별 주요 소식입니다.')}\n${aiBody}`, `AI 흐름: ${ai.length}일치`);

// 주제별 흐름: 주마다 몇 건이 나왔는지와 많이 보도된 소식. 세 브리핑의 기사 제목 전체로 센다.
const TOPICS = [
  ['신용평가·신용정보', /신용(?:평가|정보|점수|등급)|개인신용|대안신용|\bCB\b|KCB|코리아크레딧뷰로/],
  ['마이데이터', /마이데이터/],
  ['본인확인·인증', /본인(?:확인|인증)|간편인증|인증서|명의도용|패스키|passkey/i],
  ['결제·PG·VAN', /(?<!선)결제|\bPG\b|\bVAN\b|간편결제|카드사|페이먼츠/],
  ['스테이블코인·디지털자산', /스테이블코인|원화코인|가상자산|디지털자산|토큰증권|\bSTO\b|stablecoin/i],
  ['망분리·클라우드', /망분리|클라우드|SaaS/i],
  ['금융 AI', /(?=.*(?:금융|은행|보험|카드|증권|신용))(?=.*(?:(?<![A-Za-z])AI(?![A-Za-z])|인공지능|생성형))/],
  ['개인정보 유출', /(?:개인|고객|회원)?정보 ?유출|개인정보.*(?:유출|침해|과징금)/],
  ['보이스피싱·금융사기', /보이스피싱|스미싱|피싱|금융사기|대포통장/],
  ['랜섬웨어', /랜섬웨어|ransomware/i],
  ['금융 규제·감독', /금융위|금감원|금융감독|금융당국|전자금융거래법|신용정보법|과징금/],
  ['가계부채·연체', /가계부채|연체|DSR|채무조정|대부업/],
];
{
  const week = (d) => { const t = Date.parse(`${d}T00:00:00Z`), w = new Date(t - ((new Date(t).getUTCDay() + 6) % 7) * 86400e3); return w.toISOString().slice(0, 10); };
  const pool = [
    ...sec.flatMap((b) => b.issues.map((i) => ({ i, date: b.date }))),
    ...ai.flatMap((d) => d.issues.map((i) => ({ i, date: d.date }))),
    ...fin.flatMap((d) => d.issues.map((i) => ({ i, date: d.date }))),
  ];
  const weeks = [...new Set(pool.map((x) => week(x.date)))].sort().reverse();
  const text = (i) => [i.title, ...i.articles.map((a) => a.title)].join(' ');
  const body = TOPICS.map(([name, re]) => {
    const hit = pool.filter((x) => re.test(text(x.i)));
    if (!hit.length) return `## ${name}\n\n- 아직 없음`;
    const top = [...hit].sort((a, b) => b.i.articles.length - a.i.articles.length || b.date.localeCompare(a.date)).slice(0, 8);
    return `## ${name} (${hit.length}건)\n\n| 주 시작 | 건수 |\n|---|---|\n${weeks.map((w) => `| ${w} | ${hit.filter((x) => week(x.date) === w).length} |`).join('\n')}\n\n많이 보도된 소식:\n${top.map(line).join('\n')}`;
  }).join('\n\n');
  write('11-주제별 흐름.md', `${head('주제별 흐름', '금융·신용 업계와 닿는 주제가 주마다 몇 번 나왔는지 세고, 기사가 많이 붙은 소식을 골랐습니다. 세 브리핑의 기사 제목으로 셉니다.')}\n${body}`, `주제별 흐름: ${TOPICS.length}개 주제`);
}

// 엑셀에서 열 수 있는 전체 목록
const csv = (v) => `"${String(v ?? '').replace(/"/g, '""').replace(/\s+/g, ' ')}"`;
const rows = [
  ...sec.flatMap((b) => b.issues.map((i) => [b.date, '보안', i.level, i.category, i.title, i.sources.join(', '), i.articles[0].link, `${URL}/${b.date}.html#i-${i.id}`])),
  ...ai.flatMap((d) => d.issues.map((i) => [d.date, 'AI', '', i.category, i.title, sources(i), i.articles[0].link, `${URL}/ai-${d.date}.html#n-${i.id}`])),
  ...fin.flatMap((d) => d.issues.map((i) => [d.date, '금융·신용', '', i.group, i.title, sources(i), i.articles[0].link, `${URL}/fin-${d.date}.html#f-${i.id}`])),
];
writeFileSync(join(OUT, '전체 목록.csv'), `\uFEFF${[['날짜', '브리핑', '중요도', '분류', '제목', '매체', '원문', '사이트'], ...rows].map((r) => r.map(csv).join(',')).join('\r\n')}\r\n`);
files.push(['전체 목록.csv', `세 브리핑의 소식 전체 ${rows.length}건 (엑셀용)`]);

const counts = G.map((g) => `| ${g} | ${byGroup(g).length} |`).join('\n');
write('00-먼저 읽기.md', `${head('준비 자료 목차', '사이트(보안·AI·금융·신용 브리핑)에 모인 소식을 주제별로 정리한 파일입니다. 다시 만들려면 `node scripts/prep.js`를 실행하세요.')}
## 파일
${[...files].sort(([a], [b]) => a.localeCompare(b)).map(([f, w]) => `- [${f}](${encodeURI(f)}) — ${w}`).join('\n')}

## 금융·신용 묶음별 건수 (보안·AI 브리핑의 관련 소식 포함)
| 묶음 | 건수 |
|---|---|
${counts}
| ${FIN_REST} (금융 매체 기사 중 위에 없는 것) | ${fin.flatMap((d) => d.issues).filter((i) => i.group === FIN_REST).length} |

## 기록
- 보안 브리핑 ${sec.length}일, AI 브리핑 ${aiRaw.length}일, 금융·신용 ${finRaw.length}일
`, '');
files.pop();
console.log(`준비 자료: ${OUT}/ 에 ${files.length + 1}개 파일 (${period})`);
for (const [f, w] of [...files].sort(([a], [b]) => a.localeCompare(b))) console.log(`- ${f}: ${w}`);
