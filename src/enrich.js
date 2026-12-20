// CVE별 CVSS·영향 제품(CVE.org)과 EPSS(FIRST)를 조회한다. 둘 다 무료이고 키가 필요 없다.
const HEADERS = { 'User-Agent': 'Mozilla/5.0 (compatible; SecBrief/0.2)' };
const MAX = 80;

async function getJson(url) {
  const res = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

export function parseCve(record) {
  const { cna = {}, adp = [] } = record.containers ?? {};
  const metrics = [cna, ...adp].flatMap((c) => c.metrics ?? []);
  const pick = (key) => metrics.find((m) => typeof m[key]?.baseScore === 'number')?.[key].baseScore;
  const real = (s) => (s && !/^(?:n\/a|unknown|unspecified)$/i.test(s) ? s : '');
  const affected = cna.affected?.find((a) => real(a.product));
  const vendor = real(affected?.vendor);
  const product = !affected ? '' : affected.product.toLowerCase().startsWith(vendor.toLowerCase()) ? affected.product : `${vendor} ${affected.product}`;
  return { cvss: pick('cvssV3_1') ?? pick('cvssV4_0') ?? pick('cvssV3_0') ?? null, product: product.trim().slice(0, 80) };
}

export async function fetchCveInfo(ids) {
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
  const epss = getJson(`https://api.first.org/data/v1/epss?cve=${list.join(',')}`).then((r) => r.data ?? [], () => { failed++; return []; });
  await Promise.all(Array.from({ length: 6 }, worker));
  for (const { cve, epss: p } of await epss) info.set(cve, { cvss: null, product: '', ...info.get(cve), epss: Number(p) });
  return { info, failed };
}
