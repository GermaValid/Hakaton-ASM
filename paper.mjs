import { documentIndex, titleProfile } from './model.mjs';
import { renderFormula } from './formula.mjs';
import { bmstuCrest } from './crest.mjs';

export const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[char]);

export function paragraphs(text) {
  return String(text || '').split(/\r?\n/).map(line => line.trim()).filter(Boolean);
}

function element(tag, classes, text) {
  const node = document.createElement(tag);
  if (classes) node.className = classes;
  if (text !== undefined) node.textContent = text;
  return node;
}

function newPage(stage) {
  const page = element('section', 'paper-page');
  const content = element('div', 'paper-content');
  page.append(content);
  stage.append(page);
  return { page, content };
}

function titleDate(meta) {
  const city = meta.city.trim() || 'Москва';
  const year = meta.year.trim() || String(new Date().getFullYear());
  return element('p', 'print-city', `${city} ${year} г.`);
}

function addTitle(page, doc) {
  const { meta } = doc;
  const profile = titleProfile(doc);
  const titlePage = element('div', 'print-titlepage');
  const institution = element('div', 'print-institution');
  const banner = element('div', 'print-institution-header');
  const crest = element('img', 'print-emblem');
  crest.alt = 'Герб МГТУ имени Н. Э. Баумана';
  crest.width = 255;
  crest.height = 300;
  crest.src = bmstuCrest;
  const name = element('div');
  name.append(
    element('p', '', 'Министерство науки и высшего образования Российской Федерации'),
    element('p', '', 'Федеральное государственное автономное образовательное учреждение высшего образования'),
    element('p', '', '«Московский государственный технический университет имени Н. Э. Баумана (национальный исследовательский университет)»'),
    element('p', '', '(МГТУ им. Н. Э. Баумана)')
  );
  banner.append(crest, name);
  institution.append(banner);
  const institutionFields = element('div', 'print-institution-fields');
  for (const [label, value] of [['ФАКУЛЬТЕТ', meta.faculty], ['КАФЕДРА', meta.department]]) {
    const row = element('p');
    row.append(element('span', '', label), element('span', 'print-institution-value', value));
    institutionFields.append(row);
  }
  institution.append(institutionFields);

  const title = element('div', 'print-title');
  title.append(element('h1', '', profile.heading.toUpperCase()));
  if (profile.kind === 'manual') {
    title.append(element('p', '', '«' + (meta.title.trim() || 'Без названия') + '»'));
    if (meta.course) title.append(element('p', '', 'по дисциплине «' + meta.course + '»'));
    if (meta.group) title.append(element('p', '', 'Для ' + meta.group));
    const authors = element('div', 'print-authors');
    if (profile.authors.length) {
      authors.append(element('p', '', profile.authorLabel));
      for (const author of profile.authors) authors.append(element('p', '', author));
    }
    titlePage.append(institution, title, authors, titleDate(meta));
    page.content.append(titlePage);
    return crest.decode();
  }
  title.append(element('p', '', profile.subtitle));
  if (profile.kind === 'report' && meta.course) title.append(element('p', '', 'по курсу «' + meta.course + '»'));
  title.append(element('p', '', (profile.kind === 'report' ? 'на тему ' : 'На тему ') + '«' + (meta.title.trim() || 'Без названия') + '»'));
  if (profile.kind === 'report' && meta.variant) title.append(element('p', '', 'Вариант № ' + meta.variant));

  const signatures = element('div', 'print-signatures');
  const roles = [
    { label: 'Студент', name: meta.author, group: meta.group },
    { label: profile.advisor, name: meta.supervisor },
  ];
  if (profile.kind !== 'report' && meta.consultant) roles.push({ label: 'Консультант', name: meta.consultant });
  if (profile.kind === 'thesis' && meta.reviewer) roles.push({ label: 'Нормоконтролёр', name: meta.reviewer });

  function signatureField(value, caption) {
    const field = element('span', 'print-signature-field');
    field.append(element('span', 'print-signature-value', value), element('small', '', caption));
    return field;
  }

  for (const { label, name, group } of roles) {
    const row = element('div', 'print-signature');
    row.append(element('span', '', label), group === undefined ? element('span') : signatureField(group, 'Группа'),
      signatureField('', 'Подпись, дата'), signatureField(name, 'И. О. Фамилия'));
    signatures.append(row);
  }

  titlePage.append(institution, title, signatures, titleDate(meta));
  page.content.append(titlePage);
  return crest.decode();
}

function fits(content) {
  return content.scrollHeight <= content.clientHeight + 1;
}

function linesAsTable(caption, header) {
  const figure = element('figure', 'print-table');
  const table = element('table');
  const head = table.createTHead();
  const headRow = head.insertRow();
  for (const cell of header) headRow.append(element('th', '', cell));
  const body = table.createTBody();
  figure.append(element('figcaption', '', caption), table);
  return { figure, body };
}

