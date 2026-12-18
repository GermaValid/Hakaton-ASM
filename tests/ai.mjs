import assert from 'node:assert/strict';
import {TEMPLATES} from '../model.mjs';
import {aiPrompt,templateJSON,readReply,courseRules} from '../ai.mjs';
import {mkdir,writeFile,readFile} from 'node:fs/promises';

const guide=await readFile(new URL('../llms.txt',import.meta.url),'utf8');
for(const kind of Object.keys(TEMPLATES)){
  const json=templateJSON(kind);
  assert(guide.includes('/templates/'+kind+'.txt'));
  assert(aiPrompt(kind).includes(json));
  const doc=readReply('Ваш ответ\n```json\n'+json+'\n```\nПроверьте реквизиты.');
  assert.equal(doc.template,kind);
  assert(doc.blocks[0].id);
  if(kind==='rpz')assert.equal(doc.meta.rpzType,'coursework');
  if(kind==='vkr')assert.equal(doc.blocks[1].role,'body');
  if(process.argv[2]){
    await mkdir(process.argv[2],{recursive:true});
    await writeFile(process.argv[2]+"/"+kind+"-prompt.txt",aiPrompt(kind));
    await writeFile(process.argv[2]+'/'+kind+'.txt',JSON.stringify(JSON.parse(json),null,2)+'\n');
  }
}
assert.throws(()=>readReply('{"blocks":'));
assert.throws(()=>readReply('{"template":"rpz","blocks":[]}'));
assert.throws(()=>readReply('```json\n{}\n```\n```json\n{}\n```'));
assert(guide.includes(courseRules));
assert(guide.includes(templateJSON('rpz')));
const prompt=aiPrompt('rpz');
assert(prompt.includes(courseRules));
const course=readReply(prompt.split('\nШаблон\n')[1].split('\n')[0]);
assert.equal(course.blocks[0].title,'Реферат');
assert.equal(course.blocks.find(b=>b.title==='Основная часть').blocks.length,4);
assert(prompt.includes('report.list.json'));

import {blockRules} from '../ai.mjs';
import {parseFormula,renderFormula,formulaVariables} from '../formula.mjs';
assert(guide.includes(blockRules) && prompt.includes(blockRules));
for(const line of blockRules.split('\n').filter(s=>s.startsWith('{'))){
  const block=JSON.parse(line);
  if(block.type==='formula'){
    const tex=parseFormula(block.expression,block.mode);
    assert(renderFormula(tex,'latex').includes('<math'));
    assert(formulaVariables(block.expression,block.mode).length);
  }
}
const rows=[['Ток, А'],['0,5']];
for(const key of ['caption','title','name','tableName']){
  const input={template:'rpz',blocks:[{type:'table',id:'table-1',[key]:'Измерения',rows}]};
  const doc=readReply(JSON.stringify(input));
  assert.equal(doc.blocks[0].caption,'Измерения');
  doc.blocks[0].caption='Новые измерения';
  const block=readReply(JSON.stringify(doc)).blocks[0];
  assert.deepEqual(block,{type:'table',id:'table-1',caption:'Новые измерения',rows});
}
assert.throws(()=>parseFormula('\\begin{matrix}x\\end{cases}','latex'));
