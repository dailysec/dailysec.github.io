// 제품별 페이지. 한 제품의 최근 이슈, 실제 악용된 취약점, 지원 종료일, 구독 주소를 한곳에 모은다.
import { OTHER } from './analyze.js';
import { gist } from './gist.js';
import { esc } from './render.js';
import { DAY, URL_BASE, dayTime, ext, page, shortDate } from './pages.js';
import { VENDORS, slug, vendorRe } from './vendors.js';

const CLASS = { 긴급: 'hi', 주의: 'mid', 참고: 'lo' };
const lang = (s) => (/[가-힣]/.test(s) ? '' : ' lang="en"');
const ODD = /^(?:에스에이피|넷위버|빔 백업|ms 오피스|노드js|몽고db)$/;
const NAMES = { php: 'PHP', aws: 'AWS', f5: 'F5', sap: 'SAP', qnap: 'QNAP', vmware: 'VMware', sonicwall: 'SonicWall', sharepoint: 'SharePoint', github: 'GitHub', gitlab: 'GitLab', mongodb: 'MongoDB', mariadb: 'MariaDB', mysql: 'MySQL', postgresql: 'PostgreSQL', openssl: 'OpenSSL', moveit: 'MOVEit', wordpress: 'WordPress', solarwinds: 'SolarWinds', ahnlab: 'AhnLab', centos: 'CentOS', nginx: 'nginx', 'sql server': 'SQL Server' };
// 화면에 쓸 이름. 우리말 표기가 있으면 영어 이름을 괄호로 붙인다.
export function label(names) {
  const en = NAMES[names[0]] ?? names[0].replace(/(^|[ -])([a-z])/g, (_, a, b) => a + b.toUpperCase());
  const ko = names.find((n) => /^[가-힣 ]+$/.test(n) && !ODD.test(n));
  return ko ? `${ko}(${en})` : en;
}
export const file = (names) => `product-${slug(names[0])}.html`;

function collect(names, days, ref) {
  const re = vendorRe(names), today = dayTime(days[0].date);
  const about = (i) => [...i.articles.map((a) => a.title), ...i.cves.map((c) => i.info?.[c]?.product ?? '')].join(' ');
  const issues = days.flatMap((b) => b.issues.filter((i) => i.category !== OTHER && re.test(about(i))).map((i) => ({ i, date: b.date })));
  const kev = (ref.kev ?? []).filter((k) => re.test(k.p)).sort((a, b) => b.a.localeCompare(a.a));
  // 최근 반년 안에 끝났거나 일 년 안에 끝나는 버전.
  const near = (end) => end && dayTime(end) >= today - 183 * DAY && dayTime(end) <= today + 365 * DAY;
  const eol = (ref.eol ?? []).filter((p) => re.test(p.l))
    .flatMap((p) => p.r.filter(([, end]) => near(end)).map(([version, end]) => ({ name: `${p.l} ${version}`, end, left: Math.round((dayTime(end) - today) / DAY) })))
    .sort((a, b) => a.end.localeCompare(b.end));
  return { names, issues, kev, eol, urgent: issues.filter((x) => x.i.level === '긴급').length };
}

