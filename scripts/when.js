// 갱신은 매일 한국 시간 아침 8시에 한 번 한다. 언제 다시 시작할지 여기서 정한다.
const HOUR = 3600e3, DAY = 24 * HOUR;
const SHIFT = 1 * HOUR; // 한국 08:00 = UTC 23:00
export const lastEight = (now) => Math.floor((now + SHIFT) / DAY) * DAY - SHIFT;

// last: 마지막으로 기사를 모은 시각, step: 한 번에 기다리는 시간(분).
// go: 남은 초만큼 쉬었다가 갱신, wait: step만큼 기다린 뒤 다시 계산, retry: 오늘 8시 갱신이 빠졌으니 step만큼 기다린 뒤 갱신.
export function plan(now, last, step) {
  if (last < lastEight(now)) return { mode: 'retry', seconds: 0 };
  const left = lastEight(now) + DAY - now;
  return left > step * 60e3 ? { mode: 'wait', seconds: 0 } : { mode: 'go', seconds: Math.ceil(left / 1000) };
}

if (process.argv[2]) {
  const step = Number(process.argv[2]), last = Number(process.argv[3]);
  if (!(step >= 3) || !(last > 0)) { console.error(`값이 올바르지 않습니다: 대기 ${process.argv[2]}분, 마지막 갱신 ${process.argv[3]}`); process.exit(1); }
  const p = plan(Date.now(), last, step);
  console.log(`mode=${p.mode}\nseconds=${p.seconds}`);
}
