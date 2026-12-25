// 날짜 이동 달력. 세 브리핑의 날짜 화면이 함께 쓴다. 자바스크립트가 꺼져 있으면 모든 달을 이어서 보여 준다.
const pad = (n) => String(n).padStart(2, '0');
const WEEK = ['일', '월', '화', '수', '목', '금', '토'];

// days: [{ date, n }] (n은 그날의 소식 수), current: 보고 있는 날짜, prefix: 파일 이름 앞부분('', 'ai-', 'fin-')
export function dayCalendar(days, current, prefix = '') {
  if (days.length < 2) return '';
  const count = new Map(days.map((d) => [d.date, d.n]));
  const latest = [...count.keys()].sort().at(-1);
  const months = [...new Set([...count.keys()].map((d) => d.slice(0, 7)))].sort();
  const month = (m) => {
    const [y, mo] = m.split('-').map(Number), first = new Date(Date.UTC(y, mo - 1, 1)).getUTCDay(), last = new Date(Date.UTC(y, mo, 0)).getUTCDate();
    const cells = [...Array(first).fill('<td></td>'), ...Array.from({ length: last }, (_, k) => {
      const d = `${m}-${pad(k + 1)}`, n = count.get(d);
      return n === undefined ? `<td><span>${k + 1}</span></td>`
        : `<td><a href="${prefix}${d}.html" aria-label="${mo}월 ${k + 1}일 ${WEEK[(first + k) % 7]}요일, ${n}건${d === latest ? ', 최신' : ''}"${d === current ? ' aria-current="date"' : ''}>${k + 1}</a></td>`;
    })];
    while (cells.length % 7) cells.push('<td></td>');
    const rows = Array.from({ length: cells.length / 7 }, (_, r) => `<tr>${cells.slice(r * 7, r * 7 + 7).join('')}</tr>`).join('');
    return `<table data-month="${m}"${m === current.slice(0, 7) ? ' data-on' : ''}><caption>${y}년 ${mo}월</caption><thead><tr>${WEEK.map((w) => `<th scope="col">${w}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table>`;
  };
  return `<details class="cal"><summary>달력</summary><div class="calbox"><div class="calnav" hidden><button type="button" data-step="-1" aria-label="이전 달">‹</button><b aria-live="polite"></b><button type="button" data-step="1" aria-label="다음 달">›</button></div>${months.map(month).join('')}</div></details>`;
}
