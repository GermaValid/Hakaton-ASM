import { forOutput, documentIndex, titleProfile, iuProfile } from './model.mjs';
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
  title.append(element('p', '', doc.iu3 ? profile.subtitle.toUpperCase() : profile.subtitle));
  if (profile.kind === 'report' && meta.course) title.append(element('p', '', 'по курсу «' + meta.course + '»'));
  if(doc.iu3) {
    title.append(element('p','','НА ТЕМУ:'), element('p','','«'+(meta.title.trim() || 'Без названия')+'»'));
  } else title.append(element('p', '', (profile.kind === 'report' ? 'на тему ' : 'На тему ') + '«' + (meta.title.trim() || 'Без названия') + '»'));
  if (profile.kind === 'report' && meta.variant) title.append(element('p', '', 'Вариант № ' + meta.variant));

  const signatures = element('div', 'print-signatures');
  const roles = [
    { label: 'Студент', name: meta.author, group: meta.group },
    { label: profile.advisor, name: meta.supervisor },
  ];
  if (profile.kind !== 'report' && meta.consultant) roles.push({ label: 'Консультант', name: meta.consultant });
  if (profile.kind === 'thesis' && (meta.reviewer || doc.template==='vkr')) roles.push({ label: 'Нормоконтролёр', name: meta.reviewer });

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

  if (doc.template==='nir7') {
    signatures.append(element('p','grade-line','Рекомендованная оценка '+(doc.iu3.grade || '________')+'     Подпись руководителя __________'));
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

function degreeParts(doc) {
  const spec = iuProfile(doc.template);
  const fields = doc.iu3;
  const sheets = fields.sheets.filter(s => s.src);
  const entries = doc.blocks.flatMap(b => b.role === 'body' && b.type === 'section' ? b.blocks : [b]);
  const source = entries.find(b => b.role === 'sources');
  let refs = 0;
  if (source) {
    source.blocks = source.blocks.map(b => b.type !== 'text' ? b : {...b,text:paragraphs(b.text)
      .map(line => (++refs) + '. ' + line.replace(/^\s*(?:\[\d+\]|\d+[.)])\s+/,'')).join('\n')});
  }
  const appendix = entries.findIndex(b => b.role === 'appendix' || /^приложение\s/iu.test(b.title || ''));
  const boundary = source ? entries.indexOf(source)+1 : appendix < 0 ? entries.length : appendix;
  let figures=0, tables=0;
  function count(blocks) {
    for (const b of blocks) {
      if (b.type === 'section') count(b.blocks);
      if (b.type === 'figure' && b.src) figures++;
      if (b.type === 'table') tables++;
    }
  }
  count(entries.slice(0,boundary));
  if (appendix >= 0) entries.splice(appendix,0,{type:'section',id:'@appendices',title:'Приложения',level:1,blocks:[]});
  if (doc.template === 'vkr') {
    const letter = 'АБВГДЕЖИКЛМНПРСТУФХЦШЩЭЮЯ'[entries.filter(b=>/^приложение\s/iu.test(b.title || '')).length] || 'Б';
    entries.push({type:'section',id:'@sheets',title:'Приложение '+letter,level:1,blocks:[
      {type:'text',text:'Перечень листов графической части'},
      ...sheets.map((s,i)=>({type:'text',text:(i+1)+'. '+(s.caption || 'Без названия')}))
    ]});
  }
  return {spec,fields,sheets,entries,refs,figures,tables,source,
    annotation:doc.template==='vkr' || !!(fields.abstract.trim() || fields.keywords.trim())};
}

function summaryLine(parts,pages) {
  const unit=(n,one,few,many)=>n+' '+(n%100>=11 && n%100<=14 ? many : n%10===1 ? one : n%10>=2 && n%10<=4 ? few : many);
  return 'Расчетно-пояснительная записка: '+[
    unit(pages,'страница','страницы','страниц'),unit(parts.figures,'рисунок','рисунка','рисунков'),
    unit(parts.tables,'таблица','таблицы','таблиц'),unit(parts.refs,'источник','источника','источников')
  ].join(', ')+'.';
}

async function makeFront(stage,parts,pages) {
  const front=[];
  for (const [i,name] of parts.spec.forms.entries()) {
    const page=newPage(stage);
    page.page.classList.add('form-page');
    const src=parts.fields.forms[i];
    if (src) {
      const img=element('img','signed-scan');
      img.src=src;
      page.content.append(img);
      await img.decode();
    } else {
      page.content.append(element('h2','print-section structural',name),element('p','form-note','Место для подписанного бланка'));
    }
    front.push(page);
  }
  if (parts.annotation) {
    const page=newPage(stage);
    page.content.append(element('h2','print-section structural','АННОТАЦИЯ'), element('p','summary-line',summaryLine(parts,pages)));
    if (parts.fields.keywords) page.content.append(element('p','',parts.fields.keywords.toUpperCase()));
    for (const p of paragraphs(parts.fields.abstract)) page.content.append(element('p','',p));
    if (!fits(page.content)) throw Error('Сократите аннотацию до одной страницы.');
    front.push(page);
  }
  return front;
}

