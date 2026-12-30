const serviceMenus = document.querySelectorAll('nav details');
function closeMenus(event) {
  for (const menu of serviceMenus) {
    if (menu.open && (!menu.contains(event.target) || (event.type === 'click' && event.target.closest('a')))) menu.open = false;
  }
}
document.addEventListener('click', closeMenus);
document.addEventListener('focusin', closeMenus);
document.addEventListener('keydown', event => {
  if (event.key !== 'Escape') return;
  for (const menu of serviceMenus) {
    if (!menu.open) continue;
    menu.open = false;
    menu.querySelector('summary').focus();
  }
});
