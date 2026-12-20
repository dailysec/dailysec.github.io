// 뉴스가 아닌 화면: 내 점검, 유출 사고, 일정, 사고 대응.
import { OTHER } from './analyze.js';
import { caseFile } from './case-pages.js';
import { chains } from './chains.js';
import { NOT_CASE, facts } from './facts.js';
import { INDUSTRIES } from './industry.js';
import { esc } from './render.js';
import { DAY, dayTime, ext, page, shortDate } from './pages.js';

const weekday = (d) => new Date(`${d}T00:00:00Z`).toLocaleDateString('ko-KR', { timeZone: 'UTC', weekday: 'short' });
const lang = (s) => (/[가-힣]/.test(s) ? '' : ' lang="en"');
const table = (heads, rows, cls = '') => `<table${cls && ` class="${cls}"`}><thead><tr>${heads.map((h) => `<th scope="col">${h}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table>`;

export function myPage(ref) {
  return page({ title: '내 점검 | 보안 브리핑', current: 'my.html', tools: true, body: `<h1>내 점검</h1>
<p>쓰고 있는 제품을 적으면 실제 공격에 쓰인 취약점, 지원 종료일, 최근 이슈를 한 번에 확인합니다. 입력한 내용은 이 브라우저에만 저장되고 어디로도 보내지 않습니다.</p>
<noscript><p class="notice">이 화면은 자바스크립트가 필요합니다.</p></noscript>
<div id="my" class="js" hidden><form id="addform" class="tools"><label class="grow"><span class="vh">제품 이름</span><input id="product" type="text" list="names" placeholder="제품 이름. 예: 포티넷, Windows Server, PHP" autocomplete="off"></label><datalist id="names"></datalist><button type="submit">추가</button></form>
<p id="status" role="status"></p><div id="assets"></div>
<p id="starter">무엇을 넣을지 모르겠다면: <button type="button" data-add="windows server">Windows Server</button> <button type="button" data-add="fortinet">Fortinet</button> <button type="button" data-add="php">PHP</button> <button type="button" data-add="oracle">Oracle</button></p>
<h2>조치 목록</h2><p id="notasks">브리핑의 이슈마다 있는 "처리 상태"를 고르면 여기에 모입니다.</p><div id="tasks"></div>
<h2>내보내기와 백업</h2><p>브라우저 기록을 지우면 목록도 사라집니다. 다른 기기로 옮기거나 보관하려면 파일로 저장하세요.</p>
<p class="row"><button type="button" id="csv">점검 결과 CSV</button><button type="button" id="backup">백업 저장</button><button type="button" id="restore">백업 불러오기</button><input type="file" id="restorefile" accept="application/json,.json" hidden></p></div>
<p class="note">악용 취약점: CISA 목록 ${ref.kev?.length ?? 0}건(${ref.kevAt ?? '-'}). 지원 종료일: <a href="https://endoflife.date/" rel="noopener noreferrer">endoflife.date</a> ${ref.eol?.length ?? 0}개 제품(${ref.eolAt ?? '-'}), 자원봉사자가 관리하는 자료라 계약이나 제조사 공지로 한 번 더 확인하세요. 결과에 아무것도 없다고 안전하다는 뜻은 아닙니다.</p>` });
}

// 유출 사고만 모은 표. 며칠에 걸쳐 보도된 같은 사고는 최신 것 하나로 묶고 처음 보도된 날을 함께 적는다.
export function incidents(days, earlier) {
  const covered = new Map();
  const out = [];
  for (const b of days) for (const i of b.issues) {
    const f = i.facts ?? facts(i);
    if (i.category !== '침해사고·유출' || !f.status || NOT_CASE.test(i.title)) continue;
    if (covered.has(i.id)) { const e = covered.get(i.id); e.since = b.date; e.seen.push({ i, date: b.date }); for (const x of earlier(i)) covered.set(x.id, e); continue; }
    const e = { i, f, date: b.date, since: b.date, seen: [{ i, date: b.date }], kr: i.articles.some((a) => a.region === '국내') };
    out.push(e);
    covered.set(i.id, e);
    for (const x of earlier(i)) covered.set(x.id, e);
  }
  return out;
}

// 같은 업체 때문에 피해를 본 회사들. 유출 사고 화면과 리포트가 함께 쓴다.
export const spread = (list, days) => chains(list.map((e) => ({ title: e.i.title, summary: e.i.summary, e })), days.flatMap((b) => b.issues.map((i) => i.title)));
export function spreadList(list) {
  const link = (x) => `<a href="${x.e.date}.html#i-${esc(x.e.i.id)}">${esc(x.title)}</a>`;
  return `<dl class="spread">${list.map((c) => `<div><dt>${esc(c.vendor)} <small>함께 보도된 사고 ${c.victims.length}건</small></dt><dd><ul>${c.victims.map((x) => `<li>${link(x)} <small>${shortDate(x.e.date)}</small></li>`).join('')}</ul></dd></div>`).join('')}</dl>`;
}

// list: 회사별로 합친 사고(report.js의 cases). 가장 최근에 보도된 것부터 보인다.
export function incidentsPage(list, wide = []) {
  const last = (e) => [e.date, ...e.more.map((x) => x.date)].sort().at(-1);
  const rows = [...list].sort((a, b) => last(b).localeCompare(last(a))).map((e) => {
    const { i, f, since, leaked, more } = e, date = last(e);
    const follow = [...more].sort((a, b) => b.date.localeCompare(a.date));
    const needs = leaked.filter((l) => GUIDE.some(([k]) => k === l));
    return `<tr data-status="${f.status}" data-home="${e.home ? 1 : 0}" data-ind="${e.home ? e.industry : ''}" data-text="${esc([e, ...more].flatMap((x) => [x.i.title, x.i.summary, ...x.i.articles.map((a) => a.title)]).join(' ').toLowerCase())}"><td>${shortDate(date)}${since !== date ? `<small>${shortDate(since)}부터</small>` : ''}</td>
