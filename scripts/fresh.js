// 새로 모을 필요가 없으면 종료 코드 0. 그때는 기사 사이트를 다시 읽지 않고 화면만 새로 만든다.
// 갱신은 매일 아침 8시 한 번이므로, 코드를 올렸거나 예비 예약(cron)이 늦게 돌았을 때는 8시 이후에 이미 모았으면 건너뛴다.
// 출처 목록이 바뀌었으면 새로 모은다.
import { readFileSync, readdirSync } from 'node:fs';
import { lastEight } from './when.js';

// 사용: node scripts/fresh.js [브리핑 폴더] [출처 파일]
const [dir = 'briefings', list = 'sources.json'] = process.argv.slice(2);
const name = readdirSync(dir).filter((f) => /^\d{4}-\d\d-\d\d\.json$/.test(f)).sort().at(-1);
const last = name ? JSON.parse(readFileSync(`${dir}/${name}`, 'utf8')) : {};
const names = (list) => (list ?? []).map((s) => s.name).sort().join();
const same = names(last.sources) === names(JSON.parse(readFileSync(list, 'utf8')));
const fresh = ['push', 'schedule'].includes(process.env.GITHUB_EVENT_NAME) && (last.generatedAt ?? 0) >= lastEight(Date.now()) && same;
console.log(`${dir}:`, fresh ? '아침 8시 이후에 이미 모아서 화면만 새로 만듭니다.' : `새로 수집합니다.${same ? '' : ' (출처 목록이 바뀜)'}`);
process.exitCode = fresh ? 0 : 1;
