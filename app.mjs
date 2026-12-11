import { TEMPLATES, makeDocument, makeBlock, readDocument, documentIndex, titleProfile } from './model.mjs';
import { parseFormula, renderFormula, formulaVariables } from './formula.mjs';
import { buildLatexArchive } from './latex.mjs';
import { makePaper, escapeHtml as esc, paragraphs } from './paper.mjs';
import { getPreference, setPreference, getReport, listReports, putReport, newKey } from './storage.mjs';
import { icon } from './icons.mjs';

const $ = selector => document.querySelector(selector);
const editor = $('#editor');
const outline = $('#outline');
const dialog = $('#dialog');
const upload = $('#import-file');
const status = $('#save-status');
const preview = $('#preview-pane');
const printRoot = $('#print-root');
const types = { text: 'Текст', figure: 'Рисунок', formula: 'Формула', table: 'Таблица', section: 'Сегмент' };
const metadataFields = {
  title: 'Тема работы', faculty: 'Факультет', department: 'Кафедра',
  course: 'Дисциплина', number: 'Номер работы', variant: 'Номер варианта',
  author: 'Студент', group: 'Группа', supervisor: 'Преподаватель / руководитель',
  consultant: 'Консультант', reviewer: 'Нормоконтролёр', city: 'Город', year: 'Год'
};

let doc;
let key;
let active = 'root';
let view = 'edit';
let editingText = new Set();
let index;
let pendingPreview = 0;
let savedPaper = null;
let toastTimer;
let dialogAction;
let saveRevision = 0;
let printing = false;

for (const node of document.querySelectorAll('[data-icon]')) node.innerHTML = icon(node.dataset.icon);

function locate(id, blocks = doc.blocks, parent = null) {
  for (const [position, block] of blocks.entries()) {
    if (block.id === id) return { block, blocks, position, parent };
    if (block.type === 'section') {
      const match = locate(id, block.blocks, block);
      if (match) return match;
    }
  }
  return null;
}

function allBlocks(blocks = doc.blocks) {
  return blocks.flatMap(block => block.type === 'section' ? [block, ...allBlocks(block.blocks)] : [block]);
}

function save() {
  const revision = ++saveRevision;
  status.dataset.state = 'pending';
  status.lastElementChild.textContent = 'Сохранение…';
  putReport(key, doc).then(persisted => {
    if (revision !== saveRevision) return;
    status.dataset.state = persisted ? 'saved' : 'error';
    status.lastElementChild.textContent = persisted ? 'Сохранено локально' : 'Экспортируйте проект';
  }).catch(() => {
    if (revision !== saveRevision) return;
    status.dataset.state = 'error';
    status.lastElementChild.textContent = 'Сбой сохранения';
    notice('Изменения открыты в редакторе. Скачайте проект, чтобы сохранить их.');
  });
}

function updateDocument(next, nextKey = newKey(), preferredSection) {
  doc = next;
  key = nextKey;
  setPreference('active', key);
  const firstSection = documentIndex(doc).sections[0]?.id || 'root';
  active = preferredSection === 'root' || preferredSection && locate(preferredSection)?.block.type === 'section'
    ? preferredSection
    : firstSection;
  setPreference('section:' + key, active);
  editingText = new Set();
  view = 'edit';
  render();
  save();
}

function notice(message) {
  const el = $('#toast');
  el.textContent = message;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 5000);
}

function button(action, label, name, extra = '') {
  return `<button type="button" class="btn btn-secondary" data-action="${action}" ${extra}>${icon(name)}${esc(label)}</button>`;
}

function iconButton(action, label, name, extra = '') {
  return `<button type="button" class="btn btn-icon" data-action="${action}" title="${esc(label)}" aria-label="${esc(label)}" ${extra}>${icon(name)}</button>`;
}

function field(label, fieldName, value, options = '') {
  return `<label class="field"><span class="field-label">${esc(label)}</span><input data-field="${fieldName}" value="${esc(value)}" ${options}></label>`;
}

