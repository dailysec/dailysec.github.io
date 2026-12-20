// 공격 조직별 활동. 기사 제목과 소개문에 이름이 나온 것만 모은다. 조직에 대한 설명은 지어내지 않고 보도만 늘어놓는다.
import { OTHER } from './analyze.js';
import { facts } from './facts.js';
import { gist } from './gist.js';
import { esc } from './render.js';
import { page, shortDate } from './pages.js';

const CLASS = { 긴급: 'hi', 주의: 'mid', 참고: 'lo' };
const lang = (s) => (/[가-힣]/.test(s) ? '' : ' lang="en"');
const RANSOM = '랜섬웨어·협박 조직', STATE = '국가 배후로 지목된 조직', SPY = '스파이웨어 업체', NAME = '이름이 붙은 공격·취약점';
// [화면에 쓸 이름, 종류, 기사 표기]. 일반 낱말과 겹치는 이름(Play, Medusa, Nova 등)은 뒤에 ransomware가 붙을 때만 찾는다.
export const ACTORS = [
  ['아키라(Akira)', RANSOM, 'akira|아키라'], ['킬린(Qilin)', RANSOM, 'qilin|킬린|치린'], ['락빗(LockBit)', RANSOM, 'lockbit|락빗'], ['클롭(Clop)', RANSOM, 'cl0p|clop|클롭'],
  ['더 젠틀맨(The Gentlemen)', RANSOM, 'the gentlemen|더 ?젠틀맨'], ['메타인크립터(MetaEncryptor)', RANSOM, 'metaencryptor|메타인크립터'], ['건라(Gunra)', RANSOM, 'gunra|[‘\'"“]건라|건라[’\'"”]'],
  ['라이시다(Rhysida)', RANSOM, 'rhysida|라이시다|리시다'], ['나이트스파이어(NightSpire)', RANSOM, 'nightspire|나이트스파이어'], ['랜섬허브(RansomHub)', RANSOM, 'ransomhub|랜섬허브'],
  ['드래곤포스(DragonForce)', RANSOM, 'dragonforce|드래곤포스'], ['세이프페이(SafePay)', RANSOM, 'safepay ransom|세이프페이'], ['인크(INC)', RANSOM, 'inc ransom\\w*'], ['플레이(Play)', RANSOM, 'play ransomware'],
  ['메두사(Medusa)', RANSOM, 'medusa ransomware|메두사 랜섬'], ['블랙캣(BlackCat)', RANSOM, 'blackcat|alphv|블랙캣'], ['에베레스트(Everest)', RANSOM, 'everest (?:ransomware|group|gang)|에베레스트 랜섬'],
  ['샤이니헌터스(ShinyHunters)', RANSOM, 'shinyhunters|샤이니 ?헌터스?'], ['스캐터드 스파이더(Scattered Spider)', RANSOM, 'scattered spider|스캐터드 ?스파이더'],
  ['라자루스(Lazarus)', STATE, 'lazarus|라자루스'], ['김수키(Kimsuky)', STATE, 'kimsuky|김수키'], ['안다리엘(Andariel)', STATE, 'andariel|안다리엘'], ['코니(Konni)', STATE, 'konni'],
  ['APT37', STATE, 'apt ?37|scarcruft|스카크러프트'], ['APT28', STATE, 'apt ?28|fancy bear|팬시 ?베어'], ['APT29', STATE, 'apt ?29|cozy bear|midnight blizzard'], ['샌드웜(Sandworm)', STATE, 'sandworm|샌드웜'],
  ['솔트 타이푼(Salt Typhoon)', STATE, 'salt typhoon|솔트 ?타이푼'], ['볼트 타이푼(Volt Typhoon)', STATE, 'volt typhoon|볼트 ?타이푼'], ['머디워터(MuddyWater)', STATE, 'muddywater|머디워터'],
  ['NSO 그룹(페가수스)', SPY, 'nso group|pegasus spyware|페가수스'], ['칸디루(Candiru)', SPY, 'candiru|칸디루'],
  ['네메시스(NemesIIS)', NAME, 'nemesiis|네메시스'],
].map(([name, kind, words]) => ({ name, kind, re: new RegExp(`(?<![a-z0-9])(?:${words})(?![a-z])`, 'i') }));

export function activity(days) {
  return ACTORS.map((a) => {
    const list = days.flatMap((b) => b.issues.filter((i) => i.category !== OTHER && a.re.test([i.title, i.summary, ...i.articles.map((x) => x.title)].join(' '))).map((i) => ({ i, date: b.date })));
    return { ...a, list };
  }).filter((a) => a.list.length).sort((a, b) => b.list[0].date.localeCompare(a.list[0].date) || b.list.length - a.list.length);
}

export function actorsPage(days) {
  const all = activity(days), kinds = [RANSOM, STATE, SPY, NAME].filter((k) => all.some((a) => a.kind === k));
  const issue = ({ i, date }) => {
    const f = i.facts ?? facts(i), note = [shortDate(date), f.status, gist(i)].filter(Boolean).map(esc).join(' · ');
    return `<li><span class="tag ${CLASS[i.level]}">${i.level}</span> <a href="${date}.html#i-${esc(i.id)}"${lang(i.title)}>${esc(i.title)}</a> <small>${note}${i.course ? ` · <a href="${i.course.file}">보도 경과</a>` : ''}</small></li>`;
  };
  const block = (a) => `<section class="actor"><h3>${esc(a.name)} <small>${a.list.length}건 · 최근 ${shortDate(a.list[0].date)}</small></h3><ul class="plist">${a.list.slice(0, 5).map(issue).join('')}</ul>${a.list.length > 5 ? `<details><summary>이전 보도 ${a.list.length - 5}건</summary><ul class="plist">${a.list.slice(5).map(issue).join('')}</ul></details>` : ''}</section>`;
  return page({ title: '공격 조직 | 보안 브리핑', body: `<h1>공격 조직별 보도</h1>
<p>보관 중인 브리핑에 이름이 나온 공격 조직과 그 활동입니다. 조직이 스스로 밝힌 피해 기업과 유출 규모는 확인되지 않은 주장일 수 있으니 "해커 주장" 표시를 함께 보세요.</p>
${kinds.map((k) => `<h2>${k}</h2>${all.filter((a) => a.kind === k).map(block).join('\n')}`).join('\n') || '<p>보관 중인 브리핑에는 없습니다.</p>'}
<p class="note">미리 정한 이름 ${ACTORS.length}개를 기사 제목과 소개문에서 찾은 결과입니다. 목록에 없는 조직은 <a href="archive.html">검색</a>에서 찾으세요. 이름이 함께 언급됐을 뿐 그 조직이 한 일이 아닌 기사도 들어갈 수 있습니다.</p>` });
}
