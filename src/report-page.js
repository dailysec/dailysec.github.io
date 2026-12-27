// 임원 보고용 리포트 화면과 내려받는 자료(CSV, JSON). 같은 화면을 A4로 인쇄한 것이 PDF다.
import { CATEGORY_ORDER, OTHER } from './analyze.js';
import { KEY, LEVEL_SERIES, countsTable, plot } from './chart.js';
import { count, esc, kst, others } from './render.js';
import { DAY, URL_BASE, dayTime, page, shortDate } from './pages.js';
import { INDUSTRIES } from './industry.js';
import { spread, spreadList } from './tools.js';
import { company, periods, shift, totals } from './report.js';

const lang = (s) => (/[가-힣]/.test(s) ? '' : ' lang="en"');
const range = (p) => `${shortDate(p.from)} ~ ${shortDate(p.to)}`;
const name = (p) => (p.kind === '월간' ? `${Number(p.from.slice(0, 4))}년 ${Number(p.from.slice(5, 7))}월` : p.kind === '최근 7일' ? '최근 7일' : range(p));
const table = (cls, heads, rows) => `<table class="${cls}"><thead><tr>${heads.map((h) => `<th scope="col">${h}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table>`;
const link = (date, i, title) => `<a href="${date}.html#i-${esc(i.id)}"${lang(title)}>${esc(title)}</a>`;
const span = (a, b) => (a === b ? shortDate(a) : a.slice(0, 7) === b.slice(0, 7) ? `${shortDate(a).slice(0, -1)}~${shortDate(b).split(' ')[1]}` : `${shortDate(a)}~${shortDate(b)}`);
const short = (s) => (s.length > 40 ? `${s.slice(0, 40).replace(/\s+\S*$/, '')}…` : s);
// '가, 나, 다 등 5개'처럼 줄인다.
const some = (list, n, unit) => `${list.slice(0, n).join(', ')}${list.length > n ? ` 등 ${list.length}${unit}` : ''}`;

// 이름과 값이 있는 가로 막대. 값은 막대 끝에 적는다.
function bars(rows, label) {
  const W = 350, L = 92, H = rows.length * 25, max = Math.max(1, ...rows.map(([, n]) => n));
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(`${label}: ${rows.map(([k, n]) => `${k} ${n}건`).join(', ')}`)}" class="half">${rows.map(([k, n], y) => {
    const w = Math.round((W - L - 40) * n / max), r = Math.min(4, w);
    return `<text x="${L - 8}" y="${y * 25 + 17}" text-anchor="end">${esc(k)}</text>${n ? `<path class="c-one" d="M${L} ${y * 25 + 5}h${w - r}q${r} 0 ${r} ${r}v${16 - 2 * r}q0 ${r} ${-r} ${r}h${r - w}z"/>` : ''}<text x="${L + w + 6}" y="${y * 25 + 17}" class="val">${n}</text>`;
  }).join('')}<line x1="${L}" x2="${L}" y1="0" y2="${H}" class="base"/></svg>`;
}

// 제품별로 묶은 실제 악용 취약점. 브리핑에서 중요도가 높았던 순서다.
function byProduct(list, groups) {
  const score = new Map();
  for (const g of groups) for (const x of g.list) for (const c of x.i.cves) score.set(c, Math.max(score.get(c) ?? 0, g.i.score));
  const by = new Map();
  for (const k of list) by.set(k.product, [...(by.get(k.product) ?? []), k]);
  return [...by].map(([product, ks]) => ({ product, ks, ransomware: ks.some((k) => k.ransomware), cvss: Math.max(0, ...ks.map((k) => k.info?.cvss ?? 0)), due: ks.map((k) => k.due).sort()[0], score: Math.max(...ks.map((k) => score.get(k.cve) ?? 0)) }))
    .sort((a, b) => b.score - a.score || b.ransomware - a.ransomware || b.cvss - a.cvss);
}