function renderOutline() {
  const row = (id, label, level, number, glyph) => `<button class="nav-item outline-link${active === id ? ' active' : ''}" data-action="navigate" data-id="${esc(id)}" aria-current="${active === id}" style="--level:${level}">
    <span class="outline-icon">${glyph ? icon(glyph, 15) : esc(number || '·')}</span><span>${esc(label)}</span>
  </button>`;
  outline.innerHTML = row('root', 'Документ', 0, '', 'file') + index.sections.map(section =>
    row(section.id, section.title || 'Сегмент без названия', section.level, section.number, section.level === 1 ? 'section' : null)
  ).join('') + `<button class="nav-item outline-add" data-action="new-root">${icon('plus', 15)} Новый сегмент</button>`;
}

function renderHeader() {
  const template = TEMPLATES[doc.template];
  const { meta } = doc;
  $('#crumb').textContent = template.short;
  $('#document-kind').textContent = template.name + (meta.number && ['lab', 'hw'].includes(doc.template) ? ' № ' + meta.number : '');
  $('#document-title').textContent = meta.title.trim() || 'Отчёт без названия';
  $('#document-course').textContent = [meta.course, meta.group].filter(Boolean).join(' · ');
  const total = Object.values(index.counts).reduce((sum, count) => sum + count, 0) - index.counts.section;
  $('#workspace-summary').textContent = `${index.counts.section} ${declension(index.counts.section, ['сегмент', 'сегмента', 'сегментов'])} · ${total} ${declension(total, ['блок', 'блока', 'блоков'])}`;
}

function declension(number, [one, few, many]) {
  const last = number % 10;
  if (number % 100 >= 11 && number % 100 <= 14) return many;
  if (last === 1) return one;
  return last >= 2 && last <= 4 ? few : many;
}

function controls(block, position, length) {
  return `<span class="block-controls">
    ${iconButton('move', 'Переместить выше', 'up', 'data-step="-1"' + (position === 0 ? ' disabled' : ''))}
    ${iconButton('move', 'Переместить ниже', 'down', 'data-step="1"' + (position === length - 1 ? ' disabled' : ''))}
    ${iconButton('remove', block.type === 'section' ? 'Удалить сегмент' : 'Удалить блок', 'trash')}
  </span>`;
}

function sectionLink(block, position, length) {
  const number = index.labels.get(block.id);
  return `<article class="block kind-section sub-section" data-block="${esc(block.id)}">
    <div class="block-header">
      <button class="section-link" data-action="navigate" data-id="${esc(block.id)}">
        <span class="block-icon">${icon('section')}</span>
        <span>${esc([number, block.title].filter(Boolean).join(' ') || 'Сегмент без названия')}</span>
        ${icon('chevron', 14)}
      </button>
      ${controls(block, position, length)}
    </div>
  </article>`;
}

function textBody(block) {
  if (editingText.has(block.id) || !block.text.trim()) {
    return `<textarea class="text-input" data-field="text" aria-label="Текст блока" placeholder="Напишите текст. Enter начинает новый абзац." rows="4">${esc(block.text)}</textarea>`;
  }
  return `<div class="text-preview" data-action="text-edit" role="button" tabindex="0" aria-label="Редактировать текст блока">${paragraphs(block.text).map(text => `<p>${esc(text)}</p>`).join('')}</div>`;
}

function figureBody(block) {
  const label = index.labels.get(block.id);
  const title = block.src ? 'Заменить изображение' : 'Загрузить изображение';
  return `<div class="figure-editor">
    ${block.src ? `<img class="figure-thumbnail" src="${esc(block.src)}" alt="${esc(block.caption || 'Рисунок ' + label)}">` : ''}
    <label class="figure-upload">
      <span>${icon('upload')} ${title}</span>
      <input type="file" data-field="image" aria-label="${title}" accept="image/png,image/jpeg,image/webp,image/gif">
    </label>
    ${block.src ? button('clear-image', 'Удалить изображение', 'x') : ''}
  </div>${field('Подпись рисунка', 'caption', block.caption, 'placeholder="Например, график заряда конденсатора"')}`;
}

