import './norm.mjs';
import './storage.mjs';
import './pdf-title.mjs';
import {testVR} from './vr.mjs';
import './drag.mjs';
import { formulaExamples } from '../formula.mjs';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';

const temp = await mkdtemp(join(tmpdir(), 'list-browser-'));
const chrome = process.env.CHROME || 'google-chrome';
const types = { html: 'text/html', mjs: 'text/javascript', css: 'text/css', svg: 'image/svg+xml', webp:'image/webp' };
const server = createServer(async (request, response) => {
  const match = /^\/Hakaton-ASM\/(?:([a-z-]+\.(?:html|mjs|css|svg|webp)|authors\/[a-z]+\.webp))?$/.exec(request.url.split("?")[0]);
  if (!match) {
    response.writeHead(404).end();
    return;
  }
  const file = match[1] || 'index.html';
  try {
    const data = await readFile(new URL('../' + file, import.meta.url));
    response.writeHead(200, { 'Content-Type': types[file.split('.').at(-1)] + '; charset=utf-8' }).end(data);
  } catch {
    response.writeHead(404).end();
  }
});
server.listen(0, '127.0.0.1');
await once(server, 'listening');

const browser = spawn(chrome, [
  '--headless', '--enable-unsafe-swiftshader', '--no-sandbox', '--disable-dev-shm-usage', '--no-first-run',
  '--remote-debugging-port=0', '--user-data-dir=' + temp, 'about:blank'
]);
let socket;
try {
  let stderr = '';
  browser.stderr.on('data', chunk => { stderr += chunk; });
  const errors = [];
  browser.on('error', error => errors.push(error));
  await waitFor(() => {
    if (errors.length) throw errors[0];
    return /DevTools listening on (ws:\/\/[^\s]+)/.exec(stderr);
  });
  const endpoint = /DevTools listening on (ws:\/\/[^\s]+)/.exec(stderr)[1];
  const targets = await (await fetch(new URL('/json/list', endpoint.replace('ws:', 'http:')))).json();
  socket = new WebSocket(targets.find(target => target.type === 'page').webSocketDebuggerUrl);
  await once(socket, 'open');

  let requestId = 0;
  const responses = new Map();
  socket.addEventListener('message', ({ data }) => {
    const response = JSON.parse(data);
    responses.get(response.id)?.(response);
  });
  function send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = ++requestId;
      responses.set(id, response => {
        responses.delete(id);
        if (response.error) reject(new Error(response.error.message));
        else resolve(response.result);
      });
      socket.send(JSON.stringify({ id, method, params }));
    });
  }
  async function evaluate(expression) {
    const reply = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (reply.exceptionDetails) throw new Error(reply.exceptionDetails.exception?.description || reply.exceptionDetails.text);
    return reply.result.value;
  }
  const click = selector => evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`);
  const query = expression => evaluate(expression);
  async function fill(selector, value, event = 'input') {
    await evaluate(`(() => {
      const input = document.querySelector(${JSON.stringify(selector)});
      input.value = ${JSON.stringify(value)};
      input.dispatchEvent(new Event(${JSON.stringify(event)}, { bubbles: true }));
    })()`);
  }

  await send('Page.enable');
  await send('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/Hakaton-ASM/` });
  await waitFor(() => query("document.readyState === 'complete' && document.querySelector('#start-screen [data-icon=plus] svg') !== null"));
  assert.equal(await query("document.querySelector('.app-shell').hidden"), true);
  assert.equal(await query("document.querySelector('#editor').textContent"), '');
  for (const width of [360, 768, 1440]) {
    await send('Emulation.setDeviceMetricsOverride', {width,height:800,deviceScaleFactor:1,mobile:false});
    assert(await query("document.documentElement.scrollWidth <= innerWidth && document.querySelectorAll('.start-links button').length===4"));
  }
  await send('Emulation.clearDeviceMetricsOverride');
  await click('#authors-link');
  await waitFor(()=>query("document.querySelector('#authors')?.hidden===false"));
  assert.equal(await query("document.querySelectorAll('#authors article').length"),5);
  assert.equal(await query("document.querySelectorAll('#authors img').length"),4);
  await waitFor(()=>query("Array.from(document.querySelectorAll('#authors img')).every(i=>i.naturalWidth>0)"));
  await evaluate("window.scrollTo({top:900,behavior:'instant'})");
  await waitFor(()=>query("!document.querySelector('#back-top').hidden"));
  await click('#back-top');
  await waitFor(()=>query('window.scrollY===0'));
  await click('#authors nav a');
  await waitFor(()=>query("document.querySelector('.start-main')?.hidden===false && document.querySelector('#start-screen [data-icon=plus] svg') !== null"));
  await click('[data-action=ai]');
  await click('#mcp-tab');
  assert(await query("!document.querySelector('#mcp-panel').hidden && document.querySelector('.modal-footer').hidden"));
  await click('#chat-tab');
  assert(await query("!document.querySelector('#chat-panel').hidden && !document.querySelector('.modal-footer').hidden"));
  assert(await query("document.querySelector('#ai-prompt').value.includes('llms.txt')"));
  await click('dialog [data-action=close]');
  await click('#start-screen [data-action=new]');
  assert.equal(await query("document.querySelectorAll('.template-card').length"), 7);
  await click('#dialog [data-action=close]');
  await click('#start-screen [data-action=demo]');
  await waitFor(() => query("document.querySelector('#document-title')?.textContent.includes('RC-цепи')"));
  await testVR(query,click);
  await evaluate(`(async()=>{
    const {makeDocument}=await import('./model.mjs');
    const {makePaper}=await import('./paper.mjs');
    const {buildWord}=await import('./word.mjs');
    const doc=makeDocument('rpz');
    doc.blocks[0].blocks[0].text='Цель исследования.';
    doc.blocks.at(-1).title='Приложение';
    doc.blocks.at(-2).blocks[0].text='[1] Проверка источника.';
    const root=await makePaper(doc);
    const pages=[...root.querySelectorAll('.paper-page')];
    const toc=pages[2];
    if(!pages[1].textContent.includes('Реферат') || !toc.querySelector('.print-toc-title'))throw Error('Front matter');
    if(root.textContent.includes('Основная часть')||!toc.textContent.includes('ПРИЛОЖЕНИЕ А'))throw Error('Headings');
    if(toc.textContent.includes('Реферат') || toc.querySelector('.print-toc-page').textContent!=='4')throw Error('Abstract in TOC');
    const xml=new TextDecoder().decode(buildWord(root));
    if(xml.includes('Реферат') || !xml.includes('РЕФЕРАТ'))throw Error('Word abstract');
    for(const row of toc.querySelectorAll('.print-toc-row')){
      const page=pages[Number(row.lastChild.textContent)-1];
      if(!page?.textContent.includes(row.firstChild.textContent))throw Error('TOC '+row.textContent);
    }
    const {inspectLayout}=await import('./norm.mjs');
    const review={issues:[]};
    inspectLayout(doc,root,1024,review);
    if(review.issues.length||!review.summary.endsWith('— 1'))throw Error(JSON.stringify(review));
    const broken=root.cloneNode(true);
    broken.insertBefore(broken.children[2],broken.children[1]);
    broken.querySelector('.print-toc-page').textContent='99';
    [...broken.querySelectorAll('.print-paragraph')].find(p=>p.textContent.includes('Проверка источника')).textContent='Проверка источника.';
    inspectLayout(doc,broken,1024,review);
    for(const warning of ['порядок','номер источника','Номер страницы'])if(!review.issues.some(x=>x.message.includes(warning)))throw Error(warning);
    const xml=new TextDecoder().decode(buildWord(root));
    if(!xml.includes('1. Проверка источника.')||!xml.includes('ПРИЛОЖЕНИЕ А')||xml.includes('ОСНОВНАЯ ЧАСТЬ')) throw Error('Coursework DOCX');
  })()`);

  assert(await query("!document.querySelector('[data-action=docx]').hidden"));
  const caption='.kind-figure [data-field=caption]';
  const original=await query("document.querySelector('.kind-figure [data-field=caption]').value");
  await fill(caption,'  '+original);
  await click('[data-action=norm]');
  await waitFor(()=>query("!!document.querySelector('[data-action=norm-fix]')"));
  assert(await query("!!document.querySelector('.kind-figure[data-norm]') && !!document.querySelector('#outline [data-norm]')"));
  await query("Array.from(document.querySelectorAll('.norm-list button')).find(b=>b.textContent.includes('Лишние пробелы')).click()");
  assert(await query("!!document.querySelector('.kind-figure[data-selected]')"));
  await click('[data-action=norm-fix]');
  await waitFor(()=>query("!!document.querySelector('[data-action=norm-undo]')"));
  assert.equal(await query("document.querySelector('.kind-figure [data-field=caption]').value"),original);
  await click('[data-action=norm-undo]');
  assert.equal(await query("document.querySelector('.kind-figure [data-field=caption]').value"),'  '+original);
  await fill(caption,original);
  assert(await query("document.querySelector('#norm-panel').hidden && !document.querySelector('[data-norm]')"));
  await evaluate("window.scrollTo(0,0)");
  await evaluate(`(async()=>{
    const {makeDocument,TEMPLATES}=await import('./model.mjs');
    const {makePaper}=await import('./paper.mjs');
    const {buildWord}=await import('./word.mjs');
    for(const id of Object.keys(TEMPLATES)){
      const sample=makeDocument(id,id==='lab');
      sample.meta.author='Иванов И. И.';
      const bytes=buildWord(await makePaper(sample));
      const data=new TextDecoder().decode(bytes);
      if(!data.includes('Иванов И. И.') || !data.includes('w:footer="709"'))throw Error(id);
      if(id==='lab'&&!data.includes('w:trHeight w:val="454" w:hRule="atLeast"'))throw Error('Row height');
    }
  })()`);
  assert(await query("document.querySelector('.workspace-bar').getBoundingClientRect().height <= 44"));
  assert.equal(await query("getComputedStyle(document.documentElement).overscrollBehaviorY"), 'none');
  assert.equal(await query("document.querySelector('.document-art')"), null);

  const sidebarToggle = '[data-action=sidebar]';
  const sidebarWidth = "document.querySelector('.sidebar-slot').getBoundingClientRect().width";
  assert.equal(await query("document.querySelector('#sidebar').inert"), false);
  const openWidth = await query(sidebarWidth);
  assert(openWidth > 100);
  await click(sidebarToggle);
  assert.equal(await query("document.querySelector('#sidebar').inert"), true);
  assert.equal(await query("document.querySelector('.app-shell').dataset.sidebar"), 'collapsed');
  await waitFor(async () => await query(sidebarWidth) < 1);
  await click(sidebarToggle);
  assert.equal(await query("document.querySelector('#sidebar').inert"), false);
  await waitFor(async () => await query(sidebarWidth) >= openWidth - 1);

  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: false });
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  assert(await query("document.documentElement.scrollWidth <= innerWidth"));
  await click('.workspace .theme-button');
  assert.equal(await query("document.documentElement.dataset.theme"),'dark');
  const tableColors = () => query(`new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => {
    const cell = document.querySelector('.table-editor th');
    const input = getComputedStyle(cell.querySelector('input'));
    resolve([getComputedStyle(cell).backgroundColor, input.backgroundColor, input.color]);
  })))`);
  assert.deepEqual(await tableColors(), ['rgb(42, 52, 84)', 'rgba(0, 0, 0, 0)', 'rgb(233, 233, 240)']);
  await click('.workspace .theme-button');
  assert.deepEqual(await tableColors(), ['rgb(237, 242, 255)', 'rgba(0, 0, 0, 0)', 'rgb(26, 26, 31)']);
  for (const width of [320,390,680,820,1280]) {
    await send('Emulation.setDeviceMetricsOverride', {width,height:844,deviceScaleFactor:1,mobile:false});
    await click('#export-menu summary');
    const result = await query(`(() => {
      const panel=document.querySelector('.menu-panel').getBoundingClientRect();
      const bounds=document.querySelector('.workspace-bar').getBoundingClientRect();
      const norm=document.querySelector('[data-action=norm]').getBoundingClientRect();
      return {width:document.documentElement.scrollWidth, left:panel.left, right:panel.right, norm:norm.right, toolbar:bounds.right};
    })()`);
    assert(result.left>=0 && result.right<=width && result.norm<=result.toolbar+1 && result.width<=width,
      'Layout at '+width+'px '+JSON.stringify(result));
    await evaluate("document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}))");
    assert.equal(await query("document.querySelector('#export-menu').open"),false);
  }
  await send('Emulation.setDeviceMetricsOverride', {width:390,height:844,deviceScaleFactor:1,mobile:false});
  const sidebarHeight = "document.querySelector('.sidebar-slot').getBoundingClientRect().height";
  assert(await query(sidebarHeight) > 40);
  await click(sidebarToggle);
  await waitFor(async () => await query(sidebarHeight) < 1);
  await click(sidebarToggle);
  await send('Emulation.clearDeviceMetricsOverride');
  await send('Emulation.setEmulatedMedia', { features: [] });
  assert.equal(await query("document.querySelectorAll('.kind-formula math').length"), 1);
  assert.equal(await query("document.querySelectorAll('#editor .notebook-section').length"), 7);
  assert.equal(await query("document.querySelectorAll('#editor .kind-figure, #editor .kind-table').length"), 2);
  assert.equal(await query("document.querySelectorAll('#outline [style*=\"4\"]').length"), 1);
  await click('[data-action=formula-help]');
  assert.equal(await query("document.querySelectorAll('.formula-help:not([hidden]) button').length"), formulaExamples.simple.length);
  await evaluate("document.querySelector('.formula-input').select()");
  await click('.formula-help button');
  assert.equal(await query("document.querySelector('.formula-input').value"), 'sum(i=1,n,a_i)');
  await fill('[data-field=mode]', 'latex', 'change');
  await fill('[data-field=expression]', 'A=\\begin{pmatrix}a&b\\\\c&d\\end{pmatrix}');
  assert.equal(await query("document.querySelectorAll('.kind-formula math mtd').length"),4);
  assert(await query("document.querySelector('.formula-help').textContent.includes('frac')"));
  await fill('[data-field=mode]', 'simple', 'change');
  await click('[data-action=formula-help]');
  await fill('[data-field=expression]', 'sum(i=1,n,(a*b)/(g*h))');
  assert.equal(await query("document.querySelectorAll('.kind-formula math mfrac').length"), 1);
  await click('[data-action=detect-variables]');
  assert(await query("Array.from(document.querySelectorAll('[data-field=variable-symbol]')).some(e => e.value === 'g')"));
  await click('.kind-formula');
  await fill('#insert-type', 'code', 'change');
  await click('[data-action=insert]');
  assert(await query("document.querySelector('.kind-formula').nextElementSibling.matches('.kind-code[data-selected]')"));
  assert(await query("document.querySelector('.kind-code').classList.contains('block-enter')"));
  await click('.kind-code [data-action=move][data-step="-1"]');
  assert(await query("document.querySelector('.kind-code').nextElementSibling.matches('.kind-formula')"));
  await click('.kind-code [data-action=move][data-step="1"]');
  assert(await query("document.querySelector('.kind-formula').nextElementSibling.matches('.kind-code')"));
  const snippet = 'if (x < 2) {\n    print(x);\n}';
  await fill('[data-field=code]', snippet);
  await evaluate("document.querySelector('[data-field=code]').dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, ctrlKey: true, key: 'Enter' }))");
  assert(await query("document.activeElement.matches('.kind-code[data-selected]')"));
  await evaluate("window.testFormula = document.querySelector('.kind-formula')");

  await evaluate("Array.from(document.querySelectorAll('#outline button')).find(e => e.textContent.includes('Результаты моделирования')).click()");
  assert(await query("document.querySelector('.kind-formula') === window.testFormula"));
  assert(await query("document.querySelector('[data-selected] input[data-field=section-title]').value.includes('Результаты моделирования')"));
  await click('[data-field=a3]');
  await fill('[data-field=rows]', '100', 'change');
  await fill('[data-field=cell][data-row="99"][data-col="1"]', 'КОНЕЦ ТАБЛИЦЫ');
  await waitFor(() => query("document.querySelector('#save-status')?.dataset.state === 'saved'"));
  await click('[data-action=preview]');
  await waitFor(() => query("document.querySelectorAll('#preview-pane .print-table').length > 1"));
  assert.equal(await query("document.querySelector('#preview-pane .print-code').textContent"), snippet);
  assert.equal(await query("document.querySelectorAll('#preview-pane .paper-a3').length"), 1);
  assert(await query("document.querySelector('#preview-pane .paper-a3 img').clientWidth > 1500"));
  assert(await query("document.querySelector('#preview-pane .paper-a3 figcaption').textContent.includes('Рисунок 1')"));
  assert.equal(await query("Array.from(document.querySelectorAll('#preview-pane .print-table')).reduce((n, table) => n + table.querySelectorAll('tbody tr').length, 0)"), 99);
  assert(await query("Array.from(document.querySelectorAll('#preview-pane .print-table')).slice(1).every(table => table.textContent.includes('Продолжение таблицы 1') && table.querySelector('thead th').textContent.length > 0)"));
  assert(await query("document.querySelector('#preview-pane').textContent.includes('КОНЕЦ ТАБЛИЦЫ')"));
  assert.equal(await query("document.querySelectorAll('#preview-pane .print-toc-row').length"), 7);
  assert(await query("document.querySelector('#preview-pane .print-institution-fields').textContent.includes('ФАКУЛЬТЕТ')"));
  assert.equal(await query("document.querySelectorAll('#preview-pane .print-emblem').length"), 1);
  assert.equal(await query("document.querySelector('#preview-pane .print-emblem').naturalWidth"), 255);
  assert(await query("Array.from(document.querySelectorAll('#preview-pane .paper-content')).every(page => page.scrollHeight <= page.clientHeight + 1)"));

  // Start the gesture on the A4 content itself, inside the horizontal scroller.
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await send('Emulation.setTouchEmulationEnabled', { enabled: true });
  await evaluate("document.querySelector('.paper-page').scrollIntoView({block:'start',behavior:'instant'})");
  await delay(350);
  assert(await query("!!document.elementFromPoint(200,580).closest('.paper-page')"));
  const before = await query('scrollY');
  for (const y of [580,530,480,430,380,330,280]) {
    await send('Input.dispatchTouchEvent', { type: y === 580 ? 'touchStart' : 'touchMove', touchPoints: [{x:200,y}] });
    await delay(30);
  }
  await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await waitFor(async () => await query('scrollY') > before + 100);
  await send('Emulation.setTouchEmulationEnabled', { enabled: false });
  await send('Emulation.clearDeviceMetricsOverride');

  await evaluate('window.print = () => { window.__printed = document.title; }');
  await click('[data-action=pdf]');
  await waitFor(() => query('window.__printed'));
  assert.equal(await query('window.__printed'),'Лабораторная работа — Исследование переходного процесса в RC-цепи');
  assert.notEqual(await query('document.title'),await query('window.__printed'));
  await evaluate("document.title = 'LIST_BROWSER_HEADER'");
  const pdf = await send('Page.printToPDF', {
    preferCSSPageSize: true,
    printBackground: true,
    displayHeaderFooter: true,
  });
  const bytes = Buffer.from(pdf.data, 'base64');
  assert(bytes.subarray(0, 5).equals(Buffer.from('%PDF-')));
  assert(bytes.length > 10000);
  if (process.env.PDF_OUTPUT) await writeFile(process.env.PDF_OUTPUT, bytes);

  await click(sidebarToggle);
  await send('Page.reload');
  await waitFor(() => query("document.readyState === 'complete' && !document.querySelector('#start-screen').hidden"));
  assert.equal(await query("document.querySelector('#editor').textContent"), '');
  assert.equal(await query("document.querySelector('.app-shell').hidden"), true);
  await click('#start-screen [data-action=documents]');
  await waitFor(() => query("document.querySelector('[data-action=open-report]') !== null"));
  await click('[data-action=open-report]');
  await waitFor(() => query("document.querySelector('[data-field=cell][data-row=\"99\"][data-col=\"1\"]')?.value === 'КОНЕЦ ТАБЛИЦЫ'"));
  assert.equal(await query("document.querySelector('[data-field=code]').value"), snippet);
  assert(await query("document.querySelector('[data-field=a3]').checked"));
  assert.equal(await query("document.querySelector('#sidebar').inert"), true);
  await click(sidebarToggle);
  await evaluate("Array.from(document.querySelectorAll('#outline .outline-link')).find(e => e.textContent.includes('Введение')).click()");
  await fill('#insert-type', 'subsection', 'change');
  await click('[data-action=insert]');
  assert(await query("document.querySelector('[data-selected]').closest('.notebook-section').matches('[data-level=\"2\"]')"));
  assert(await query("document.querySelector('[data-selected]').closest('.notebook-section').previousElementSibling === null"));
  await click('.notebook-section[data-level="2"]:has(> [data-selected]) > .section-content > .compact-insert [data-type=text]');
  assert(await query("document.querySelector('.kind-text[data-selected]').parentElement.closest('.notebook-section').matches('[data-level=\"2\"]')"));
  await fill('#insert-type', 'section', 'change');
  await click('[data-action=insert]');
  assert(await query("document.querySelector('[data-selected]').closest('.notebook-section').previousElementSibling.matches('[data-level=\"2\"]')"));
  await click('.sidebar [data-action=new]');
  assert.equal(await query("document.querySelectorAll('.template-card').length"), 7);
  await click('[data-template=nir]');
  assert(await query("document.querySelector('#outline').textContent.includes('Реферат')"));
  await click('.breadcrumbs [data-action=home]');
  assert.equal(await query("document.querySelector('#editor').textContent"), '');
  await evaluate(`(() => {
    window.__pickerOpened = false;
    document.querySelector('#import-file').click = () => { window.__pickerOpened = true; };
  })()`);
  await click('#start-screen [data-action=import]');
  assert.equal(await query('window.__pickerOpened'), true);
  await evaluate(`import('./model.mjs').then(({ makeDocument }) => {
    const report = makeDocument('lab');
    report.meta.title = 'Импортированный отчёт';
    const transfer = new DataTransfer();
    transfer.items.add(new File([JSON.stringify(report)], 'demo.list.json', { type: 'application/json' }));
    const field = document.querySelector('#import-file');
    field.files = transfer.files;
    field.dispatchEvent(new Event('change'));
  })`);
  await waitFor(() => query("document.querySelector('#document-title').textContent === 'Импортированный отчёт'"));
  assert.equal(await query("document.querySelector('#start-screen').hidden"), true);
  await click('.breadcrumbs [data-action=home]');
  await click('#start-screen [data-action=demo]');
  await send('Emulation.setDeviceMetricsOverride', {width:1280,height:900,deviceScaleFactor:1,mobile:false});
  await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
  await delay(150);
  const targetPoint = selector => query(`(() => {
    const node = document.querySelector(${JSON.stringify(selector)});
    node.scrollIntoView({block:'center',behavior:'instant'});
    const r = node.getBoundingClientRect();
    return {x:Math.round(r.left+34),y:Math.round(r.top+r.height/2)};
  })()`);
  const press = point => send('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',buttons:1,clickCount:1,...point});
  const release = point => send('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',buttons:0,clickCount:1,...point});
  const del = () => send('Input.dispatchKeyEvent',{type:'rawKeyDown',key:'Delete',code:'Delete',windowsVirtualKeyCode:46});
  async function dragToOutline(selector,label) {
    const from = await targetPoint(selector);
    const to = await query(`(() => {
      const r = [...document.querySelectorAll('.outline-link')].find(e=>e.textContent.includes(${JSON.stringify(label)})).getBoundingClientRect();
      return {x:Math.round(r.left+40),y:Math.round(r.top+r.height/2)};
    })()`);
    await press(from);
    await send('Input.dispatchMouseEvent',{type:'mouseMoved',button:'left',buttons:1,...to});
    assert(await query("!!document.querySelector('.outline-link[data-drop=inside]')"));
    await release(to);
  }
  await dragToOutline('.kind-formula .block-header','Заключение');
  assert(await query("!!document.querySelector('#editor > section:last-of-type .kind-formula[data-selected]')"));
  await dragToOutline('#editor > section:last-of-type > header','Введение');
  assert(await query("!!document.querySelector('#editor > section:first-of-type section[data-level=\"2\"] .kind-formula')"));
  await del();
  assert(await query("document.querySelector('dialog').open"));
  await click('dialog [data-action=close]');
  await evaluate("document.querySelector('.formula-input').focus()");
  await del();
  assert(await query("!!document.querySelector('.kind-formula')"));
  const point = await targetPoint('.kind-formula .block-header');
  await press(point);
  await release(point);
  await del();
  assert(await query("!document.querySelector('.kind-formula')"));
  await click('.sidebar [data-action=new]');
  await click('[data-template=manual]');
  assert(await query("document.querySelector('#outline').textContent.includes('Критерии оценивания')"));
  await click('[data-action=metadata]');
  await fill('dialog [name=title]','Методы измерения');
  await fill('dialog [name=author]','Смирнова А. А.');
  await fill('dialog [name=group]','студентов 3-го курса');
  await fill('dialog [name=course]','Электротехника');
  await click('dialog [type=submit]');
  await click('.document-start');
  await fill('[data-selected] input[data-field=section-title]','Предисловие');
  assert(await query("document.querySelector('#editor > :first-child input').value === 'Предисловие'"));
  await delay(120);
  async function toStart(source, destination) {
    const from = await targetPoint(source);
    await press(from);
    await send('Input.dispatchMouseEvent',{type:'mouseMoved',button:'left',buttons:1,x:from.x+15,y:from.y});
    const to = await query(`(() => {
      const r=document.querySelector(${JSON.stringify(destination)}).getBoundingClientRect();
      return {x:Math.round(r.left+r.width/2),y:Math.round(r.top+r.height/2)};
    })()`);
    await send('Input.dispatchMouseEvent',{type:'mouseMoved',button:'left',buttons:1,...to});
    assert(await query("!!document.querySelector('[data-document-start][data-drop=inside]')"));
    await release(to);
  }
  await toStart('#editor > section:nth-child(2) > header','.document-start');
  assert(await query("document.querySelector('#editor > :first-child input').value === 'Введение'"));
  assert.equal(await query("document.querySelectorAll('#editor > :first-child section').length"),2);
  await toStart('#editor > section:last-of-type .block-header','.start-shortcut');
  assert(await query("document.querySelector('#editor > :first-child').matches('.kind-text')"));
  await click('[data-action=preview]');
  await waitFor(()=>query("!!document.querySelector('#preview-pane .print-authors')"));
  const cover = await query("document.querySelector('#preview-pane .print-titlepage').textContent");
  for (const field of ['автономное','МЕТОДИЧЕСКИЕ УКАЗАНИЯ','Методы измерения','Смирнова А. А.','Электротехника','Для студентов 3-го курса']) assert(cover.includes(field));
  assert(!cover.includes('Подпись') && !cover.includes('бюджетное'));
  assert.equal(await query("document.querySelector('.print-authors p').textContent"),'Составил');
  await click('[data-action=edit]');
  await click('[data-action=metadata]');
  await click('[data-action=add-author]');
  await fill('.author-row:last-child input','Иванов Б. Б.');
  await click('[data-action=add-author]');
  await click('.author-row:last-child [data-action=remove-author]');
  await click('dialog [type=submit]');
  await click('[data-action=preview]');
  await waitFor(()=>query("document.querySelector('#preview-pane .print-authors')?.textContent.includes('Иванов Б. Б.')"));
  assert.equal(await query("document.querySelector('#preview-pane .print-authors p').textContent"),'Составили');
  await click('.sidebar [data-action=new]');
  await click('[data-template=vkr]');
  assert.equal(await query("document.querySelectorAll('.iu-sheet').length"),8);
  await fill('[data-iu-field=abstract]','Цель работы — проверка шаблона.');
  await fill('[data-sheet="0"]','Архитектура');
  await evaluate(`import('./model.mjs').then(({makeDocument})=>{
    const src=makeDocument('lab',true).blocks[1].blocks[1].blocks[1].src;
    const dt=new DataTransfer();
    dt.items.add(new File([Uint8Array.from(atob(src.split(',')[1]),c=>c.charCodeAt(0))],'sheet.png',{type:'image/png'}));
    const input=document.querySelector('[data-upload=sheets]');
    input.files=dt.files;
    input.dispatchEvent(new Event('change',{bubbles:true}));
  })`);
  await waitFor(()=>query("!!document.querySelector('.iu-sheet img')"));
  await click('[data-iu=check]');
  await waitFor(()=>query("document.querySelector('.iu-result').textContent.includes('50')"));
  await click('[data-action=preview]');
  await waitFor(()=>query("!!document.querySelector('#preview-pane .degree-sheet')"));
  assert.equal(await query("document.querySelector('#preview-pane .summary-line').closest('.paper-page').querySelector('.paper-page-number').textContent"),'5');
  assert(await query("document.querySelector('#preview-pane .stamp-caption').textContent === 'Архитектура'"));
  assert(await query("document.querySelector('#preview-pane .paper-page:last-child').matches('.degree-sheet')"));
  assert(await query("document.querySelector('#preview-pane').textContent.includes('Перечень листов')"));
  const docx = await evaluate(`(async()=>{
    const {buildWord}=await import('./word.mjs');
    const {makePaper}=await import('./paper.mjs');
    const {makeDocument,makeBlock,readDocument}=await import('./model.mjs');
    const doc=makeDocument('vkr'), sample=makeDocument('lab',true);
    doc.blocks[0].blocks.push({...makeBlock('formula'),expression:'I=U/R'},makeBlock('table'),sample.blocks[1].blocks[1].blocks[1]);
    doc.blocks[3].blocks[0].text='Книга А.\\nКнига Б.';
    doc.iu3.sheets.forEach((s,i)=>{s.caption='Схема '+(i+1);s.src=sample.blocks[1].blocks[1].blocks[1].src;});
    const pages=await makePaper(readDocument(doc));
    const summary=pages.querySelector('.summary-line').textContent;
    if(!summary.includes('1 рисунок, 1 таблица, 2 источника')) throw Error(summary);
    const bytes=buildWord(pages);
    document.querySelector('#print-root').replaceChildren(pages);
    let s='';
    for(let i=0;i<bytes.length;i+=16000) s+=String.fromCharCode(...bytes.slice(i,i+16000));
    return btoa(s);
  })()`);
  if(process.env.PDF_OUTPUT) {
    await writeFile(process.env.PDF_OUTPUT+'.docx',Buffer.from(docx,'base64'));
    const output=await send('Page.printToPDF',{preferCSSPageSize:true,printBackground:true});
    await writeFile(process.env.PDF_OUTPUT+'.vkr.pdf',Buffer.from(output.data,'base64'));
  }
  await click('.sidebar [data-action=new]');
  await click('[data-template=nir7]');
  assert.equal(await query("document.querySelectorAll('.iu-sheet').length"),5);
  await fill('[data-iu-field=grade]','отлично');
  await click('[data-action=preview]');
  await waitFor(()=>query("document.querySelector('#preview-pane .grade-line')?.textContent.includes('отлично')"));
  assert.equal(await query("document.querySelectorAll('#preview-pane .form-page').length"),1);
  assert.equal(await query("document.querySelector('#preview-pane .paper-page:nth-child(3) .print-toc-title').textContent"),'Оглавление');
  await click('.sidebar [data-action=ai]');
  await fill('#ai-template','rpz','change');
  assert(await query(`document.querySelector('#ai-prompt').value.includes('"rpzType":"coursework"')`));
  await fill('#ai-reply','{"blocks":');
  await click('[data-action=ai-open]');
  assert(await query("document.querySelector('#ai-error').textContent.includes('JSON') && document.querySelector('#dialog').open"));
  const course={template:'rpz',meta:{title:'RC и LC фильтры на частоте 200 кГц'},blocks:[
    {type:'section',title:'Введение',blocks:[{type:'text',text:'Исследуем фильтры.'}]}]};
  await fill('#ai-reply','Ваш документ\n```json\n'+JSON.stringify(course)+'\n```\nЗаполните ФИО.');
  await click('[data-action=ai-open]');
  await waitFor(()=>query("!!document.querySelector('[data-action=norm-ai]')"));
  assert.equal(await query("document.querySelector('#document-title').textContent"),course.meta.title);
  await click('[data-action=norm-ai]');
  assert(await query("document.querySelector('#ai-prompt').value.includes('Заключение')"));
  await click('dialog [data-action=close]');
  const draftId = await query("localStorage.getItem('list:active')");
  await click('[data-action=home]');
  await click('#start-screen [data-action=documents]');
  const draft = `[data-action=open-report][data-id="${draftId}"]`;
  const trash = draft + ' + [data-action=delete-report]';
  await waitFor(()=>query(`!!document.querySelector('${trash}')`));
  const count = await query("document.querySelectorAll('.shelf-row').length");
  await click(trash);
  await click('dialog [data-action=documents]');
  await waitFor(()=>query(`!!document.querySelector('${trash}')`));
  await click(trash);
  await click('[data-action=confirm-delete-report]');
  await waitFor(()=>query(`document.querySelectorAll('.shelf-row').length === ${count-1} && !document.querySelector('${draft}')`));
  assert.equal(await query("localStorage.getItem('list:active')"),null);
  assert.equal(await query(`localStorage.getItem('list:section:${draftId}')`),null);
  await send('Page.reload');
  await waitFor(()=>query("document.readyState === 'complete' && !document.querySelector('#start-screen').hidden"));
  await click('#start-screen [data-action=documents]');
  await waitFor(()=>query("!!document.querySelector('.shelf-row')"));
  assert.equal(await query(`!!document.querySelector('${draft}')`),false);
  assert.equal(await query("document.querySelectorAll('.shelf-row').length"),count-1);
  console.log('Chrome passed: start screen, template picker, file import, notebook, sidebar, local draft restore, and PDF.');
} finally {
  socket?.close();
  if (browser.pid && browser.exitCode === null) {
    browser.kill();
    await once(browser, 'exit');
  }
  server.close();
  await rm(temp, { recursive: true, force: true, maxRetries: 3, retryDelay: 200 });
}

async function waitFor(condition) {
  for (let attempt = 0; attempt < 120; attempt++) {
    if (await condition()) return;
    await delay(100);
  }
  throw new Error('Timed out waiting for browser state.');
}