<th scope="row"${lang(i.title)}><a href="${e.date}.html#i-${esc(i.id)}">${esc(i.title)}</a>${follow.length ? `<details><summary>이어진 소식 ${follow.length}건</summary><ul>${follow.map((x) => `<li><a href="${x.date}.html#i-${esc(x.i.id)}"${lang(x.i.title)}>${esc(x.i.title)}</a> <small>${shortDate(x.date)}</small></li>`).join('')}</ul></details>` : ''}${caseFile(e) ? `<a class="course" href="${caseFile(e)}">보도 경과 보기</a>` : ''}</th><td>${f.status}${f.flags.length ? `<small>${f.flags.join(', ')}</small>` : ''}</td><td>${f.scale ? `${esc(f.scale.text)}<small>${f.scale.basis}</small>` : '-'}</td>
<td>${leaked.join(', ') || '-'}</td><td><a href="respond.html?leak=${encodeURIComponent(needs.join(','))}#me">대처법</a></td></tr>`;
  });
  return page({ title: '유출 사고 | 보안 브리핑', current: 'incidents.html', tools: true, body: `<h1>유출 사고 현황</h1>
<p>브리핑에 나온 해킹·정보 유출 사고를 모았습니다. 이용 중인 서비스가 있는지 찾아보고, 있으면 대처법을 확인하세요. 누가 공격했는지는 <a href="actors.html">공격 조직별 보도</a>에서 볼 수 있습니다.</p>
<div class="tools js" hidden><label class="grow"><span class="vh">회사나 서비스 이름</span><input id="incq" type="search" placeholder="회사나 서비스 이름" autocomplete="off"></label>
<label>지역 <select id="inch"><option value="">전체</option><option value="1">국내</option><option value="0">해외</option></select></label>
<label>업종(국내) <select id="inci"><option value="">전체</option>${INDUSTRIES.map((n) => `<option>${n}</option>`).join('')}</select></label>
<label>상태 <select id="incs"><option value="">전체</option><option>피해 확인</option><option>의심·조사 중</option><option>해커 주장</option></select></label><span id="status" role="status"></span></div>
${wide.length ? `<details class="chain"><summary>한 업체에서 여러 곳으로 번진 사고 ${wide.length}건</summary><p class="fine">아래 업체를 쓰거나 업무를 맡겼다면 영향을 받았는지 확인하세요. 기사 제목과 소개문에 업체 이름이 함께 나온 사고를 자동으로 묶었습니다.</p>${spreadList(wide)}</details>` : ''}
${rows.length ? table(['보도일', '사고', '상태', '규모', '유출 항목', '이용자'], rows, 'incidents') : '<p>기록된 사고가 없습니다.</p>'}
<p class="note">기사 제목과 소개문을 규칙으로 읽은 결과라 빠지거나 틀릴 수 있습니다. 여기에 없다고 유출되지 않았다는 뜻은 아닙니다. 같은 회사의 후속 기사는 자동으로 한 줄에 묶고, 국내·해외와 업종도 제목과 소개문의 낱말로 나눕니다. 유출 항목이 비어 있으면 기사 원문과 회사 공지를 확인하세요.</p>` });
}

export function calendarPage(events, today) {
  const months = new Map();
  for (const e of events) months.set(e.date.slice(0, 7), [...(months.get(e.date.slice(0, 7)) ?? []), e]);
  const left = (d) => { const n = Math.round((dayTime(d) - dayTime(today)) / DAY); return n === 0 ? '오늘' : `${n}일 뒤`; };
  return page({ title: '일정 | 보안 브리핑', current: 'calendar.html', tools: true, body: `<h1>보안 일정</h1>
