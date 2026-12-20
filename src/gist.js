// 영어 제목만 있는 이슈에 붙이는 짧은 우리말 설명. 번역이 아니라 이미 확인한 값(제품, 악용 여부, 피해 규모)을 문장 틀에 넣은 것이다.
// 무엇에 관한 이슈인지 확실하지 않으면 아무것도 붙이지 않는다.
import { VENDORS, vendorRe } from './vendors.js';

const VICTIM = /^(.{2,45}?)(?:['’]s)? (?:Data Breach|Breach|Discloses|Confirms|Suffers|Notifies|Reveals|Says|Hit by|Was Hacked|Hacked)\b/i;
const VAGUE = /\b(?:hackers?|attackers?|critical|massive|new|second|another|fake|autonomous|agency|giant|firms?|compan(?:y|ies)|party|energy|cybersecurity|data|airlines?|agencies|government|canada|researchers?|development systems)\b|['’]s /i;
// 우리말 표기가 낯선 이름은 제목에 적힌 대로 둔다.
const ODD = /^(?:에스에이피|넷위버|빔 백업|ms 오피스|노드js|몽고db)$/;
const VENDOR = VENDORS.map((names) => [names.find((n) => /[가-힣]/.test(n) && !ODD.test(n)), vendorRe(names)]);
// 취약점을 찾은 회사, 다른 취약점으로 뚫린 회사, 공격의 최종 목표는 취약한 제품이 아니다.
const about = (title) => title.replace(/^.{0,50}?\b(?:finds?|found|discovers?|uncovers?|breached through|earns)\b/i, '').replace(/\bto (?:target|deploy|plant|steal|breach)\b.*$/i, '');

// 제목에 나온 제품 이름. 아는 회사·제품이면 우리말로, 아니면 CVE에 적힌 제품 이름이 제목에도 있을 때만 쓴다.
function product(i) {
  const title = about(i.title);
  const known = VENDOR.flatMap(([ko, re]) => { const m = title.match(re); return m ? [ko ?? m[0]] : []; });
  if (known.length) return known.filter((n, k) => !known.some((o, j) => j !== k && o.includes(n))).slice(0, 2).join('·');
  const words = title.toLowerCase();
  return i.cves.map((c) => i.info?.[c]?.product).find((p) => p && p.toLowerCase().split(/\s+/).some((w) => w.length >= 4 && words.includes(w)))?.replace(/^(\S+) (?=(\S+))/, (all, a, b) => (a.toLowerCase().includes(b.toLowerCase()) ? '' : all)) ?? '';
}

export function gist(i) {
  if (/[가-힣]/.test(i.title)) return '';
  if (i.category === '취약점·패치') {
    const name = product(i);
    if (!name) return '';
    const known = [i.exploited.length ? '실제 공격에 쓰인 것 확인' : i.reasons.includes('실제 공격 보도') && '공격 보도 있음', /\bRCE\b|code execution/i.test(i.title) && '원격 코드 실행', /auth\w* bypass/i.test(i.title) && '인증 우회', /\b(?:patches|fixes|fixed|patched)\b/i.test(i.title) && !/no patch|ahead of patch|unpatched/i.test(i.title) && '패치 나옴'].filter(Boolean);
    // 제품 이름만 되풀이하는 설명은 도움이 되지 않는다.
    return known.length ? [`${name} 취약점`, ...known].join(', ') : '';
  }
  if (i.category === '침해사고·유출') {
    const name = i.title.match(VICTIM)?.[1], f = i.facts;
    if (!name || VAGUE.test(name) || !/^[A-Z]/.test(name)) return '';
    return [`${name} 해킹·유출 사고`, f?.status, f?.scale && `${f.scale.text}(${f.scale.basis})`].filter(Boolean).join(', ');
  }
  return '';
}
