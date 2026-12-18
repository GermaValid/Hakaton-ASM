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

import {forOutput,readDocument} from '../model.mjs';
function section(title,...blocks){return {type:'section',title,blocks};}
function paragraph(text){return {type:'text',text};}
const legacy=readDocument({template:'rpz',blocks:[
  section('Перечень сокращений и обозначений',paragraph('АЧХ — характеристика\nR — сопротивление')),
  section('Введение',paragraph('Ссылки [1, 2].')),
  section('Основная часть',section('Конструкторский раздел',paragraph('Расчёт.'))),
  section('Заключение',paragraph('Итог.')),
  section('Список использованных источников',paragraph('[1] Пример издания за 2020 год.\n[2] Источник https://example.org (дата обращения).')),
  section('Приложение',paragraph('Рис. П.1. Схема.'))
]});
const checks=inspect(legacy);
const warnings=checks.issues.map(i=>i.message).join('\n');
for(const part of ['Реферат','правом поле','ПРИЛОЖЕНИЕ А','ручные номера','без изображений','точный адрес'])
  assert(warnings.includes(part),part);
assert.equal(checks.issues.filter(i=>i.message.includes('недостаточный объём')).length,2);
assert(!warnings.includes('не соответствует списку'));
const output=forOutput(legacy);
assert.equal(output.blocks[2].title,'Конструкторский раздел');
assert.equal(output.blocks.at(-1).title,'ПРИЛОЖЕНИЕ А');
assert.match(output.blocks[4].blocks[0].text,/^1\.\u00a0Пример.*\n2\.\u00a0Источник/);
assert.match(output.blocks[0].blocks[0].text,/характеристика\.\nR — сопротивление\./);
assert.equal(legacy.blocks.at(-1).title,'Приложение');
legacy.blocks[2].blocks.unshift(paragraph('Существенный текст.'));
assert.equal(forOutput(legacy).blocks[2].blocks[0].text,'Существенный текст.');
for(const fix of checks.fixes)fix.block[fix.key]=fix.value;
assert.equal(inspect(legacy).fixes.length,0);
assert.equal(makeDocument('rpz').blocks[0].title,'Реферат');
import {glossaryText} from '../model.mjs';
assert.equal(glossaryText('A — a.\nB — b.\nC — c.\nD — d.'),'A — a; B — b; C — c; D — d.');
assert.equal(glossaryText('Фраза.\nДругая фраза.'),'Фраза.\nДругая фраза.');
