// 날짜 이동 달력: 한 달씩 넘겨 보고, 바깥을 누르거나 Esc를 누르면 닫는다.
'use strict';
{
  const cal = document.querySelector('.cal');
  if (cal) {
    const months = [...cal.querySelectorAll('table')], bar = cal.querySelector('.calnav'), [prev, next] = bar.querySelectorAll('button');
    const start = Math.max(0, months.findIndex((t) => t.hasAttribute('data-on')));
    let at = start;
    const show = (n) => {
      at = n;
      months.forEach((t, k) => { t.hidden = k !== n; });
      bar.querySelector('b').textContent = months[n].caption.textContent;
      prev.disabled = n === 0;
      next.disabled = n === months.length - 1;
    };
    cal.classList.add('one');
    bar.hidden = false;
    show(at);
    for (const b of [prev, next]) b.addEventListener('click', () => show(at + Number(b.dataset.step)));
    cal.addEventListener('toggle', () => { if (cal.open) show(start); });
    document.addEventListener('click', (e) => { if (cal.open && !cal.contains(e.target)) cal.open = false; });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && cal.open) { cal.open = false; cal.querySelector('summary').focus(); } });
  }
}
