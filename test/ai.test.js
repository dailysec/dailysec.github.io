import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Anthropic from '@anthropic-ai/sdk';
import { analyze } from '../src/analyze.js';
import { applyResult, createClient, summarize } from '../src/ai.js';
import { toMarkdown } from '../src/render.js';
import { dayPage } from '../src/pages.js';

const dir = mkdtempSync(join(tmpdir(), 'secbrief-'));
const issue = (title, extra = {}) => {
  const cves = title.match(/CVE-\d+-\d+/g) ?? [];
  return { source: 'S', region: '해외', weight: 0, title, link: `https://x.test/${encodeURIComponent(title)}`,
    summary: 'body', titleCves: cves, cves, time: 1000, ...extra };
};
const issues = () => ['Acronis plugin exploited in the wild', 'Two bugs in backup tool', 'Conference news']
  .flatMap((t) => analyze([issue(t)], {}));
const row = (id, same_as = null) => ({ id, title: `제목${id}`, summary: `요약${id}`, same_as });
const message = (data, extra = {}) => ({ id: 'msg_1', type: 'message', role: 'assistant', model: 'claude-opus-5-5',
  content: [{ type: 'text', text: JSON.stringify(data) }], stop_reason: 'end_turn', stop_details: null,
  usage: { input_tokens: 1000, output_tokens: 500 }, ...extra });

let reply; const requests = [];
const server = createServer((req, res) => {
  let body = '';
  req.on('data', (c) => { body += c; }).on('end', () => {
    requests.push({ headers: req.headers, body: JSON.parse(body) });
    res.writeHead(reply.status ?? 200, { 'content-type': 'application/json' }).end(JSON.stringify(reply.json));
  });
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const client = new Anthropic({ apiKey: 'test', baseURL: `http://127.0.0.1:${server.address().port}`, maxRetries: 0 });
const run = (name) => summarize(issues(), {}, { client, cacheFile: join(dir, name) });

await test('정상 응답: 번역, 병합, 비용, 캐시 재사용', async () => {
  reply = { json: message({ overview: '총평', issues: [row(0), row(1, 0), row(2)] }) };
  const r = await run('a.json');
  assert.equal(r.issues.length, 2);
  assert.equal(r.issues[0].title, '제목0');
  assert.equal(r.issues[0].articles.length, 2);
  assert.equal(r.overview, '총평');
  assert.equal(r.usage.cost, 0.014);
  const { body, headers } = requests.at(-1);
  assert.equal(body.model, 'claude-opus-5-5');
  assert.equal(body.fallbacks, 'default');
  assert.equal(body.output_config.format.type, 'json_schema');
  assert.match(headers['anthropic-beta'], /server-side-fallback-2026-07-01/);
  const before = requests.length;
  assert.equal((await run('a.json')).usage.calls, 0);
  assert.equal(requests.length, before);
});

await test('실패: 원래 이슈를 유지하고 이유를 남기며 캐시하지 않는다', async () => {
  for (const [bad, why] of [
    [{ json: message({}, { content: [], stop_reason: 'refusal' }) }, /거절/],
    [{ json: message({}, { stop_reason: 'max_tokens' }) }, /끊김/],
    [{ status: 401, json: { type: 'error', error: { type: 'authentication_error', message: 'x' } } }, /유효하지 않음/],
    [{ status: 400, json: { type: 'error', error: { type: 'invalid_request_error', message: 'credit balance is too low' } } }, /credit balance/],
  ]) {
    reply = bad;
    const r = await run('b.json');
    assert.deepEqual(r.issues.map((i) => i.title).sort(), issues().map((i) => i.title).sort());
    assert.match(r.errors.join(), why);
  }
});

await test('잘못된 병합 지시: 없는 id, 순환, 서로 다른 CVE', () => {
  const list = [...issues(), ...['A CVE-2026-11111', 'B CVE-2026-22222'].flatMap((t) => analyze([issue(t)], {}))];
  const r = applyResult(list, { issues: [row(0, 1), row(1, 0), row(2, 99), row(3, 4), row(4), row(77)] }, {});
  assert.equal(r.length, 4);
  assert.equal(r.flatMap((i) => i.articles).length, 5);
});

await test('출력: AI 문장을 이스케이프하고 오류를 표시', () => {
  const [i] = applyResult(issues().slice(0, 1), { issues: [{ id: 0, title: '<b>x', summary: '<script>y', same_as: null }] }, {});
  const b = { date: '2026-01-02', generatedAt: 2, since: 1, articleCount: 1, failures: [], issues: [i], overview: '<i>z', aiError: '<u>e' };
  assert.doesNotMatch(dayPage(b), /<script>|<b>x|<i>z|<u>e/);
  assert.match(toMarkdown(b), /한눈에 보기/);
});

await test('API 키: 암호화 저장한 값을 읽고, 손상되면 오류', { skip: process.platform !== 'win32' }, async () => {
  const file = join(dir, 'key.txt');
  execFileSync('powershell.exe', ['-NoProfile', '-Command',
    `ConvertTo-SecureString 'dummy-value-for-test' -AsPlainText -Force | ConvertFrom-SecureString | Set-Content -LiteralPath '${file}' -Encoding ascii`]);
  assert.equal((await createClient(file)).apiKey, 'dummy-value-for-test');
  writeFileSync(file, 'broken');
  await assert.rejects(createClient(file), /읽을 수 없음/);
});

server.close();
rmSync(dir, { recursive: true, force: true });
