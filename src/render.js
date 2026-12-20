// 여러 출력(Markdown, 웹페이지, RSS)이 함께 쓰는 문구 처리와 Markdown 출력.
import { OTHER } from './analyze.js';
import { action, conditions, excerpt } from './facts.js';

export const LEVELS = ['긴급', '주의', '참고'];
const ICON = { 긴급: '🔴', 주의: '🟠', 참고: '⚪' };
export const clip = (s, n = 180) => (s.length > n ? `${s.slice(0, n).trimEnd()}…` : s);
export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
export const kst = (t, o = { dateStyle: 'medium', timeStyle: 'short' }) => new Date(t).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', ...o });
export const count = (b, level) => b.issues.filter((i) => i.level === level && i.category !== OTHER).length;
export const others = (b) => b.issues.filter((i) => i.category === OTHER).length;
export const summaryLine = (b) => [...LEVELS.map((l) => `${l} ${count(b, l)}`), ...(others(b) ? [`${OTHER} ${others(b)}`] : [])].join(' · ');
// 저장할 때 화면에 필요한 값만 남긴다.
export function pack(issues, { info, kev }) {
  const kevOf = (c) => (kev.has(c) ? { due: kev.get(c).due, ransomware: kev.get(c).ransomware } : undefined);
  return issues.map((i) => ({ ...i, summary: i.ai ? i.summary : i.summary.slice(0, 300),
    info: Object.fromEntries(i.cves.map((c) => [c, { ...info.get(c), advisory: info.get(c)?.advisory ?? kev.get(c)?.advisory, kev: kevOf(c) }])),
    articles: i.articles.map(({ source, region, kind, title, link, time, at, titleCves }) => ({ source, region, kind, title, link, time, at, titleCves })) }));
}
const md = (s) => s.replace(/([\\[\]*_`<>|])/g, '\\$1');
const mdUrl = (u) => u.replace(/[()\s<>]/g, (c) => ({ '(': '%28', ')': '%29' }[c] ?? encodeURIComponent(c)));

export function cveLine(id, d = {}) {
  return [id, d.product, d.versions, d.cvss != null && `CVSS ${d.cvss.toFixed(1)}`,
    d.epss != null && `30일 내 악용 예측 ${d.epss < 0.01 ? '1% 미만' : `${Math.round(d.epss * 100)}%`}`,
    ...conditions(d), d.kev && `악용 확인, 미국 연방기관 조치 기한 ${d.kev.due}`].filter(Boolean);
}

export function toMarkdown(b) {
  const links = (i) => i.articles.map((a) => `[${md(a.source)}](${mdUrl(a.link)})`).join(' · ');
  const out = [`# 보안 브리핑 ${b.date}`, '', `이슈 ${b.issues.length}건 (${summaryLine(b)}) / 기사 ${b.articleCount}건  `,
    `수집 범위: ${kst(b.since)} ~ ${kst(b.generatedAt)}`, ''];
  if (b.failures.length) out.push(`> ⚠️ 수집 실패: ${b.failures.map((f) => `${f.name} (${md(f.error)})`).join(', ')}`, '');
  if (b.aiError) out.push(`> ⚠️ AI 요약 실패: ${md(b.aiError)}`, '');
  if (b.overview) out.push('## 한눈에 보기', '', md(b.overview), '', '_AI가 기사 소개문을 요약한 내용입니다._', '');
  if (!b.issues.length) out.push('새로 올라온 이슈가 없습니다.', '');
  for (const level of LEVELS) {
    const list = b.issues.filter((i) => i.level === level);
    if (!list.length) continue;
    out.push(`## ${ICON[level]} ${level}`, '');
    for (const i of list) {
      if (level === '참고') { out.push(`- ${md(i.title)} — ${links(i)}`); continue; }
      out.push(`### ${md(i.title)}`, '');
      if (i.summary) out.push(md(i.ai ? i.summary : excerpt(i.summary)), '');
      const f = i.facts, todo = f && action(i, f);
      if (f?.status) out.push(`- 상태: ${[f.status, ...f.flags].join(', ')}${f.scale ? ` / 규모: ${f.scale.text} (${f.scale.basis})` : ''}`);
      if (todo) out.push(`- ${todo.who}: ${todo.text}`);
      if (i.reasons.length) out.push(`- 근거: ${i.reasons.map(md).join(', ')}`);
      for (const c of i.cves.slice(0, 5)) out.push(`- ${cveLine(c, i.info?.[c]).map(md).join(' · ')}`);
      out.push(`- 분류: ${i.category}`, `- 출처: ${links(i)}`, '');
    }
    out.push('');
  }
  return out.join('\n');
}
