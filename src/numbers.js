// 매체마다 다르게 쓴 수를 같은 모양으로 바꾼다: 5만9천여명, 5만 9000명, 5.9만명 → 59000명.
// 만 이상은 천 단위로 맞춰 '5만9243명'과 '5만9천명'도 같은 수로 본다.
const SMALL = { 백: 1e2, 천: 1e3 }, BIG = { 만: 1e4, 억: 1e8, 조: 1e12 };
const PART = '\\d[\\d,]*(?:\\.\\d+)?[백천]?[만억조]?';
const NUMBER = new RegExp(`(?<![\\d.,])(${PART}(?:\\s?${PART}){0,3})\\s?여?\\s?(명|건|원|달러)`, 'g');
export const sameNumbers = (s) => s.replace(NUMBER, (all, n, unit) => {
  if (!/[백천만억조]|,\d{3}/.test(n)) return all;
  let total = 0, last = Infinity;
  for (const [, d, small, big] of n.matchAll(/(\d[\d,]*(?:\.\d+)?)([백천]?)([만억조]?)/g)) {
    const size = (SMALL[small] ?? 1) * (BIG[big] ?? 1);
    if (size >= last) return all; // '3 5만명'처럼 따로 쓴 수가 붙은 경우
    total += Number(d.replace(/,/g, '')) * size;
    last = size;
  }
  return `${total >= 1e4 ? Math.round(total / 1e3) * 1e3 : Math.round(total)}${unit}`;
});