<p>앞으로 넉 달 동안의 정기 패치, 주요 제품의 지원 종료, CISA 조치 기한입니다. 날짜는 한국 시간입니다.</p>
<p><a href="calendar.ics" download>달력 파일(ICS)</a> · 구글 캘린더나 Outlook에서 <code>URL로 추가</code>를 골라 이 주소를 넣으면 자동으로 갱신됩니다: <code id="icsurl"></code></p>
<div class="tools js" hidden><label>종류 <select id="evt"><option value="">전체</option><option>정기 패치</option><option>지원 종료</option><option>CISA 조치 기한</option></select></label><label class="check"><input type="checkbox" id="mine"> 내 제품만</label><span id="status" role="status"></span></div>
${[...months].map(([m, list]) => `<section class="month"><h2>${Number(m.slice(0, 4))}년 ${Number(m.slice(5))}월</h2><ul class="events">${list.map((e) => `<li data-type="${e.type}" data-text="${esc(`${e.title} ${e.key ?? ''}`.toLowerCase())}"><time datetime="${e.date}">${Number(e.date.slice(8))}일 (${weekday(e.date)})</time><div><span class="b">${e.type}</span> ${ext(e.url, esc(e.title))}<small>${left(e.date)}</small></div></li>`).join('')}</ul></section>`).join('')}
<p class="note">정기 패치 날짜는 매월 둘째·셋째 화요일(미국) 규칙으로 계산했고, 제조사 사정으로 바뀔 수 있습니다. CISA 기한은 미국 연방기관에 적용되는 날짜로, 우선순위를 정할 때 참고하세요.</p>` });
}

const LAW = { pipa: 'https://www.law.go.kr/법령/개인정보보호법시행령', net: 'https://www.law.go.kr/법령/정보통신망이용촉진및정보보호등에관한법률' };
const GUIDE = [
  ['비밀번호', ['그 서비스의 비밀번호를 바꾸고, 같은 비밀번호를 쓴 다른 서비스도 모두 바꾸세요. 이메일 계정을 가장 먼저 바꾸세요.', '2단계 인증을 켜고, 로그인 기록에서 모르는 기기를 로그아웃시키세요.']],
  ['카드번호', ['카드사에 재발급을 신청하고 해외 결제를 막으세요.', '결제 알림을 켜고 모르는 결제가 있으면 바로 카드사에 알리세요.']],
  ['계좌번호', ['입출금 알림을 켜세요. 계좌번호만으로 돈이 빠져나가지는 않지만 사칭에 쓰입니다.', '모르는 자동이체나 계좌가 있는지 <a href="https://www.payinfo.or.kr/" rel="noopener noreferrer">계좌정보통합관리서비스</a>에서 확인하세요.']],
  ['주민등록번호', ['<a href="https://www.msafer.or.kr/" rel="noopener noreferrer">엠세이퍼</a>에서 내 이름으로 개통된 휴대전화가 있는지 보고 가입 제한을 거세요.', '금융감독원 <a href="https://pd.fss.or.kr/" rel="noopener noreferrer">개인정보노출자 사고예방시스템</a>에 등록하면 금융회사가 본인 확인을 더 엄격히 합니다.']],
  ['여권번호', ['여권 재발급을 검토하세요. 재발급하면 여권번호가 바뀝니다.']],
  ['건강정보', ['병명이나 검사 내용을 언급하며 돈이나 정보를 요구하는 연락은 사칭을 의심하세요.']],
  ['연락처', ['회사나 기관을 사칭한 문자와 전화에 주의하고, 문자 속 링크 대신 공식 앱이나 홈페이지로 들어가 확인하세요.']],
];
const CHECK = {
  '첫 1시간': ['사고를 알게 된 시각과 경위를 적는다(신고 기한이 이때부터 시작된다)', '의심 장비를 네트워크에서 분리한다. 전원은 끄지 않는다(메모리 증거가 사라진다)', '로그와 디스크 사본을 따로 보관한다', '관리자 계정과 외부 접속 계정의 비밀번호를 바꾸고 세션을 끊는다', '대응 책임자와 연락망을 정하고, 공격자가 볼 수 있는 사내 메일·메신저 대신 다른 연락 수단을 쓴다'],
  '랜섬웨어라면': ['공유 폴더와 백업 서버를 먼저 분리한다', '감염된 장비에 백업을 연결하지 않는다', '랜섬노트와 암호화된 파일 견본을 보관한다', '복구 전에 침입 경로를 막는다. 막지 않으면 다시 감염된다', '<a href="https://www.nomoreransom.org/ko/index.html" rel="noopener noreferrer">No More Ransom</a>에서 공개된 복구 도구를 찾는다'],
  '개인정보가 관련되면': ['유출된 항목, 인원, 시점을 확인한다. 모두 확인되지 않아도 기한 안에 먼저 통지·신고하고 추가로 알린다', '법무·홍보 담당자와 통지 문구를 정한다', '이용자가 문의할 연락처를 만든다'],
  '복구한 뒤': ['침입 경로와 원인을 문서로 남긴다', '같은 취약점이 있는 다른 장비를 점검한다', '재발 방지 조치와 담당자, 기한을 정한다'],
};

export function respondPage() {
  let n = 0;
  return page({ title: '사고 대응 | 보안 브리핑', current: 'respond.html', tools: true, body: `<h1>사고 대응</h1>
