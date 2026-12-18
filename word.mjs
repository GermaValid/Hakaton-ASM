import { zipFiles } from './latex.mjs';
import { escapeHtml } from './paper.mjs';

const xml = s => escapeHtml(String(s).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g,''));
const header = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const w='http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const rel='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const draw='http://schemas.openxmlformats.org/drawingml/2006/';
const types='application/vnd.openxmlformats-officedocument.wordprocessingml.';
const relationships=entries=>'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'+
  entries.map(([kind,path],i)=>`<Relationship Id="rId${i+1}" Type="${rel}/${kind}" Target="${path}"/>`).join('')+'</Relationships>';
const fonts=name=>`<w:rFonts w:ascii="${name}" w:hAnsi="${name}" w:cs="${name}"/>`;
function run(value,{size=28,bold=false,code=false}={}) {
  const text=xml(value).replaceAll('\n','</w:t><w:br/><w:t xml:space="preserve">');
  return `<w:r><w:rPr>${fonts(code?'Courier New':'Times New Roman')}${bold?'<w:b/>':''}<w:sz w:val="${size}"/><w:lang w:val="ru-RU"/></w:rPr><w:t xml:space="preserve">${text}</w:t></w:r>`;
}
const tab='<w:r><w:tab/></w:r>';
function para(body,o={}) {
  const {style='',align='both',first=0,before=0,after=0,spacing=360,br=false,keep=false,tabs=''}=o;
  return `<w:p><w:pPr>${style?'<w:pStyle w:val="'+style+'"/>':''}${keep?'<w:keepNext/>':''}${br?'<w:pageBreakBefore/>':''}${tabs}
    <w:spacing w:before="${before}" w:after="${after}" w:line="${spacing}" w:lineRule="auto"/>
    <w:ind w:left="0" w:right="0" w:firstLine="${first}"/><w:jc w:val="${align}"/></w:pPr>${body}</w:p>`;
}
const p=(text,o={})=>para(run(text,o),o);
const center=(text,o={})=>p(text,{align:'center',spacing:240,...o});
const section=(start=0)=>`<w:sectPr>${start?'<w:footerReference w:type="default" r:id="rId2"/>':''}
  <w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="567" w:bottom="1134" w:left="1701" w:header="709" w:footer="709" w:gutter="0"/>
  ${start?'<w:pgNumType w:start="'+start+'"/>':''}</w:sectPr>`;

function math(node) {
  const items=Array.from(node.children,math);
  const [a,b,c]=items;
  const tag=node.localName;
  if(tag==='mtable')return '<m:m>'+items.join('')+'</m:m>';
  if(tag==='mtr')return '<m:mr>'+items.join('')+'</m:mr>';
  if(tag==='mtd')return '<m:e>'+items.join('')+'</m:e>';
  if(tag==='menclose')return '<m:borderBox><m:e>'+a+'</m:e></m:borderBox>';
  if(tag==='mfrac')return `<m:f><m:num>${a}</m:num><m:den>${b}</m:den></m:f>`;
  if(tag==='msqrt'||tag==='mroot')return `<m:rad><m:radPr><m:degHide m:val="${b?0:1}"/></m:radPr><m:deg>${b||''}</m:deg><m:e>${a}</m:e></m:rad>`;
  if(['munder','msub','mover','msup','msubsup','munderover'].includes(tag)){
    const kind=c?'sSubSup':tag==='munder'||tag==='msub'?'sSub':'sSup';
    return `<m:${kind}><m:e>${a}</m:e>${kind==='sSup'?'':'<m:sub>'+b+'</m:sub>'}${kind==='sSub'?'':'<m:sup>'+(c||b)+'</m:sup>'}</m:${kind}>`;
  }
  return items.length?items.join(''):'<m:r><m:t>'+xml(node.textContent)+'</m:t></m:r>';
}

