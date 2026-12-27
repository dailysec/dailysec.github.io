// 날짜별 이슈 수 그래프. 막대를 누르면 그날 브리핑으로 간다.
import { count, kst, others } from './render.js';

const DAY = 86400e3, SPAN = 30;
const time = (d) => Date.parse(`${d}T00:00:00+09:00`);
const iso = (t) => new Date(t + 9 * 3600e3).toISOString().slice(0, 10);
const label = (d) => kst(time(d), { month: 'long', day: 'numeric', weekday: 'short' });
const major = (category) => (b) => b.issues.filter((i) => i.level !== '참고' && i.category === category).length;
export const breaches = major('침해사고·유출');
export const vulns = major('취약점·패치');

// 브리핑이 없는 날도 자리를 비워 날짜 간격을 지킨다. days는 최신순이다.
function slots(days) {
  const by = new Map(days.map((b) => [b.date, b])), last = time(days[0].date);
  const first = Math.max(time(days.at(-1).date), last - (SPAN - 1) * DAY);
  return Array.from({ length: Math.round((last - first) / DAY) + 1 }, (_, n) => { const date = iso(first + n * DAY); return { date, b: by.get(date) }; });
}

export function plot(days, { series, name, size: [W, H], current, axis = true, max: fixed }) {
  const list = slots(days), L = axis ? 32 : 0, B = axis ? 24 : 4;
  const sum = (b) => series.reduce((n, s) => n + s.of(b), 0);
  const max = Math.max(4, fixed ?? 0, ...days.slice(0, SPAN).map(sum));
  const step = [1, 2, 5, 10, 20, 50, 100].find((s) => max / s <= 5) ?? 200;
  const top = Math.ceil(max / step) * step;
  const num = (v) => Number(v.toFixed(2));
  const y = (v) => num(8 + (H - B - 8) * (1 - v / top));
  const slot = (W - L) / list.length, w = num(Math.min(axis ? 16 : 24, slot * 0.7)); // 축이 있는 그래프는 넓은 화면에서 1.5배로 커져 16이 24px가 된다
  const ticks = axis ? Array.from({ length: top / step + 1 }, (_, i) => i * step) : [0];
  const grid = ticks.map((v) => `<line x1="${L}" x2="${W}" y1="${y(v)}" y2="${y(v)}" class="${v ? 'grid' : 'base'}"/>${axis ? `<text x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${v}</text>` : ''}`).join('');
  // 맨 위 조각만 위쪽 모서리를 둥글게 한다.
  const bar = (x, y1, y0, cls, round) => {
    const h = num(Math.max(1, y0 - y1)), r = round ? Math.min(4, h, w / 2) : 0;
    return `<path class="${cls}" d="M${x} ${num(y1 + h)}v${num(r - h)}q0 ${-r} ${r} ${-r}h${num(w - 2 * r)}q${r} 0 ${r} ${r}v${num(h - r)}z"/>`;
  };
  const every = Math.ceil(list.length / (W > 500 ? 8 : 5));
  const bars = list.map(({ date, b }, n) => {
    const x = num(L + slot * n + (slot - w) / 2);
    const back = list.length - 1 - n; // 최근 날짜에 꼭 눈금이 붙게 끝에서부터 센다
    const tick = axis && back % every === 0 ? `<text x="${num(x + w / 2)}" y="${H - 6}" text-anchor="middle"${(back / every) % 2 ? ' class="minor"' : ''}>${Number(date.slice(5, 7))}/${Number(date.slice(8))}</text>` : '';
    if (!b) return tick;
    const text = `${label(date)}: ${series.map((s) => `${s.name} ${s.of(b)}건`).join(', ')}`;
    let base = 0;
    const parts = series.filter((s) => s.of(b)).map((s, k, a) => { const from = base; base += s.of(b); return bar(x, y(base), y(from) - (k ? 2 : 0), s.cls, k === a.length - 1); }).join('');
    return `<a href="${date}.html" aria-label="${text}"${date === current ? ' aria-current="date" class="now"' : ''}><title>${text}</title><rect x="${num(L + slot * n)}" y="0" width="${num(slot)}" height="${H - B}" class="hit"/>${parts}</a>${tick}`;
  }).join('');
  return `<svg viewBox="0 0 ${W} ${H}" role="group" aria-label="${name}" data-keys="${series.map((s) => s.cls).join(' ')}"${W > 500 ? '' : ' class="half"'}>${grid}${bars}</svg>`;
}

export const LEVEL_SERIES = [{ name: '긴급', cls: 'c-hi', of: (b) => count(b, '긴급') }, { name: '주의', cls: 'c-mid', of: (b) => count(b, '주의') }];
export const KEY = '<span class="key"><i class="k-hi"></i>긴급 <i class="k-mid"></i>주의</span>';

// 날짜별 브리핑 옆에 두는 작은 그래프.
export function miniChart(days, current) {
  if (days.length < 2) return '';
  return `<section><h2>날짜별 이슈</h2><figure class="mini"><figcaption>${KEY}</figcaption>${plot(days, { series: LEVEL_SERIES, name: '날짜별 긴급·주의 이슈 수', size: [300, 96], current, axis: false })}</figure><p>막대를 누르면 그날 브리핑으로 갑니다. <a href="trends.html#daily">그래프와 표 크게 보기</a></p></section>`;
}

export const countsTable = (days) => `<details class="noprint"><summary>표로 보기</summary><table class="counts"><thead><tr><th scope="col">날짜</th><th scope="col">긴급</th><th scope="col">주의</th><th scope="col">참고</th><th scope="col">업계·기타</th><th scope="col">취약점</th><th scope="col">침해·유출</th><th scope="col">기사</th></tr></thead><tbody>${days.map((b) => `<tr><th scope="row"><a href="${b.date}.html">${label(b.date)}</a></th>${[count(b, '긴급'), count(b, '주의'), count(b, '참고'), others(b), vulns(b), breaches(b), b.articleCount].map((n) => `<td>${n}</td>`).join('')}</tr>`).join('')}</tbody></table></details>`;

export function dailyCharts(days) {
  if (days.length < 2) return '<p id="daily">날짜별 그래프는 이틀치 이상 쌓이면 나타납니다.</p>';
  const shown = days.slice(0, SPAN), max = Math.max(...shown.flatMap((b) => [breaches(b), vulns(b)]));
  const small = (title, of) => `<figure><figcaption>${title}</figcaption>${plot(days, { series: [{ name: title, cls: 'c-one', of }], name: `날짜별 ${title} 이슈 수`, size: [350, 170], max })}</figure>`;
  const late = shown.filter((b) => b.backfilledAt).map((b) => b.date);
  // 좁은 화면에서는 글자와 막대가 줄어들지 않게 따로 그린 것을 보여준다.
  const main = (size) => plot(days, { series: LEVEL_SERIES, name: '날짜별 긴급·주의 이슈 수', size });
  return `<section id="daily"><figure><figcaption>날짜별 긴급·주의 이슈 수 ${KEY}</figcaption><div class="wide">${main([720, 220])}</div><div class="narrow">${main([350, 230])}</div></figure>
<div class="pairs">${small('취약점·패치', vulns)}${small('침해사고·유출', breaches)}</div>
<p class="fine">막대를 누르면 그날 브리핑으로 갑니다. 분류별 그래프도 긴급과 주의만 셉니다.${late.length ? ` ${label(late.at(-1))}부터 ${label(late[0])}까지는 나중에 모은 기사라 일부 매체가 빠져 있어, 이후 날짜와 그대로 비교하기는 어렵습니다.` : ''}</p>
${countsTable(shown)}</section>`;
}
