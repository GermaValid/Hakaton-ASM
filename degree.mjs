import { iuProfile } from './model.mjs';
import { escapeHtml as esc } from './paper.mjs';

export function renderDegree(doc, panel) {
  const d=doc.iu3;
  document.querySelector('[data-action="docx"]').hidden=false;
  panel.hidden=!d;
  for (const action of ['body-pdf','sheets-pdf','latex']) {
    document.querySelector('[data-action="'+action+'"]').hidden=action==='latex'?!!d:!d;
  }
  if (!d) { panel.replaceChildren(); return; }
  const expanded=[...panel.querySelectorAll('details[open]')].map(e=>e.dataset.part);
  const v=doc.template==='vkr', spec=iuProfile(doc.template);
  const count=d.sheets.filter(s=>s.src).length;
  function upload(src,type,i,label) {
    return `<div class="iu-upload">
      <label>${src?'<img alt="" src="'+esc(src)+'">':''}<span>${esc(label)}</span>
      <input type="file" data-upload="${type}" data-row="${i}" accept="image/png,image/jpeg,image/webp"></label>
      ${src?`<button class="plain-button" data-iu="clear" data-type="${type}" data-row="${i}">Убрать</button>`:''}</div>`;
  }
  panel.innerHTML=`
    <div class="iu-status"><b>${v?'ВКР бакалавра':'НИР · 7 семестр'} / ИУ3</b>
      <span>РПЗ от ${spec.min} стр. · А3 загружено ${count} из ${spec.count}</span>
      <button class="plain-button" data-iu="check">Проверить комплект</button></div>
    <div class="iu-result" hidden role="status"></div>
    <details data-part="front"><summary>Бланки и аннотация</summary>
      <p>Загрузите каждую подписанную страницу как отдельное изображение. До загрузки в документе будет место для бланка. Подписанные страницы хранятся вместе с проектом. Не передавайте их в сторонний чат без согласия подписавших.</p>
      <div class="iu-forms">${spec.forms.map((name,i)=>upload(d.forms[i],'forms',i,name)).join('')}</div>
      ${v?'':'<label>Рекомендованная оценка на титульном листе<input data-iu-field="grade" value="'+esc(d.grade)+'" maxlength="24"></label>'}
      <h3>Аннотация ${v?'· страница 5':'· по желанию'}</h3>
      <p>Первое предложение со статистикой формируется при печати и в предпросмотре. Учитывается объём до конца списка источников.</p>
      <label>Ключевые слова<input data-iu-field="keywords" value="${esc(d.keywords)}" placeholder="Через запятую"></label>
      <label>Текст аннотации<textarea rows="4" data-iu-field="abstract" placeholder="Объект работы, цель, метод и результаты">${esc(d.abstract)}</textarea></label>
    </details>
    <details data-part="sheets"><summary>Графическая часть · листы А3 со штампом</summary>
      <p>Загрузите графику без рамки. Данные для подписей берутся из титульного листа. Печатаются только загруженные листы${v?', их названия попадают в последнее приложение':''}.</p>
      ${d.sheets.map((s,i)=>`<div class="iu-sheet">${upload(s.src,'sheets',i,'А3 · '+(i+1))}
        <input aria-label="Название листа ${i+1}" data-sheet="${i}" placeholder="Название листа" maxlength="110" value="${esc(s.caption)}">
        <button class="plain-button" data-iu="up" data-row="${i}" ${i?'':'disabled'} aria-label="Переместить лист выше">↑</button>
        <button class="plain-button" data-iu="down" data-row="${i}" ${i+1===d.sheets.length?'disabled':''} aria-label="Переместить лист ниже">↓</button></div>`).join('')}
      <button class="plain-button" data-iu="add">+ Ещё лист</button>
    </details>
    <details data-part="rules"><summary>Оформление и защита</summary>
      <p>Заголовок «Основная часть» объединяет разделы в редакторе и не печатается. Источники вводите по одному на строку, нумерация автоматическая. Образец для книги — Фамилия И.О. Заглавие. Город: Издательство, год. 120 с.</p>
      <p>А4 · Times New Roman, 14 пт · интервал 1,5 · абзац 1,25 см · поля 30/10/20/20 мм. Код программы поместите в приложение А.</p>
      ${v?`<p>Перед сдачей проверьте DOCX в актуальной версии <a href="https://vkr.bmstu.ru/" target="_blank" rel="noopener">TestVkr</a>. Нужно ноль замечаний. Подготовьте DOCX и PDF РПЗ до 20 МБ. На всех рисунках РПЗ суммарно до 1000 знаков, не более страницы на рисунок. Проверьте читаемость и ссылки на таблицы и рисунки.</p>
      <p>Фрагменты кода в основном тексте согласуйте с руководителем. Перед каждым нужен поясняющий абзац, суммарно до 5% объёма основного текста.</p>
      <p>Твёрдый переплёт с металлической скобой и корешком. Подшейте сложенные листы А3 после приложений. Акт нормоконтроля и направление вложите отдельно, диск закрепите на обложке. Рецензия по решению руководителя.</p>
      <p>Доклад 7 минут. Презентация из 9 слайдов, максимум 20, шрифт от 18 пт. Подготовьте 8 скреплённых экземпляров раздаточного материала.</p>`:
      `<p>Минимум 20 страниц без приложений, ориентир 25–30. Нужны подписанные титул с оценкой и задание, скоросшиватель, пустой файл, зачётная книжка. На каждом листе А3 нужны подписи студента и руководителя. Листы лучше не складывать до защиты.</p>
      <p>Доклад 5 минут с листами А3. Раскройте актуальность, задачу, обзор литературы, практическую часть и выводы.</p>`}
    </details>`;
  for(const detail of panel.querySelectorAll('details')) detail.open=expanded.includes(detail.dataset.part);
}