async function graphicSheet(stage,doc,sheet,i,total) {
  const page=newPage(stage);
  page.page.classList.add('paper-a3','degree-sheet');
  const img=element('img','sheet-image');
  img.src=sheet.src;
  const {author,supervisor,group,reviewer}=doc.meta;
  const vkr=doc.template==='vkr';
  const stamp=element('div','sheet-stamp');
  const grid=element('table','stamp-names');
  for (const row of [...Array.from({length:4},()=>['','','','','']),['Изм.','Лист','№ докум.','Подп.','Дата'],['Разраб.',author],['Провер.',supervisor],['Т. контр.',''],['Реценз.',''],['Н. контр.',vkr?reviewer:''],['Утверд.','']]) {
    const tr=grid.insertRow();
    if(row.length===5) {for(const cell of row) tr.insertCell().textContent=cell;}
    else {
      const label=tr.insertCell();label.colSpan=2;label.textContent=row[0];
      tr.insertCell().textContent=row[1];tr.insertCell();tr.insertCell();
    }
  }
  const detail=element('div','stamp-info');
  const scale=element('div','stamp-scale');
  for(const name of ['Лит.','Масса','Масштаб']) scale.append(element('span','',name));
  detail.append(element('div','stamp-type',vkr?'Выпускная квалификационная работа':'Научно-исследовательская работа'),
    element('div','stamp-caption',sheet.caption),scale,
    element('div','stamp-count',`Лист　${i+1}　　 Листов　${total}`),
    element('div','stamp-school','МГТУ им. Н. Э. Баумана\nГруппа '+group));
  stamp.append(grid,detail);
  page.content.append(img,stamp);
  await img.decode();
  for(const node of stamp.querySelectorAll('td,.stamp-caption,.stamp-school')){
    let size=parseFloat(getComputedStyle(node).fontSize);
    while(size>8 && (node.scrollHeight>node.clientHeight+1 || node.scrollWidth>node.clientWidth+1)) node.style.fontSize=--size+'px';
  }
  return page;
}

export async function makePaper(doc) {
  doc=forOutput(doc);
  const degree = doc.iu3 ? degreeParts(structuredClone(doc)) : null;
  if (degree) doc = {...doc,blocks:degree.entries};
  const stage = document.createElement('div');
  stage.className = degree ? 'pagination-stage degree' : 'pagination-stage';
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
          if(first)node.dataset.fullParagraph=text;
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
      // Move compact tables intact if they fit on a fresh page.
      if(rows.length<=20 && current.content.children.length){
        const trial=linesAsTable(title,header);
        for(const cells of rows){
          const row=trial.body.insertRow();
          for(const cell of cells)row.append(element('td','',cell));
        }
        current.content.append(trial.figure);
        if(fits(current.content))return;
        trial.figure.remove();
        const probe=newPage(stage);
        probe.content.append(trial.figure);
        const intact=fits(probe.content);
        probe.page.remove();
        if(intact){
          startPage();
          current.content.append(trial.figure);
          return;
        }
      }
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

    const abstractPages=[];
    let entries=doc.blocks;
    if(doc.template==='rpz' && /^(реферат|аннотация)$/iu.test(entries[0]?.title?.trim())){
      startPage();
      walk(entries.slice(0,1));
      abstractPages.push(...pages.splice(0));
      entries=entries.slice(1);
    }
    if (entries.length) {
      startPage();
      walk(entries);
      if (!current.content.children.length) pages.pop();
    }

    const tocPages = [];
    const pageReferences = [];
    if (sections.length) {
      let toc = newPage(stage);
      tocPages.push(toc);
      toc.content.append(element('h2', 'print-toc-title', degree ? 'Оглавление' : 'Содержание'));
      for (const section of sections) {
        const row = element('div', 'print-toc-row');
        row.dataset.level = section.level;
        row.dataset.tocId = section.id;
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

    const prefix=1+abstractPages.length+(degree ? degree.spec.forms.length+Number(degree.annotation) : 0);
    const beforeBody=prefix+tocPages.length;
    const afterSources=degree?.source && degree.entries[degree.entries.indexOf(degree.source)+1];
    const endOfText=beforeBody+(chapterPages.get(afterSources?.id) ?? chapterPages.get('@appendices') ?? chapterPages.get('@sheets') ?? (pages.length+1))-1;
    const front=degree ? await makeFront(stage,degree,endOfText) : [];
    const graphics=[];
    if (degree) {
      title.page.dataset.pages=endOfText;
      title.page.dataset.sources=degree.refs;
      for(const [i,sheet] of degree.sheets.entries()) graphics.push(await graphicSheet(stage,doc,sheet,i,degree.sheets.length));
    }
    for (const [reference, sectionId] of pageReferences) {
      const abstract=abstractPages.some(p=>Array.from(p.content.querySelectorAll('[data-section]')).some(h=>h.dataset.section===sectionId));
      reference.textContent = chapterPages.get(sectionId) + (abstract?1:beforeBody);
    }
    const report = document.createDocumentFragment();
    for (const [index, { page }] of [title, ...front, ...abstractPages, ...tocPages, ...pages, ...graphics].entries()) {
      if (degree) page.classList.add('degree');
      if (index && !page.matches('.form-page,.degree-sheet')) page.append(element('div', 'paper-page-number', String(index + 1)));
      report.append(page);
    }
    return report;
  } finally {
    stage.remove();
  }
}