function build(p, days, earlier, kev, events) {
  const t = totals(days, earlier, kev, p);
  const length = Math.round((dayTime(p.to) - dayTime(p.from)) / DAY) + 1;
  const before = p.kind === '월간' ? null : totals(days, earlier, kev, { from: shift(p.from, -length), to: shift(p.from, -1) });
  const home = t.cases.filter((e) => e.home), abroad = t.cases.filter((e) => !e.home && e.f.status !== '해커 주장');
  return { ...t, p, before: before && !before.missing ? before : null, products: byProduct(t.exploited, t.groups), homeCases: home, abroad,
    threats: t.groups.filter((g) => g.i.category !== '침해사고·유출' && g.i.level === '긴급'),
    categories: CATEGORY_ORDER.filter((c) => c !== OTHER).map((c) => [c, t.groups.filter((g) => g.i.category === c).length]),
    industries: INDUSTRIES.map((n) => [n, home.filter((e) => e.f.status === '피해 확인' && e.industry === n).length]).filter(([, n]) => n).sort((a, b) => (a[0] === '미분류') - (b[0] === '미분류') || b[1] - a[1]),
    spread: spread(t.cases, t.days),
    leaked: ['비밀번호', '주민등록번호', '계좌번호', '카드번호', '여권번호', '건강정보', '연락처'].map((l) => [l, t.cases.filter((e) => e.f.status !== '해커 주장' && e.leaked.includes(l)).length]).filter(([, n]) => n).sort((a, b) => b[1] - a[1]),
    events: p.live ? events.filter((e) => e.date > p.to && e.date <= shift(p.to, 35) && e.type !== 'CISA 조치 기한') : [] };
}

// 핵심 요약. 집계한 숫자와 기사 제목만 쓰고 해석을 덧붙이지 않는다.
function keyPoints(r) {
  const top = r.homeCases.find((e) => e.f.status === '피해 확인' && e.f.scale), sensitive = r.homeCases.filter((e) => e.f.status === '피해 확인' && e.leaked.some((l) => /주민|계좌|카드|비밀번호/.test(l)));
  return [
    r.kpi.exploited ? `실제 공격에 쓰인 것으로 새로 확인된 취약점은 <b>${r.kpi.exploited}건</b>입니다. 대상 제품: ${esc(some(r.products.map((x) => short(x.product)), 4, '개 제품'))}.` : '실제 공격에 쓰인 것으로 새로 확인된 취약점은 없습니다.',
    r.kpi.home ? `국내에서 피해가 확인된 유출 사고는 <b>${r.kpi.home}건</b>입니다.${top ? ` 규모가 공개된 것 중 가장 큰 사고: ${link(top.date, top.i, top.title)}.` : ''}` : '국내에서 피해가 확인된 유출 사고 보도는 없었습니다.',
    r.industries.filter(([n, c]) => n !== '미분류' && c > 1).length > 1 ? `피해가 확인된 국내 사고가 많은 업종: ${r.industries.filter(([n, c]) => n !== '미분류' && c > 1).slice(0, 3).map(([n, c]) => `${n} <b>${c}건</b>`).join(', ')}.` : '',
    sensitive.length ? `국내 사고 중 <b>${sensitive.length}건</b>은 비밀번호, 주민등록번호, 계좌번호, 카드번호 가운데 하나 이상이 유출 항목에 들어 있습니다.` : '',
    r.spread.length ? `한 업체의 해킹이 여러 고객사로 번진 사고가 이어졌습니다: <b>${esc(r.spread.map((c) => c.vendor).join(', '))}</b>.` : '',
    r.kpi.ransom ? `제목에 랜섬웨어가 나온 긴급·주의 이슈는 <b>${r.kpi.ransom}건</b>입니다.` : '',
  ].filter(Boolean);
}

// 우리 회사에서 확인할 일. 이 사이트는 회사 사정을 모르므로 담당과 결과는 빈칸으로 둔다.
function todo(r) {
  const eol = r.events.filter((e) => e.type === '지원 종료');
  const firms = [...new Set(r.homeCases.filter((e) => e.f.status === '피해 확인').map((e) => company(e.i.title)).filter(Boolean))];
  return [
    r.products.length && ['실제 공격에 쓰인 제품을 쓰고 있는지, 패치했는지', some(r.products.map((x) => short(x.product)), 6, '개 제품')],
    r.kpi.home && ['사고가 난 회사와 거래·위탁 관계가 있는지', firms.length ? some(firms, 6, '곳') : '아래 국내 유출 사고 참고'],
    r.spread.length && ['아래 업체를 쓰거나 업무를 맡겼는지', r.spread.map((c) => c.vendor).join(', ')],
    r.kpi.ransom && ['백업을 분리해 보관하는지, 최근에 복구를 시험했는지', `랜섬웨어 관련 이슈 ${r.kpi.ransom}건`],
    eol.length && ['지원이 끝나는 제품의 교체 계획이 있는지', some(eol.map((e) => `${e.title}(${shortDate(e.date)})`), 4, '개')],
  ].filter(Boolean);
}

