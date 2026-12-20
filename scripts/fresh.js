// 코드를 올려서 시작된 실행이고 방금(40분 안) 수집했으면 종료 코드 0. 그때는 기사 사이트를 다시 읽지 않고 화면만 새로 만든다.
import { readFileSync, readdirSync } from 'node:fs';

const last = () => {
  const name = readdirSync('briefings').filter((f) => /^\d{4}-\d\d-\d\d\.json$/.test(f)).sort().at(-1);
  return name ? JSON.parse(readFileSync(`briefings/${name}`, 'utf8')).generatedAt : 0;
};
const minutes = (Date.now() - last()) / 60e3;
const fresh = process.env.GITHUB_EVENT_NAME === 'push' && minutes < 40;
console.log(fresh ? `${Math.round(minutes)}분 전에 수집해 화면만 새로 만듭니다.` : '새로 수집합니다.');
process.exitCode = fresh ? 0 : 1;
