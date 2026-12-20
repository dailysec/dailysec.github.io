// CVE별 CVSS·영향 제품(CVE.org)과 EPSS(FIRST)를 조회한다. 둘 다 무료이고 키가 필요 없다.
const HEADERS = { 'User-Agent': 'Mozilla/5.0 (compatible; SecBrief/0.2)' };
const MAX = 80;

async function getJson(url) {
  const res = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

const real = (s) => (s && !/^(?:n\/a|unknown|unspecified)$/i.test(s) ? s : '');
const http = (u) => /^https?:\/\//.test(u ?? '');

// 영향 버전을 짧게 적는다. 조건이 여럿이면 잘못 줄이지 않고 비워 둔다(공식 권고로 안내).
function versionText(affected) {
  const list = affected.flatMap((a) => (a.versions ?? []).filter((v) => v.status === 'affected').map((v) => (
    real(v.lessThan) && !v.lessThan.includes('*') ? `${v.lessThan} 미만` : real(v.lessThanOrEqual) && !v.lessThanOrEqual.includes('*') ? `${v.lessThanOrEqual} 이하`
      : /^(?:0|\*|-)?$/.test(v.version ?? '') || v.lessThan?.includes('*') || v.lessThanOrEqual?.includes('*') ? '' : v.version))).filter(Boolean);
  const unique = [...new Set(list)];
  return unique.length && unique.length <= 3 ? unique.join(', ').slice(0, 120) : '';
}

function productText(affected) {
  const named = affected.filter((a) => real(a.product));
  if (!named.length) return '';
  const vendor = real(named[0].vendor);
  const same = named.filter((a) => real(a.vendor) === vendor).map((a) => a.product.split(/\s+/));
  // 'X 3.5', 'X 4.8'처럼 버전만 다른 제품은 공통 이름으로 줄인다.
  let n = 0;
  while (same.length > 1 && same.every((w) => w[n] && w[n] === same[0][n])) n++;
  const name = n >= 2 ? same[0].slice(0, n).join(' ') : named[0].product;
  return (name.toLowerCase().startsWith(vendor.toLowerCase()) ? name : `${vendor} ${name}`).trim().slice(0, 80);
}

export function parseCve(record) {
  const { cna = {}, adp = [] } = record.containers ?? {};
  const metrics = [cna, ...adp].flatMap((c) => c.metrics ?? []);
  const best = ['cvssV3_1', 'cvssV4_0', 'cvssV3_0'].flatMap((k) => metrics.map((m) => m[k])).find((m) => typeof m?.baseScore === 'number');
  const ssvc = Object.assign({}, ...metrics.filter((m) => m.other?.type === 'ssvc').flatMap((m) => m.other.content?.options ?? []));
  const refs = [cna, ...adp].flatMap((c) => c.references ?? []).filter((x) => http(x.url));
  const advisory = refs.find((x) => x.tags?.includes('vendor-advisory')) ?? (cna.references ?? []).find((x) => http(x.url) && x.tags?.includes('patch'));
  const text = (list) => (list ?? []).map((x) => x.value).find(Boolean)?.replace(/\s+/g, ' ').trim().slice(0, 300);
  const affected = cna.affected ?? [];
  const out = { cvss: best?.baseScore ?? null, product: productText(affected) };
  const extra = { vector: best?.vectorString, versions: versionText(affected), advisory: advisory?.url, workaround: text(cna.workarounds),
    automatable: ssvc.Automatable === 'yes', poc: ssvc.Exploitation === 'poc' };
  for (const [k, v] of Object.entries(extra)) if (v) out[k] = v;
  return out;
}

export async function fetchCveInfo(ids, date) {
  const list = [...new Set(ids)].slice(0, MAX);
  const info = new Map();
  if (!list.length) return { info, failed: 0 };
  let failed = 0;
  const queue = [...list];
  const worker = async () => {
    for (let id; (id = queue.shift());) {
      try { info.set(id, parseCve(await getJson(`https://cveawg.mitre.org/api/cve/${id}`))); }
      catch (e) { if (e.message !== 'HTTP 404') failed++; } // 404는 아직 공개 전인 번호다.
    }
  };
  const epss = getJson(`https://api.first.org/data/v1/epss?cve=${list.join(',')}${date ? `&date=${date}` : ''}`).then((r) => r.data ?? [], () => { failed++; return []; });
  await Promise.all(Array.from({ length: 6 }, worker));
  for (const { cve, epss: p } of await epss) info.set(cve, { cvss: null, product: '', ...info.get(cve), epss: Number(p) });
  return { info, failed };
}
