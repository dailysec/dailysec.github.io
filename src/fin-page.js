// 금융·신용 업계 화면: 보안·AI 브리핑에 이미 실린 소식 가운데 신용정보, 결제, 금융 데이터와 관련된 것만 다시 모은다. 새로 수집하지 않는다.
import { DAY, dayTime, ext, page, shortDate } from './pages.js';
import { clip, esc } from './render.js';

const KEEP_DAYS = 30;
// [묶음 이름, 제목에서 찾는 말]. 위에서부터 먼저 맞는 묶음에 넣는다.
export const FIN_GROUPS = [
  ['나이스 그룹', /나이스(?:홀딩스|평가정보|신용평가|정보통신|페이먼츠|디앤비|씨엠에스|피앤아이|abc|신용정보|그룹)|NICE ?(?:홀딩스|평가정보|신용평가|정보통신|페이|그룹|Holdings|Information)|한국전자금융/i],
  ['신용평가·신용정보', /신용(?:평가|정보|점수|등급|조회|사업)|개인신용|\bCB\b|코리아크레딧뷰로|\bKCB\b|한국기업평가|한국신용평가|한국신용데이터|대안신용|채권추심|credit (?:bureau|score|rating)/i],
  ['결제·전자금융', /결제|간편결제|\bPG\b|\bVAN\b|전자금융|카드사|카드 ?(?:정보|번호|업계)|페이(?:먼츠|코|플)|토스|네이버페이|카카오페이|송금|스테이블코인|가상자산|payment|fintech|핀테크/i],
  ['마이데이터·금융 규제', /마이데이터|신용정보법|전자금융거래법|망분리|금융위|금감원|금융감독|금융당국|금융보안원|금융권|오픈뱅킹|가명정보/],
  ['금융권 보안·AI', /은행|증권|보험|저축은행|금융(?:사|회사|기관|지주|AI)|\bbanks?\b|financial|insurer/i],
];

export function finItems(secDays, aiDays) {
  const latest = Math.max(...[...secDays, ...aiDays].map((d) => dayTime(d.date)));
  const recent = (d) => dayTime(d.date) > latest - KEEP_DAYS * DAY;
  const rows = [
    ...secDays.filter(recent).flatMap((b) => b.issues.map((i) => ({ i, date: b.date, from: '보안', href: `${b.date}.html#i-${i.id}` }))),
    ...aiDays.filter(recent).flatMap((d) => d.issues.map((i) => ({ i, date: d.date, from: 'AI', href: `ai-${d.date}.html#n-${i.id}` }))),
  ];
  const out = [];
  for (const r of rows) {
    const text = [r.i.title, ...r.i.articles.map((a) => a.title)].join(' \n ');
    const g = FIN_GROUPS.find(([, re]) => re.test(text));
    if (g) out.push({ ...r, group: g[0] });
  }
  return out.sort((a, b) => b.date.localeCompare(a.date) || (b.i.articles.length - a.i.articles.length));
}

const lang = (s) => (/[가-힣]/.test(s) ? '' : ' lang="en"');
export function finPage(secDays, aiDays) {
  const items = finItems(secDays, aiDays);
  const groups = FIN_GROUPS.map(([g]) => [g, items.filter((x) => x.group === g)]).filter(([, l]) => l.length);
  const li = ({ i, date, from, href }) => `<li><a href="${href}"${lang(i.title)}>${esc(clip(i.title, 110))}</a><small>${shortDate(date)} · ${from} 브리핑 · ${[...new Set(i.articles.map((a) => a.source))].slice(0, 3).map(esc).join(', ')} · ${ext(i.articles[0].link, '원문')}</small></li>`;
  return page({ service: 'fin', title: '금융·신용 업계 | 브리핑', current: 'fin.html', body: `<h1>금융·신용 업계 소식</h1>
<p>최근 ${KEEP_DAYS}일 동안 보안 브리핑과 AI 브리핑에 실린 소식 가운데 신용정보, 결제·전자금융, 금융 규제, 금융권 보안·AI와 관련된 것만 모았습니다. 제목에 나온 말로 고르므로 빠지거나 덜 관련된 소식이 섞일 수 있습니다.</p>
${groups.length ? `<p class="toc">${groups.map(([g, l], n) => `<a href="#g${n}">${g} ${l.length}</a>`).join('')}</p>
${groups.map(([g, l], n) => `<section id="g${n}"><h2>${g} <small>${l.length}건</small></h2><ul class="plist">${l.slice(0, 40).map(li).join('')}</ul>${l.length > 40 ? `<details><summary>${l.length - 40}건 더 보기</summary><ul class="plist">${l.slice(40).map(li).join('')}</ul></details>` : ''}</section>`).join('\n')}` : '<p>아직 해당하는 소식이 없습니다.</p>'}` });
}
