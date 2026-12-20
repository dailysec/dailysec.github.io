// 코드를 올려서 시작된 실행이고 방금(40분 안) 수집했으면 종료 코드 0. 그때는 기사 사이트를 다시 읽지 않고 화면만 새로 만든다.
// 출처 목록이 바뀌었으면 시간과 관계없이 새로 수집한다.
import { readFileSync, readdirSync } from 'node:fs';

const name = readdirSync('briefings').filter((f) => /^\d{4}-\d\d-\d\d\.json$/.test(f)).sort().at(-1);
const last = name ? JSON.parse(readFileSync(`briefings/${name}`, 'utf8')) : {};
const names = (list) => (list ?? []).map((s) => s.name).sort().join();
const same = names(last.sources) === names(JSON.parse(readFileSync('sources.json', 'utf8')));
const minutes = (Date.now() - (last.generatedAt ?? 0)) / 60e3;
const fresh = process.env.GITHUB_EVENT_NAME === 'push' && minutes < 40 && same;
console.log(fresh ? `${Math.round(minutes)}분 전에 수집해 화면만 새로 만듭니다.` : `새로 수집합니다.${same ? '' : ' (출처 목록이 바뀜)'}`);
process.exitCode = fresh ? 0 : 1;