function formulaDisplay(block) {
  if (!block.expression.trim()) return '<span class="formula-placeholder">Здесь появится формула</span>';
  try {
    return renderFormula(block.expression, block.mode);
  } catch (error) {
    return `<span class="formula-error">${esc(error.message)}</span>`;
  }
}

function variablesBody(block) {
  return `<div class="variables-editor" ${block.explain ? '' : 'hidden'}>
    <div class="variables-head"><strong>где</strong>${button('detect-variables', 'Найти переменные', 'search')}</div>
    ${block.variables.map((item, row) => `<div class="variable-row">
      <input aria-label="Символ переменной ${row + 1}" data-field="variable-symbol" data-row="${row}" value="${esc(item.symbol)}" placeholder="a">
      <span>—</span>
      <input aria-label="Описание переменной ${row + 1}" data-field="variable-description" data-row="${row}" value="${esc(item.description)}" placeholder="Описание, единица измерения">
      ${iconButton('remove-variable', 'Удалить переменную', 'x', `data-row="${row}"`)}
    </div>`).join('')}
    ${button('add-variable', 'Добавить переменную', 'plus')}
  </div>`;
}

function formulaBody(block) {
  const label = index.labels.get(block.id);
  return `<div class="formula-edit">
    <label class="field"><span class="field-label">Формула</span><input class="formula-input" data-field="expression" value="${esc(block.expression)}" placeholder="Например, (a*b)/(g*h)" maxlength="4000" spellcheck="false"></label>
    <label class="field"><span class="field-label">Формат</span>
      <select data-field="mode"><option value="simple"${block.mode === 'simple' ? ' selected' : ''}>Обычная запись</option><option value="latex"${block.mode === 'latex' ? ' selected' : ''}>LaTeX</option></select>
    </label>
  </div>
  <div class="formula-preview"><span data-math>${formulaDisplay(block)}</span><span class="equation-number">${label ? '(' + label + ')' : ''}</span></div>
  <div class="formula-options">
    <label class="check-label"><input type="checkbox" data-field="explain"${block.explain ? ' checked' : ''}> Пояснения к переменным</label>
    <button class="plain-button" data-action="formula-help">Справка по формулам</button>
  </div>
  ${variablesBody(block)}`;
}

function tableBody(block) {
  const columns = block.rows[0].length;
  return `<div class="table-fields">
    ${field('Название таблицы', 'caption', block.caption, 'placeholder="Результаты измерений"')}
    ${field('Строки', 'rows', block.rows.length, 'type="number" min="1" max="200"')}
    ${field('Столбцы', 'columns', columns, 'type="number" min="1" max="16"')}
  </div>
  <div class="table-scroll"><table class="table-editor"><thead><tr>${tableRow(block.rows[0], 0)}</tr></thead><tbody>
    ${block.rows.slice(1).map((cells, row) => '<tr>' + tableRow(cells, row + 1) + '</tr>').join('')}
  </tbody></table></div>`;
}

function tableRow(cells, row) {
  const tag = row === 0 ? 'th' : 'td';
  return cells.map((value, col) => `<${tag}><input data-field="cell" data-row="${row}" data-col="${col}" aria-label="Строка ${row + 1}, столбец ${col + 1}" value="${esc(value)}" placeholder="${row === 0 ? 'Заголовок ' + (col + 1) : ''}"></${tag}>`).join('');
}

function renderBlock(block, position, length) {
  if (block.type === 'section') return sectionLink(block, position, length);
  const label = index.labels.get(block.id);
  const textIsOpen = block.type === 'text' && (editingText.has(block.id) || !block.text.trim());
  const textControls = block.type === 'text'
    ? iconButton(textIsOpen ? 'text-done' : 'text-edit', textIsOpen ? 'Готово' : 'Редактировать текст', textIsOpen ? 'check' : 'edit')
    : '';
  const renderBody = { text: textBody, formula: formulaBody, figure: figureBody, table: tableBody }[block.type];
  return `<article class="block kind-${block.type}" data-block="${esc(block.id)}">
    <div class="block-header">
      <span class="block-icon">${icon(block.type)}</span><span class="block-type">${types[block.type]}</span>
      <span class="block-number">${label ? '№ ' + label : ''}</span>${textControls}
      ${controls(block, position, length)}
    </div>
    <div class="block-body">${renderBody(block)}</div>
  </article>`;
}

