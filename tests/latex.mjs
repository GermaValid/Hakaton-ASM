import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { buildLatex } from '../latex.mjs';
import { makeBlock, makeDocument, readDocument } from '../model.mjs';

const output = process.argv[2];
assert(output, 'Pass an output folder for the TeX fixtures.');

for (const [name, template, titleCommand] of [
  ['manual', 'manual', 'begin{titlepage}'],
  ['lab', 'lab', 'makereporttitle'],
  ['hw', 'hw', 'makereporttitle'],
  ['nir', 'nir', 'makeresearchtitle'],
  ['coursework', 'rpz', 'makecourseworktitle'],
  ['thesis', 'rpz', 'makethesistitle'],
]) {
  const doc = makeDocument(template, template === 'lab');
  Object.assign(doc.meta, {
    title: 'Проверка экспорта',
    variant: '42',
    group: 'ИУ3-73Б',
    author: 'Иванов И. И.',
    supervisor: 'Петров П. П.',
    consultant: 'Сидоров С. С.',
    reviewer: 'Кузнецов К. К.',
    city: 'Москва',
    year: '2027',
    rpzType: name === 'thesis' ? 'thesis' : 'coursework',
  });

  if (name === 'lab') {
    const [, content] = doc.blocks;
    const [theory, practice] = content.blocks;
    const figure = practice.blocks.find(block => block.type === 'figure');
    figure.a3 = true;
    const formula = theory.blocks.find(block => block.type === 'formula');
    const table = practice.blocks.find(block => block.type === 'table');
    theory.blocks.unshift(
      { ...makeBlock('figure'), src: figure.src, caption: 'Первый рисунок' },
      { ...makeBlock('table'), caption: 'Первая таблица', rows: [['Параметр'], ['А']] },
      { ...makeBlock('code'), text: 'if (x < 2) {\n    // Проверка: # & % _\n    print(x);\n}' },
    );
    practice.blocks.unshift({ ...makeBlock('formula'), expression: formula.expression });
    table.rows.push(...Array.from({ length: 95 }, (_, row) => [String(row), 'Строка значения']));
  }

  if (name === 'manual') {
    assert(buildLatex(doc).source.includes('Составил\\par'));
    doc.meta.author += '\nОрлов В. В.';
  }
  const { source, assets } = buildLatex(readDocument(JSON.stringify(doc)));
  assert(source.includes('\\documentclass{bmstu}'));
  assert(source.includes('\\' + titleCommand + '\n'));
  assert(source.includes('государственное автономное образовательное учреждение'));
  if (name === 'manual') {
    assert(source.includes('МЕТОДИЧЕСКИЕ УКАЗАНИЯ'));
    assert(source.includes('Иванов И. И.'));
    assert(source.includes('Составили') && source.includes('Орлов В. В.'));
    assert(!source.includes('Петров П. П.'));
  }
  const directory = join(output, name);
  await mkdir(join(directory, 'images'), { recursive: true });
  await Promise.all([
    writeFile(join(directory, 'report.tex'), source),
    ...assets.map(({ name, data }) => writeFile(join(directory, name), data)),
  ]);
}

for(const title of ['Реферат','Аннотация']){
  const doc=makeDocument('rpz');
  doc.blocks[0].title=title;
  const {source}=buildLatex(doc);
  assert(source.includes(title) && source.indexOf(title)<source.indexOf('\\maketableofcontents'));
  assert(!source.includes('\\addcontentsline{toc}{rootsection}{'+title+'}'));
}
