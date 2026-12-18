// Can run as a deferred script in the shared site layout or as a local content script.
(() => {
  const editor = 'https://germavalid.github.io/Hakaton-ASM/';
  function insertCard() {
    // Limit insertion to the menu column containing both student projects and contacts.
    const contacts = document.querySelectorAll('a[href="/contacts/"],a[href="/contacts"]');
    for (const link of contacts) {
      const card = link.parentElement;
      const column = card?.parentElement;
      if (!column || !card.classList.contains('group') ||
          !column.querySelector('a[href="/projects/"],a[href="/projects"]') ||
          column.querySelector('[data-list-editor]')) continue;
      const item = document.createElement('a');
      item.href = editor;
      item.target = '_blank';
      item.rel = 'noopener noreferrer';
      item.dataset.listEditor = '';
      item.className = card.className;
      item.setAttribute('aria-label','Редактор отчётов (открывается в новой вкладке)');
      item.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:12px;color:inherit;text-decoration:none;min-width:0';
      item.innerHTML = '<span style="display:grid;gap:7px"><strong style="font-size:18px;line-height:1.2;font-weight:600">Редактор отчётов</strong>' +
        '<span style="font-size:15px;opacity:.7;line-height:1.4">Лист · Шаблоны МГТУ, PDF и DOCX</span></span>' +
        '<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="flex:none"><path d="M5 19 19 5M6 5h13v13"/></svg>';
      column.insertBefore(item,card);
    }
  }
  insertCard();
  // The navigation may be mounted only while the menu is open.
  const observer = new MutationObserver(records => {
    if (records.some(record => Array.from(record.addedNodes).some(node =>
      node.nodeType === 1 && (node.matches('a[href^="/contacts"],a[href^="/projects"]') ||
        node.querySelector('a[href^="/contacts"],a[href^="/projects"]'))))) insertCard();
  });
  observer.observe(document.body,{childList:true,subtree:true});
})();
