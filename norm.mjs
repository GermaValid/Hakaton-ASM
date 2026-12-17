import { parseFormula } from './formula.mjs';
import { iuProfile } from './model.mjs';

const names={title:'тема',author:'автор',group:'группа',supervisor:'руководитель',reviewer:'нормоконтролёр',course:'дисциплина',department:'кафедра',faculty:'факультет',year:'год'};
const clean=s=>s.split('\n').map(line=>line.trim()).join('\n');
const bibliography=b=>b.role==='sources'||/^(?:список (?:использованных )?(?:источников|литературы)|литература)$/iu.test(b.title?.trim());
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
  const refs=doc.blocks.find(b=>b.type==='section'&&bibliography(b));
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
          const has=visit(b.blocks,b,source||bibliography(b),inAppendix||b.role==='appendix');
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
              const number=/^(?:\[(\d+)\]|(\d+)[.)])\s+/.exec(line);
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
  if(spec&&count<spec.min)result.issues.push({message:'До приложений нужно не менее '+spec.min+' страниц.',target:'editor'});
  if(bytes>20*1024*1024)result.issues.push({message:'DOCX больше 20 МБ. Уменьшите изображения.',target:'editor'});
}
