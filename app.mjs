import {aiPrompt,readReply} from './ai.mjs';
import { inspect, inspectLayout } from './norm.mjs';
import { launchVR, showPanel } from './vr.mjs';
import { renderDegree, inspectDegree } from './degree.mjs';
import { buildWord } from './word.mjs';
import { enableDrag } from './drag.mjs';
import { isBodyFolder, TEMPLATES, makeDocument, makeBlock, readDocument, documentIndex, titleProfile, pdfTitle } from './model.mjs';
import { parseFormula, renderFormula, formulaVariables, formulaExamples } from './formula.mjs';
import { buildLatexArchive } from './latex.mjs';
import { makePaper, escapeHtml as esc, paragraphs } from './paper.mjs';
import { getPreference, setPreference, getReport, listReports, putReport, deleteReport, newKey } from './storage.mjs';
import { icon } from './icons.mjs';

const $ = selector => document.querySelector(selector);
const startScreen = $('#start-screen');
const appShell = $('.app-shell');
const editor = $('#editor');
const outline = $('#outline');
const dialog = $('#dialog');
const upload = $('#import-file');
const status = $('#save-status');
const preview = $('#preview-pane');
const printRoot = $('#print-root');
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const insertType = $('#insert-type');
const types = { text: 'Текст', code: 'Код', figure: 'Рисунок', formula: 'Формула', table: 'Таблица', section: 'Сегмент' };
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
insertType.innerHTML = Object.entries({ ...types, subsection: 'Подсегмент' })
  .map(([type, label]) => `<option value="${type}">${label}</option>`).join('');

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

function updateDocument(next, nextKey = newKey(), preferredBlock) {
  doc = next;
  key = nextKey;
  setPreference('active', key);
  const firstSection = documentIndex(doc).sections[0]?.id || 'root';
  active = preferredBlock === 'root' || locate(preferredBlock)
    ? preferredBlock
    : firstSection;
  setPreference('section:' + key, active);
  editingText = new Set();
  view = 'edit';
  startScreen.hidden = true;
  appShell.hidden = false;
  render();
  save();
  window.scrollTo({ top: 0, behavior: 'instant' });
  $('#document-title').focus({ preventScroll: true });
}

function goHome() {
  $('#export-menu').open = false;
  view = 'edit';
  invalidatePaper();
  appShell.hidden = true;
  startScreen.hidden = false;
  editor.replaceChildren();
  preview.replaceChildren();
  outline.replaceChildren();
  $('#document-title').textContent = '';
  $('#document-kind').textContent = '';
  $('#document-course').textContent = '';
  $('#crumb').textContent = '';
  doc = null;
  key = null;
  index = null;
  ++saveRevision;
  window.scrollTo({ top: 0, behavior: 'instant' });
  $('#start-title').focus({ preventScroll: true });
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
  const row = (id, label, level, number, glyph) => `<button class="nav-item outline-link" data-action="navigate" data-id="${esc(id)}" style="--level:${level}">
    <span class="outline-icon">${glyph ? icon(glyph, 15) : esc(number || '·')}</span><span>${esc(label)}</span>
  </button>`;
  outline.innerHTML = row('root', 'Документ', 0, '', 'file') + index.sections.map(section =>
    row(section.id, section.title || 'Сегмент без названия', section.level, section.number, section.level === 1 ? 'section' : null)
  ).join('') + `<button class="nav-item outline-add" data-action="new-root">${icon('plus', 15)} Новый сегмент</button>`;
}

