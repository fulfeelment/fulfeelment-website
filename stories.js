// Keep the same content and selection when moving between tabs and disclosures.
(() => {
  const root = document.querySelector('.programs');
  const rows = [...root.querySelectorAll('details')];
  const wide = matchMedia('(min-width: 901px)');
  const list = document.createElement('div');
  list.setAttribute('role', 'tablist');
  list.setAttribute('aria-labelledby', 'stories-title');
  const panels = rows.map(row => row.querySelector('div'));
  const tabs = rows.map((row, i) => {
    const tab = document.createElement('button');
    tab.type = 'button';
    tab.id = 'story-tab-' + i;
    tab.textContent = row.querySelector('summary').textContent;
    tab.setAttribute('role', 'tab');
    panels[i].id = 'story-panel-' + i;
    tab.setAttribute('aria-controls', panels[i].id);
    tab.addEventListener('click', () => select(i));
    tab.addEventListener('keydown', event => {
      const n = tabs.length;
      const next = {ArrowRight: (i+1)%n, ArrowLeft: (i+n-1)%n, Home: 0, End: n-1}[event.key];
      if (typeof next !== 'number') return;
      event.preventDefault();
      select(next);
      tabs[next].focus();
    });
    list.append(tab);
    return tab;
  });
  let current = 0;
  function select(index) {
    current = index;
    tabs.forEach((tab, i) => {
      tab.setAttribute('aria-selected', String(i === index));
      tab.tabIndex = i === index ? 0 : -1;
      panels[i].hidden = i !== index;
    });
  }
  function layout() {
    const focused = root.contains(document.activeElement);
    if (wide.matches) {
      const open = rows.findIndex(row => row.open);
      if (open >= 0) current = open;
      root.append(list);
      panels.forEach((panel, i) => {
        rows[i].hidden = true;
        panel.setAttribute('role', 'tabpanel');
        panel.setAttribute('aria-labelledby', tabs[i].id);
        panel.tabIndex = 0;
        root.append(panel);
      });
      select(current);
      if (focused) tabs[current].focus();
    } else {
      list.remove();
      panels.forEach((panel, i) => {
        for (const field of ['role','aria-labelledby','tabindex','hidden']) panel.removeAttribute(field);
        rows[i].append(panel);
        rows[i].hidden = false;
        rows[i].open = i === current;
      });
      if (focused) rows[current].querySelector('summary').focus();
    }
  }
  wide.addEventListener('change', layout);
  layout();
})();