<p><a href="#company">회사에서 사고가 났다면</a> · <a href="#me">내 정보가 유출됐다면</a></p>
<h2 id="company">회사에서 사고가 났다면</h2>
<p>신고와 기술 지원: 한국인터넷진흥원 <b>118</b>(24시간), <a href="https://www.boho.or.kr/" rel="noopener noreferrer">보호나라</a>, <a href="https://www.privacy.go.kr/" rel="noopener noreferrer">개인정보 포털</a>. 수사 의뢰: 경찰 <b>112</b>, <a href="https://ecrm.police.go.kr/" rel="noopener noreferrer">사이버범죄 신고시스템</a>.</p>
<h3>신고·통지 기한</h3>
<form id="deadline" class="js panel" hidden><label>사고를 알게 된 시각 <input type="datetime-local" id="known-at"></label>
<fieldset><legend>해당하는 것을 모두 고르세요</legend>
<label class="check"><input type="checkbox" value="service"> 웹사이트·앱 같은 온라인 서비스를 영리 목적으로 제공한다(정보통신서비스 제공자)</label>
<label class="check"><input type="checkbox" value="leak"> 개인정보가 유출된 것을 확인했다</label>
<label class="check"><input type="checkbox" value="maybe"> 불법 접근 등으로 개인정보 유출이 의심되지만 확인되지 않았다</label>
<label class="check"><input type="checkbox" value="big"> 유출이 1천 명 이상이거나, 민감정보·고유식별정보가 있거나, 외부 해킹 때문이다</label>
<label class="check"><input type="checkbox" value="down"> 서비스 장애나 중단이 2시간 이상 이어졌다</label></fieldset>
<div id="dues" role="status"></div><button type="button" id="draft">신고 초안 복사</button> <span id="status" role="status"></span></form>
${table(['무엇을', '언제까지', '대상', '근거'], [
    ['침해사고 신고', '알게 된 때부터 24시간 안. 추가로 확인한 사실은 확인한 때부터 24시간 안', '정보통신서비스 제공자 → 과기정통부 또는 KISA', ext(LAW.net, '정보통신망법 제48조의3'), '시행령 제58조의8'],
    ['이용자에게 침해사고 통지', '지체 없이', '서비스가 2시간 이상 중단됐거나 이용자 정보 유출 또는 그 가능성이 있을 때', ext(LAW.net, '정보통신망법 제48조의3 제4항'), '시행령 제58조의9'],
    ['정보주체에게 유출 통지', '알게 된 때부터 72시간 안', '개인정보를 처리하는 모든 기관·회사', ext(LAW.pipa, '개인정보 보호법 시행령 제39조'), ''],
    ['유출 가능성 통지', '불법 접근 등을 알게 된 때부터 72시간 안', '유출이 의심되지만 대상자를 특정하기 어려운 경우 등', ext(LAW.pipa, '개인정보 보호법 시행령 제39조의3'), ''],
    ['개인정보 유출 신고', '알게 된 때부터 72시간 안', '1천 명 이상, 민감정보·고유식별정보, 외부 불법 접근 중 하나 → 개인정보위 또는 KISA', ext(LAW.pipa, '개인정보 보호법 시행령 제40조'), ''],
  ].map(([a, b, c, d, e]) => `<tr><th scope="row">${a}</th><td>${b}</td><td>${c}</td><td>${d}${e ? `<small>${e}</small>` : ''}</td></tr>`), 'law')}
