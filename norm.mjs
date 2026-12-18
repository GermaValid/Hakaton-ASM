import { parseFormula } from './formula.mjs';
import { iuProfile, isBibliography, isGlossary, appendixHeading, punctuateList, sourcePrefix } from './model.mjs';

const names={title:'тема',author:'автор',group:'группа',supervisor:'руководитель',reviewer:'нормоконтролёр',course:'дисциплина',department:'кафедра',faculty:'факультет',year:'год'};
const clean=s=>s.split('\n').map(line=>line.trim()).join('\n');
const blank=s=>!s?.trim();

export function inspect(doc) {
  const issues=[], fixes=[], sources=[], citations=[], sections=new Map();
  const report=(block,message,target='editor')=>issues.push({id:block?.id,message,target});
  function normalize(b,key) {
    const value=clean(b[key]);
    if(value===b[key])return;
    fixes.push({block:b,key,value,old:b[key]});
    report(b,'Лишние пробелы или табуляция по краям строк. Отступ задаётся стилем.');
  }
  const required=['title','author','faculty','department','year'];
  if(doc.template!=='manual')required.push('group','supervisor');
  if(['lab','hw'].includes(doc.template))required.push('course');
  if(doc.template==='vkr')required.push('reviewer');
  const missing=required.filter(k=>blank(doc.meta[k]));
  if(missing.length)report(null,'Заполните поля — '+missing.map(k=>names[k]).join(', ')+'.','meta');

  const spec=iuProfile(doc.template);
  const body=doc.blocks.find(b=>b.role==='body'&&b.type==='section');
  const refs=doc.blocks.find(b=>b.type==='section'&&isBibliography(b));
  const appendix=doc.blocks.find(b=>b.role==='appendix'&&b.type==='section');
  if(['nir','rpz','nir7','vkr'].includes(doc.template)){
    for(const title of ['Введение','Заключение'])
      if(!doc.blocks.some(b=>b.title?.trim().toLowerCase()===title.toLowerCase()))report(null,'Добавьте раздел «'+title+'».');
    if(!refs)report(null,'Добавьте список использованных источников.');
  }
  if(spec){
    const d=doc.iu3, sheets=d.sheets.filter(s=>s.src);
    if(!body || !refs || refs.role!=='sources'|| !appendix || doc.blocks.indexOf(body)>=doc.blocks.indexOf(refs)||doc.blocks.indexOf(refs)>=doc.blocks.indexOf(appendix))
      report(body,'Восстановите порядок разделов шаблона ИУ3 — основная часть, источники, приложение.');
    if(doc.template==='vkr'){
      if(body?.blocks.filter(b=>b.type==='section').length!==3)report(body,'В основной части ВКР нужно три раздела.');
      if(blank(d.abstract))report(null,'Заполните аннотацию.','front');
      else if(/приложени/iu.test(d.abstract))report(null,'Проверьте аннотацию. Упоминать приложения не требуется.','front');
    } else if(blank(d.grade))report(null,'Укажите рекомендованную оценку.','front');
    if(!d.forms.every(Boolean))report(null,'Загрузите подписанные бланки.','front');
    if(sheets.length<spec.count)report(null,'Загружено листов А3 — '+sheets.length+', минимум — '+spec.count+'.','sheets');
    if(sheets.some(s=>blank(s.caption)))report(null,'Укажите названия всех листов А3.','sheets');
  }
  function visit(blocks,parent,source=false,inAppendix=false){
    let filled=false;
    for(const [i,b] of blocks.entries()){
      sections.set(b.id,parent);
      switch(b.type){
        case 'section': {
          normalize(b,'title');
          if(blank(b.title)||/^(под)?(раздел|пункт)$/iu.test(b.title.trim()))report(b,'Задайте содержательное название раздела.');
          if(/[^.]\.$/u.test(b.title.trim()))report(b,'Проверьте точку в конце заголовка.');
          const has=visit(b.blocks,b,source||isBibliography(b),inAppendix||b.role==='appendix');
          if(!has)report(b,'Раздел пуст. Добавьте материал или удалите раздел.');
          filled ||= has;
          break;
        }
        case 'text': {
          normalize(b,'text');
          if(blank(b.text))break;
          filled=true;
          if(source){
            for(const line of b.text.split('\n').map(s=>s.trim()).filter(Boolean)){
              sources.push(b);
              const number=sourcePrefix.exec(line);
              if(number && Number(number[1]||number[2])!==sources.length)report(b,'Проверьте нумерацию источника '+sources.length+'. Один источник на абзац.');
            }
          } else {
            for(const match of b.text.matchAll(/\[(\d+(?:\s*[-–—,;]\s*\d+)*)(?:,\s*с\.\s*\d+(?:[-–—]\d+)?)?\]/giu))
              citations.push([b,match[1]]);
          }
          break;
        }
        case 'code':
          if(blank(b.text))report(b,'Листинг пуст.');
          else {
            filled=true;
            if(doc.template==='vkr'&&!inAppendix&&(blocks[i-1]?.type!=='text'||blank(blocks[i-1].text)))
              report(b,'Перед листингом нужен поясняющий абзац.');
          }
          break;
        case 'figure':
        case 'table':
          normalize(b,'caption');
          if(blank(b.caption))report(b,b.type==='table'?'Укажите название таблицы.':'Добавьте подпись рисунка.');
          if(b.type==='figure'){
            if(!b.src)report(b,'Загрузите изображение.');
            else filled=true;
            if(b.a3)report(b,'В DOCX рисунок будет уменьшен до А4. Для полноразмерного листа используйте PDF.');
          } else {
            if(b.rows[0].some(blank))report(b,'Заполните заголовки всех столбцов.');
            if(!b.rows.slice(1).some(row=>row.some(v=>!blank(v))))report(b,'Нет данных в строках таблицы.');
            filled ||= b.rows.some(row=>row.some(v=>!blank(v)));
          }
          break;
        case 'formula':
          if(blank(b.expression))report(b,'Запишите формулу.');
          else {
            filled=true;
            try {parseFormula(b.expression,b.mode);}catch(e){report(b,e.message);}
            if(b.explain&&(!b.variables.length||b.variables.some(v=>blank(v.symbol)||blank(v.description))))
              report(b,'Заполните обозначения и расшифровки переменных.');
          }
      }
    }
    return filled;
  }
  if(!visit(doc.blocks,null))report(null,'Документ не содержит заполненных блоков.');
  if(doc.template==='rpz')inspectCourse(doc,report,fixes);
  const used=new Set();
  for(const [b,group] of citations){
    for(const item of group.split(/[,;]/)){
      const [a,z=a]=item.split(/[-–—]/).map(Number);
      if(a<1||z<a||z>sources.length)report(b,'Ссылка ['+item.trim()+'] не соответствует списку источников.');
      else for(let j=a;j<=z;j++)used.add(j);
    }
  }
  const unused=new Map();
  sources.forEach((b,i)=>{
    if(!used.has(i+1))unused.set(b,[...(unused.get(b)||[]),i+1]);
  });
  for(const [b,nums] of unused) report(b,'Не найдены ссылки в квадратных скобках на источники '+nums.join(', ')+'.');
  return {issues,fixes,sections};
}

