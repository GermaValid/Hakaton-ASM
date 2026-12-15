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
const doc = {template:'manual',meta:{title:'Тест MCP'},blocks:[{type:'section',title:'Решение',blocks:[
  {type:'text',text:'Закон Ома'}, {type:'formula',expression:'I=U/R'}]}]};
const call = (name,args)=>['tools/call',{name,arguments:args}];
const requests = [['initialize',{protocolVersion:'2025-06-18'}],['notifications/initialized'],['tools/list'],
  ...['lab','nir','hw','rpz','manual'].map(template=>call('get_template',{template})),
  call('render_report',{document:{...doc,blocks:[{type:'formula',expression:'log('}]}})];
if (!process.env.SKIP_PDF) requests.push(call('render_report',{document:doc}));
try {
  const input = requests.map(([method,params],id)=>JSON.stringify({jsonrpc:'2.0',id:id===1?undefined:id,method,params})).join('\n')+'\n';
  const child = spawnSync(process.execPath,[process.argv[2]],{input,encoding:'utf8',timeout:85000,maxBuffer:16000000,
    env:{...process.env,LIST_OUTPUT:dir,LIST_EMBED:'1'}});
  assert.equal(child.status,0,child.stderr);
  const responses = child.stdout.trim().split('\n').map(line=>JSON.parse(line).result);
  assert.equal(responses.length,requests.length-1);
  assert.equal(responses[0].protocolVersion,'2025-06-18');
  assert.equal(responses[1].tools.length,2);
  for (const r of responses.slice(2,7)) readDocument(JSON.parse(r.content[0].text).document);
  assert(responses[7].isError);
  if (!process.env.SKIP_PDF) {
    const {content,isError} = responses[8];
    assert(!isError,content[0].text);
    const [pdf,json] = JSON.parse(content[0].text).files.map(path=>readFileSync(path));
    assert(pdf.length>10000 && pdf.toString('ascii',0,5)==='%PDF-');
    assert.equal(readDocument(json.toString()).meta.title,doc.meta.title);
    assert.equal(content[1].resource.blob,pdf.toString('base64'));
    assert.equal(content[2].resource.blob,json.toString('base64'));
  }
  console.log('List MCP checks passed');
} finally { rmSync(dir,{force:true,recursive:true}); }