export function inspectDegree(doc,paper) {
  const d=doc.iu3, spec=iuProfile(doc.template), v=doc.template==='vkr';
  const pages=Number(paper.firstElementChild.dataset.pages);
  const sheets=d.sheets.filter(s=>s.src);
  const warnings=[];
  const need=(condition,message)=>{if(!condition) warnings.push(message);};
  need(pages>=spec.min,'Минимум '+spec.min+' страниц без приложений.');
  need(sheets.length>=spec.count,'Требуется не менее '+spec.count+' листов А3.');
  need(sheets.every(s=>s.caption.trim()),'Заполните названия листов А3.');
  need(d.forms.every(Boolean),'Загрузите подписанные бланки.');
  need(['title','author','supervisor','group',...(v?['reviewer']:[])].every(k=>doc.meta[k]?.trim()),'Заполните титульный лист'+(v?', включая нормоконтролёра.':'.'));
  need(v?d.abstract.trim():d.grade.trim(),v?'Напишите аннотацию.':'Укажите рекомендованную оценку.');
  need(+paper.firstElementChild.dataset.sources,'Заполните список источников.');
  const main=doc.blocks.find(b=>b.role==='body');
  need(main && (!v || main.blocks.filter(b=>b.type==='section').length===3),'Проверьте структуру основной части.');
  const refs=doc.blocks.findIndex(b=>b.role==='sources');
  need(refs>=0 && doc.blocks.findIndex(b=>b.role==='appendix')>refs,'После источников нужно приложение с кодом.');
  let code=0,text=0,unexplained=false;
  function scan(blocks) {
    blocks.forEach((b,i)=>{
      if(b.type==='section')scan(b.blocks);
      if(b.type==='text')text+=b.text.length;
      if(b.type==='code' && b.text.trim()) {
        code+=b.text.length;
        if(blocks[i-1]?.type!=='text' || !blocks[i-1].text.trim())unexplained=true;
      }
    });
  }
  scan(doc.blocks.slice(0,refs<0?doc.blocks.length:refs));
  if(v && code) {
    need(!unexplained,'Перед фрагментом кода нужен поясняющий абзац.');
    warnings.push('Доля кода по символам ≈ '+(100*code/(code+text)).toFixed(1)+'%. Проверьте лимит 5% по объёму и согласование.');
  }
  return [`До приложений — ${pages} стр. · А3 — ${sheets.length} · Источники — ${paper.firstElementChild.dataset.sources}`, ...warnings,
    'Предварительная проверка. Подписи, текст внутри изображений и итоговую вёрстку проверьте отдельно.'+(v?' Запустите TestVkr на готовом DOCX.':'')].join('\n');
}