export function inspectLayout(doc,paper,bytes,result){
  const spec=iuProfile(doc.template);
  const count=spec?Number(paper.firstElementChild.dataset.pages):paper.querySelectorAll('.paper-page').length;
  result.summary=(spec?'До приложений':'В предпросмотре')+' — '+count+' стр. · DOCX — '+(bytes/1048576).toFixed(2)+' МБ';
  if(doc.template==='rpz')checkCoursePages(paper,result);
  if(spec&&count<spec.min)result.issues.push({message:'До приложений нужно не менее '+spec.min+' страниц.',target:'editor'});
  if(bytes>20*1024*1024)result.issues.push({message:'DOCX больше 20 МБ. Уменьшите изображения.',target:'editor'});
}

function inspectCourse(doc,report,fixes){
  const sections=doc.blocks.filter(b=>b.type==='section');
  if(!sections.some(b=>/^(реферат|аннотация)$/iu.test(b.title.trim())))
    report(null,'Перед содержанием нужен раздел «Реферат» или «Аннотация». Раскройте цель, метод и результаты.');
  if(/расч[её]тно-пояснительная записка|на тему «/iu.test(doc.meta.title))
    report(null,'Укажите только тему. Вид работы и слова «На тему» добавляются на титульный лист автоматически.','meta');
  let appendix=0;
  function suggest(b,key,value){
    const fix=fixes.find(f=>f.block===b&&f.key===key);
    if(fix)fix.value=value;
    else fixes.push({block:b,key,value,old:b[key]});
  }
  function visit(b){
    const title=b.title.trim();
    const direct=b.blocks.filter(x=>x.type==='text'&&x.text.trim());
    const paragraphs=direct.flatMap(x=>x.text.split(/\r?\n/).map(s=>s.trim()).filter(Boolean));
    const nested=b.blocks.filter(x=>x.type==='section');
    const size=paragraphs.join(' ').length;
    const conclusion=/^заключение$/iu.test(title);
    // Risk indicators calibrated on a submitted coursework report. TestVkr thresholds are unknown.
    if(!nested.length && (conclusion||b.level>1) && (size<450||paragraphs.length<2)){
      report(b,'Возможен недостаточный объём ('+size+' знаков, абзацев — '+paragraphs.length+'). '+
        (conclusion?'Сопоставьте результаты с задачами и поясните ограничения.':'Обоснуйте метод, поясните расчёты и выводы либо объедините близкие разделы.'));
    }
    const label=b.level===1?appendixHeading(title,appendix):null;
    if(label){
      appendix++;
      if(title.toUpperCase()!==label.toUpperCase()){
        report(b,'Заголовок в тексте и содержании должен совпадать — «'+label.toUpperCase()+'».');
        if(/^приложение\.?$/iu.test(title))suggest(b,'title',label);
      }
      if(!b.blocks.some(x=>x.type==='figure'&&x.src)&&paragraphs.some(p=>/^рис(?:унок|\.)\s/iu.test(p)))
        report(b,'В приложении есть подписи рисунков без изображений. Загрузите схемы в блоки рисунков.');
    }
    if(isGlossary(b))for(const x of direct){
      const formatted=punctuateList(clean(x.text));
      if(formatted!==clean(x.text)){
        report(x,'Короткие строки перечня без конечной пунктуации могут вызвать замечание о правом поле.');
        suggest(x,'text',formatted);
      }
    }
    if(isBibliography(b)){
      let n=0;
      for(const x of direct){
        const lines=clean(x.text).split('\n').filter(Boolean);
        const normalized=lines.map(line=>{
          ++n;
          const prefix=sourcePrefix.exec(line);
          const content=line.replace(sourcePrefix,'');
          if(/^(?:[—–-]|URL\s*:|https?:|\(дата обращения)/iu.test(content)||content.length<16)
            report(x,'Проверьте запись '+n+'. Не разбивайте описание источника на несколько абзацев.');
          if(/https?:\/\/[^\s/?#]+\/?(?:\s|$)/iu.test(content))
            report(x,'Источник '+n+' ссылается на главную страницу. Укажите точный адрес публикации.');
          return prefix&&Number(prefix[1]||prefix[2])===n?content:line;
        });
        if(normalized.some((v,i)=>v!==lines[i])){
          report(x,'Удалите ручные номера из списка. «Лист» добавит «1.», «2.» автоматически. В тексте оставьте ссылки [1], [2].');
          suggest(x,'text',normalized.join('\n'));
        }
      }
    }
    nested.forEach(visit);
  }
  sections.forEach(visit);
}

function checkCoursePages(paper,result){
  // Read the assembled pages, including generated headings, instead of trusting the input tree.
  const order=[/^(реферат|аннотация)$/iu,/^(содержание|оглавление)$/iu,
    /^(термины и )?определения$/iu,/^(перечень |список )?(обозначения|сокращения|сокращений|обозначений)/iu,
    /^введение$/iu,/^заключение$/iu,/^список использованных источников$/iu,/^приложение\s/iu];
  let rank=-1, refs=false, number=0, folder=null;
  const seen=new Set(), headings=new Map();
  const add=(id,message)=>result.issues.push({id,message,target:'editor'});
  for(const [i,page] of Array.from(paper.querySelectorAll('.paper-page')).entries()){
    for(const node of page.querySelectorAll('.print-section,.print-toc-title,.print-paragraph')){
      const title=node.textContent.trim(), id=node.dataset.section;
      if(node.matches('.print-paragraph')){
        if(refs&&!node.matches('.print-paragraph-continuation')){
          const prefix=/^(\d+)\.\s/u.exec(title);
          if(Number(prefix?.[1])!==++number)add(refs,'Стр. '+(i+1)+'. Проверьте номер источника '+number+' в печатной версии.');
        }
        folder=null;
        continue;
      }
      if(id)headings.set(id,i+1);
      const n=order.findIndex(pattern=>pattern.test(title));
      if(folder && node.dataset.level==='2' && node.previousElementSibling?.dataset.section===folder)
        add(folder,'В печатной версии «Основная часть» оказалась пустым заголовком перед первой главой.');
      folder=/^основная часть$/iu.test(title)?id:null;
      refs=n===6?id:false;
      if(n<0)continue;
      if(n<rank||(n!==7&&seen.has(n)))add(id,'Стр. '+(i+1)+'. Проверьте порядок структурных элементов возле «'+title+'».');
      seen.add(n);
      rank=Math.max(rank,n);
    }
  }
  for(const row of paper.querySelectorAll('.print-toc-row')){
    const id=row.dataset.tocId;
    if(headings.get(id)!==Number(row.lastChild.textContent))
      add(id,'Номер страницы в содержании не совпадает с началом раздела «'+row.firstChild.textContent+'».');
  }
  result.summary+=' · Записей в списке — '+number;
}