function table(rows,widths,borders=false){
  const grid=widths.map(width=>`<w:gridCol w:w="${width}"/>`).join('');
  const lines=borders?'<w:tblBorders>'+['top','left','bottom','right','insideH','insideV'].map(k=>`<w:${k} w:val="single" w:sz="4"/>`).join('')+'</w:tblBorders>':'';
  return `<w:tbl><w:tblPr><w:tblW w:w="9638" w:type="dxa"/>${lines}<w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid>${grid}</w:tblGrid>`+
    rows.map((row,i)=>'<w:tr>'+(borders?'<w:trPr><w:trHeight w:val="454" w:hRule="atLeast"/>'+(i?'':'<w:tblHeader/>')+'</w:trPr>':'')+row.map((body,j)=>
      `<w:tc><w:tcPr><w:tcW w:w="${widths[j]}" w:type="dxa"/></w:tcPr>${body}</w:tc>`).join('')+'</w:tr>').join('')+'</w:tbl>';
}

export function buildWord(paper) {
  const files=[], encoder=new TextEncoder();
  const add=(name,body)=>files.push({name,data:encoder.encode(header+body)});
  const links=[['styles','styles.xml'],['footer','footer1.xml']];
  const refs=new Map();
  function picture(img,width,height) {
    const src=img.getAttribute('src');
    if(!refs.has(src)){
      const path='media/image'+links.length+(src.startsWith('data:image/png')?'.png':'.jpeg');
      files.push({name:'word/'+path,data:Uint8Array.from(atob(src.split(',')[1]),ch=>ch.charCodeAt(0))});
      refs.set(src,links.push(['image',path]));
    }
    const ratio=Number(img.getAttribute('width'))/Number(img.getAttribute('height'))||width/height;
    const cx=Math.round(Math.min(width,height*ratio)*36000),cy=Math.round(cx/ratio);
    const id=++drawing;
    return `<w:r><w:drawing><wp:inline><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${id}" name="Image ${id}"/>
    <a:graphic><a:graphicData uri="${draw}picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="${id}" name="Image ${id}"/><pic:cNvPicPr/></pic:nvPicPr>
    <pic:blipFill><a:blip r:embed="rId${refs.get(src)}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>
    <pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr>
    </pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
  }
  let drawing=0;
  const pages=Array.from(paper.querySelectorAll('.paper-page:not(.degree-sheet)'));
  const cover=pages.shift();
  const all=(node,sel)=>Array.from(node.querySelectorAll(sel));
  const title=sel=>cover.querySelector(sel)?.textContent||'';
  let body=table([[para(picture(cover.querySelector('img'),21,26),{spacing:240}),
    all(cover,'.print-institution-header p').map(n=>center(n.textContent,{size:22})).join('')]],[1350,8288]);
  for(const field of all(cover,'.print-institution-fields p')) body+=p(field.firstChild.textContent+'   '+field.lastChild.textContent,{align:'left',size:24,spacing:240,before:130});
  body+=center(title('h1'),{size:34,bold:true,before:1300});
  for(const node of all(cover,'.print-title p'))body+=center(node.textContent,{bold:true,before:180});
  body+=center('',{before:960,size:2});
  for(const author of all(cover,'.print-authors p'))body+=center(author.textContent,{before:100});
  if(cover.querySelector('.print-signature'))body+=table(all(cover,'.print-signature').map(row=>Array.from(row.children,(cell,i)=>{
    const value=cell.querySelector('.print-signature-value');
    return value?center(value.textContent||'____________',{size:23,before:200})+center(cell.lastChild.textContent,{size:18}):p(cell.textContent,{align:'left',size:22,before:200,spacing:240});
  })),[2800,1600,2400,2838]);
  if(title('.grade-line'))body+=center(title('.grade-line'),{size:22,before:300});
  body+=center(title('.print-city'),{before:1050});
  let firstNumber=2;
  while(pages[0]?.matches('.form-page')){
    const page=pages.shift(),scan=page.querySelector('img');
    body+=scan?para(picture(scan,168,240),{br:true,align:'center',spacing:240}):center(page.querySelector('h2').textContent,{br:true,bold:true})+center('Место для подписанного бланка');
    firstNumber++;
  }
  body+='<w:p><w:pPr><w:spacing w:line="20" w:lineRule="exact"/>'+section()+'</w:pPr></w:p>';
  let first=true,toc=false;
  for(const page of pages){
    for(const node of page.querySelector('.paper-content').children){
      // Preserve source text when the browser wraps a long paragraph across pages.
      if(node.matches('.print-paragraph-continuation'))continue;
      const value=node.dataset.fullParagraph??node.textContent;
      if(toc && !node.matches('.print-toc-row')){
        body+=para('<w:r><w:fldChar w:fldCharType="end"/></w:r>',{spacing:20});
        toc=false;
      }
      if(node.matches('.print-toc-title')){
        body+=center(value.toUpperCase(),{br:!first,bold:true,size:32,after:360});
      }else if(node.matches('.print-toc-row')){
        const field=toc?'':'<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText> TOC \\o "1-4" \\u </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r>';
        toc=true;
        body+=para(field+run(node.firstChild.textContent)+tab+run(node.lastChild.textContent),{align:'left',first:(node.dataset.level-1)*250,tabs:'<w:tabs><w:tab w:val="right" w:leader="dot" w:pos="9600"/></w:tabs>'});
      }else if(node.matches('.print-section')){
        const level=Number(node.dataset.level||1);
        body+=p(level===1?value.toUpperCase():value,{style:node.dataset.level && !node.dataset.front?'Heading'+level:'',size:32,bold:true,align:level===1?'center':'both',first:level===1?0:709,br:!first&&level<=2,after:360,keep:true});
      }else if(node.matches('.print-figure')){
        const img=node.querySelector('img');
        if(img)body+=para(picture(img,169,108),{align:'center',spacing:240,keep:true});
        body+=center(node.lastChild.textContent);
      }else if(node.matches('.print-table')){
        body+=p(node.firstChild.textContent,{align:'left',keep:true});
        const lines=all(node,'tr');
        const compact=lines.length<=10 && node.textContent.length<600;
        const rows=lines.map((row,i)=>Array.from(row.cells,cell=>
          center(cell.textContent,{size:24,keep:compact && i<lines.length-1})));
        body+=table(rows,rows[0].map(()=>Math.floor(9638/rows[0].length)),true);
      }else if(node.matches('.print-equation-group')){
        const eq=node.querySelector('math');
        body+=para(tab+(eq?'<m:oMath>'+math(eq)+'</m:oMath>':run(node.querySelector('.print-equation-math').textContent))+tab+run(node.querySelector('.print-equation-number').textContent),
          {align:'left',tabs:'<w:tabs><w:tab w:val="center" w:pos="4819"/><w:tab w:val="right" w:pos="9600"/></w:tabs>'});
        for(const row of all(node,'.print-variables p'))body+=p(row.textContent);
      }else if(node.matches('pre'))body+=p(value,{size:22,code:true,spacing:240,align:'left'});
      else body+=p(value,{first:709});
      first=false;
    }
  }
  add('word/document.xml',`<w:document xmlns:w="${w}" xmlns:r="${rel}" xmlns:a="${draw}main" xmlns:pic="${draw}picture" xmlns:wp="${draw}wordprocessingDrawing" xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math"><w:body>${body}${section(firstNumber)}</w:body></w:document>`);
  add('word/footer1.xml',`<w:ftr xmlns:w="${w}">${para('<w:fldSimple w:instr="PAGE">'+run(firstNumber)+'</w:fldSimple>',{align:'center',spacing:240})}</w:ftr>`);
  add('word/styles.xml',`<w:styles xmlns:w="${w}"><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:rPr>${fonts('Times New Roman')}<w:sz w:val="28"/></w:rPr></w:style>`+
    [1,2,3,4].map(n=>`<w:style w:type="paragraph" w:styleId="Heading${n}"><w:name w:val="heading ${n}"/><w:basedOn w:val="Normal"/><w:pPr><w:outlineLvl w:val="${n-1}"/></w:pPr></w:style>`).join('')+'</w:styles>');
  add('_rels/.rels',relationships([['officeDocument','word/document.xml']]));
  add('word/_rels/document.xml.rels',relationships(links));
  add('[Content_Types].xml',`<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/><Override PartName="/word/document.xml" ContentType="${types}document.main+xml"/><Override PartName="/word/styles.xml" ContentType="${types}styles+xml"/><Override PartName="/word/footer1.xml" ContentType="${types}footer+xml"/></Types>`);
  return zipFiles(files);
}
