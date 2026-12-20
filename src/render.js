import { CATEGORY_ORDER } from './analyze.js';

const ICON = { 긴급: '🔴', 주의: '🟠', 참고: '⚪' };
const clip = (s, n = 180) => (s.length > n ? `${s.slice(0, n).trimEnd()}…` : s);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const md = (s) => s.replace(/([\\[\]*_`<>|])/g, '\\$1');
const mdUrl = (u) => u.replace(/[()\s<>]/g, (c) => encodeURIComponent(c).replace('(', '%28').replace(')', '%29'));
const kst = (t) => new Date(t).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', dateStyle: 'medium', timeStyle: 'short' });

function layout(b) {
  const top = b.issues.filter((i) => i.level !== '참고').slice(0, 7);
  const rest = b.issues.filter((i) => !top.includes(i));
  const count = (l) => b.issues.filter((i) => i.level === l).length;
  return {
    top, groups: CATEGORY_ORDER.map((c) => [c, rest.filter((i) => i.category === c)]).filter(([, l]) => l.length),
    stats: `이슈 ${b.issues.length}건 (긴급 ${count('긴급')} · 주의 ${count('주의')} · 참고 ${count('참고')}) / 기사 ${b.articleCount}건`,
    range: `${kst(b.since)} ~ ${kst(b.now)}`,
  };
}

export function toMarkdown(b) {
  const v = layout(b);
  const links = (i) => i.articles.map((a) => `[${md(a.source)}](${mdUrl(a.link)})`).join(' · ');
  const out = [`# 보안 브리핑 ${b.today}`, '', `${v.stats}  `, `수집 범위: ${v.range}`, ''];
  if (b.failures.length) out.push(`> ⚠️ 수집 실패: ${b.failures.map((f) => `${f.name} (${md(f.error)})`).join(', ')}`, '');
  if (b.aiError) out.push(`> ⚠️ AI 요약 실패: ${md(b.aiError)}. 요약되지 않은 이슈는 원문 소개문으로 표시합니다.`, '');
  if (b.overview) out.push('## 한눈에 보기', '', md(b.overview), '', '_AI가 기사 소개문을 요약한 내용입니다. 중요한 내용은 원문을 확인하세요._', '');
  if (!b.issues.length) out.push('새로 올라온 이슈가 없습니다.', '');
  if (v.top.length) out.push('## 오늘의 주요 이슈', '');
  v.top.forEach((i, n) => {
    out.push(`### ${n + 1}. ${ICON[i.level]} ${md(i.title)}`, '');
    if (i.summary) out.push(md(i.ai ? i.summary : clip(i.summary)), '');
    if (i.cves.length) out.push(`- CVE: ${i.cves.slice(0, 5).join(', ')}${i.exploited.length ? ' — **실제 악용 확인(CISA KEV)**' : ''}`);
    out.push(`- 분류: ${i.category}`, `- 출처: ${links(i)}`, '');
  });
  for (const [c, list] of v.groups)
    out.push(`## ${c}`, '', ...list.map((i) => `- ${ICON[i.level]} ${md(i.title)} — ${links(i)}${i.ai ? `  \n  ${md(i.summary)}` : ''}`), '');
  return out.join('\n');
}

export function toHtml(b) {
  const v = layout(b);
  const links = (i) => i.articles.map((a) => `<a href="${esc(a.link)}" target="_blank" rel="noopener noreferrer">${esc(a.source)}</a>`).join(' · ');
  const tag = (i) => `<span class="tag ${{ 긴급: 'hi', 주의: 'mid', 참고: 'lo' }[i.level]}">${i.level}</span>`;
  return `<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>보안 브리핑 ${b.today}</title><style>
:root{color-scheme:light dark;--bg:#fff;--fg:#1d2430;--sub:#5c6675;--line:#dde1e7;--link:#1558b0}
@media(prefers-color-scheme:dark){:root{--bg:#14181f;--fg:#e6e9ee;--sub:#a0a9b6;--line:#2d3440;--link:#8ab8f5}}
body{margin:0 auto;max-width:820px;padding:32px 20px;background:var(--bg);color:var(--fg);font:16px/1.6 "Malgun Gothic",system-ui,sans-serif;word-break:keep-all;overflow-wrap:anywhere}
h1{margin:0;font-size:28px}h2{margin:36px 0 8px;font-size:20px}h3{margin:0 0 4px;font-size:17px}p{margin:4px 0}a{color:var(--link)}
.sub{color:var(--sub);font-size:14px}article,li{padding:14px 0;border-top:1px solid var(--line)}ul{list-style:none;margin:0;padding:0}li{padding:9px 0}
.tag{display:inline-block;margin-right:6px;padding:0 7px;border-radius:4px;font-size:13px;font-weight:700}
.hi{background:#b3261e;color:#fff}.mid{background:#f2c36b;color:#3b2700}.lo{background:#dfe3e8;color:#3a4350}.warn{font-weight:700}
</style><h1>보안 브리핑 ${b.today}</h1><p>${v.stats}</p><p class="sub">수집 범위: ${esc(v.range)}</p>
${b.failures.length ? `<p class="warn">수집 실패: ${b.failures.map((f) => esc(`${f.name} (${f.error})`)).join(', ')}</p>` : ''}
${b.aiError ? `<p class="warn">AI 요약 실패: ${esc(b.aiError)}. 요약되지 않은 이슈는 원문 소개문으로 표시합니다.</p>` : ''}
${b.overview ? `<h2>한눈에 보기</h2><p>${esc(b.overview)}</p><p class="sub">AI가 기사 소개문을 요약한 내용입니다. 중요한 내용은 원문을 확인하세요.</p>` : ''}
${b.issues.length ? '' : '<p>새로 올라온 이슈가 없습니다.</p>'}
${v.top.length ? '<h2>오늘의 주요 이슈</h2>' : ''}${v.top.map((i) => `<article><h3>${tag(i)}${esc(i.title)}</h3>
${i.summary ? `<p>${esc(i.ai ? i.summary : clip(i.summary))}</p>` : ''}${i.cves.length ? `<p class="sub">${esc(i.cves.slice(0, 5).join(', '))}${i.exploited.length ? ' — <b>실제 악용 확인(CISA KEV)</b>' : ''}</p>` : ''}
<p class="sub">${i.category} | ${links(i)}</p></article>`).join('')}
${v.groups.map(([c, l]) => `<h2>${c}</h2><ul>${l.map((i) => `<li>${tag(i)}${esc(i.title)} <span class="sub">${links(i)}</span>${i.ai ? `<p>${esc(i.summary)}</p>` : ''}</li>`).join('')}</ul>`).join('')}
</html>`;
}
