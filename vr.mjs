import { W,H,immerse } from './xr.mjs';
import { TEMPLATES, makeDocument } from './model.mjs';

const keyboards = [
  ['йцукенгшщзхъ','фывапролджэё','ячсмитьбю.,?'],
  ['qwertyuiop[]',"asdfghjkl;'-",'zxcvbnm,./?!'],
  ['1234567890+-','()[]{}<>*/^=','_:#%&|!@~$"\\']
];
const clamp=(v,n)=>Math.max(0,Math.min(v,n));

export function notebook(api,exit) {
  const canvas=document.createElement('canvas');
  canvas.width=W;
  canvas.height=H;
  const c=canvas.getContext('2d',{alpha:false});
  let dirty=true, targets=[], page=0, offset=0, limit=0, mode=api.doc?'read':'start';
  let edit=null, lang=0, caps=false, image, cell=0, closed=false;
  const events=new AbortController();
  const refresh=()=>{ dirty=true; };
  const observer=new MutationObserver(refresh);
  observer.observe(api.status,{subtree:true,childList:true});
  const current=()=>api.current()?.block;
  const selected=()=>api.blocks().findIndex(b=>b.id===current()?.id);
  const fields={section:'title',text:'text',code:'text',figure:'caption',formula:'expression',table:'caption'};
  function reveal() {
    page=Math.floor(Math.max(0,selected())/9);
    offset=cell=0;
    mode='read';
    edit=null;
    refresh();
  }
  if (api.doc) reveal();
  function select(b) {
    if (!b) return;
    api.select(b.id);
    reveal();
  }
  function begin(obj,key,label) {
    edit={obj,key,label,value:obj[key]||'',cursor:Array.from(obj[key]||'').length};
    mode='edit';
    refresh();
  }
  function type(key) {
    const chars=Array.from(edit.value);
    let at=edit.cursor;
    if (key==='Backspace') { if(at) chars.splice(--at,1); }
    else if (key==='Delete') chars.splice(at,1);
    else if (key==='ArrowLeft') at--;
    else if (key==='ArrowRight') at++;
    else if (key==='Home') at=0;
    else if (key==='End') at=chars.length;
    else { chars.splice(at,0,key); at++; }
    edit.cursor=clamp(at,chars.length);
    edit.value=chars.join('');
    refresh();
  }
  function command(action) {
    refresh();
    if (action==='back') {
      if (mode==='start'||mode==='read') return exit();
      edit=null;
      mode='read';
      return;
    }
    if (edit) {
      if (action==='accept') {
        edit.obj[edit.key]=edit.value;
        api.changed();
        edit=null;
        mode='read';
      } else if (action==='left'||action==='right') type(action==='left'?'ArrowLeft':'ArrowRight');
      return;
    }
    if (mode!=='read') return;
    const b=current();
    if (action==='accept' && b) begin(b,fields[b.type],api.types[b.type]);
    if (action==='add') mode='add';
    if (action==='previous'||action==='next') select(api.blocks()[selected()+(action==='next'?1:-1)]);
  }
  function scroll(delta,left) {
    if (edit) return type(delta<0?'ArrowLeft':'ArrowRight');
    if (mode!=='read') return;
    if (left) command(delta<0?'previous':'next');
    else offset=clamp(offset+delta,limit);
    refresh();
  }
  window.addEventListener('keydown',e=>{
    if (e.metaKey||e.altKey) return;
    const k=e.key;
    if (k==='Escape') command('back');
    else if (edit && k==='Enter' && e.ctrlKey) command('accept');
    else if (edit && !e.ctrlKey && (Array.from(k).length===1 || ['Enter','Delete','Backspace','ArrowLeft','ArrowRight','Home','End'].includes(k))) type(k==='Enter'?'\n':k);
    else if (!edit && ['ArrowDown','ArrowUp'].includes(k)) scroll(k==='ArrowDown'?1:-1,e.shiftKey);
    else if (!edit && k==='Enter') command('accept');
    else return;
    e.preventDefault();
    e.stopImmediatePropagation();
  },{capture:true,signal:events.signal});

  function box(x,y,w,h,color) {
    c.fillStyle=color;
    c.beginPath(); c.roundRect(x,y,w,h,15); c.fill();
  }
  function text(s,x,y,w,size=27,color='#edf4ff',center=false) {
    c.font='500 '+size+'px Arial, sans-serif';
    c.textAlign=center?'center':'left';
    c.textBaseline='middle';
    c.fillStyle=color;
    let str=String(s).replace(/\s+/g,' ').slice(0,150);
    if(c.measureText(str).width>w) {
      while(str.length && c.measureText(str+'…').width>w) str=str.slice(0,-1);
      str+='…';
    }
    c.fillText(str,x,y);
  }
  function btn(label,x,y,w,fn,primary=false,h=66) {
    box(x,y,w,h,primary?'#2464d7':'#243853');
    text(label,x+w/2,y+h/2,w-18,27,'#fff',true);
    targets.push({x,y,w,h,fn});
  }
  function lines(value,width,size) {
    c.font='500 '+size+'px Arial, sans-serif';
    const out=[];
    for(const paragraph of value.split('\n')) {
      let line='';
      for(const token of paragraph.split(/(\s+)/)) {
        if(c.measureText(line+token).width>width){
          if(line) out.push(line);
          line='';
          for(const ch of token){
            if(c.measureText(line+ch).width>width){out.push(line);line='';}
            line+=ch;
          }
        } else line+=token;
      }
      out.push(line);
    }
    return out;
  }
  function keyboard() {
    text(edit.label,48,136,920,34);
    const chars=Array.from(edit.value);
    chars.splice(edit.cursor,0,'▏');
    const rows=lines(chars.join(''),1440,32);
    const first=Math.max(0,rows.findIndex(s=>s.includes('▏'))-4);
    box(40,185,1520,240,'#0a1424');
    rows.slice(first,first+5).forEach((s,i)=>text(s,70,213+i*45,1450,32));
    btn('B   Отмена',1050,105,235,()=>command('back'));
    btn('A   Применить',1300,105,260,()=>command('accept'),true);
    keyboards[lang].forEach((row,i)=>Array.from(row).forEach((ch,j)=>{
      const key=caps?ch.toUpperCase():ch;
      btn(key,44+j*127,450+i*90,115,()=>type(key),false,78);
    }));
    ['РУС','ABC','123','⇧','←','→','Пробел','Ввод','⌫'].forEach((s,i)=>{
      const fn=[()=>lang=0,()=>lang=1,()=>lang=2,()=>caps=!caps,()=>type('ArrowLeft'),()=>type('ArrowRight'),()=>type(' '),()=>type('\n'),()=>type('Backspace')][i];
      btn(s,44+i*169,734,157,fn,i===lang||(i===3&&caps),88);
    });
  }
  function start() {
    text('Выберите шаблон или откройте пример',55,165,1460,39);
    for(const [i,[key,t]] of [...Object.entries(TEMPLATES),['demo',{name:'Пример · RC-цепь'}]].entries()){
      btn(t.name,55+i%2*755,250+Math.floor(i/2)*139,730,()=>{
        api.open(makeDocument(key==='demo'?'lab':key,key==='demo'));
        reveal();
      },key==='demo',115);
    }
    text('Чтобы продолжить черновик, откройте его в браузере и нажмите VR.',55,844,1500);
  }
  function tools() {
    const b=current();
    if(mode==='delete'){
      text('Удалить блок'+(b.blocks?' и всё его содержимое':'')+'?',70,300,1460,42);
      btn('Удалить',70,430,480,()=>{api.remove();reveal();},true);
    } else {
      text('Добавить блок',60,175,1250,42);
      Object.entries({...api.types,subsection:'Подсегмент'}).forEach(([key,label],i)=>{
        if(key==='subsection' && !api.canNest()) return;
        btn(label,60+i%3*500,255+Math.floor(i/3)*150,475,()=>{api.add(key);reveal();},false,120);
      });
      text('Загрузить файл рисунка можно после выхода из VR.',60,770,1450);
    }
    btn('B   Назад',1300,130,255,()=>command('back'));
  }
  function content(b) {
    let count=11;
    const rows=lines(b[fields[b.type]] || (b.type==='figure'?'Без подписи':'Нажмите A для изменения'),930,32);
    let y=245;
    if(b.src) {
      if(image?.src!==b.src) {
        image=new Image();
        image.onload=image.onerror=refresh;
        image.src=b.src;
      }
      if(image.naturalWidth){
        const scale=Math.min(930/image.naturalWidth,320/image.naturalHeight);
        const w=image.naturalWidth*scale;
        c.drawImage(image,1060-w/2,224,w,image.naturalHeight*scale);
      }
      y+=345;
      count=3;
    }
    if(b.rows) {
      count=2;
      const cols=b.rows[0].length, total=cols*b.rows.length;
      const row=Math.floor(cell/cols), col=cell%cols;
      text('Строка '+(row+1)+' из '+b.rows.length+'     •     Столбец '+(col+1)+' из '+cols,590,370,940);
      btn('←',590,430,90,()=>cell=clamp(cell-1,total-1));
      btn(b.rows[row][col]||'Ввести значение',695,430,730,()=>begin(b.rows[row],col,'Ячейка таблицы'),true);
      btn('→',1440,430,90,()=>cell=clamp(cell+1,total-1));
      btn('Строка выше',590,535,450,()=>{if(row)cell-=cols;});
      btn('Строка ниже',1060,535,470,()=>{if(row<b.rows.length-1)cell+=cols;});
    }
    limit=Math.max(0,rows.length-count);
    offset=clamp(offset,limit);
    rows.slice(offset,offset+count).forEach((s,i)=>text(s,590,y+42*i,940,32));
    if(limit) text((offset+1)+'–'+(offset+count)+' / '+rows.length,590,708,450,24,'#9cc9ff');
  }
  function read() {
    const list=api.blocks(), b=current();
    btn('↑',32,111,113,()=>page=Math.max(0,page-1));
    text('Блоки  '+(page+1)+' / '+Math.max(1,Math.ceil(list.length/9)),163,144,230);
    btn('↓',398,111,113,()=>page=Math.min(Math.max(0,Math.ceil(list.length/9)-1),page+1));
    list.slice(page*9,page*9+9).forEach((item,i)=>{
      const label=[api.label(item),item.title||item.text||item.caption||item.expression||api.types[item.type]].filter(Boolean).join(' ');
      const indent=((item.level||1)-1)*18;
      btn(label,32+indent,192+i*74,479-indent,()=>select(item),b===item);
    });
    box(540,112,1028,640,'#142339');
    btn('X   Добавить',575,775,265,()=>command('add'),true);
    if(!b) return text('Выберите блок слева',595,320,900,36);
    text(api.types[b.type]+' '+api.label(b),590,165,435,35,'#93c4ff');
    btn('A   Изменить',1050,133,275,()=>command('accept'),true);
    btn('Удалить',1340,133,200,()=>mode='delete');
    content(b);
    btn('Выше',855,775,165,()=>{api.move(-1);reveal();});
    btn('Ниже',1035,775,165,()=>{api.move(1);reveal();});
    btn('↑',1215,775,155,()=>scroll(-1,false));
    btn('↓',1385,775,155,()=>scroll(1,false));
  }
  function paint() {
    if(!dirty||closed) return;
    dirty=false;
    targets=[];
    c.fillStyle='#0a1322';
    c.fillRect(0,0,W,H);
    text('Лист   /   VR',34,51,200,32,'#80baff');
    if(api.doc && mode==='read') btn(api.doc.meta.title||'Тема работы',248,18,751,()=>begin(api.doc.meta,'title','Тема работы'));
    if(api.doc) text(api.status.lastElementChild.textContent,1025,52,300,23,'#a9d8d1');
    btn(edit?'Назад':'Выйти',1340,18,225,edit?()=>command('back'):exit);
    if(edit) keyboard();
    else if(mode==='start') start();
    else if(mode==='read') read();
    else tools();
    text('Курок — выбор     •     Стики — блоки / текст     •     Нажатие стиков — назад / вперёд     •     B — назад',32,888,1536,25,'#adc4df');
    text('Боковая кнопка — перемещение панели     •     Стик вбок — размер или курсор     •     Y — по центру',32,928,1536,25,'#adc4df');
    return canvas;
  }
  return {paint,command,scroll,get typing(){return !!edit;},
    press(x,y){
      if(closed || dirty) paint();
      const t=targets.find(t=>x>=t.x&&x<t.x+t.w&&y>=t.y&&y<t.y+t.h);
      if(t && !closed) {
        t.fn();
        refresh();
      }
    },
    dispose(){ closed=true;events.abort();observer.disconnect(); }
  };
}

export function launchVR(api,fail) {
  return immerse(exit=>notebook(api,exit),fail).catch(fail);
}

export function showPanel(api) {
  const host=document.createElement('dialog');
  host.className='vr-panel';
  document.body.append(host);
  const ui=notebook(api,()=>host.close());
  const canvas=ui.paint();
  host.append(canvas);
  host.showModal();
  let frame;
  function tick() {
    ui.paint();
    frame=requestAnimationFrame(tick);
  }
  tick();
  host.addEventListener('close',()=>{
    cancelAnimationFrame(frame);
    ui.dispose();
    host.remove();
  },{once:true});
  canvas.addEventListener('click',e=>{
    const rect=canvas.getBoundingClientRect();
    ui.press((e.clientX-rect.left)*W/rect.width,(e.clientY-rect.top)*H/rect.height);
  });
  canvas.addEventListener('wheel',e=>{
    e.preventDefault();
    ui.scroll(Math.sign(e.deltaY),e.offsetX<canvas.clientWidth/3);
  },{passive:false});
}