function renderEditor() {
  const current = locate(active)?.block;
  const section = current?.type === 'section' ? current : null;
  const blocks = section?.blocks || doc.blocks;
  const heading = section ? `
    <div class="section-heading">
      <span class="section-designation">${icon('section')} ${esc(['', 'Сегмент первого рода', 'Сегмент второго рода', 'Сегмент третьего рода', 'Подсегмент'][section.level])}</span>
      <div class="section-name">${index.labels.get(section.id) ? `<span class="section-number">${esc(index.labels.get(section.id))}</span>` : ''}<input data-field="section-title" data-id="${esc(section.id)}" aria-label="Название сегмента" value="${esc(section.title)}" placeholder="Название сегмента" maxlength="160"></div>
    </div>` : `
    <div class="section-heading">
      <span class="section-designation">${icon('book')} Уровень документа</span><h2>Все сегменты</h2>
    </div>`;
  editor.innerHTML = heading + blocks.map((block, position) => renderBlock(block, position, blocks.length)).join('') + `
    <div class="add-block" aria-label="Добавить блок"><span class="add-block-label">${icon('plus')} Добавить</span>
      ${Object.entries(types).filter(([type]) => type !== 'section' || (section?.level || 0) < 4)
      .map(([type, label]) => button('add', type === 'section' && section ? 'Подсегмент' : label, type, `data-type="${type}"`)).join('')}
    </div>`;
}

function invalidatePaper() {
  savedPaper = null;
  pendingPreview++;
}

function render() {
  invalidatePaper();
  index = documentIndex(doc);
  renderHeader();
  renderOutline();
  renderEditor();
  applyView();
}

function applyView() {
  $('#editor-view').hidden = view !== 'edit';
  $('#preview-view').hidden = view !== 'preview';
  for (const button of document.querySelectorAll('.view-switch button')) {
    button.setAttribute('aria-pressed', String(button.dataset.action === view));
    button.classList.toggle('active', button.dataset.action === view);
  }
  if (view === 'preview') updatePreview();
}

async function getPaper() {
  if (!savedPaper) {
    const source = structuredClone(doc);
    savedPaper = makePaper(source).catch(error => {
      savedPaper = null;
      throw error;
    });
  }
  return (await savedPaper).cloneNode(true);
}

async function updatePreview(section) {
  const request = ++pendingPreview;
  preview.setAttribute('aria-busy', 'true');
  try {
    const pages = await getPaper();
    if (view !== 'preview' || request !== pendingPreview) return;
    preview.replaceChildren(pages);
    if (section) {
      const anchor = [...preview.querySelectorAll('[data-section]')].find(item => item.dataset.section === section);
      if (anchor) anchor.scrollIntoView({ block: 'center' });
      else preview.scrollIntoView({ block: 'start' });
    }
  } catch {
    if (request === pendingPreview) preview.textContent = 'Не удалось подготовить страницы.';
  } finally {
    if (request === pendingPreview) preview.removeAttribute('aria-busy');
  }
}

function changed(rebuild = true) {
  if (rebuild) render();
  else invalidatePaper();
  save();
}

function navigate(id, reveal = false) {
  if (id !== 'root' && locate(id)?.block.type !== 'section') return;
  active = id;
  setPreference('section:' + key, id);
  renderOutline();
  if (view === 'preview') updatePreview(id);
  else {
    renderEditor();
    if (reveal) requestAnimationFrame(() => editor.scrollIntoView({ block: 'nearest' }));
  }
}

function appendBlock(type, atRoot) {
  const parent = atRoot ? null : locate(active)?.block;
  if (type === 'section' && (parent?.level || 0) >= 4) return;
  const newBlock = makeBlock(type, (parent?.level || 0) + 1);
  (parent?.blocks || doc.blocks).push(newBlock);
  if (type === 'section') {
    active = newBlock.id;
    setPreference('section:' + key, active);
  }
  view = 'edit';
  changed();
  const added = type === 'section' ? $('[data-field="section-title"]') :
    [...editor.querySelectorAll('[data-block]')].find(node => node.dataset.block === newBlock.id)?.querySelector('textarea, input, select');
  added?.focus();
  if (type === 'section') added?.select();
}