const incidentRows = (list) => list.map((e) => `<tr><td>${span(e.since, e.date)}</td><th scope="row">${link(e.date, e.i, e.title)}${e.before ? `<small>${shortDate(e.before)}에 처음 보도</small>` : ''}${e.i.course ? `<small class="noprint"><a href="${e.i.course.file}">보도 경과 ${e.i.course.n}건</a></small>` : ''}</th><td>${e.f.status}</td><td>${e.f.scale ? `${esc(e.f.scale.text)}<small>${e.f.scale.basis}</small>` : '미공개'}</td><td>${e.leaked.join(', ') || '-'}</td></tr>`);

export function reportPage(r, all) {
  const { p, kpi } = r, b4 = r.before?.kpi;
  const late = r.days.filter((b) => b.backfilledAt).map((b) => b.date);
  const tile = (label, n, key, note) => `<div><dt>${label}</dt><dd>${n}<small>건</small></dd><dd class="vs">${b4 ? `직전 기간 ${b4[key]}건` : '직전 기간 자료 없음'}</dd><dd class="vs">${note}</dd></div>`;
  const more = (list, n, text) => (list.length > n ? `<p class="fine">${text}</p>` : '');
  const files = [['일별 수치', 'daily'], ['주요 이슈', 'issues'], ['유출 사고', 'incidents'], ['악용 취약점', 'exploited']];
  const trend = (size) => plot(r.days, { series: LEVEL_SERIES, name: '날짜별 긴급·주의 이슈 수', size });
  const title = `보안 동향 보고 ${p.kind === '월간' ? name(p) : range(p)}`;
  const menu = all.slice(0, 3), past = all.slice(3);
  const body = `<nav class="periods" aria-label="보고 기간">${menu.map((x) => `<a href="${x.key}.html"${x.key === p.key ? ' aria-current="page"' : ''}>${x.kind === '주간' ? `지난주 (${range(x)})` : name(x)}</a>`).join('')}</nav>
<div class="get"><a class="pdf" href="${p.key}.pdf" download="보안동향보고_${p.from}_${p.to}.pdf">PDF 다운로드</a><button type="button" class="js" id="print" hidden>인쇄</button>
<details><summary>데이터 받기</summary><p>${files.map(([l, f]) => `<a href="report-data/${p.key}-${f}.csv" download="${l.replace(' ', '')}_${p.from}_${p.to}.csv">${l} CSV</a>`).join(' ')} <a href="report-data/${p.key}.json" download="보안동향보고_${p.from}_${p.to}.json">전체 JSON</a></p><p>CSV는 엑셀에서 바로 열립니다.</p></details></div>
<article class="report"><header><h1>${p.kind === '월간' ? '월간' : '주간'} 보안 동향 보고</h1><p>${kst(dayTime(p.from), { dateStyle: 'long' })} ~ ${kst(dayTime(p.to), { dateStyle: 'long' })}${p.live ? ` · ${kst(r.days[0].generatedAt)} 기준` : ''} · 자동 집계</p></header>
<section class="keys"><h2>핵심 요약</h2><ul>${keyPoints(r).map((x) => `<li>${x}</li>`).join('')}</ul></section>
<dl class="kpi">${tile('긴급 이슈', kpi.urgent, 'urgent', '같은 사건은 1건으로 셈')}${tile('악용 확인 취약점', kpi.exploited, 'exploited', 'CISA 목록 추가 기준')}${tile('국내 유출 사고', kpi.home, 'home', '피해가 확인된 것만')}${tile('랜섬웨어 관련', kpi.ransom, 'ransom', '긴급·주의 이슈 중')}</dl>
<figure><figcaption>날짜별 긴급·주의 이슈 수 ${KEY}</figcaption><div class="wide">${trend([720, 175])}</div><div class="narrow">${trend([350, 220])}</div>${countsTable(r.days)}</figure>
<div class="pairs"><figure><figcaption>분류별 긴급·주의 이슈</figcaption>${bars(r.categories, '분류별 이슈')}</figure>${r.industries.length ? `<figure class="tall"><figcaption>업종별 국내 사고 (피해 확인)</figcaption>${bars(r.industries, '업종별 국내 사고')}</figure>` : ''}${r.leaked.length ? `<figure><figcaption>유출 항목별 사고 (국내외)</figcaption>${bars(r.leaked, '유출 항목별 사고')}</figure>` : ''}</div>
${todo(r).length ? `<section><h2>우리 회사에서 확인할 일</h2>${table('check4', ['확인할 일', '관련 내용', '담당', '결과'], todo(r).map(([a, b]) => `<tr><th scope="row">${a}</th><td>${esc(b)}</td><td></td><td></td></tr>`))}</section>` : ''}
<section><h2>주요 위협</h2>${r.threats.length ? table('threats', ['이슈', '근거', '보도일'], r.threats.slice(0, 8).map((g) => `<tr><th scope="row">${link(g.date, g.i, g.title)}</th><td>${esc(g.why.join(' · '))}</td><td>${shortDate(g.date)}</td></tr>`)) + more(r.threats, 8, `중요도 순 8건입니다. 나머지 ${r.threats.length - 8}건은 주요 이슈 CSV에 있습니다.`) : '<p>유출 사고를 빼면 긴급 이슈가 없었습니다.</p>'}</section>
<section><h2>국내 유출 사고</h2>${r.homeCases.length ? table('cases', ['보도일', '사고', '상태', '규모', '유출 항목'], incidentRows(r.homeCases.slice(0, 10))) + more(r.homeCases, 10, `의심·주장 단계를 포함한 ${r.homeCases.length}건 중 규모가 크거나 중요한 10건입니다. 전체는 유출 사고 CSV에 있습니다.`) : '<p>보도된 사고가 없습니다.</p>'}</section>
${r.spread.length ? `<section><h2>여러 곳으로 번진 사고</h2><p class="fine">기사 제목과 소개문에 같은 업체 이름이 나온 사고를 자동으로 묶었습니다.</p>${spreadList(r.spread)}</section>` : ''}
${r.abroad.length ? `<section><h2>해외 유출 사고</h2>${table('cases', ['보도일', '사고', '상태', '규모', '유출 항목'], incidentRows(r.abroad.slice(0, 5)))}${more(r.abroad, 5, `${r.abroad.length}건 중 5건입니다.`)}</section>` : ''}
${r.products.length ? `<section><h2>실제 공격에 쓰인 제품</h2>${table('prods', ['제품', '취약점', '최고 CVSS', '랜섬웨어 악용', '미국 기관 조치 기한'], r.products.slice(0, 12).map((x) => `<tr><th scope="row">${esc(x.product)}</th><td>${x.ks.length}건</td><td>${x.cvss ? x.cvss.toFixed(1) : '-'}</td><td>${x.ransomware ? '확인됨' : '-'}</td><td>${shortDate(x.due)}</td></tr>`))}${more(r.products, 12, `${r.products.length}개 제품 중 12개입니다. 전체는 악용 취약점 CSV에 있습니다.`)}</section>` : ''}
${r.events.length ? `<section><h2>앞으로 5주 일정</h2><ul class="events">${r.events.slice(0, 8).map((e) => `<li><time datetime="${e.date}">${shortDate(e.date)}</time><div><span class="b">${e.type}</span> ${esc(e.title)}</div></li>`).join('')}</ul></section>` : ''}
<section class="basis"><h2>집계 기준과 한계</h2><ul><li>국내외 보안 매체와 공공기관이 공개한 기사 ${r.days.reduce((n, b) => n + b.articleCount, 0).toLocaleString('ko-KR')}건을 규칙으로 자동 분류했습니다. 보도되지 않은 사고는 들어 있지 않고, 분류가 틀릴 수 있습니다. 중요한 결정을 하기 전에 원문을 확인하세요.</li>
<li>며칠에 걸쳐 보도된 같은 사건은 한 건으로 셉니다. 날짜별 그래프는 그날 보도된 이슈를 세므로 합계가 다릅니다. 같은 사고라도 기사마다 이름을 다르게 쓰면 두 번 셀 수 있습니다.</li>
<li>국내 사고와 해외 사고는 기사 제목과 첫 문장에 나온 나라 이름으로 나눴습니다. 피해 규모는 명, 건, 계정으로 단위가 서로 달라 더하지 않았습니다.</li>
${late.length ? `<li>${span(late.at(-1), late[0])} 기사는 나중에 모아 일부 매체가 빠져 있습니다. 기간끼리 비교할 때 참고하세요.</li>` : ''}${r.missing ? `<li>이 기간 중 ${r.missing}일은 브리핑이 없어 빠져 있습니다.</li>` : ''}
<li>출처: ${esc(URL_BASE)}, CISA KEV, CVE.org${r.events.length ? ', endoflife.date' : ''}</li></ul></section></article>
${past.length ? `<section class="past"><h2>지난 리포트</h2><ul>${past.map((x) => `<li><a href="${x.key}.html">${x.kind} ${name(x)}</a></li>`).join('')}</ul></section>` : ''}`;
  return page({ title, current: 'report.html', body });
}