function productPage(p, today) {
  const name = label(p.names), feed = `feeds/${slug(p.names[0])}.xml`;
  const year = p.kev.filter((k) => dayTime(k.a) > dayTime(today) - 365 * DAY).length;
  const issue = ({ i, date }) => {
    const g = gist(i);
    return `<li><span class="tag ${CLASS[i.level]}">${i.level}</span> <a href="${date}.html#i-${esc(i.id)}"${lang(i.title)}>${esc(i.title)}</a> <small>${shortDate(date)} · ${esc(i.category)}${g ? ` · ${esc(g)}` : ''}</small></li>`;
  };
  const kev = (k) => `<tr><th scope="row">${ext(`https://nvd.nist.gov/vuln/detail/${encodeURIComponent(k.c)}`, esc(k.c))}</th><td>${esc(k.p)}</td><td>${esc(k.a)}</td><td>${k.r ? '악용' : '-'}</td></tr>`;
  const eol = (e) => `<tr><th scope="row">${esc(e.name)}</th><td>${esc(e.end)}</td><td>${e.left < 0 ? '종료됨' : e.left === 0 ? '오늘' : `${e.left}일`}</td></tr>`;
  return page({ title: `${name} | 보안 브리핑`, body: `<p class="crumb"><a href="products.html">제품별</a></p><h1>${esc(name)}</h1>
<p>보관 중인 브리핑의 이슈 ${p.issues.length}건(긴급 ${p.urgent}건), 최근 1년 동안 실제 악용이 확인된 취약점 ${year}건입니다. <a href="${feed}">이 제품만 RSS로 받기</a></p>
<h2>보도된 이슈</h2>${p.issues.length ? `<ul class="plist">${p.issues.slice(0, 60).map(issue).join('')}</ul>${p.issues.length > 60 ? '<p class="fine">최근 60건만 표시합니다.</p>' : ''}` : '<p>보관 중인 브리핑에는 없습니다.</p>'}
<h2>실제 악용이 확인된 취약점 <small>CISA 목록 ${p.kev.length}건</small></h2>${p.kev.length ? `<table><thead><tr><th scope="col">CVE</th><th scope="col">대상</th><th scope="col">등록일</th><th scope="col">랜섬웨어</th></tr></thead><tbody>${p.kev.slice(0, 20).map(kev).join('')}</tbody></table>${p.kev.length > 20 ? '<p class="fine">최근 등록된 20건만 표시합니다. 나머지는 <a href="archive.html">검색</a>에서 찾으세요.</p>' : ''}` : '<p>등록된 취약점이 없습니다.</p>'}
${p.eol.length ? `<h2>지원 종료 <small>최근 6개월과 앞으로 1년</small></h2><table><thead><tr><th scope="col">버전</th><th scope="col">종료일</th><th scope="col">남은 기간</th></tr></thead><tbody>${p.eol.slice(0, 30).map(eol).join('')}</tbody></table>` : ''}
<p class="note">기사 제목과 CVE의 제품 이름으로 자동으로 모았습니다. 이름이 비슷한 다른 제품이 섞이거나 빠질 수 있습니다. 지원 종료일은 <a href="https://endoflife.date/" rel="noopener noreferrer">endoflife.date</a> 자료이니 제조사 공지로 한 번 더 확인하세요.</p>` });
}

// 만들 파일의 [이름, 내용] 목록. 알려 줄 것이 하나도 없는 제품은 만들지 않는다.
export function productFiles(days, ref) {
  const all = VENDORS.map((names) => collect(names, days, ref)).filter((p) => p.issues.length || p.kev.length);
  const sorted = [...all].sort((a, b) => b.urgent - a.urgent || b.issues.length - a.issues.length || label(a.names).localeCompare(label(b.names), 'ko'));
  const row = (p) => {
    const x = p.issues[0];
    const last = x ? `<a href="${x.date}.html#i-${esc(x.i.id)}"${lang(x.i.title)}>${esc(x.i.title.length > 60 ? `${x.i.title.slice(0, 60)}…` : x.i.title)}</a> <small>${shortDate(x.date)}</small>` : '-';
    return `<tr data-text="${esc(p.names.join(' '))}"><th scope="row"><a href="${file(p.names)}">${esc(label(p.names))}</a></th><td>${p.urgent || '-'}</td><td>${p.issues.length || '-'}</td><td>${p.kev.length || '-'}</td><td>${last}</td></tr>`;
  };
  const index = page({ title: '제품별 | 보안 브리핑', tools: true, body: `<h1>제품별 보기</h1>
<p>제품 하나의 최근 이슈, 실제 악용된 취약점, 지원 종료일을 한곳에서 봅니다. 쓰는 제품만 모아 보려면 <a href="my.html">내 점검</a>에 등록하세요.</p>
<div class="tools js" hidden><label class="grow"><span class="vh">제품 이름</span><input id="prodq" type="search" placeholder="제품이나 제조사 이름" autocomplete="off"></label><span id="status" role="status"></span></div>
<table class="prods"><thead><tr><th scope="col">제품</th><th scope="col">긴급</th><th scope="col">이슈</th><th scope="col">악용(CISA)</th><th scope="col">가장 최근 이슈</th></tr></thead><tbody>${sorted.map(row).join('')}</tbody></table>
<p class="note">긴급과 이슈는 보관 중인 브리핑(최근 90일까지) 기준입니다. 목록에 없는 제품은 <a href="archive.html">검색</a>에서 찾으세요. 제품별 RSS 주소는 각 제품 화면에 있습니다.</p>` });
  return [['products.html', index], ...all.map((p) => [file(p.names), productPage(p, days[0].date)])];
}
