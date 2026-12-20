// 사고별 경과 화면. 같은 사고를 다룬 보도를 날짜순으로 늘어놓아 피해 규모와 상태가 어떻게 달라졌는지 보여준다.
import { facts } from './facts.js';
import { gist } from './gist.js';
import { esc } from './render.js';
import { ext, page, shortDate } from './pages.js';

const lang = (s) => (/[가-힣]/.test(s) ? '' : ' lang="en"');

// 오래된 것부터. 같은 날 같은 제목은 한 번만.
export function timeline(e) {
  const seen = new Set();
  return [e, ...e.more].flatMap((x) => x.seen ?? [{ i: x.i, date: x.date }])
    .filter(({ i, date }) => { const key = `${date} ${i.title}`; return !seen.has(key) && seen.add(key); })
    .sort((a, b) => a.date.localeCompare(b.date) || a.i.articles[0].time - b.i.articles[0].time)
    .map(({ i, date }) => ({ i, date, f: i.facts ?? facts(i) }));
}

// 보도가 둘 이상인 사고만 화면을 만든다. 주소는 가장 먼저 나온 이슈로 정해 후속 보도가 나와도 바뀌지 않게 한다.
export const caseFile = (e) => { const t = timeline(e); return t.length > 1 ? `case-${t[0].i.id}.html` : ''; };

function casePage(e) {
  const t = timeline(e), sizes = t.filter((x) => x.f.scale), press = new Set(t.flatMap((x) => x.i.articles.map((a) => a.source)));
  // '8만 6,734건'과 '8만 6천 건'처럼 줄여 쓴 것은 같은 숫자로 본다.
  const distinct = sizes.map((x) => x.f.scale).reduce((out, s) => (out.some((o) => Math.abs(o.n - s.n) <= Math.max(o.n, s.n) * 0.1) ? out : [...out, s]), []).map((s) => s.text);
  const fact = [['상태', e.f.status], ['규모', e.f.scale ? `${e.f.scale.text} (${e.f.scale.basis})` : '기사에 나온 숫자 없음'], ['유출 항목', e.leaked.join(', ') || '기사에서 확인되지 않음'],
    ...(e.home && e.industry ? [['업종', e.industry]] : []), ['보도', `${shortDate(t[0].date)}부터 ${shortDate(t.at(-1).date)}까지, ${press.size}개 매체`]];
  const item = ({ i, date, f }) => {
    const g = gist(i), notes = [f.status, f.scale && `${f.scale.text}(${f.scale.basis})`, ...f.flags, f.leaked.length && `${f.leaked.join('·')} 포함`].filter(Boolean);
    const links = [...new Map(i.articles.map((a) => [a.source, a])).values()].map((a) => ext(a.link, esc(a.source))).join(', ');
    return `<li><time datetime="${date}">${shortDate(date)}</time><div><a href="${date}.html#i-${esc(i.id)}"${lang(i.title)}>${esc(i.title)}</a>${g ? `<small>${esc(g)}</small>` : ''}<small>${notes.map(esc).join(' · ')}${notes.length ? ' · ' : ''}원문 ${links}</small></div></li>`;
  };
  return page({ title: `${e.title} | 보안 브리핑`, body: `<p class="crumb"><a href="incidents.html">유출 사고</a></p><h1${lang(e.title)}>${esc(e.title)}</h1>
<dl class="facts">${fact.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>
${distinct.length > 1 ? `<p class="notice">보도에 따라 규모가 다릅니다: ${distinct.map(esc).join(', ')}. 세는 기준이 다르거나 조사가 진행되며 바뀐 것일 수 있으니 회사 공지를 확인하세요.</p>` : ''}
<h2>보도 경과</h2><ol class="events timeline">${t.map(item).join('')}</ol>
<p><a href="respond.html?leak=${encodeURIComponent(e.leaked.join(','))}#me">내 정보가 포함됐다면 할 일</a></p>
<p class="note">기사 제목과 소개문을 규칙으로 읽고 같은 사고로 보이는 보도를 자동으로 묶었습니다. 다른 사고가 섞이거나 빠질 수 있습니다.</p>` });
}

export const caseFiles = (list) => list.filter(caseFile).map((e) => [caseFile(e), casePage(e)]);