function editText(id, edit) {
  if (edit) editingText.add(id);
  else editingText.delete(id);
  renderEditor();
  const item = [...editor.querySelectorAll('[data-block]')].find(node => node.dataset.block === id);
  if (edit) item?.querySelector('textarea')?.focus();
  else item?.querySelector('[data-action="text-edit"]')?.focus();
}

function openDialog(title, body, footer = '', onSubmit) {
  dialogAction = onSubmit;
  dialog.innerHTML = `<form class="modal-form">
    <div class="modal-header"><h2 id="modal-title">${esc(title)}</h2>${iconButton('close', 'Закрыть', 'x')}</div>
    <div class="modal-body">${body}</div>
    ${footer ? '<div class="modal-footer">' + footer + '</div>' : ''}
  </form>`;
  if (!dialog.open) dialog.showModal();
}

function chooseTemplate() {
  openDialog('Новый отчёт', `<div class="template-grid">
    ${Object.entries(TEMPLATES).map(([id, template]) => `<button type="button" class="template-card" data-action="template" data-template="${id}">
      <span class="template-icon">${icon(template.icon, 22)}</span><strong>${esc(template.name)}</strong><small>${esc(template.description)}</small>
    </button>`).join('')}
  </div>`, `${button('import', 'Открыть файл', 'upload')}${button('demo', 'Открыть пример', 'flask')}`);
}

function metadataDialog() {
  const profile = titleProfile(doc);
  const reportFields = ['course', 'number', 'variant'];
  const report = profile.kind === 'report';
  const fields = Object.entries(metadataFields).filter(([name]) =>
    report ? !['consultant', 'reviewer'].includes(name) : !reportFields.includes(name) && (name !== 'reviewer' || doc.template === 'rpz'));
  const rpzType = doc.template === 'rpz' ? `<label class="field"><span class="field-label">Вид РПЗ</span>
    <select name="rpzType">
      <option value="coursework">К курсовой работе</option>
      <option value="thesis"${profile.kind === 'thesis' ? ' selected' : ''}>К ВКР</option>
    </select></label>` : '';
  openDialog('Титульный лист', `<div class="metadata-grid">
    ${rpzType}
    ${fields.map(([name, label]) => `<label class="field meta-${name}"${name === 'reviewer' && profile.kind !== 'thesis' ? ' hidden' : ''}><span class="field-label">${name === 'supervisor' ? profile.advisor : label}</span><input name="${name}" value="${esc(doc.meta[name])}" maxlength="${name === 'title' ? 200 : 120}"></label>`).join('')}
  </div>`, `${button('close', 'Отмена', 'x')}<button class="btn btn-primary" type="submit">${icon('check')} Сохранить</button>`, data => {
    for (const [name, value] of data) doc.meta[name] = value.trim();
    changed();
  });
  const select = dialog.querySelector('[name="rpzType"]');
  select?.addEventListener('change', () => {
    const selected = titleProfile({ template: doc.template, meta: { ...doc.meta, rpzType: select.value } });
    dialog.querySelector('.meta-reviewer').hidden = selected.kind !== 'thesis';
    dialog.querySelector('.meta-supervisor .field-label').textContent = selected.advisor;
  });
}

async function showDocuments() {
  const reports = await listReports().catch(() => []);
  openDialog('Мои отчёты', reports.length ? `<div class="shelf-list">${reports.map(record =>
    `<button class="shelf-item" type="button" data-action="open-report" data-id="${esc(record.key)}">
      <span class="template-icon">${icon(TEMPLATES[record.doc.template]?.icon || 'file')}</span><span><strong>${esc(record.doc.meta.title || 'Отчёт без названия')}</strong><small>${esc(TEMPLATES[record.doc.template]?.short || '')}</small></span>${icon('chevron')}
    </button>`).join('')}</div>` : '<p>Здесь появятся сохранённые в браузере отчёты.</p>',
  `${button('import', 'Открыть файл', 'upload')}${button('new', 'Новый отчёт', 'plus')}`);
}