<p class="note">2026년 12월 20일에 국가법령정보센터의 현행 조문으로 확인한 내용입니다. 법률 자문이 아니며, 금융·의료·공공기관과 주요 기반시설에는 다른 신고 의무가 더 있을 수 있습니다. 예외와 최신 조문은 근거 링크에서 확인하세요.</p>
<h3>점검표</h3><p>체크한 내용은 이 브라우저에만 저장됩니다. <button type="button" class="js" id="clearchecks" hidden>모두 지우기</button></p>
<div class="checks">${Object.entries(CHECK).map(([t, list]) => `<section><h4>${t}</h4>${list.map((x) => `<label class="check"><input type="checkbox" data-check="${n++}"> <span>${x}</span></label>`).join('')}</section>`).join('')}</div>
<h2 id="me">내 정보가 유출됐다면</h2><p>유출된 항목을 고르면 필요한 조치만 보입니다.</p>
<div class="picks js" hidden>${GUIDE.map(([k]) => `<button type="button" data-leak="${k}" aria-pressed="false">${k}</button>`).join('')}</div>
${GUIDE.map(([k, steps]) => `<section class="guide" data-item="${k}"><h3>${k}</h3><ul>${steps.map((x) => `<li>${x}</li>`).join('')}</ul></section>`).join('')}
<p>이미 피해를 봤다면 경찰 <b>112</b>, 금융 피해는 금융감독원 <b>1332</b>와 거래 금융회사에 바로 알리세요. 유출 통지에는 손해배상과 분쟁조정을 청구하는 방법도 들어 있어야 합니다.</p>` });
}

// 오늘 화면 맨 위에 두는 짧은 요약. 세 줄을 넘기지 않는다.
export function headline(b, events) {
  const items = b.issues.filter((i) => i.category !== OTHER);
  const link = (i, text) => `<a href="#i-${esc(i.id)}"${lang(text)}>${esc(text)}</a>`;
  const name = (i) => (i.title.length > 34 ? `${i.title.slice(0, 34)}…` : i.title);
  const patch = items.filter((i) => i.category === '취약점·패치' && i.level === '긴급');
  const leaks = items.filter((i) => i.articles.some((a) => a.region === '국내') && (i.facts ?? facts(i)).status === '피해 확인' && i.level !== '참고');
  const soon = events.filter((e) => e.date >= b.date && dayTime(e.date) <= dayTime(b.date) + 7 * DAY);
  const more = (list, n) => (list.length > n ? ` 외 ${list.length - n}건` : '');
  const rows = [
    patch.length ? ['긴급 취약점', `${patch.slice(0, 3).map((i) => link(i, name(i))).join('<br>')}${more(patch, 3)}`] : ['긴급 취약점', '오늘은 긴급 취약점이 없습니다.'],
    leaks.length ? ['확인할 유출 사고', `${leaks.slice(0, 2).map((i) => link(i, name(i))).join('<br>')}${more(leaks, 2)} · <a href="incidents.html">이용 중인 서비스 찾기</a>`] : null,
    soon.length ? ['7일 안의 일정', `${soon.slice(0, 2).map((e) => `${shortDate(e.date)} ${esc(e.type)}: ${esc(e.title.length > 60 ? `${e.title.slice(0, 60)}…` : e.title)}`).join('<br>')}${more(soon, 2)} · <a href="calendar.html">전체 일정</a>`] : null,
  ].filter(Boolean);
  return `<section class="first" aria-label="오늘 먼저 할 일"><h2>먼저 할 일</h2><dl>${rows.map(([t, d]) => `<div><dt>${t}</dt><dd>${d}</dd></div>`).join('')}<div class="js" hidden><dt>내 제품</dt><dd id="mystate"><a href="my.html">쓰는 제품을 등록하면 해당하는 것만 골라 알려 드립니다</a></dd></div></dl></section>`;
}
