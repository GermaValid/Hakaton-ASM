import { spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readDocument } from '../model.mjs';
import { parseFormula,formulaExamples } from '../formula.mjs';
for (const [mode,examples] of Object.entries(formulaExamples)) {
  for (const [example] of examples) parseFormula(example,mode);
}
const dir = mkdtempSync(join(tmpdir(),'list-test-'));
const doc = {template:'manual',meta:{title:'Тест MCP',author:'Тестовый автор'},blocks:[{type:'section',title:'Решение',blocks:[
  {type:'text',text:'Закон Ома'}, {type:'formula',expression:'I=U/R'}]}]};
const call = (name,args)=>['tools/call',{name,arguments:args}];
const requests = [['initialize',{protocolVersion:'2025-06-18'}],['notifications/initialized'],['tools/list'],
  ...['lab','nir','hw','rpz','manual','nir7','vkr'].map(template=>call('get_template',{template})),
  call('render_report',{document:{...doc,blocks:[{type:'formula',expression:'log('}]}})];
const incomplete={...doc,meta:{},blocks:[{type:'section',title:'Пример',blocks:[]}]};
requests.push(call('check_report',{document:incomplete}),call('render_report',{document:incomplete}));
if (!process.env.SKIP_PDF) requests.push(call('check_report',{document:doc}),call('render_report',{document:doc}),
  call('render_report',{document:{...doc,meta:{}},allowDraft:true}));
try {
  const input = requests.map(([method,params],id)=>JSON.stringify({jsonrpc:'2.0',id:id===1?undefined:id,method,params})).join('\n')+'\n';
  const child = spawnSync(process.execPath,[process.argv[2]],{input,encoding:'utf8',timeout:85000,maxBuffer:16000000,
    env:{...process.env,LIST_OUTPUT:dir,LIST_EMBED:'1'}});
  assert.equal(child.status,0,child.stderr);
  const responses = child.stdout.trim().split('\n').map(line=>JSON.parse(line).result);
  assert.equal(responses.length,requests.length-1);
  assert.equal(responses[0].protocolVersion,'2025-06-18');
  assert.match(responses[0].instructions,/check_report/);
  assert.match(responses[0].instructions,/Профиль РПЗ-3/);
  assert.deepEqual(responses[1].tools.map(t=>t.name),['get_template','check_report','render_report']);
  const data=i=>JSON.parse(responses[i].content[0].text);
  for(let i=2;i<9;i++){
    readDocument(data(i).document);
    assert.equal(data(i).instructions,responses[0].instructions);
  }
  assert(responses[9].isError);
  for(const i of [10,11]){
    assert.equal(data(i).passed,false);
    assert.equal(data(i).testVkrRun,false);
    assert(data(i).issues.some(issue=>issue.path==='blocks[0]'));
    assert.deepEqual(data(i).files,[]);
  }
  if (!process.env.SKIP_PDF) {
    const {content,isError} = responses[13];
    assert.equal(data(12).passed,true);
    assert.equal(data(12).layoutChecked,true);
    assert.deepEqual(data(12).files,[]);
    assert.equal(data(13).passed,true);
    assert.equal(data(14).draft,true);
    assert.equal(data(14).passed,false);
    assert(!isError,content[0].text);
    const [pdf,json,docx] = JSON.parse(content[0].text).files.map(path=>readFileSync(path));
    assert(pdf.length>10000 && pdf.toString('ascii',0,5)==='%PDF-');
    assert.equal(readDocument(json.toString()).meta.title,doc.meta.title);
    assert.equal(content[1].resource.blob,pdf.toString('base64'));
    assert.equal(content[2].resource.blob,json.toString('base64'));
    assert.equal(content[3].resource.blob,docx.toString('base64'));
    assert.equal(docx.toString('ascii',0,2),'PK');
    assert(docx.includes('Тестовый автор') && docx.includes('<m:f>'));
  }
  console.log('List MCP checks passed');
} finally { rmSync(dir,{force:true,recursive:true}); }