function formulaHelp() {
  const commands = [
    ['sum(i=1,n,a_i)', 'Сумма от i = 1 до n'], ['integral(0,1,x^2)', 'Интеграл от 0 до 1'],
    ['log(2,x)', 'Логарифм x по основанию 2'], ['sign(U,вх,)', 'U с нижним индексом «вх»'],
    ['a**b или a^b', 'Степень'], ['(a*b)/(g*h)', 'Дробь с составным числителем и знаменателем']
  ];
  openDialog('Запись формул', `<dl class="formula-help">${commands.map(([code, description]) =>
    `<div><dt><code>${esc(code)}</code></dt><dd>${esc(description)}</dd></div>`).join('')}</dl>
    <p>Пробелы вокруг знаков необязательны. Для выражений с командами <code>\\frac</code>, <code>\\sqrt</code> или <code>\\alpha</code> выберите формат LaTeX.</p>`,
    button('close', 'Закрыть', 'check'));
}

function download(data, extension, mime) {
  const blob = new Blob([data], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = (doc.meta.title.trim().replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').slice(0, 100) || 'Отчёт') + extension;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function validateFormulas() {
  for (const block of allBlocks()) {
    if (block.type !== 'formula' || !block.expression.trim()) continue;
    try {
      parseFormula(block.expression, block.mode);
    } catch (error) {
      throw new Error(`Формула ${index.labels.get(block.id)}. ${error.message}`);
    }
  }
}

async function print() {
  if (printing) return;
  printing = true;
  try {
    validateFormulas();
    printRoot.replaceChildren(await getPaper());
    const previousTitle = document.title;
    document.title = doc.meta.title.trim() || 'Отчёт';
    try {
      window.print();
    } finally {
      document.title = previousTitle;
    }
  } finally {
    printing = false;
  }
}

async function imageData(file) {
  if (file.size > 24 * 1024 * 1024) throw new Error('Выберите изображение размером до 24 МБ.');
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const scale = Math.min(1, 2000 / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL(file.type === 'image/jpeg' ? 'image/jpeg' : 'image/png', 0.9);
  } catch {
    throw new Error('Не удалось прочитать изображение. Выберите PNG, JPEG, WebP или GIF.');
  } finally {
    URL.revokeObjectURL(url);
  }
}

function updateFormula(block, target) {
  const article = target.closest('[data-block]');
  article.querySelector('[data-math]').innerHTML = formulaDisplay(block);
  index = documentIndex(doc);
  const label = index.labels.get(block.id);
  article.querySelector('.equation-number').textContent = label ? '(' + label + ')' : '';
  for (const entry of editor.querySelectorAll('.kind-formula')) {
    const number = index.labels.get(entry.dataset.block);
    entry.querySelector('.block-number').textContent = number ? '№ ' + number : '';
    entry.querySelector('.equation-number').textContent = number ? '(' + number + ')' : '';
  }
}

function resizeTable(block, fieldName, value) {
  const limit = fieldName === 'rows' ? 200 : 16;
  const count = Math.min(limit, Math.max(1, Math.trunc(Number(value) || 1)));
  const rows = fieldName === 'rows' ? count : block.rows.length;
  const columns = fieldName === 'columns' ? count : block.rows[0].length;
  const containsData = block.rows.some((cells, row) => cells.some((cell, col) => (row >= rows || col >= columns) && cell.trim()));
  const resize = () => {
    block.rows = Array.from({ length: rows }, (_, row) => Array.from({ length: columns }, (_, col) => block.rows[row]?.[col] || ''));
    changed();
  };
  if (containsData) {
    renderEditor();
    openDialog('Уменьшить таблицу?', '<p>Ячейки, которые выходят за новые границы, содержат данные.</p>',
      `${button('close', 'Отмена', 'x')}<button class="btn btn-primary" type="submit">Уменьшить</button>`, resize);
  } else resize();
}

function changeTheme() {
  const dark = document.documentElement.dataset.theme !== 'dark';
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  setPreference('theme', dark ? 'dark' : 'light');
  $('.theme-button span').innerHTML = icon(dark ? 'sun' : 'moon');
  $('.theme-button').setAttribute('aria-pressed', String(dark));
}

function setSidebar(expanded) {
  $('#sidebar').hidden = !expanded;
  $('.app-shell').dataset.sidebar = expanded ? 'expanded' : 'collapsed';
  const toggle = $('[data-action="sidebar"]');
  const label = expanded ? 'Свернуть левую панель' : 'Развернуть левую панель';
  toggle.setAttribute('aria-expanded', String(expanded));
  toggle.setAttribute('aria-label', label);
  toggle.title = label;
}

function removeBlock(result) {
  const remove = () => {
    result.blocks.splice(result.position, 1);
    if (result.block.id === active) active = result.parent?.id || 'root';
    changed();
  };
  if (result.block.type === 'section' && result.block.blocks.length) {
    openDialog('Удалить сегмент?', '<p>Вложенные блоки и подсегменты тоже будут удалены.</p>',
      `${button('close', 'Отмена', 'x')}<button class="btn btn-primary" type="submit">Удалить</button>`, remove);
  } else remove();
}

document.addEventListener('click', async event => {
  const target = event.target.closest('[data-action]');
  const action = target?.dataset.action;
  if (!doc || !action) return;
  const result = locate(target.closest('[data-block]')?.dataset.block);
  const block = result?.block;
  try {
    switch (action) {
      case 'new': chooseTemplate(); break;
      case 'documents': await showDocuments(); break;
      case 'metadata': metadataDialog(); break;
      case 'close': dialog.close(); break;
      case 'template':
      case 'demo': {
        const demo = action === 'demo';
        const next = makeDocument(demo ? 'lab' : target.dataset.template, demo);
        dialog.close();
        updateDocument(next);
        window.scrollTo(0, 0);
        break;
      }
      case 'open-report': {
        const report = await getReport(target.dataset.id);
        if (!report) throw new Error('Отчёт не найден.');
        const next = readDocument(report.doc);
        dialog.close();
        const section = getPreference('section:' + report.key);
        updateDocument(next, report.key, section);
        window.scrollTo(0, 0);
        break;
      }
      case 'import': upload.click(); break;
      case 'sidebar': {
        const expanded = target.getAttribute('aria-expanded') === 'false';
        setSidebar(expanded);
        setPreference('sidebar', expanded ? 'expanded' : 'collapsed');
        break;
      }
      case 'theme': changeTheme(); break;
      case 'navigate': navigate(target.dataset.id, target.closest('.sub-section') !== null); break;
      case 'new-root': appendBlock('section', true); break;
      case 'add': appendBlock(target.dataset.type, false); break;
      case 'edit':
      case 'preview': view = action; applyView(); break;
      case 'remove': if (result) removeBlock(result); break;
      case 'move': {
        if (!result) break;
        const { blocks, position } = result;
        const neighbor = position + Number(target.dataset.step);
        if (neighbor < 0 || neighbor >= blocks.length) break;
        [blocks[position], blocks[neighbor]] = [blocks[neighbor], blocks[position]];
        changed();
        break;
      }
      case 'text-edit':
      case 'text-done': if (block) editText(block.id, action === 'text-edit'); break;
      case 'formula-help': formulaHelp(); break;
      case 'detect-variables': {
        const detected = formulaVariables(block.expression, block.mode);
        const known = new Set(block.variables.map(item => item.symbol));
        for (const symbol of detected) if (!known.has(symbol)) block.variables.push({ symbol, description: '' });
        if (!detected.length) notice('Переменные не найдены.');
        changed();
        break;
      }
      case 'add-variable': block.variables.push({ symbol: '', description: '' }); changed(); break;
      case 'remove-variable': block.variables.splice(Number(target.dataset.row), 1); changed(); break;
      case 'clear-image': block.src = ''; changed(); break;
      case 'json':
        $('#export-menu').open = false;
        download(JSON.stringify(doc, null, 2), '.list.json', 'application/json');
        break;
      case 'latex':
        $('#export-menu').open = false;
        validateFormulas();
        download(buildLatexArchive(doc), '-latex.zip', 'application/zip');
        break;
      case 'pdf': await print(); break;
    }
  } catch (error) {
    notice(error.message || 'Не удалось выполнить действие.');
  }
});

editor.addEventListener('keydown', event => {
  if (event.target.matches('.text-preview') && ['Enter', ' '].includes(event.key)) {
    event.preventDefault();
    event.target.click();
  }
});

editor.addEventListener('input', event => {
  const target = event.target;
  const fieldName = target.dataset.field;
  const block = locate(target.dataset.id || target.closest('[data-block]')?.dataset.block)?.block;
  if (!block) return;
  const value = target.value;
  const row = Number(target.dataset.row);
  if (fieldName === 'section-title') {
    block.title = value;
    index = documentIndex(doc);
    renderOutline();
  } else if (['text', 'caption', 'expression'].includes(fieldName)) {
    block[fieldName] = value;
    if (fieldName === 'expression') updateFormula(block, target);
    if (fieldName === 'text' && value.trim()) editingText.add(block.id);
  } else if (fieldName === 'cell') {
    block.rows[row][Number(target.dataset.col)] = value;
  } else if (fieldName === 'variable-symbol' || fieldName === 'variable-description') {
    block.variables[row][fieldName.slice('variable-'.length)] = value;
  } else return;
  changed(false);
});

editor.addEventListener('change', async event => {
  const target = event.target;
  const fieldName = target.dataset.field;
  const block = locate(target.closest('[data-block]')?.dataset.block)?.block;
  if (!block) return;
  if (fieldName === 'image' && target.files[0]) {
    const uploadKey = key;
    try {
      const src = await imageData(target.files[0]);
      if (key !== uploadKey || locate(block.id)?.block !== block) return;
      block.src = src;
      changed();
    } catch (error) {
      target.value = '';
      notice(error.message);
    }
  }
  if (fieldName === 'mode') {
    block.mode = target.value;
    updateFormula(block, target);
    changed(false);
  }
  if (fieldName === 'explain') {
    block.explain = target.checked;
    if (block.explain && !block.variables.length) block.variables.push({ symbol: '', description: '' });
    changed();
  }
  if (fieldName === 'rows' || fieldName === 'columns') resizeTable(block, fieldName, target.value);
});

dialog.addEventListener('submit', event => {
  event.preventDefault();
  const callback = dialogAction;
  const data = new FormData(event.target);
  dialog.close();
  callback?.(data);
});
dialog.addEventListener('click', event => {
  if (event.target === dialog) dialog.close();
});

upload.addEventListener('change', async () => {
  const [file] = upload.files;
  upload.value = '';
  if (!file) return;
  try {
    if (file.size > 48 * 1024 * 1024) throw new Error('Файл проекта превышает 48 МБ.');
    const imported = readDocument(await file.text());
    if (dialog.open) dialog.close();
    updateDocument(imported);
    notice('Отчёт открыт.');
  } catch (error) {
    notice(error.message || 'Не удалось открыть файл проекта.');
  }
});

document.addEventListener('keydown', event => {
  if (!(event.metaKey || event.ctrlKey) || event.altKey || event.repeat || !doc) return;
  if (event.key.toLowerCase() === 's') {
    event.preventDefault();
    download(JSON.stringify(doc, null, 2), '.list.json', 'application/json');
  }
  if (event.key.toLowerCase() === 'p') {
    event.preventDefault();
    print().catch(error => notice(error.message));
  }
});

async function start() {
  setSidebar(getPreference('sidebar') !== 'collapsed');
  const theme = getPreference('theme');
  if (theme === 'dark') changeTheme();
  const previous = getPreference('active');
  if (previous) {
    try {
      const record = await getReport(previous);
      if (record) {
        const restored = readDocument(record.doc);
        const section = getPreference('section:' + previous);
        updateDocument(restored, previous, section);
        return;
      }
    } catch {
      notice('Предыдущий отчёт не удалось открыть.');
    }
  }
  const demo = makeDocument('lab', true);
  updateDocument(demo, undefined, documentIndex(demo).sections.find(section => section.level === 2)?.id);
}
start();