// 엑셀에서 한글이 깨지지 않게 BOM을 붙이고, 기사 제목이 수식으로 실행되지 않게 막는다.
export const csv = (rows) => `\ufeff${rows.map((r) => r.map((v) => { const s = String(v ?? ''); return `"${(typeof v !== 'number' && /^[=+\-@\t\r]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`; }).join(',')).join('\r\n')}\r\n`;

function data(r) {
  const url = (date, i) => `${URL_BASE}${date}.html#i-${i.id}`;
  const daily = r.days.map((b) => ({ 날짜: b.date, 긴급: count(b, '긴급'), 주의: count(b, '주의'), 참고: count(b, '참고'), '업계·기타': others(b), 기사: b.articleCount, '나중에 모음': b.backfilledAt ? '예' : '' })).reverse();
  const issues = r.groups.map((g) => ({ 중요도: g.i.level, 점수: g.i.score, 분류: g.i.category, 제목: g.title, 근거: g.why.join(' · '), CVE: [...new Set(g.list.flatMap((x) => x.i.cves))].join(' '), 보도일: g.date, 원문: g.i.articles[0].link, 브리핑: url(g.date, g.i) }));
  const incidents = r.cases.map((e) => ({ 구분: e.home ? '국내' : '해외', 업종: e.home ? e.industry : '', 사고: e.title, 상태: e.f.status, 규모: e.f.scale?.text ?? '', '규모(숫자)': e.f.scale?.n ?? '', '규모 근거': e.f.scale?.basis ?? '', '유출 항목': e.leaked.join(', '), '첫 보도일': e.before ?? e.since, '최근 보도일': e.date, 원문: e.i.articles[0].link, 브리핑: url(e.date, e.i) }));
  const exploited = r.exploited.map((k) => ({ CVE: k.cve, 제품: k.product, CVSS: k.info?.cvss ?? '', 추가일: k.added, '조치 기한': k.due, '랜섬웨어 악용': k.ransomware ? '예' : '' }));
  const chain = r.spread.flatMap((c) => c.victims.map((x) => ({ 업체: c.vendor, 사고: x.title, 보도일: x.e.date, 브리핑: url(x.e.date, x.e.i) })));
  return { summary: { 기간: `${r.from} ~ ${r.to}`, '긴급 이슈': r.kpi.urgent, '새로 확인된 악용 취약점': r.kpi.exploited, '국내 유출 사고(피해 확인)': r.kpi.home, '랜섬웨어 관련': r.kpi.ransom,
    '직전 기간': r.before && { '긴급 이슈': r.before.kpi.urgent, '새로 확인된 악용 취약점': r.before.kpi.exploited, '국내 유출 사고(피해 확인)': r.before.kpi.home, '랜섬웨어 관련': r.before.kpi.ransom } }, daily, issues, incidents, exploited, '번진 사고': chain };
}