function findSplit(text, node, content, boundary = ' ') {
  let left = 0;
  let right = text.length;
  while (left < right) {
    const middle = Math.ceil((left + right) / 2);
    node.textContent = text.slice(0, middle);
    if (fits(content)) left = middle;
    else right = middle - 1;
  }
  const lastBoundary = text.lastIndexOf(boundary, left);
  return lastBoundary > left * 0.7 ? lastBoundary : left;
}

function createFigure(block, number, images) {
  const figure = element('figure', 'print-figure');
  const image = images.get(block.src);
  if (image?.naturalWidth) {
    const copy = new Image(image.naturalWidth, image.naturalHeight);
    copy.src = block.src;
    copy.alt = block.caption || 'Рисунок ' + number;
    if (!block.a3) {
      const scaling = Math.min(1, 170 * 96 / 25.4 / image.naturalWidth, 108 * 96 / 25.4 / image.naturalHeight);
      copy.style.width = `${image.naturalWidth * scaling}px`;
      copy.style.height = `${image.naturalHeight * scaling}px`;
    }
    figure.append(copy);
  } else {
    figure.append(element('p', 'print-missing', 'Изображение не загружено'));
  }
  figure.append(element('figcaption', '', 'Рисунок ' + number + (block.caption ? ' — ' + block.caption : '')));
  return figure;
}

function createEquation(block, number) {
  const group = element('div', 'print-equation-group');
  const equation = element('div', 'print-equation');
  const math = element('div', 'print-equation-math');
  try {
    math.innerHTML = renderFormula(block.expression, block.mode);
  } catch {
    math.textContent = block.expression;
  }
  equation.append(math, element('span', 'print-equation-number', '(' + number + ')'));
  group.append(equation);
  if (block.explain) {
    const variables = element('div', 'print-variables');
    for (const variable of block.variables) {
      if (!variable.symbol.trim()) continue;
      const row = element('p');
      if (!variables.children.length) row.append(document.createTextNode('где '));
      const symbol = element('span');
      try {
        symbol.innerHTML = renderFormula(variable.symbol, block.mode, 'inline');
      } catch {
        symbol.textContent = variable.symbol;
      }
      row.append(symbol, document.createTextNode(' — ' + variable.description));
      variables.append(row);
    }
    if (variables.children.length) group.append(variables);
  }
  return group;
}

async function collectImages(blocks, images) {
  const load = [];
  for (const block of blocks) {
    if (block.type === 'section') load.push(collectImages(block.blocks, images));
    if (block.type !== 'figure' || !block.src || images.has(block.src)) continue;
    const image = new Image();
    images.set(block.src, image);
    image.src = block.src;
    load.push(image.decode().catch(() => undefined));
  }
  await Promise.all(load);
}