function renderHeader() {
  const template = TEMPLATES[doc.template];
  renderDegree(doc,$('#department'));
  const { meta } = doc;
  $('#crumb').textContent = template.short;
  $('#document-kind').textContent = template.name + (meta.number && ['lab', 'hw'].includes(doc.template) ? ' № ' + meta.number : '');
  $('#document-title').textContent = meta.title.trim() || 'Без названия';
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

function renderSection(block, position, length) {
  const number = index.labels.get(block.id);
  const id = esc(block.id);
  return `<section class="notebook-section" data-level="${block.level}" aria-labelledby="heading-${id}">
    <header class="notebook-section-header" title="Перетащите раздел вместе с содержимым" data-block="${id}" tabindex="0">
      <span class="drag-grip" aria-hidden="true"></span><span class="block-icon">${icon('section')}</span>
      <h${block.level + 1} class="section-name" id="heading-${id}" aria-label="${esc(block.title || 'Сегмент без названия')}">
        ${number ? `<span class="section-number">${esc(number)}</span>` : ''}
        <input title="Редактировать название" data-field="section-title" aria-label="Название сегмента" value="${esc(block.title)}" placeholder="Название сегмента" maxlength="160">
      </h${block.level + 1}>
      ${controls(block, position, length)}
    </header>
    <div class="section-content">
      ${renderBlocks(block.blocks)}
      ${renderAppendButtons(block)}
    </div>
  </section>`;
}

function textBody(block) {
  if (editingText.has(block.id) || !block.text.trim()) {
    return `<textarea class="text-input" data-field="text" aria-label="Текст блока" placeholder="Напишите текст. Enter начинает новый абзац." rows="4">${esc(block.text)}</textarea>`;
  }
  return `<div class="text-preview" data-action="text-edit" role="button" tabindex="0" aria-label="Редактировать текст блока">${paragraphs(block.text).map(text => `<p>${esc(text)}</p>`).join('')}</div>`;
}

function codeBody(block) {
  return `<textarea class="code-input" data-field="code" aria-label="Код блока" placeholder="Вставьте фрагмент кода" rows="4" spellcheck="false" autocapitalize="off">${esc(block.text)}</textarea>`;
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
  </div>
  <label class="check-label figure-format"><input type="checkbox" data-field="a3"${block.a3 ? ' checked' : ''}> Отдельный лист А3, альбомный</label>
  ${field('Подпись рисунка', 'caption', block.caption, 'placeholder="Например, график заряда конденсатора"')}`;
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
    <div class="field"><div class="formula-caption"><label class="field-label" for="expr-${block.id}">Формула</label>
      <button class="plain-button" data-action="formula-help" aria-expanded="false" aria-controls="help-${block.id}">? Команды</button></div>
      <input id="expr-${block.id}" class="formula-input" data-field="expression" value="${esc(block.expression)}" placeholder="Например, (a*b)/(g*h)" maxlength="4000" spellcheck="false"></div>
    <label class="field"><span class="field-label">Формат</span>
      <select data-field="mode"><option value="simple"${block.mode === 'simple' ? ' selected' : ''}>Обычная запись</option><option value="latex"${block.mode === 'latex' ? ' selected' : ''}>LaTeX</option></select>
    </label>
  </div>
  <aside class="formula-help" id="help-${block.id}" hidden></aside>
  <div class="formula-preview"><span data-math tabindex="0" aria-label="Предпросмотр формулы">${formulaDisplay(block)}</span><span class="equation-number">${label ? '(' + label + ')' : ''}</span></div>
  <div class="formula-options">
    <label class="check-label"><input type="checkbox" data-field="explain"${block.explain ? ' checked' : ''}> Пояснения к переменным</label>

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
  if (block.type === 'section') return renderSection(block, position, length);
  const label = index.labels.get(block.id);
  const textIsOpen = block.type === 'text' && (editingText.has(block.id) || !block.text.trim());
  const textControls = block.type === 'text'
    ? iconButton(textIsOpen ? 'text-done' : 'text-edit', textIsOpen ? 'Готово' : 'Редактировать текст', textIsOpen ? 'check' : 'edit')
    : '';
  const renderBody = { text: textBody, code: codeBody, formula: formulaBody, figure: figureBody, table: tableBody }[block.type];
  return `<article class="block kind-${block.type}" data-block="${esc(block.id)}" tabindex="0" aria-label="${types[block.type]}">
    <div class="block-header" title="Перетащите блок за шапку">
      <span class="block-icon">${icon(block.type)}</span><span class="block-type">${types[block.type]}</span>
      <span class="block-number">${label ? '№ ' + label : ''}</span>${textControls}
      ${controls(block, position, length)}
    </div>
    <div class="block-body">${renderBody(block)}</div>
  </article>`;
}

function renderBlocks(blocks) {
  return blocks.map((block, position) => renderBlock(block, position, blocks.length)).join('');
}

function renderAppendButtons(section) {
  const canAddSection = !section || section.level < 4;
  return `<div class="compact-insert" data-parent="${esc(section?.id || 'root')}" role="group" aria-label="Вставка в конец ${section ? 'сегмента' : 'документа'}">
    ${Object.entries(types).filter(([type]) => type !== 'section' || canAddSection)
      .map(([type, label]) => iconButton('append', 'Добавить ' + (type === 'section' && section ? 'подсегмент' : label.toLowerCase()), type, `data-type="${type}"`)).join('')}
  </div>`;
}

function renderEditor() {
  editor.innerHTML = renderBlocks(doc.blocks) + renderAppendButtons();
  renderSelection();
}

function blockElement(id) {
  return editor.querySelector(`[data-block="${CSS.escape(id)}"]`);
}

function containingSection(selection) {
  return selection?.block.type === 'section' ? selection.block : selection?.parent;
}

function sectionName(section) {
  return section.title.trim() || 'Сегмент без названия';
}

function insertionPosition(type) {
  const selection = locate(active);
  const section = containingSection(selection);
  if (type === 'section' && section) {
    const owner = selection.block === section ? selection : locate(section.id);
    return { blocks: owner.blocks, position: owner.position + 1, parent: owner.parent, hint: `После «${sectionName(section)}»` };
  }
  if (selection?.block.type === 'section') {
    return { blocks: section.blocks, position: 0, parent: section, hint: `В начало «${sectionName(section)}»` };
  }
  if (selection) {
    const blockLabel = [types[selection.block.type], index.labels.get(selection.block.id)].filter(Boolean).join(' ');
    return { blocks: selection.blocks, position: selection.position + 1, parent: section, hint: `После блока «${blockLabel}»` };
  }
  return { blocks: doc.blocks, position: doc.blocks.length, parent: null, hint: 'В конец документа' };
}

function renderInsertContext() {
  const section = containingSection(locate(active));
  const nested = insertType.querySelector('[value="subsection"]');
  if ((!section || section.level === 4) && nested.selected) insertType.value = 'section';
  nested.disabled = !section || section.level === 4;
  const hint = insertionPosition(insertType.value).hint;
  const context = $('#insert-context');
  context.textContent = hint;
  context.title = hint;
}

function renderSelection() {
  editor.querySelector('[data-selected]')?.removeAttribute('data-selected');
  blockElement(active)?.setAttribute('data-selected', '');
  const sectionId = containingSection(locate(active))?.id || 'root';
  for (const link of outline.querySelectorAll('.outline-link')) {
    link.setAttribute('aria-current', String(link.dataset.id === sectionId));
  }
  renderInsertContext();
}

function selectBlock(id) {
  if (id === active) return;
  active = id;
  setPreference('section:' + key, active);
  renderSelection();
}

const normPanel=$('#norm-panel'), normButton=$('[data-action="norm"]');
let normRun=0, normResult, undoSpacing=[];
function clearNorm(){
  normRun++;
  normResult=null;
  undoSpacing=[];
  normPanel.hidden=true;
  normPanel.replaceChildren();
  normButton.setAttribute('aria-expanded','false');
  normButton.querySelector('small').textContent='';
  for(const node of appShell.querySelectorAll('[data-norm]'))node.removeAttribute('data-norm');
}

async function checkNorm(undo=[]){
  clearNorm();
  undoSpacing=undo;
  const run=normRun;
  normButton.setAttribute('aria-expanded','true');
  normPanel.hidden=false;
  normPanel.textContent='Проверяем структуру и собираем DOCX…';
  normPanel.scrollIntoView({block:'nearest'});
  const result=inspect(doc);
  try{
    validateFormulas();
    const paper=await getPaper();
    if(run!==normRun)return;
    inspectLayout(doc,paper,buildWord(paper).length,result);
  }catch(error){
    result.issues.push({target:'editor',message:'Не удалось проверить итоговую вёрстку. '+error.message});
  }
  if(run!==normRun)return;
  normResult=result;
  const {issues,sections,fixes}=result;
  const marked=new Set();
  for(const issue of issues){
    let id=issue.id;
    while(id&&!marked.has(id)){
      marked.add(id);
      blockElement(id)?.setAttribute('data-norm','');
      id=sections.get(id)?.id;
    }
  }
  for(const link of outline.querySelectorAll('.outline-link'))if(marked.has(link.dataset.id))link.setAttribute('data-norm','');
  normButton.querySelector('small').textContent=String(issues.length);
  const links=issues.map((item,i)=>{
    const b=item.id&&locate(item.id)?.block;
    const label=b ? (b.title || [sections.get(b.id)?.title,types[b.type],index.labels.get(b.id)].filter(Boolean).join(' · ')) :
      ({meta:'Титульный лист',front:'Бланки',sheets:'Листы А3'}[item.target]||'Документ');
    return '<button data-action="norm-jump" data-n="'+i+'"><strong>'+esc(label)+'</strong><span>'+esc(item.message)+'</span></button>';
  });
  const folder=doc.template==='rpz'&&doc.blocks.find(isBodyFolder);
  normPanel.innerHTML=`<div class="norm-head"><strong role="status">${issues.length?'Замечаний — '+issues.length:'Автопроверка «Листа» завершена. Нужна проверка TestVkr'}</strong>
    ${issues.length?button('norm-ai','Замечания для ИИ','file'):''}
    ${fixes.length?button('norm-fix','Исправить оформление ('+fixes.length+')','check'):''}
    ${undo.length?button('norm-undo','Отменить исправления','edit'):''}
    ${iconButton('norm-close','Закрыть проверку','x')}</div>
    <p>${esc(result.summary||'')} · DOCX автоматически использует поля 30/10/20/20 мм, отступ 1,25 см и строки таблиц от 8 мм.</p>
    ${folder?'<p>«Основная часть» служит для группировки. В текст и содержание попадут только её разделы.</p>':''}
    <div class="norm-list">${links.join('')}</div>
    <p>Предварительная проверка. Страницы в Word могут отличаться. Обновите оглавление и проверьте готовый файл в TestVkr.</p>`;
  normPanel.scrollIntoView({block:'start'});
}

function jumpNorm(item){
  if(item.target==='meta')return metadataDialog();
  const part=item.target==='front'||item.target==='sheets'?degreePanel.querySelector('[data-part="'+item.target+'"]'):null;
  if(part)part.open=true;
  if(item.id)selectBlock(item.id);
  const node=part||item.id&&blockElement(item.id)||editor;
  (part?.querySelector('summary')||node).focus({preventScroll:true});
  node.scrollIntoView({block:'center'});
}

function invalidatePaper() {
  if(!normPanel.hidden || normResult)clearNorm();
  const check=$('#department .iu-result');
  if(check)check.hidden=true;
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
  $('#editor-toolbar').hidden = view !== 'edit';
  $('#preview-view').hidden = view !== 'preview';
  for (const button of document.querySelectorAll('.view-switch button')) {
    button.setAttribute('aria-pressed', String(button.dataset.action === view));
    button.classList.toggle('active', button.dataset.action === view);
  }
  if (view === 'preview') updatePreview(containingSection(locate(active))?.id || 'root');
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
      const selected=locate(section)?.block;
      if(doc.template==='rpz'&&selected&&isBodyFolder(selected))section=selected.blocks.find(x=>x.type==='section').id;
      const anchor = [...preview.querySelectorAll('[data-section]')].find(item => item.dataset.section === section);
      if (anchor) anchor.scrollIntoView({ block: 'center' });
      else preview.scrollIntoView({ block: 'start' });
    }
  } catch (error) {
    if (request === pendingPreview) preview.textContent = error.message || 'Не удалось подготовить страницы.';
  } finally {
    if (request === pendingPreview) preview.removeAttribute('aria-busy');
  }
}

function changed(rebuild = true) {
  if (rebuild) render();
  else invalidatePaper();
  save();
}

function navigate(id) {
  if (id !== 'root' && locate(id)?.block.type !== 'section') return;
  selectBlock(id);
  if (view === 'preview') {
    updatePreview(id);
    return;
  }
  const anchor = blockElement(id) || editor;
  if (anchor !== editor) anchor.focus({ preventScroll: true });
  anchor.scrollIntoView({ block: 'start' });
}

function insertBlock(type, { blocks, position, parent }) {
  if (type === 'section' && (parent?.level || 0) >= 4) return;
  const newBlock = makeBlock(type, (parent?.level || 0) + 1);
  blocks.splice(position, 0, newBlock);
  active = newBlock.id;
  setPreference('section:' + key, active);
  view = 'edit';
  changed();
  const node = blockElement(newBlock.id);
  node.classList.add('block-enter');
  const added = node.querySelector('textarea, input, select') || node;
  added.focus({ preventScroll: true });
  node.scrollIntoView({ block: 'nearest' });
  if (type === 'section') added?.select();
}

function appendBlock(type, sectionId) {
  const parent = locate(sectionId)?.block;
  const blocks = parent?.blocks || doc.blocks;
  insertBlock(type, { blocks, position: blocks.length, parent });
}

function editText(id, edit) {
  if (edit) editingText.add(id);
  else editingText.delete(id);
  const { block, position, blocks } = locate(id);
  const marked=blockElement(id).hasAttribute('data-norm');
  blockElement(id).outerHTML = renderBlock(block, position, blocks.length);
  if(marked)blockElement(id).setAttribute('data-norm','');
  renderSelection();
  const item = blockElement(id);
  if (edit) item.querySelector('textarea')?.focus();
  else item.focus();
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

function openAI(kind='rpz'){
  const options=Object.entries(TEMPLATES).map(([id,t])=>
    '<option value="'+id+'">'+(id==='rpz'?'Курсовая работа · РПЗ':esc(t.name))+'</option>').join('');
  openDialog('Работа с ИИ',`<div class="ai-tabs" role="tablist" aria-label="Способ подключения">
      <button type="button" role="tab" id="chat-tab" aria-controls="chat-panel" aria-selected="true">Запрос для ИИ</button>
      <button type="button" role="tab" id="mcp-tab" aria-controls="mcp-panel" aria-selected="false" tabindex="-1">MCP сервер</button>
    </div>
    <div role="tabpanel" aria-labelledby="chat-tab" id="chat-panel" class="ai-flow">
    <label for="ai-template">1. Выберите шаблон</label>
    <select id="ai-template">${options}</select>
    <p>Скопируйте запрос в чат и допишите задание. В запросе уже есть шаблон и правила оформления. Если чат выдаёт только текст, вставьте его ответ ниже.</p>
    <textarea readonly rows="3" aria-label="Запрос для ИИ" id="ai-prompt"></textarea>
    ${button('copy-ai','Скопировать запрос','file')}
    <label for="ai-reply">2. Вставьте ответ из чата</label>
    <textarea id="ai-reply" rows="5" spellcheck="false" placeholder="JSON документа или ответ с одним блоком JSON"></textarea>
    <p id="ai-error" role="alert"></p>
    <p>«Лист» создаст новый черновик в этом браузере и проверит его. Исходные документы сохранятся.</p>
    </div>
    <div role="tabpanel" aria-labelledby="mcp-tab" class="ai-flow" id="mcp-panel" hidden>
      <strong>Локальный сервер «Листа»</strong>
      <p>Понадобится ИИ-клиент с поддержкой локального MCP через stdio. Сервер работает с переданным проектом и не читает открытые вкладки или черновики браузера.</p>
      <ol>
        <li>Установите <a href="https://nodejs.org/" target="_blank" rel="noopener">Node.js 22 или новее</a> и Chrome, Chromium или Edge. Проверьте версию командой <code>node -v</code>.</li>
        <li><a href="./list-mcp.mjs" download>Скачайте list-mcp.mjs</a> и сохраните в постоянной папке. Для Windows в примере это C:/Tools.</li>
        <li>В настройках MCP клиента добавьте сервер list-bmstu. Укажите команду node и абсолютный путь к файлу в аргументах. Для клиентов с конфигурацией mcpServers добавьте запись в существующий JSON.</li>
      </ol>
      <pre><code>{
  "mcpServers": {
    "list-bmstu": {
      "command": "node",
      "args": ["C:/Tools/list-mcp.mjs"],
      "env": {"LIST_EMBED": "1"}
    }
  }
}</code></pre>
      <p>Перезапустите клиент. Он сам запустит сервер. Попросите ИИ вызвать get_template для rpz. Должен вернуться шаблон. Для готовой работы попросите выполнить check_report и после исправлений render_report. Если браузер не найден, добавьте в env переменную CHROME с полным путём к нему.</p>
      <p>DOCX, PDF и .list.json сохраняются в папке List-reports домашнего каталога. Загрузите .list.json на главной странице. Проверку TestVkr выполняйте отдельно.</p>
      <details><summary>Как запустить и сам редактор локально</summary>
        <p>Скачайте <a href="https://github.com/GermaValid/Hakaton-ASM/archive/refs/heads/main.zip">архив проекта</a>, распакуйте в отдельную папку, откройте терминал рядом с index.html. При наличии Python 3 выполните команды ниже (в Windows можно заменить python3 на py).</p>
        <pre>node mcp/build.mjs
python3 -m http.server 8080 --bind 127.0.0.1</pre>
        <a href="http://127.0.0.1:8080/" target="_blank" rel="noopener">Открыть локальный редактор ↗</a>
      </details>
    </div>`, '<button class="btn btn-primary" type="button" data-action="ai-open">Открыть и проверить</button>');
  const tabs=Array.from(dialog.querySelectorAll('[role=tab]'));
  function switchTab(tab){
    for(const t of tabs){
      t.setAttribute('aria-selected',String(t===tab));
      t.tabIndex=t===tab?0:-1;
      document.getElementById(t.getAttribute('aria-controls')).hidden=t!==tab;
    }
    dialog.querySelector('.modal-footer').hidden=tab.id==='mcp-tab';
    tab.focus();
  }
  for(const tab of tabs){
    tab.onclick=()=>switchTab(tab);
    tab.onkeydown=e=>{
      if(['ArrowLeft','ArrowRight','Home','End'].includes(e.key)){
        e.preventDefault();
        switchTab(e.key==='Home'?tabs[0]:e.key==='End'?tabs[1]:tabs.find(t=>t!==tab));
      }
    };
  }
  const picker=$('#ai-template');
  picker.value=Object.hasOwn(TEMPLATES,kind)?kind:'rpz';
  function refreshPrompt(){
    $('#ai-prompt').value=aiPrompt(picker.value);
    $('#dialog [data-action="copy-ai"]').textContent='Скопировать запрос';
  }
  picker.onchange=refreshPrompt;
  refreshPrompt();
}

function chooseTemplate() {
  openDialog('Создать документ', `<div class="template-grid">
    ${Object.entries(TEMPLATES).map(([id, template]) => `<button type="button" class="template-card" data-action="template" data-template="${id}">
      <span class="template-icon">${icon(template.icon, 22)}</span><strong>${esc(template.name)}</strong><small>${esc(template.description)}</small>
    </button>`).join('')}
  </div>`, `${button('import', 'Открыть файл', 'upload')}${button('demo', 'Открыть пример', 'flask')}`);
}

function metadataDialog() {
  const profile = titleProfile(doc);
  const reportFields = ['course', 'number', 'variant'];
  const report = profile.kind === 'report';
  const authorRow = (name = '') => `<div class="author-row">
    <input name="author" aria-label="ФИО составителя" placeholder="И. О. Фамилия" value="${esc(name)}" maxlength="120">
    ${iconButton('remove-author', 'Убрать составителя', 'x')}
  </div>`;
  const authors = profile.kind === 'manual' ? `<div class="field manual-authors">
    <span class="field-label">Составители</span>
    <div class="author-rows">${(profile.authors.length ? profile.authors : ['']).map(authorRow).join('')}</div>
    ${button('add-author', 'Добавить составителя', 'plus')}
  </div>` : '';
  const manualFields = {
    title: 'Название методички', course: 'Дисциплина',
    group: 'Для кого (например, студентов 3-го курса)', faculty: 'Факультет', department: 'Кафедра',
    city: 'Город', year: 'Год'
  };
  const fields = profile.kind === 'manual' ? Object.entries(manualFields) : Object.entries(metadataFields).filter(([name]) =>
    report ? !['consultant', 'reviewer'].includes(name) : !reportFields.includes(name) && (name !== 'reviewer' || doc.template === 'rpz' || doc.template === 'vkr'));
  if(doc.iu3) {
    fields.splice(0,fields.length,...fields.filter(([k])=>k!=='consultant'));
  }
  const rpzType = doc.template === 'rpz' ? `<label class="field"><span class="field-label">Вид РПЗ</span>
    <select name="rpzType">
      <option value="coursework">К курсовой работе</option>
      <option value="thesis"${profile.kind === 'thesis' ? ' selected' : ''}>К ВКР</option>
    </select></label>` : '';
  openDialog('Титульный лист', `<div class="metadata-grid">
    ${rpzType}${authors}
    ${fields.map(([name, label]) => `<label class="field meta-${name}"${name === 'reviewer' && profile.kind !== 'thesis' ? ' hidden' : ''}><span class="field-label">${name === 'supervisor' ? profile.advisor : label}</span><input name="${name}" value="${esc(doc.meta[name])}" maxlength="${name === 'title' ? 200 : 120}"></label>`).join('')}
  </div>`, `${button('close', 'Отмена', 'x')}<button class="btn btn-primary" type="submit">${icon('check')} Сохранить</button>`, data => {
    if (profile.kind === 'manual') {
      doc.meta.author = data.getAll('author').map(name => name.trim()).filter(Boolean).join('\n');
      data.delete('author');
    }
    for (const [name, value] of data) doc.meta[name] = value.trim();
    changed();
  });
  const rows = dialog.querySelector('.author-rows');
  if (rows) {
    dialog.querySelector('[data-action=add-author]').onclick = () => {
      rows.insertAdjacentHTML('beforeend', authorRow());
      rows.lastElementChild.querySelector('input').focus();
    };
    rows.onclick = event => {
      const row = event.target.closest('[data-action=remove-author]')?.closest('.author-row');
      if (!row) return;
      if (rows.childElementCount > 1) row.remove();
      else row.querySelector('input').value = '';
    };
  }
  const select = dialog.querySelector('[name="rpzType"]');
  select?.addEventListener('change', () => {
    const selected = titleProfile({ template: doc.template, meta: { ...doc.meta, rpzType: select.value } });
    dialog.querySelector('.meta-reviewer').hidden = selected.kind !== 'thesis';
    dialog.querySelector('.meta-supervisor .field-label').textContent = selected.advisor;
  });
}

async function showDocuments() {
  const {reports,available} = await listReports();
  const warning = available ? '' : '<p role="alert">Хранилище браузера недоступно. Видны только изменения этой вкладки. Скачайте проект через «Экспорт» до её закрытия.</p>';
  const dates = new Intl.DateTimeFormat('ru-RU', {dateStyle:'short', timeStyle:'short'});
  const rows = reports.map(record => {
    const title = record.doc.meta.title.trim() || 'Без названия';
    const details = [TEMPLATES[record.doc.template]?.short, record.doc.meta.author,
      record.updated && dates.format(record.updated)].filter(Boolean).join(' · ');
    return `<div class="shelf-row">
      <button class="shelf-item" type="button" data-action="open-report" data-id="${esc(record.key)}">
        <span class="template-icon">${icon(TEMPLATES[record.doc.template]?.icon || 'file')}</span>
        <span><strong>${esc(title)}</strong><small>${esc(details)}</small></span>${icon('chevron')}
      </button>
      ${iconButton('delete-report', 'Удалить черновик «' + title + '»', 'trash')}
    </div>`;
  }).join('');
  openDialog('Мои черновики', warning + (rows ? `<div class="shelf-list">${rows}</div>` :
    available ? '<p>В этом профиле браузера ещё нет черновиков.</p>' : ''),
    `${button('import', 'Открыть файл', 'upload')}${button('new', 'Новый отчёт', 'plus')}`);
}

function confirmDeleteReport(target) {
  const item = target.closest('.shelf-row').querySelector('.shelf-item');
  const id = item.dataset.id;
  openDialog('Удалить черновик?', `<p class="draft-name"><strong>${esc(item.querySelector('strong').textContent)}</strong><br>
    ${esc(item.querySelector('small').textContent)}</p>
    <p>Черновик исчезнет из этого браузера без возможности восстановления. Скачанные файлы останутся.</p>
    <p role="alert" hidden></p>`,
    button('documents', 'Отмена', 'x') + button('confirm-delete-report', 'Удалить', 'trash', `data-id="${esc(id)}"`));
  dialog.querySelector('[data-action=documents]').focus();
}

function formulaHelp(article, mode, open) {
  const panel = article.querySelector('.formula-help');
  article.querySelector('[data-action=formula-help]').setAttribute('aria-expanded', String(open));
  panel.hidden = !open;
  if (!open) return;
  panel.innerHTML = `<p>Нажмите пример, чтобы вставить его на месте курсора.</p>
    <dl>${formulaExamples[mode].map(([code, description]) =>
      `<div><dt><button type="button" class="plain-button" data-action="example"><code>${esc(code)}</code></button></dt><dd>${esc(description)}</dd></div>`).join('')}</dl>`;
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

async function print(part='all') {
  if (printing) return;
  printing = true;
  try {
    validateFormulas();
    const pages = await getPaper();
    if (part !== 'all') {
      pages.querySelectorAll(part==='sheets'?'.paper-page:not(.degree-sheet)':'.degree-sheet').forEach(p=>p.remove());
      if (!pages.childElementCount) throw Error('Сначала загрузите графику в раздел А3.');
    }
    printRoot.replaceChildren(pages);
    const previousTitle = document.title;
    document.title = pdfTitle(doc, part);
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
  renderInsertContext();
}

function resizeTable(block, fieldName, value) {
  const limit = fieldName === 'rows' ? 200 : 16;
  const count = Math.min(limit, Math.max(1, Math.trunc(Number(value) || 1)));
  const rows = fieldName === 'rows' ? count : block.rows.length;
  const columns = fieldName === 'columns' ? count : block.rows[0].length;
  const containsData = block.rows.some((cells, row) => cells.some((cell, col) => (row >= rows || col >= columns) && cell.trim()));
  const resize = () => {
    block.rows = Array.from({ length: rows }, (_, row) => Array.from({ length: columns }, (_, col) => block.rows[row]?.[col] || ''));
    blockElement(block.id).querySelector('.block-body').innerHTML = tableBody(block);
    changed(false);
  };
  if (containsData) {
    blockElement(block.id).querySelector('.block-body').innerHTML = tableBody(block);
    openDialog('Уменьшить таблицу?', '<p>Ячейки, которые выходят за новые границы, содержат данные.</p>',
      `${button('close', 'Отмена', 'x')}<button class="btn btn-primary" type="submit">Уменьшить</button>`, resize);
  } else resize();
}

function changeTheme() {
  const dark = document.documentElement.dataset.theme !== 'dark';
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  setPreference('theme', dark ? 'dark' : 'light');
  for (const button of document.querySelectorAll('.theme-button')) {
    button.querySelector('span').innerHTML = icon(dark ? 'sun' : 'moon');
    button.setAttribute('aria-pressed', String(dark));
    button.title = dark ? 'Включить светлую тему' : 'Включить тёмную тему';
  }
}

function setSidebar(expanded) {
  const sidebar = $('#sidebar');
  if (!expanded && sidebar.contains(document.activeElement)) {
    $('[data-action="sidebar"]').focus({ preventScroll: true });
  }
  sidebar.inert = !expanded;
  sidebar.setAttribute('aria-hidden', String(!expanded));
  $('.app-shell').dataset.sidebar = expanded ? 'expanded' : 'collapsed';
  const toggle = $('[data-action="sidebar"]');
  const label = expanded ? 'Свернуть левую панель' : 'Развернуть левую панель';
  toggle.setAttribute('aria-expanded', String(expanded));
  toggle.setAttribute('aria-label', label);
  toggle.title = label;
}

function moveBlock(result, offset) {
  const { blocks, position } = result;
  const neighbor = position + offset;
  if (neighbor < 0 || neighbor >= blocks.length) return;

  const pair = [blocks[position], blocks[neighbor]];
  const moveElement = block => {
    const element = blockElement(block.id);
    return block.type === 'section' ? element.closest('.notebook-section') : element;
  };
  const previous = reducedMotion.matches ? [] : pair.map(block => ({
    block, top: moveElement(block).getBoundingClientRect().top + window.scrollY,
  }));
  [blocks[neighbor], blocks[position]] = pair;
  changed();

  const motion = getComputedStyle(editor);
  const easing = motion.getPropertyValue('--ease-ui').trim();
  const duration = Number.parseFloat(motion.getPropertyValue('--ui-motion'));
  const positions = previous.map(({ block, top }) => {
    const element = moveElement(block);
    return { element, offsetY: top - (element.getBoundingClientRect().top + window.scrollY) };
  });
  for (const { element, offsetY } of positions) {
    element.animate([{ transform: `translateY(${offsetY}px)` }, { transform: 'none' }], { duration, easing });
  }
  const moved = blockElement(result.block.id);
  moved?.focus({ preventScroll: true });
  moved?.scrollIntoView({ block: 'nearest' });
}

enableDrag({
  editor, outline, locate, root: () => doc.blocks,
  moved(id) {
    selectBlock(id);
    changed();
    const node = blockElement(id);
    node.focus({ preventScroll: true });
    node.scrollIntoView({ block: 'nearest' });
    node.classList.add('block-enter');
  }
});

function removeBlock(result, confirmed = false) {
  const remove = () => {
    for (const item of allBlocks([result.block])) editingText.delete(item.id);
    result.blocks.splice(result.position, 1);
    if (!locate(active) && active !== 'root') {
      active = result.blocks[result.position]?.id || result.blocks[result.position - 1]?.id || result.parent?.id || 'root';
      setPreference('section:' + key, active);
    }
    changed();
  };
  if (!confirmed && result.block.type === 'section' && result.block.blocks.length) {
    openDialog('Удалить сегмент?', '<p>Вложенные блоки и подсегменты тоже будут удалены.</p>',
      `${button('close', 'Отмена', 'x')}<button class="btn btn-primary" type="submit">Удалить</button>`, remove);
  } else remove();
}

const exportMenu = $('#export-menu');
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && exportMenu.open && !dialog.open) {
    exportMenu.open = false;
    exportMenu.querySelector('summary').focus();
  }
});
document.addEventListener('click', async event => {
  if (exportMenu.open && !exportMenu.contains(event.target)) exportMenu.open = false;
  const target = event.target.closest('[data-action]');
  const action = target?.dataset.action;
  if (!action) return;
  if (action === 'vr' || action === 'vr-demo') {
    if (dialog.open) dialog.close();
    const api = {
      get doc() { return doc; },
      status, types, open: updateDocument,
      get key(){return key;},
      async check(){
        const result=inspect(doc);
        try {
          validateFormulas();
          const paper=await getPaper();
          inspectLayout(doc,paper,buildWord(paper).length,result);
        } catch(error) {
          result.issues.push({message:'Ошибка вёрстки. '+error.message});
        }
        return result.issues;
      },
      select: selectBlock, blocks: allBlocks,
      current: () => locate(active), label: b => index.labels.get(b.id) || '',
      canNest: () => containingSection(locate(active))?.level < 4,
      changed: () => changed(),
      remove: () => removeBlock(locate(active), true),
      move: offset => moveBlock(locate(active), offset),
      add: type => {
        insertBlock(type === 'subsection' ? 'section' : type, insertionPosition(type));
        document.activeElement?.blur();
      }
    };
    if (action === 'vr-demo') return showPanel(api);
    launchVR(api, error => {
      const reason = error.name === 'NotAllowedError' || error.name === 'SecurityError'
        ? 'Проверьте разрешение на запуск VR в браузере.'
        : 'Откройте сайт по HTTPS в браузере шлема Meta Quest и подключите контроллеры.';
      openDialog('VR не запустился', '<p>' + reason + '</p><p>На обычном экране можно проверить панель мышью и клавиатурой. Изменения сохраняются в текущем проекте.</p>',
        button('close', 'Закрыть', 'x') + button('vr-demo', 'Панель на экране', 'book'));
    });
    return;
  }
  if (action === 'ai') return openAI(doc?.template);
  if (action === 'ai-open') {
    let next;
    try { next=readReply($('#ai-reply').value); }
    catch(error){ $('#ai-error').textContent=error.message; $('#ai-reply').focus(); return; }
    dialog.close();
    updateDocument(next);
    await checkNorm();
    return;
  }
  if(action==='norm-ai' && normResult){
    const messages=Array.from(normPanel.querySelectorAll('.norm-list button'),b=>
      b.querySelector('strong').textContent+' — '+b.querySelector('span').textContent);
    openDialog('Замечания для ИИ',`<p>Скопируйте в тот же чат. Проверьте текст перед отправкой.</p>
      <textarea id="ai-prompt" aria-label="Замечания для ИИ" rows="8" readonly></textarea>`,
      button('copy-ai','Скопировать замечания','file')+button('ai','Вставить ответ','plus'));
    $('#ai-prompt').value='Исправь предыдущий документ по замечаниям «Листа». Сохрани корректные данные. Если нужны факты, спроси меня. Верни полный исправленный JSON одним блоком.\n'+messages.join('\n');
    return;
  }
  if (action === 'copy-ai') {
    const prompt = $('#ai-prompt');
    prompt.select();
    try { await navigator.clipboard.writeText(prompt.value); target.textContent = 'Скопировано'; }
    catch { target.textContent = 'Скопируйте выделенный текст'; }
    return;
  }
  if (action === 'home') {
    event.preventDefault();
    goHome();
    return;
  }
  if (!doc && !['new', 'documents', 'close', 'template', 'demo', 'open-report', 'delete-report', 'confirm-delete-report', 'import', 'theme'].includes(action)) return;
  const result = doc && locate(target.closest('[data-block]')?.dataset.block);
  const block = result?.block;
  try {
    switch (action) {
      case 'norm': await checkNorm(); break;
      case 'norm-close': clearNorm(); break;
      case 'norm-jump': if(normResult)jumpNorm(normResult.issues[Number(target.dataset.n)]); break;
      case 'norm-undo':
      case 'norm-fix': {
        const fix=action==='norm-fix';
        const edits=fix?normResult?.fixes:undoSpacing;
        if(!edits?.length)break;
        for(const edit of edits)edit.block[edit.key]=fix?edit.value:edit.old;
        changed();
        await checkNorm(fix?edits:[]);
        break;
      }
      case 'new': chooseTemplate(); break;
      case 'documents': await showDocuments(); break;
      case 'metadata': metadataDialog(); break;
      case 'close': dialog.close(); break;
      case 'template':
      case 'demo': {
        const demo = action === 'demo';
        const next = makeDocument(demo ? 'lab' : target.dataset.template, demo);
        if (dialog.open) dialog.close();
        updateDocument(next);
        break;
      }
      case 'delete-report': confirmDeleteReport(target); break;
      case 'confirm-delete-report': {
        target.disabled = true;
        try {
          await deleteReport(target.dataset.id);
        } catch {
          target.disabled = false;
          const error = dialog.querySelector('[role=alert]');
          error.textContent = 'Не удалось удалить черновик. Попробуйте ещё раз.';
          error.hidden = false;
          break;
        }
        if (dialog.open && target.isConnected) await showDocuments();
        break;
      }
      case 'open-report': {
        const report = await getReport(target.dataset.id);
        if (!report) throw new Error('Отчёт не найден.');
        const next = readDocument(report.doc);
        dialog.close();
        const section = getPreference('section:' + report.key);
        updateDocument(next, report.key, section);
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
      case 'navigate': navigate(target.dataset.id); break;
      case 'prepend-section': insertBlock('section', {blocks:doc.blocks, position:0, parent:null}); break;
      case 'new-root': appendBlock('section', 'root'); break;
      case 'append': appendBlock(target.dataset.type, target.closest('[data-parent]').dataset.parent); break;
      case 'insert': {
        const type = insertType.value;
        insertBlock(type === 'subsection' ? 'section' : type, insertionPosition(type));
        break;
      }
      case 'edit': {
        const returning = view === 'preview';
        view = 'edit';
        applyView();
        if (returning) (blockElement(active) || editor).scrollIntoView({ block: 'start' });
        break;
      }
      case 'preview': view = 'preview'; applyView(); break;
      case 'remove': if (result) removeBlock(result); break;
      case 'move': if (result) moveBlock(result, Number(target.dataset.step)); break;
      case 'text-edit':
      case 'text-done': if (block) editText(block.id, action === 'text-edit'); break;
      case 'formula-help':
        formulaHelp(target.closest('[data-block]'), block.mode, target.getAttribute('aria-expanded') !== 'true');
        break;
      case 'example': {
        const input = target.closest('[data-block]').querySelector('.formula-input');
        const example = target.textContent;
        if (input.value.length + example.length - (input.selectionEnd - input.selectionStart) > input.maxLength) {
          notice('Формула превышает 4000 символов.');
          break;
        }
        input.setRangeText(example, input.selectionStart, input.selectionEnd, 'end');
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.focus();
        break;
      }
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
      case 'body-pdf':
      case 'sheets-pdf':
        $('#export-menu').open = false;
        await print(action==='body-pdf'?'body':'sheets');
        break;
      case 'docx': {
        $('#export-menu').open = false;
        validateFormulas();
        const bytes=buildWord(await getPaper());
        if (bytes.length>20*1024*1024) notice('DOCX превышает 20 МБ. Уменьшите изображения перед сдачей.');
        download(bytes,'.docx','application/vnd.openxmlformats-officedocument.wordprocessingml.document');
        break;
      }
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

insertType.addEventListener('change', () => { if (doc) renderInsertContext(); });

for (const eventName of ['focusin', 'click']) {
  editor.addEventListener(eventName, event => {
    const node = event.target.closest('[data-block]');
    if (!node) return;
    selectBlock(node.dataset.block);
    if (eventName === 'click' && !event.target.closest('button,input,textarea,select,label,a,[role=button]')) {
      node.focus({ preventScroll: true });
    }
  });
}

editor.addEventListener('keydown', event => {
  if (event.defaultPrevented) return;
  if (event.key === 'Delete' && !event.repeat && !event.isComposing && !event.altKey &&
      !event.ctrlKey && !event.metaKey && !event.shiftKey && event.target.matches('[data-block][data-selected]')) {
    event.preventDefault();
    removeBlock(locate(event.target.dataset.block));
    return;
  }
  if (event.key === 'Enter' && (event.ctrlKey || event.metaKey) && event.target.matches('input, textarea')) {
    const node = event.target.closest('[data-block]');
    if (!node) return;
    event.preventDefault();
    if (event.target.dataset.field === 'text') editText(node.dataset.block, false);
    else node.focus();
    return;
  }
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
    target.closest('.section-name').setAttribute('aria-label', sectionName(block));
    index = documentIndex(doc);
    renderOutline();
    renderSelection();
  } else if (fieldName === 'code') {
    block.text = value;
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
  if (fieldName === 'a3') {
    block.a3 = target.checked;
    changed(false);
    return;
  }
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
    const article = target.closest('[data-block]');
    if (!article.querySelector('.formula-help').hidden) formulaHelp(article, block.mode, true);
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
    notice('Документ открыт.');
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

const degreePanel=$('#department');
degreePanel.addEventListener('input',event=>{
  const target=event.target;
  const {iuField,sheet}=target.dataset;
  if(iuField) doc.iu3[iuField]=target.value;
  else if(sheet!=null) doc.iu3.sheets[Number(sheet)].caption=target.value;
  else return;
  degreePanel.querySelector('.iu-result').hidden=true;
  changed(false);
});
degreePanel.addEventListener('focusout',event=>{
  if(view==='preview' && event.target.matches('[data-iu-field],[data-sheet]')) updatePreview();
});
degreePanel.addEventListener('change',async event=>{
  const {upload,row}=event.target.dataset;
  if(!upload || !event.target.files?.[0]) return;
  const data=doc.iu3, sheet=data.sheets[row];
  try {
    const src=await imageData(event.target.files[0]);
    if(data!==doc?.iu3) return;
    if(upload==='forms') data.forms[row]=src;
    else sheet.src=src;
    changed();
  } catch(error) {notice(error.message);}
});
degreePanel.addEventListener('click',async event=>{
  const button=event.target.closest('[data-iu]');
  if(!button) return;
  const {iu,type,row}=button.dataset;
  const i=Number(row), {sheets,forms}=doc.iu3;
  if(iu==='check') {
    const result=degreePanel.querySelector('.iu-result');
    result.hidden=false;
    result.textContent='Подсчёт страниц…';
    try {validateFormulas(); result.textContent=inspectDegree(doc,await getPaper());}
    catch(error) {result.textContent=error.message;}
    return;
  }
  if(iu==='clear') {
    if(type==='forms') forms[i]='';
    else sheets[i].src='';
  }
  if(iu==='add') sheets.push({caption:'',src:''});
  if(iu==='up'||iu==='down'){
    const j=i+(iu==='up'?-1:1);
    if(!sheets[j])return;
    [sheets[i],sheets[j]]=[sheets[j],sheets[i]];
  }
  changed();
});
function start() {
  setSidebar(getPreference('sidebar') !== 'collapsed');
  if (getPreference('theme') === 'dark') changeTheme();
  const params=new URLSearchParams(location.search);
  const backTop=$('#back-top');
  const updateTop=()=>{ backTop.hidden=window.scrollY<240; };
  window.addEventListener('scroll',updateTop,{passive:true});
  backTop.onclick=()=>window.scrollTo({top:0,behavior:'instant'});
  updateTop();
  if(params.has('authors')){
    $('.start-main').hidden=true;
    $('#authors').hidden=false;
    $('#authors-link').hidden=true;
    document.title='Авторы — Лист';
  } else if(params.has('ai'))openAI(params.get('ai'));
}
start();
