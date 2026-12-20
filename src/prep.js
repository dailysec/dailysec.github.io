// AI 브리핑: 임원면접 준비 자료 화면. 내용은 prep-data.js에 있다.
import { AS_OF, CHECKS, CORE, DATES, NUMBERS, QUESTIONS, SOURCES, TERMS, TOPICS } from './prep-data.js';
import { ext, page } from './pages.js';
import { esc } from './render.js';

const asOf = `${Number(AS_OF.slice(0, 4))}년 ${Number(AS_OF.slice(5, 7))}월 ${Number(AS_OF.slice(8))}일`;
const source = (key) => {
  const s = SOURCES[key];
  if (!s) throw new Error(`출처가 없습니다: ${key}`);
  return `<small class="from">${ext(s[2], esc(s[0]))}, ${s[1].replace(/-0?/g, '.')}</small>`;
};
const topic = (id) => {
  const t = TOPICS.find((x) => x.id === id);
  if (!t) throw new Error(`주제가 없습니다: ${id}`);
  return t;
};
const all = QUESTIONS.flatMap(([, list]) => list);
const view = (file, title, body) => page({ title: `${title} | AI 브리핑`, current: file, service: 'ai', body });

const home = () => view('ai.html', '한눈에', `<div class="dateline"><h1>임원면접에서 쓸 AI 흐름</h1><p>${asOf} 기준으로 확인한 내용</p></div>
<section aria-labelledby="core"><h2 id="core">이것만은 말할 수 있게</h2>
<ol class="core">${CORE.map(([t, d, id]) => `<li><h3><a href="ai-topics.html#${topic(id).id}">${esc(t)}</a></h3><p>${esc(d)}</p></li>`).join('')}</ol></section>
<section aria-labelledby="nums"><h2 id="nums">외워 둘 숫자</h2>
<dl class="nums">${NUMBERS.map(([n, what, use, s]) => `<div><dt>${esc(n)}</dt><dd>${esc(what)}<span>쓸 곳: ${esc(use)}</span>${source(s)}</dd></div>`).join('')}</dl></section>
<div class="two"><section aria-labelledby="dates"><h2 id="dates">앞으로의 일정</h2>
<ul class="plain when">${DATES.map(([d, t, s]) => `<li><b>${esc(d)}</b>${esc(t)}${source(s)}</li>`).join('')}</ul></section>
<section aria-labelledby="checks"><h2 id="checks">면접 전에 할 일</h2>
${CHECKS.map((c, n) => `<label class="check"><input type="checkbox" data-check="${n}"><span>${esc(c)}</span></label>`).join('')}
<p class="note js" hidden>체크한 내용은 이 브라우저에만 저장됩니다.</p></section></div>`);

const topics = () => view('ai-topics.html', '주제별 정리', `<h1>주제별 정리</h1>
<p>사실, 엇갈리는 시각, 면접에서 말할 문장 순서로 정리했습니다. ${asOf} 기준입니다.</p>
<nav class="toc" aria-label="주제">${TOPICS.map((t) => `<a href="#${t.id}">${esc(t.name)}</a>`).join('')}</nav>
${TOPICS.map((t) => `<section class="topic" id="${t.id}"><h2>${esc(t.name)}</h2><p class="lead">${esc(t.line)}</p>
<div class="topicbody"><div><h3>알아둘 사실</h3><ul>${t.facts.map(([f, s]) => `<li>${esc(f)}${source(s)}</li>`).join('')}</ul></div>
<div><h3>이렇게 말할 수 있습니다</h3><blockquote>${esc(t.say)}</blockquote>
<h3>엇갈리는 시각</h3><ul>${t.both.map((b) => `<li>${esc(b)}</li>`).join('')}</ul>
<h3>나올 수 있는 질문</h3><ul>${all.filter((q) => q.t === t.id).map((q) => `<li><a href="ai-questions.html#q-${q.id}">${esc(q.q)}</a></li>`).join('') || '<li><a href="ai-questions.html#q-korea">한국이 AI에서 경쟁력을 가지려면 무엇이 필요합니까?</a></li>'}</ul></div></div></section>`).join('\n')}`);

const questions = () => view('ai-questions.html', '예상 질문', `<h1>예상 질문 ${all.length}개</h1>
<p>질문을 보고 먼저 소리 내어 답한 뒤 펼쳐서 비교해 보세요. 특정 회사의 실제 기출이 아니라 최근 흐름을 바탕으로 만든 질문입니다.</p>
<div class="tools js" hidden><button type="button" id="pick">아무 질문이나 뽑기</button><button type="button" id="openall" aria-pressed="false">모두 펼치기</button><button type="button" id="copynotes">질문과 메모 복사</button><button type="button" id="printall">인쇄</button><span id="status" role="status"></span></div>
<p class="note js" hidden>메모는 이 브라우저에만 저장되고 사이트로 전송되지 않습니다. 방문 기록을 지우면 함께 지워질 수 있으니 중요한 내용은 복사해 두세요.</p>
${QUESTIONS.map(([g, list]) => `<section><h2>${esc(g)}</h2>${list.map((q) => `<details class="q" id="q-${q.id}"><summary>${esc(q.q)}${q.mine ? ' <span class="b">내 경험 필요</span>' : ''}</summary>
<div><p class="why">${esc(q.why)}</p><h3>답변 포인트</h3><ul>${q.points.map((p) => `<li>${esc(p)}</li>`).join('')}</ul>
<p><b>꼬리 질문</b> ${esc(q.next)}</p><p><b>근거 자료</b> <a href="ai-topics.html#${topic(q.t).id}">${esc(topic(q.t).name)}</a></p>
<label class="memo js" hidden>내 답변 메모<textarea rows="4" data-note="${q.id}" maxlength="4000"></textarea><small role="status"></small></label></div></details>`).join('\n')}</section>`).join('\n')}`);

const terms = () => view('ai-terms.html', '용어', `<h1>AI 용어</h1><p>면접에서 풀어 말할 수 있는 정도로 짧게 설명합니다.</p>
<div class="terms"><dl>${TERMS.map(([t, d, more]) => `<div><dt>${esc(t)}</dt><dd>${esc(d)} ${esc(more)}</dd></div>`).join('')}</dl></div>`);

export const prepFiles = () => [['ai.html', home()], ['ai-topics.html', topics()], ['ai-questions.html', questions()], ['ai-terms.html', terms()]];
