// Prepended by build.mjs: model, formula, norm, instructions, renderer, css.
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { existsSync } from 'node:fs';
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir, homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const template = { type: 'string', enum: Object.keys(model.TEMPLATES) };
const object = properties => ({type:'object', properties, required:Object.keys(properties), additionalProperties:false});
const documentSchema = {
  type:'object', required:['template','blocks'],
  properties:{template, schemaVersion:{const:1,type:'integer'}, meta:{type:'object'},
    iu3:{type:'object'}, blocks:{type:'array',items:{type:'object'}}}
};
const tools = [
  {name:'get_template', description:'Get a blank List document, block formats and math examples. lab = laboratory, hw = homework, nir = research, nir7 = IU3 semester 7, vkr = IU3 bachelor thesis, rpz = coursework or thesis, manual = teaching guide (meta.author for authors, meta.group for audience after Для, meta.course for subject).', inputSchema:object({template})},
  {name:'check_report', description:'Run preliminary BMSTU checks. Correct issues at the indicated paths, then check again. Ask for missing facts. This does not run TestVkr.', inputSchema:object({document:documentSchema})},
  {name:'render_report', description:'After check_report passes, recheck and attach report.docx, report.pdf and report.list.json. Only use allowDraft for an explicitly requested draft.', inputSchema:{
    ...object({document:documentSchema,allowDraft:{type:'boolean',default:false}}), required:['document']
  }}
];
function guide(kind) {
  return {
    document:model.makeDocument(kind),
    instructions,
    blocks:['section','text','code','figure','table','formula'].map(type=>model.makeBlock(type)),
    variables:[{symbol:'U',description:'напряжение, В'}],
    examples:formula.formulaExamples
  };
}
function normalize(input) {
  if (typeof input !== 'object' || !input || !Array.isArray(input.blocks) || !input.blocks.length) throw Error('Expected a non-empty document.blocks array');
  const base = model.makeDocument(input.template);
  const doc = model.readDocument({...input,meta:{...base.meta,...input.meta}});
  function check(blocks) {
    for (const b of blocks) {
      if (b.type === 'section') check(b.blocks);
      if (b.type === 'formula') {
        if (!b.expression.trim() || b.expression.length > 4000) throw Error('Expected 1–4000 characters in formula');
        formula.parseFormula(b.expression,b.mode);
      }
    }
  }
  check(doc.blocks);
  if (Buffer.byteLength(JSON.stringify(doc,null,2)) > 48*1024*1024) throw Error('Project exceeds 48 MiB');
  return doc;
}

function chromePath() {
  if (process.env.CHROME) return process.env.CHROME;
  const paths = ['/usr/bin/google-chrome','/usr/bin/chromium','/usr/bin/chromium-browser',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    ...[process.env.PROGRAMFILES,process.env['PROGRAMFILES(X86)'],process.env.LOCALAPPDATA].filter(Boolean)
      .flatMap(dir => [join(dir,'Google/Chrome/Application/chrome.exe'),join(dir,'Microsoft/Edge/Application/msedge.exe')])];
  return paths.find(existsSync) || 'google-chrome';
}

