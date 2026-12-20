// 뉴스가 아니라 점검에 쓰는 기준 자료: 실제 악용된 취약점 전체(CISA KEV)와 제품별 지원 종료일(endoflife.date, MIT).
// 일정 계산도 여기에 있다. 내려받기에 실패하면 지난번 자료를 그대로 쓴다.
const DAY = 86400e3;
const EOL_URL = 'https://endoflife.date/api/v1/products/full';
const SKIP_CATEGORY = new Set(['device', 'service', 'standard']);

export const slimKev = (list) => list.map((i) => ({ c: i.cves[0], p: i.product, n: i.title.replace(/ \(CVE-[\d-]+\)$/, ''), a: i.added, d: i.due, r: i.ransomware ? 1 : 0 }))
  .sort((a, b) => b.a.localeCompare(a.a) || a.c.localeCompare(b.c));

const isDate = (s) => /^\d{4}-\d\d-\d\d$/.test(s ?? '');
export function slimEol(products) {
  return products.filter((p) => !SKIP_CATEGORY.has(p.category)).map((p) => ({
    n: p.name, l: p.label, a: p.aliases ?? [],
    // [버전, 지원 종료일, 유료 연장 종료일, 이미 종료됐는지]
    r: p.releases.filter((r) => !isDate(r.eolFrom) || r.eolFrom >= '2018').slice(0, 30)
      .map((r) => [r.label.replace(/ \(Upcoming ELS\)/, '').replace(/ (?:CU|SP)\d+(?: (?:SU|UR)\d+)$/, ''), isDate(r.eolFrom) ? r.eolFrom : '', isDate(r.eoesFrom) ? r.eoesFrom : '', r.isEol ? 1 : 0]),
  })).filter((p) => p.r.length);
}

export async function fetchEol() {
  const res = await fetch(EOL_URL, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; SecBrief/0.2)' }, signal: AbortSignal.timeout(60000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const list = slimEol((await res.json()).result ?? []);
  if (list.length < 100) throw new Error('지원 종료 자료가 너무 적음');
  return list;
}

// 달력에 올릴 만큼 널리 쓰이는 업무용 제품. 나머지는 '내 점검'에서 찾는다.
const MAJOR = new Set(`windows windows-server msexchange mssqlserver sharepoint office dotnetfx dotnet rhel rocky-linux almalinux centos-stream ubuntu debian sles oracle-linux oracle-database
 mysql mariadb postgresql mongodb redis elasticsearch php python nodejs tomcat spring-boot spring-framework openssl nginx apache-http-server kubernetes esxi vcenter fortios panos big-ip cisco-ios-xe
 citrix-vad veeam-backup-and-replication confluence jira-software gitlab jenkins drupal wordpress macos oracle-jdk ibm-aix`.split(/\s+/));

const iso = (t) => new Date(t).toISOString().slice(0, 10);
const nthTuesday = (y, m, n) => { const first = new Date(Date.UTC(y, m, 1)).getUTCDay(); return Date.UTC(y, m, 1 + ((2 - first + 7) % 7) + (n - 1) * 7); };

// today부터 days일 동안의 일정. 미국 발표일은 한국에서 하루 뒤 새벽에 확인하게 되므로 하루를 더한다.
export function schedule({ today, days = 120, eol = [], kev = [] }) {
  const start = Date.parse(`${today}T00:00:00Z`), end = iso(start + days * DAY);
  const inside = (d) => d >= today && d <= end;
  const out = [];
  for (let k = 0; k <= Math.ceil(days / 28); k++) {
    const d = new Date(start), y = d.getUTCFullYear(), m = d.getUTCMonth() + k;
    const ym = new Date(Date.UTC(y, m, 1));
    const ms = iso(nthTuesday(ym.getUTCFullYear(), ym.getUTCMonth(), 2) + DAY);
    out.push({ date: ms, type: '정기 패치', title: 'Microsoft·Adobe·SAP 정기 보안 업데이트', url: 'https://msrc.microsoft.com/update-guide/' });
    // 2026년 5월부터 분기 업데이트가 없는 달에도 매월 셋째 화요일에 나온다.
    out.push({ date: iso(nthTuesday(ym.getUTCFullYear(), ym.getUTCMonth(), 3) + DAY), type: '정기 패치', title: `Oracle ${ym.getUTCMonth() % 3 ? '월간' : '분기'} 보안 업데이트`, url: 'https://www.oracle.com/security-alerts/' });
  }
  // 같은 날 종료되는 같은 제품의 여러 버전은 한 줄로 묶는다.
  for (const p of eol.filter((x) => MAJOR.has(x.n))) {
    const by = new Map();
    for (const [label, date, , ended] of p.r) if (date && !ended && inside(date)) by.set(date, [...(by.get(date) ?? []), label]);
    for (const [date, labels] of by) out.push({ date, type: '지원 종료', title: `${labels.every((l) => l.startsWith(p.l.replace(/^Microsoft /, ''))) ? '' : `${p.l} `}${labels.join(', ')}`, url: `https://endoflife.date/${p.n}`, key: p.l });
  }
  const due = new Map();
  for (const k of kev) if (inside(k.d)) due.set(k.d, [...(due.get(k.d) ?? []), k]);
  for (const [date, list] of due) {
    const names = [...new Set(list.map((k) => k.p))];
    out.push({ date, type: 'CISA 조치 기한', title: `${names.slice(0, 4).join(', ')}${names.length > 4 ? ` 외 ${names.length - 4}개 제품` : ''} (취약점 ${list.length}건)`, url: 'https://www.cisa.gov/known-exploited-vulnerabilities-catalog', key: names.join(' ') });
  }
  return out.filter((e) => inside(e.date)).sort((a, b) => a.date.localeCompare(b.date) || a.type.localeCompare(b.type));
}

const icsText = (s) => s.replace(/([\\;,])/g, '\\$1').replace(/\r?\n/g, '\\n');
// 한 줄은 75바이트를 넘지 않게 접는다(RFC 5545).
const fold = (line) => {
  const out = [];
  let cur = '';
  for (const ch of line) {
    if (Buffer.byteLength(cur + ch) > 73) { out.push(cur); cur = ' '; }
    cur += ch;
  }
  return [...out, cur].join('\r\n');
};
export function toIcs(events, stamp) {
  const day = (d) => d.replace(/-/g, '');
  const at = new Date(stamp).toISOString().replace(/[-:]|\.\d+/g, '');
  return `${['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//security-briefing//KO', 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:보안 일정', ...events.flatMap((e) => ['BEGIN:VEVENT',
    `UID:${day(e.date)}-${Buffer.from(`${e.type}${e.type === '지원 종료' ? e.title : e.url}`).toString('hex').slice(0, 120)}@security-briefing`, `DTSTAMP:${at}`, `DTSTART;VALUE=DATE:${day(e.date)}`,
    `DTEND;VALUE=DATE:${day(iso(Date.parse(`${e.date}T00:00:00Z`) + DAY))}`, `SUMMARY:${icsText(`[${e.type}] ${e.title}`)}`, `URL:${e.url}`, 'TRANSP:TRANSPARENT', 'END:VEVENT']), 'END:VCALENDAR'].map(fold).join('\r\n')}\r\n`;
}