// 만들 파일의 [이름, 내용] 목록.
export function reportFiles(days, earlier, ref, events) {
  const details = new Map(days.flatMap((b) => b.kevRecent ?? []).map((k) => [k.cve, k]).reverse());
  const kev = (ref.kev ?? []).map((k) => ({ cve: k.c, product: k.p, added: k.a, due: k.d, ransomware: !!k.r, info: details.get(k.c)?.info }));
  const known = new Set(kev.map((k) => k.cve));
  kev.push(...[...details.values()].filter((k) => !known.has(k.cve)));
  const all = periods(days);
  if (!all.length) return [['report.html', page({ title: '리포트 | 보안 브리핑', current: 'report.html', body: '<h1>리포트</h1><p>이틀치 이상 쌓이면 리포트를 만듭니다.</p>' })]];
  return all.flatMap((p) => {
    const r = build(p, days, earlier, kev, events), d = data(r);
    return [[`${p.key}.html`, reportPage(r, all)], [`report-data/${p.key}.json`, JSON.stringify(d, null, 1)],
      ...['daily', 'issues', 'incidents', 'exploited'].map((k) => { const h = Object.keys(d[k][0] ?? {}); return [`report-data/${p.key}-${k}.csv`, csv(h.length ? [h, ...d[k].map((x) => h.map((c) => x[c]))] : [['해당 없음']])]; })];
  });
}
