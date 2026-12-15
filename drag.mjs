// A destination is a gap in the original array, before the source is removed.
export function planMove(source, destination) {
  const { block, blocks, position } = source;
  const { parent, blocks: list } = destination;
  let at = destination.position;
  if (blocks === list && position < at) at--;
  if (blocks === list && position === at) return { error: 'Уже здесь' };
  const shift = block.type === 'section' ? (parent?.level || 0) + 1 - block.level : 0;
  const sections = [];
  function collect(item) {
    if (item.type !== 'section') return;
    sections.push(item);
    item.blocks.forEach(collect);
  }
  collect(block);
  if (sections.includes(parent)) return { error: 'Нельзя переместить раздел внутрь себя' };
  if (sections.some(item => item.level + shift > 4)) return { error: 'Допускается до четырёх уровней' };
  return {
    apply() {
      blocks.splice(position, 1);
      for (const section of sections) section.level += shift;
      list.splice(at, 0, block);
    }
  };
}

export function enableDrag({editor, outline, locate, root, moved}) {
  let drag;
  const container = node => node.closest('.notebook-section-header') ? node.parentElement : node;

  function destinationAt(hit, y) {
    if (!hit) return;
    const start = hit.closest('[data-document-start]');
    if (start) return {parent:null, blocks:root(), position:0, element:start, side:'inside', label:'В начало документа'};
    const link = hit.closest('.outline-link');
    const end = hit.closest('.compact-insert');
    if (link || end) {
      const id = link?.dataset.id ?? end.dataset.parent;
      const parent = id === 'root' ? null : locate(id).block;
      const blocks = parent ? parent.blocks : root();
      return {parent, blocks, position: blocks.length, element: link || end, side: 'inside',
        label: parent ? 'В конец раздела' : 'В конец документа'};
    }
    if (!editor.contains(hit)) return;
    let node = hit.closest('[data-block]');
    // Margins between siblings also accept drops.
    if (!node && hit.matches('.editor, .section-content')) {
      const next = [...hit.children].find(el => el.getBoundingClientRect().bottom >= y) || hit.lastElementChild;
      if (next.matches('.compact-insert')) return destinationAt(next, y);
      node = next.matches('[data-block]') ? next : next.firstElementChild;
    }
    if (!node) return;
    const target = locate(node.dataset.block);
    const rect = node.getBoundingClientRect();
    const relative = (y - rect.top) / rect.height;
    const section = target.block.type === 'section';
    if (section && relative >= .22 && relative <= .78) {
      return {parent: target.block, blocks:target.block.blocks, position:0, element:node,
        side:'inside', label:'В начало раздела'};
    }
    const after = relative > .5;
    return {parent:target.parent, blocks:target.blocks, position:target.position + Number(after),
      element:after ? container(node) : node, side:after ? 'after' : 'before',
      label:after ? 'После' + (section ? ' раздела' : ' блока') : 'Перед' + (section ? ' разделом' : ' блоком')};
  }

  function paint() {
    const {x,y,ghost,source} = drag;
    const dest = destinationAt(document.elementFromPoint(x,y),y);
    const plan = dest && planMove(source,dest);
    drag.marker?.removeAttribute('data-drop');
    drag.marker = dest?.element;
    if (plan?.apply) dest.element.dataset.drop = dest.side;
    ghost.classList.toggle('blocked', !plan?.apply);
    ghost.textContent = plan?.error || dest?.label || 'Выберите место';
    ghost.style.left = Math.max(4,Math.min(x+14,innerWidth-ghost.offsetWidth-6))+'px';
    ghost.style.top = (y+52 > innerHeight ? y-46 : y+14)+'px';
    return plan;
  }

  function scroll() {
    const {x,y} = drag;
    const overOutline = outline.contains(document.elementFromPoint(x,y));
    const area = overOutline ? outline : document.scrollingElement;
    const {top,bottom} = overOutline ? outline.getBoundingClientRect() : {top:36,bottom:innerHeight};
    const speed = Math.max(-20,Math.min(20,Math.min(0,y-top-54)/3 + Math.max(0,y-bottom+54)/3));
    const before = area.scrollTop;
    if (speed) area.scrollBy({top:speed,behavior:'instant'});
    if (before !== area.scrollTop) paint();
    drag.frame = requestAnimationFrame(scroll);
  }

  function stop(event) {
    if (!drag || (event.pointerId != null && event.pointerId !== drag.pointer)) return;
    const current = drag;
    let plan;
    if (event.type === 'pointerup' && current.ghost) {
      current.x = event.clientX;
      current.y = event.clientY;
      plan = paint();
    }
    drag = null;
    cancelAnimationFrame(current.frame);
    current.ghost?.remove();
    current.marker?.removeAttribute('data-drop');
    current.element.classList.remove('drag-source');
    document.body.classList.remove('dragging');
    if (editor.hasPointerCapture(current.pointer)) editor.releasePointerCapture(current.pointer);
    if (plan?.apply) {
      plan.apply();
      moved(current.source.block.id);
    }
  }

  editor.addEventListener('pointerdown', event => {
    if (drag || !event.isPrimary || event.button !== 0 || event.pointerType === 'touch') return;
    const header = event.target.closest('.block-header, .notebook-section-header');
    if (!header || event.target.closest('button,input,textarea,select,a,label')) return;
    const node = header.closest('[data-block]');
    event.preventDefault();
    node.focus({preventScroll:true});
    drag = {source:locate(node.dataset.block),element:container(node),pointer:event.pointerId,
      x:event.clientX,y:event.clientY};
    editor.setPointerCapture(event.pointerId);
  });
  editor.addEventListener('pointermove', event => {
    if (!drag || event.pointerId !== drag.pointer) return;
    if (!drag.ghost) {
      if (Math.hypot(event.clientX-drag.x,event.clientY-drag.y)<5) return;
      drag.ghost = document.createElement('div');
      drag.ghost.className = 'drag-hint';
      document.body.append(drag.ghost);
      document.body.classList.add('dragging');
      drag.element.classList.add('drag-source');
      drag.frame = requestAnimationFrame(scroll);
    }
    drag.x = event.clientX;
    drag.y = event.clientY;
    paint();
  });
  for (const type of ['pointerup','pointercancel','lostpointercapture']) editor.addEventListener(type,stop);
  window.addEventListener('blur',stop);
  window.addEventListener('keydown', event => {
    if (!drag) return;
    if (event.key === 'Escape') stop(event);
    if (event.key !== 'Tab' && event.key !== 'Escape') event.preventDefault();
    if (event.key === 'Tab') stop(event);
  },true);
}