export async function makePaper(doc) {
  const stage = document.createElement('div');
  stage.className = 'pagination-stage';
  document.body.append(stage);
  const { sections, labels } = documentIndex(doc);
  const images = new Map();
  try {
    await Promise.all([collectImages(doc.blocks, images), document.fonts.ready]);
    const pages = [];
    const chapterPages = new Map();
    const title = newPage(stage);
    await addTitle(title, doc);
    if (!fits(title.content)) throw new Error('Сократите текст титульного листа, чтобы он помещался на страницу.');
    let current;

    function startPage() {
      current = newPage(stage);
      pages.push(current);
    }

    function append(node) {
      current.content.append(node);
      if (!fits(current.content) && current.content.children.length > 1) {
        node.remove();
        startPage();
        current.content.append(node);
      }
      if (!fits(current.content)) throw new Error('Разделите слишком большой блок на несколько частей.');
    }

    function appendParagraph(text) {
      let remaining = text;
      let first = true;
      while (remaining) {
        const node = element('p', first ? 'print-paragraph' : 'print-paragraph print-paragraph-continuation', remaining);
        current.content.append(node);
        if (fits(current.content)) break;
        const split = findSplit(remaining, node, current.content);
        if (split < Math.min(60, remaining.length) && current.content.children.length > 1) {
          node.remove();
        } else {
          const end = split || remaining.length;
          node.textContent = remaining.slice(0, end).trimEnd();
          remaining = remaining.slice(end).trimStart();
          first = false;
        }
        if (remaining) startPage();
      }
    }

    function appendCode(text) {
      let remaining = text.replace(/\r\n?/g, '\n');
      while (remaining.length) {
        const code = element('pre', 'print-code', remaining);
        current.content.append(code);
        if (fits(current.content)) break;
        const split = findSplit(remaining, code, current.content, '\n');
        if (split) {
          code.textContent = remaining.slice(0, split);
          remaining = remaining.slice(split).replace(/^\n/, '');
        } else {
          if (current.content.children.length === 1) throw new Error('Строка кода не помещается на странице.');
          code.remove();
        }
        if (remaining.length) startPage();
      }
    }

    function appendTable(block, label) {
      const [header, ...rows] = block.rows;
      const title = 'Таблица ' + label + (block.caption ? ' — ' + block.caption : '');
      let part = linesAsTable(title, header);
      append(part.figure);

      for (const cells of rows) {
        let remaining = cells;
        while (remaining) {
          const row = part.body.insertRow();
          for (const cell of remaining) row.append(element('td', '', cell));
          if (fits(current.content)) break;

          const hasBody = part.body.children.length > 1;
          if (!hasBody && current.content.children.length === 1) {
            // A single tall row needs its own continuation, even on an empty page.
            for (const cell of row.children) cell.textContent = '';
            const tail = remaining.map((text, column) => {
              const cell = row.children[column];
              const end = findSplit(text, cell, current.content);
              cell.textContent = text.slice(0, end);
              return text.slice(end);
            });
            if (tail.every((text, index) => text === remaining[index])) {
              throw new Error('Сократите заголовок таблицы ' + label + ', чтобы поместилась строка данных.');
            }
            if (tail.every(text => !text)) break;
            remaining = tail;
          } else {
            row.remove();
            if (!hasBody) part.figure.remove();
          }

          const continued = hasBody || remaining !== cells;
          startPage();
          part = linesAsTable(continued ? 'Продолжение таблицы ' + label : title, header);
          append(part.figure);
        }
      }
    }

    function walk(blocks) {
      for (const block of blocks) {
        if (block.type === 'section') {
          const number = labels.get(block.id);
          const children = current.content.children;
          const previous = children[children.length - 1];
          const consecutive = previous?.matches('.print-section[data-level="1"]');
          if (children.length && (block.level === 1 || block.level === 2 && !consecutive)) startPage();
          const heading = element('h' + (block.level + 1), 'print-section', [number, block.title.trim() || 'Раздел'].filter(Boolean).join(' '));
          heading.dataset.level = block.level;
          heading.dataset.section = block.id;
          append(heading);
          if (current.content.children.length > 1 && !fitsWithNextLine(heading)) {
            startPage();
            current.content.append(heading);
          }
          chapterPages.set(block.id, pages.length);
          walk(block.blocks);
        }
        if (block.type === 'text') for (const paragraph of paragraphs(block.text)) appendParagraph(paragraph);
        if (block.type === 'code' && block.text.trim()) appendCode(block.text);
        if (block.type === 'figure' && block.src) {
          const figure = createFigure(block, labels.get(block.id), images);
          if (block.a3) {
            // Reuse a pending empty page, including between consecutive A3 figures.
            if (current.content.children.length) startPage();
            current.page.classList.add('paper-a3');
            append(figure);
            startPage();
          } else append(figure);
        }
        if (block.type === 'formula' && block.expression.trim()) append(createEquation(block, labels.get(block.id)));
        if (block.type === 'table') appendTable(block, labels.get(block.id));
      }
    }

    function fitsWithNextLine(heading) {
      const content = heading.parentElement;
      const probe = element('p', 'print-paragraph', 'Текст');
      content.append(probe);
      const hasRoom = fits(content);
      probe.remove();
      return hasRoom;
    }

    if (doc.blocks.length) {
      startPage();
      walk(doc.blocks);
      if (!current.content.children.length) pages.pop();
    }

    const tocPages = [];
    const pageReferences = [];
    if (sections.length) {
      let toc = newPage(stage);
      tocPages.push(toc);
      toc.content.append(element('h2', 'print-toc-title', 'Содержание'));
      for (const section of sections) {
        const row = element('div', 'print-toc-row');
        row.dataset.level = section.level;
        const heading = element('span', 'print-toc-label', [section.number, section.title.trim() || 'Раздел'].filter(Boolean).join(' '));
        const pageRef = element('span', 'print-toc-page', '0000');
        row.append(heading, element('span', 'print-toc-dots'), pageRef);
        toc.content.append(row);
        if (!fits(toc.content) && toc.content.children.length > 1) {
          toc = newPage(stage);
          tocPages.push(toc);
          toc.content.append(row);
        }
        pageReferences.push([pageRef, section.id]);
      }
    }

    for (const [reference, sectionId] of pageReferences) {
      reference.textContent = chapterPages.get(sectionId) + tocPages.length + 1;
    }
    const report = document.createDocumentFragment();
    for (const [index, { page }] of [title, ...tocPages, ...pages].entries()) {
      if (index) page.append(element('div', 'paper-page-number', String(index + 1)));
      report.append(page);
    }
    return report;
  } finally {
    stage.remove();
  }
}
