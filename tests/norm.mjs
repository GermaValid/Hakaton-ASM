import assert from 'node:assert/strict';
import { makeDocument,makeBlock } from '../model.mjs';
import { inspect } from '../norm.mjs';

const doc=makeDocument('vkr'), intro=doc.blocks[0], refs=doc.blocks[3];
const text=intro.blocks[0], formula=makeBlock('formula'), table=makeBlock('table');
text.text='  Пример [1–2] и [4].';
refs.blocks[0].text='Первая книга\nВторая книга\nТретья книга';
intro.blocks.push(formula,table);
const {issues,fixes}=inspect(doc);
assert(issues.some(i=>i.id===text.id && i.message.includes('[4]')));
assert(issues.some(i=>i.id===refs.blocks[0].id && i.message.endsWith(' 3.')));
assert(issues.some(i=>i.id===table.id && i.message.includes('столбцов')));
assert(issues.some(i=>i.id===formula.id));
assert.equal(fixes[0].value,'Пример [1–2] и [4].');
assert.equal(text.text,fixes[0].old);
text.text='См. [1–3].';
assert(!inspect(doc).issues.some(i=>i.message.includes('квадратных')||i.message.startsWith('Ссылка')));
assert(!inspect(makeDocument('lab',true)).issues.some(i=>i.target==='sheets'));
