for (const choices of document.querySelectorAll('[data-choices]')) {
  const buttons = Array.from(choices.querySelectorAll('button[aria-controls]'));
  const panels = buttons.map(button => document.getElementById(button.getAttribute('aria-controls')));
  function select(button) {
    buttons.forEach((candidate, index) => {
      const selected = candidate === button;
      candidate.setAttribute('aria-pressed', String(selected));
      panels[index].hidden = !selected;
    });
  }
  buttons.forEach(button => button.addEventListener('click', () => select(button)));
  document.querySelectorAll('[data-select]').forEach(link => {
    const button = buttons.find(candidate => candidate.getAttribute('aria-controls') === link.dataset.select);
    if (button) link.addEventListener('click', () => select(button));
  });
}

const menus = [...document.querySelectorAll('.mobilemenu, .navdrop')];
for (const menu of menus) {
  menu.addEventListener('toggle', () => {
    if (menu.open) menus.filter(m => m !== menu).forEach(m => m.open = false);
  });
}
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    for (const menu of menus.filter(m => m.open)) {
      menu.open = false;
      menu.querySelector('summary').focus();
    }
  }
});
document.addEventListener('click', e => {
  for (const menu of menus) if (!menu.contains(e.target) || e.target.closest('a')) menu.open = false;
  const anchor = e.target.closest('a[href^="#"]');
  if (anchor && anchor.hash) {
    const target = document.getElementById(anchor.hash.slice(1));
    if (target?.matches('.story-item')) target.open = true;
  }
});
document.addEventListener('focusin', e => {
  menus.filter(m => m.open && !m.contains(e.target)).forEach(m => m.open = false);
});
for (const group of document.querySelectorAll('[data-choices]')) {
  group.addEventListener('keydown', e => {
    if (!['ArrowLeft','ArrowRight','Home','End'].includes(e.key)) return;
    const buttons = [...group.querySelectorAll('button[aria-controls]')];
    const current = buttons.indexOf(e.target);
    if (current < 0) return;
    const i = e.key==='Home'?0:e.key==='End'?buttons.length-1:(current+(e.key==='ArrowLeft'?-1:1)+buttons.length)%buttons.length;
    e.preventDefault();
    buttons[i].focus();
    buttons[i].click();
  });
}