// Chromium DevTools pipe. No listening socket, no web service, no document uploads.
async function compile(doc,exportFiles,allowDraft) {
  const profile = await mkdtemp(join(tmpdir(),'list-chrome-'));
  const child = spawn(chromePath(),['--headless','--disable-background-networking','--no-first-run',
    '--disable-dev-shm-usage','--remote-debugging-pipe','--user-data-dir='+profile,'about:blank'],
    {stdio:['ignore','ignore','ignore','pipe','pipe']});
  let id = 0, pending, buffer = '', failure;
  function fail(error) { failure = error; pending?.reject(error); }
  child.on('error',fail);
  child.on('exit',()=>fail(Error('Chrome stopped. Check CHROME and the browser sandbox.')));
  child.stdio[3].on('error',fail);
  child.stdio[4].on('error',fail);
  child.stdio[4].setEncoding('utf8').on('data', chunk => {
    buffer += chunk;
    let end;
    while ((end=buffer.indexOf('\0')) >= 0) {
      const msg = JSON.parse(buffer.slice(0,end));
      buffer = buffer.slice(end+1);
      if (msg.id !== id || !pending) continue;
      if (msg.error) pending.reject(Error(msg.error.message));
      else pending.resolve(msg.result);
    }
  });
  const timer = setTimeout(()=>fail(Error('PDF timeout')),60000);
  function call(method,params={},sessionId) {
    if (failure) throw failure;
    return new Promise((resolve,reject)=>{
      pending = {resolve,reject};
      child.stdio[3].write(JSON.stringify({id:++id,method,params,sessionId})+'\0');
    });
  }
  try {
    const {targetId} = await call('Target.createTarget',{url:'about:blank'});
    const {sessionId} = await call('Target.attachToTarget',{targetId,flatten:true});
    const expression = `(async()=>{
      ${renderer}
      const style = document.createElement('style');
      style.textContent = ${JSON.stringify(css)};
      document.head.append(style);
      const root = document.createElement('div');
      root.className='print-root';
      document.body.append(root);
      const doc=${JSON.stringify(doc)};
      const pages=await paper.makePaper(structuredClone(doc));
      const bytes=word.buildWord(pages);
      const layout={issues:[]};
      norm.inspectLayout(doc,pages,bytes.length,layout);
      root.append(pages);
      await document.fonts.ready;
      let binary='';
      if(${exportFiles} && (${allowDraft} || !layout.issues.length)){
        for(let i=0;i<bytes.length;i+=16384)binary+=String.fromCharCode(...bytes.subarray(i,i+16384));
      }
      return {layout,docx:btoa(binary)};
    })()`;
    const result = await call('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true},sessionId);
    if (result.exceptionDetails) throw Error(result.exceptionDetails.exception?.description || 'Rendering failed');
    if (!result.result.value) throw Error('Empty report');
    const {layout,docx}=result.result.value;
    if(!docx)return {layout};
    const pdf = await call('Page.printToPDF',{preferCSSPageSize:true,printBackground:true,displayHeaderFooter:false},sessionId);
    return {layout,pdf:Buffer.from(pdf.data,'base64'),docx:Buffer.from(docx,'base64')};
  } finally {
    clearTimeout(timer);
    if (child.pid && child.exitCode === null && !child.signalCode) {
      const exited = new Promise(resolve=>child.once('exit',resolve));
      child.kill();
      await exited;
    }
    await rm(profile,{recursive:true,force:true,maxRetries:5});
  }
}

function diagnose(doc){
  const paths=new Map();
  function visit(blocks,prefix){
    blocks.forEach((b,i)=>{
      const path=prefix+'['+i+']';
      paths.set(b.id,path);
      if(b.type==='section') visit(b.blocks,path+'.blocks');
    });
  }
  visit(doc.blocks,'blocks');
  const targets={meta:'meta',front:'iu3',sheets:'iu3.sheets',editor:'blocks'};
  return norm.inspect(doc).issues.map(issue=>({...issue,path:paths.get(issue.id)||targets[issue.target]}));
}

async function render(input,dir,allowDraft=false) {
  const doc = normalize(input);
  const issues=diagnose(doc);
  const review={checker:'Лист · предварительная проверка МГТУ',testVkrRun:false,
    passed:false,layoutChecked:false,issues,files:[]};
  // Give actionable feedback before spending time in Chromium on an incomplete draft.
  if(issues.length && !allowDraft)return review;
  const {layout,pdf,docx}=await compile(doc,!!dir,allowDraft);
  issues.push(...layout.issues);
  review.layoutChecked=true;
  review.summary=layout.summary;
  review.passed=!issues.length;
  if(!dir || (!review.passed&&!allowDraft))return review;
  await mkdir(dir,{recursive:true});
  const folder = await mkdtemp(join(dir,'report-'));
  const files = [join(folder,'report.pdf'),join(folder,'report.list.json'),join(folder,'report.docx')];
  await writeFile(files[0],pdf);
  await writeFile(files[1],JSON.stringify(doc,null,2));
  await writeFile(files[2],docx);
  return {...review,files,draft:!review.passed};
}
const text = value => ({type:'text',text:JSON.stringify(value)});
async function dispatch(method,params) {
  if (method === 'initialize') {
    const versions = ['2025-11-25','2025-06-18','2025-03-26','2024-11-05'];
    return {protocolVersion:versions.includes(params.protocolVersion)?params.protocolVersion:versions[0],
      capabilities:{tools:{}},instructions,serverInfo:{name:'list-bmstu',version:'1.1.0'}};
  }
  if (method === 'ping') return {};
  if (method === 'tools/list') return {tools};
  if (method !== 'tools/call') throw {code:-32601,message:'Unknown method'};
  const args = params.arguments || {};
  if (!tools.some(t=>t.name===params.name)) throw {code:-32602,message:'Unknown tool'};
  try {
    if (params.name === 'get_template') {
      if (!template.enum.includes(args.template)) throw Error('Choose lab, hw, nir, nir7, vkr, rpz or manual');
      return {content:[text(guide(args.template))]};
    }
    const exporting=params.name==='render_report';
    const dir=exporting?resolve(process.env.LIST_OUTPUT || join(homedir(),'List-reports')):null;
    const review=await render(args.document,dir,exporting && args.allowDraft===true);
    const {files}=review;
    const content = [text(review)];
    if (process.env.LIST_EMBED === '1') {
      for (const [i,file] of files.entries()) {
        const bytes = await readFile(file);
        content.push({type:'resource',resource:{uri:pathToFileURL(file).href,
          mimeType:['application/pdf','application/json','application/vnd.openxmlformats-officedocument.wordprocessingml.document'][i],blob:bytes.toString('base64')}});
      }
    }
    return {content};
  } catch(error) {
    return {isError:true,content:[{type:'text',text:error.message}]};
  }
}
if (['check','render'].includes(process.argv[2])) {
  const dir=process.argv[2]==='render'?resolve(process.argv[4]||'.'):null;
  const result=await render(JSON.parse(await readFile(process.argv[3],'utf8')),dir);
  console.log(JSON.stringify(result));
  if(!result.passed)process.exitCode=2;
} else if (process.argv[2]==='template') {
  console.log(JSON.stringify(guide(process.argv[3]).document,null,2));
} else {
  for await (const line of createInterface({input:process.stdin,crlfDelay:Infinity})) {
    let msg;
    try {
      msg = JSON.parse(line);
      if (msg.jsonrpc!=='2.0' || typeof msg.method!=='string') throw {code:-32600,message:'Invalid request'};
      if (msg.id === undefined) continue;
      console.log(JSON.stringify({jsonrpc:'2.0',id:msg.id,result:await dispatch(msg.method,msg.params||{})}));
    } catch(e) {
      console.log(JSON.stringify({jsonrpc:'2.0',id:msg?.id??null,error:{code:e.code || (msg?-32603:-32700),message:e.message}}));
    }
  }
}
