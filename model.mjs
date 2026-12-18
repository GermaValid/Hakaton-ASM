export const TEMPLATES = {
  lab: {
    name: 'Лабораторная работа',
    short: 'Лабораторная',
    description: 'Цель работы, эксперимент, обработка результатов и выводы',
    icon: 'flask',
  },
  hw: {
    name: 'Домашнее задание',
    short: 'Домашнее задание',
    description: 'Постановка задачи, расчёт и ответ',
    icon: 'pencil',
  },
  nir: {
    name: 'Научно-исследовательская работа',
    short: 'НИР',
    description: 'Реферат, обзор литературы, методика и результаты',
    icon: 'search',
  },
  rpz: {
    name: 'Расчётно-пояснительная записка',
    short: 'РПЗ',
    description: 'Исследовательская, расчётная и проектная части',
    icon: 'file',
  },
  vkr: {name:'ВКР бакалавра · ИУ3', short:'ВКР бакалавра', icon:'school',
    description:'Аннотация на стр. 5, три части РПЗ, приложения и 8 листов А3'},
  nir7: {name:'НИР 7-го семестра · ИУ3', short:'НИР · 7 семестр', icon:'search',
    description:'Задание, обзор, практическая часть, оценка руководителя и 5 листов А3'},
  manual: {
    name: 'Методические указания',
    short: 'Методичка',
    description: 'Для преподавателей. Теория, задания, требования к отчёту и критерии оценки',
    icon: 'book',
  },
};

const BLOCK_TYPES = ['section', 'text', 'code', 'figure', 'formula', 'table'];

const researchLayout = [
  ['Термины и определения'],
  ['Перечень сокращений и обозначений'],
  ['Введение'],
  ['Основная часть', ['Аналитический раздел'], ['Конструкторский раздел'],
    ['Технологический раздел'], ['Исследовательский раздел']],
  ['Заключение'],
  ['Список использованных источников'],
  ['Приложение'],
];

const templateLayouts = {
  vkr: [
    ['Введение'],
    ['Основная часть',
      ['Исследовательская часть',['Анализ предметной области'],['Обзор существующих методов'],['Выбор метода и постановка задачи']],
      ['Конструкторская часть',['Архитектура решения'],['Разработка алгоритмов и модулей'],['Реализация и интеграция']],
      ['Технологическая часть',['Методика тестирования'],['Протокол испытаний'],['Анализ результатов']]],
    ['Заключение'],['Список использованных источников'],['Приложение А']
  ],
  nir7: [
    ['Введение'],['Основная часть',['Актуальность и постановка задачи'],['Обзор литературы'],
      ['Практическая часть',['Методика исследования'],['Результаты и их анализ']]],
    ['Заключение'],['Список использованных источников'],['Приложение А']
  ],
  lab: [
    ['Основная часть', ['Теоретический раздел'], ['Практический раздел']],
    ['Заключение'],
    ['Приложение'],
  ],
  hw: [
    ['Введение'],
    ['Основная часть', ['Постановка задачи'], ['Решение'], ['Ответ']],
    ['Заключение'],
  ],
  nir: [['Реферат'], ...researchLayout],
  manual: [
    ['Введение', ['Цель и задачи'], ['Ожидаемые результаты обучения']],
    ['Теоретические сведения'],
    ['Практическая часть', ['Оборудование и программное обеспечение'],
      ['Порядок выполнения работы'], ['Варианты заданий'], ['Пример выполнения']],
    ['Требования к отчёту'],
    ['Контрольные вопросы'],
    ['Критерии оценивания'],
    ['Рекомендуемая литература'],
  ],
  rpz: [['Реферат'], ...researchLayout.slice(0,-1), ['Приложение А']],
};

const defaultFaculty = 'Информатика, искусственный интеллект и системы управления';
const metadataKeys = ['title', 'course', 'author', 'group', 'supervisor', 'faculty', 'department',
  'city', 'year', 'number', 'variant', 'consultant', 'reviewer', 'rpzType'];
const sectionDefaults = ['Раздел', 'Подраздел', 'Пункт', 'Подпункт'];
let idSequence = 0;

function makeId() {
  return globalThis.crypto?.randomUUID?.() ?? `block-${Date.now().toString(36)}-${(++idSequence).toString(36)}`;
}

export function makeBlock(type, level = 1) {
  const block = { id: makeId(), type };
  switch (type) {
    case 'section':
      if (!Number.isInteger(level) || level < 1 || level > 4) {
        throw new Error('В документе может быть до четырёх уровней разделов.');
      }
      return { ...block, title: sectionDefaults[level - 1], level, blocks: [] };
    case 'text':
    case 'code':
      return { ...block, text: '' };
    case 'figure':
      return { ...block, caption: '', src: '', a3: false };
    case 'formula':
      return { ...block, expression: '', mode: 'simple', explain: false, variables: [] };
    case 'table':
      return { ...block, caption: '', rows: [['', ''], ['', ''], ['', '']] };
    default:
      throw new Error('Неизвестный тип блока.');
  }
}

function section(level, title, blocks = []) {
  return { ...makeBlock('section', level), title, blocks };
}

function textBlock(text) {
  return { ...makeBlock('text'), text };
}

function layoutSection([title, ...children], level = 1) {
  const blocks = children.map(child => layoutSection(child, level + 1));
  return section(level, title, blocks.length ? blocks : [makeBlock('text')]);
}

function demoBlocks() {
  return [
    section(1, 'Введение', [
      textBlock('Цель работы — исследовать заряд конденсатора и определить постоянную времени RC-цепи. Источник подаёт ступень напряжения 5 В на последовательную цепь из резистора и конденсатора.'),
    ]),
    section(1, 'Основная часть', [
      section(2, 'Теоретические сведения', [
        textBlock('Скорость заряда конденсатора зависит от сопротивления резистора и ёмкости. Через одну постоянную времени напряжение на конденсаторе достигает примерно 63 % установившегося значения.'),
        {
          ...makeBlock('formula'),
          expression: 'τ = R*C',
          explain: true,
          variables: [
            { symbol: 'τ', description: 'постоянная времени, с' },
            { symbol: 'R', description: 'сопротивление резистора, Ом' },
            { symbol: 'C', description: 'ёмкость конденсатора, Ф' },
          ],
        },
        section(3, 'Параметры модели', [
          section(4, 'Начальное условие', [
            textBlock('До включения источника конденсатор разряжен. Сопротивление резистора составляет 1 кОм, ёмкость конденсатора — 100 мкФ.'),
          ]),
        ]),
      ]),
      section(2, 'Результаты моделирования', [
        textBlock('На рисунке 1 показана зависимость напряжения от времени. Отсчёты для выбранных моментов времени приведены в таблице 1.'),
        { ...makeBlock('figure'), caption: 'График заряда конденсатора', src: demoPlot },
        {
          ...makeBlock('table'),
          caption: 'Напряжение на конденсаторе',
          rows: [
            ['Время, с', 'Напряжение, В'],
            ['0,00', '0,00'],
            ['0,10', '3,16'],
            ['0,20', '4,32'],
            ['0,30', '4,75'],
          ],
        },
      ]),
    ]),
    section(1, 'Заключение', [
      textBlock('Расчётная постоянная времени равна 0,10 с. В этот момент напряжение достигает 3,16 В, что составляет около 63 % от напряжения источника.'),
    ]),
  ];
}

export function iuProfile(template) {
  if (template === 'vkr') return {min:50, count:8, forms:['Задание на ВКР · 1','Задание на ВКР · 2','Календарный план']};
  if (template === 'nir7') return {min:20, count:5, forms:['Задание на НИР']};
}

function iuSettings(template, data = {}) {
  const spec = iuProfile(template);
  if (!spec) return {};
  const sheets = Array.isArray(data?.sheets) ? data.sheets : [];
  return {iu3:{
    grade:readText(data?.grade), abstract:readText(data?.abstract), keywords:readText(data?.keywords),
    forms:spec.forms.map((_,i)=>readImage(data?.forms?.[i])),
    sheets:Array.from({length:Math.max(spec.count,sheets.length)},(_,i)=>({
      caption:readText(sheets[i]?.caption),src:readImage(sheets[i]?.src)
    }))
  }};
}

function newLayout(template) {
  const items = templateLayouts[template].map(item => layoutSection(item));
  if (iuProfile(template)) {
    items[1].role = 'body';
    items[3].role = 'sources';
    items[4].role = 'appendix';
    items[4].blocks = [textBlock('Текст программы'), makeBlock('code')];
  }
  return items;
}

export function makeDocument(template = 'lab', demo = false) {
  if (!Object.hasOwn(TEMPLATES, template)) throw new Error('Выберите известный шаблон.');
  return {
    schemaVersion: 1,
    template,
    ...iuSettings(template),
    meta: {
      title: demo && template === 'lab' ? 'Исследование переходного процесса в RC-цепи' : '',
      course: demo && template === 'lab' ? 'Электротехника' : '',
      author: '',
      group: '',
      supervisor: '',
      faculty: defaultFaculty,
      department: 'ИУ3 — Информационные системы и телекоммуникации',
      city: 'Москва',
      year: String(new Date().getFullYear()),
      number: template === 'lab' || template === 'hw' ? '1' : '',
      variant: '',
      consultant: '',
      reviewer: '',
      rpzType: 'coursework',
    },
    blocks: demo && template === 'lab'
      ? demoBlocks()
      : newLayout(template),
  };
}

export function titleProfile(doc) {
  const { template, meta } = doc;
  if (template === 'manual') {
    const authors = (meta.author || '').split(/[,;\r\n]+/).map(name => name.trim()).filter(Boolean);
    return { kind: 'manual', heading: 'Методические указания', authors,
      authorLabel: authors.length > 1 ? 'Составили' : 'Составил' };
  }
  const language = {
    lab: 'лабораторной работе',
    hw: 'домашнему заданию',
  };
  if (Object.hasOwn(language, template)) {
    const number = meta.number?.trim();
    return {
      kind: 'report',
      heading: 'Отчёт',
      subtitle: 'по ' + language[template] + (number ? ' № ' + number : ''),
      advisor: 'Преподаватель',
    };
  }
  const kind = template === 'vkr' ? 'thesis' : ['nir','nir7'].includes(template) ? 'research' : meta.rpzType === 'thesis' ? 'thesis' : 'coursework';
  return {
    kind,
    heading: 'Расчётно-пояснительная записка',
    subtitle: {
      research: 'К научно-исследовательской работе',
      coursework: 'К курсовой работе',
      thesis: 'К выпускной квалификационной работе',
    }[kind],
    advisor: {
      research: 'Руководитель НИР',
      coursework: 'Руководитель курсовой работы',
      thesis: 'Руководитель ВКР',
    }[kind],
  };
}

function record(value, error) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(error);
  return value;
}

function readText(value, fallback = '') {
  return typeof value === 'string' ? value : typeof value === 'number' && Number.isFinite(value) ? String(value) : fallback;
}

function readImage(value) {
  const source = readText(value);
  if (!source) return '';
  const image = /^data:image\/(png|jpe?g);base64,([A-Za-z0-9+/]+={0,2})$/i.exec(source);
  if (!image) throw new Error('Изображение должно быть встроено в файл в формате PNG или JPEG.');
  return `data:image/${image[1].toLowerCase() === 'png' ? 'png' : 'jpeg'};base64,${image[2]}`;
}

function readRows(rows) {
  if (!Array.isArray(rows) || !rows.length || rows.length > 200 ||
      rows.some(row => !Array.isArray(row) || row.length > 16)) {
    throw new Error('Таблица должна содержать от 1 до 200 строк и не более 16 столбцов.');
  }
  const width = Math.max(1, ...rows.map(row => row.length));
  return rows.map(row => Array.from({ length: width }, (_, index) => readText(row[index])));
}

function readBlocks(items, expectedLevel, ids) {
  if (!Array.isArray(items)) throw new Error('В файле отсутствует список блоков.');
  return items.map(value => {
    const source = record(value, 'В документе найден блок неверного формата.');
    const { type } = source;
    if (!BLOCK_TYPES.includes(type)) throw new Error('В документе найден неизвестный тип блока.');

    let id = readText(source.id);
    if (!/^[\w-]{1,120}$/.test(id) || ids.has(id)) id = makeId();
    ids.add(id);
    const block = { id, type };

    switch (type) {
      case 'section': {
        const level = Number(source.level ?? expectedLevel);
        if (level !== expectedLevel || level > 4) {
          throw new Error('Проверьте вложенность разделов. Допускаются четыре уровня без пропусков.');
        }
        return {
          ...block,
          level,
          ...(['body','sources','appendix'].includes(source.role) ? {role:source.role} : {}),
          title: readText(source.title, sectionDefaults[level - 1]),
          blocks: readBlocks(source.blocks ?? [], level + 1, ids),
        };
      }
      case 'text':
      case 'code':
        return { ...block, text: readText(source.text) };
      case 'figure':
        return { ...block, caption: readText(source.caption), src: readImage(source.src), a3: source.a3 === true };
      case 'formula':
        return {
          ...block,
          mode: source.mode === 'latex' || (!source.mode && /\\[a-zA-Z]|\$/.test(readText(source.expression))) ? 'latex' : 'simple',
          expression: readText(source.expression),
          explain: source.explain === true,
          variables: Array.isArray(source.variables) ? source.variables.map(value => {
            const variable = record(value, 'Неверный формат переменной формулы.');
            return { symbol: readText(variable.symbol), description: readText(variable.description) };
          }) : [],
        };
      case 'table':
        return { ...block, caption: [source.caption,source.title,source.name,source.tableName]
          .map(v=>readText(v)).find(v=>v.trim()) || '', rows: readRows(source.rows) };
    }
  });
}

export function readDocument(input) {
  let parsed = input;
  if (typeof input === 'string') {
    try {
      parsed = JSON.parse(input.replace(/^\uFEFF/, ''));
    } catch {
      throw new Error('Файл не удалось прочитать. Проверьте формат документа «Лист».');
    }
  }
  const source = record(parsed, 'Файл не содержит документ «Лист».');
  if (source.schemaVersion != null && source.schemaVersion !== 1) {
    throw new Error('Эта версия файла пока не поддерживается.');
  }
  if (!Object.hasOwn(TEMPLATES, source.template)) throw new Error('В файле указан неизвестный шаблон.');

  return {
    schemaVersion: 1,
    template: source.template,
    ...iuSettings(source.template,source.iu3),
    meta: Object.fromEntries(metadataKeys.map(key => [
      key, readText(source.meta?.[key], { faculty: defaultFaculty, rpzType: 'coursework' }[key]),
    ])),
    blocks: readBlocks(source.blocks, 1, new Set(['root'])),
  };
}

export function documentIndex(doc) {
  const sections = [];
  const labels = new Map();
  const counts = { section: 0, text: 0, code: 0, figure: 0, formula: 0, table: 0 };
  const numbered = { figure: 0, formula: 0, table: 0 };
  const ranks = [0, 0, 0];

  function visit(blocks) {
    for (const block of blocks) {
      counts[block.type] += 1;
      if (block.type === 'section') {
        let number = '';
        if (block.level > 1) {
          const index = block.level - 2;
          ranks[index] += 1;
          ranks.fill(0, index + 1);
          number = ranks.slice(0, index + 1).join('.');
        }
        labels.set(block.id, number);
        sections.push({ id: block.id, title: block.title, level: block.level, number });
        visit(block.blocks);
      } else if (
        block.type === 'table' ||
        (block.type === 'figure' && block.src) ||
        (block.type === 'formula' && block.expression.trim())
      ) {
        numbered[block.type] += 1;
        labels.set(block.id, String(numbered[block.type]));
      }
    }
  }

  visit(doc.blocks);
  return { sections, labels, counts };
}

const demoPlot = 'data:image/png;base64,' + [
  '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',
].join('');
// The editor keeps the structural folder so existing block IDs and nesting remain editable.
export function isBodyFolder(b) {
  return b.type==='section' && b.level===1 && /^основная часть$/iu.test(b.title.trim()) &&
    b.blocks.some(x=>x.type==='section') &&
    b.blocks.every(x=>x.type==='section'||(x.type==='text'&&!x.text.trim()));
}

export function isBibliography(b) {
  return b.role==='sources'||/^(?:список (?:использованных )?(?:источников|литературы)|литература)$/iu.test(b.title?.trim());
}

export function isGlossary(b) {
  return /^(?:перечень|список) (?:сокращений|обозначений)/iu.test(b?.title?.trim());
}

export const sourcePrefix=/^(?:\[(\d+)\]|(\d{1,3})[.)](?=\s))\s*/u;
export const appendixLetters='АБВГДЕЖИКЛМНПРСТУФХЦШЩЭЮЯ';
export function appendixHeading(title,index) {
  const match=/^приложение(?:\s+([A-ZА-ЯЁ])(?=[.\s:—–-]|$))?\s*[.:—–-]?\s*(.*)$/iu.exec(title.trim());
  if(!match||!/^приложение(?:$|[.\s:—–-])/iu.test(title.trim())||!appendixLetters[index])return null;
  const suffix=match[2].trim();
  return 'Приложение '+appendixLetters[index]+(suffix?' '+suffix:'');
}

export function punctuateList(text) {
  return text.split('\n').map(s=>s.trimEnd().replace(/([\p{L}\p{N})»])$/u,'$1.')).join('\n');
}

// Short isolated lines in a glossary can be misread as a ragged right margin.
// Combine only uniform abbreviation–definition pairs, retaining their order.
export function glossaryText(text){
  const lines=punctuateList(text).split('\n').map(s=>s.trim()).filter(Boolean);
  if(lines.length<4||!lines.every(s=>/^[^—]{1,24}\s+—\s+.+\.$/u.test(s)))return punctuateList(text);
  const groups=[];
  for(let i=0;i<lines.length;){
    const group=lines.slice(i,i+(lines.length-i<=6?6:4));
    groups.push(group.map(s=>s.slice(0,-1)).join('; ')+'.');
    i+=group.length;
  }
  return groups.join('\n');
}

// Front matter stays editable and numbered but is outside the contents.
export function splitFrontMatter(blocks) {
  const front = [], body = [];
  for (const block of blocks) {
    const abstract = block.type === 'section' && block.level === 1 &&
      /^(реферат|аннотация)$/iu.test(block.title.trim());
    (abstract ? front : body).push(block);
  }
  return {front, body};
}

export function forOutput(doc){
  if(doc.template!=='rpz')return doc;
  let appendix=0;
  const blocks=doc.blocks.flatMap(b=>{
    if(b.type!=='section')return [b];
    if(isBodyFolder(b))return b.blocks.filter(x=>x.type==='section');
    const heading=appendixHeading(b.title,appendix);
    if(heading){
      appendix++;
      return [{...b,title:heading.toUpperCase()}];
    }
    if(isGlossary(b))return [{...b,blocks:b.blocks.map(x=>x.type==='text'?{...x,text:glossaryText(x.text)}:x)}];
    if(!isBibliography(b))return [b];
    let count=0;
    return [{...b,title:'Список использованных источников',blocks:b.blocks.map(x=>{
      if(x.type!=='text')return x;
      const text=x.text.split(/\r?\n/).map(s=>s.trim()).filter(Boolean).map(s=>{
        const prefix=sourcePrefix.exec(s);
        // Keep conflicting explicit numbers until the author resolves the references.
        const n=prefix?Number(prefix[1]||prefix[2]):count+1;
        count++;
        return n+'.\u00a0'+s.replace(sourcePrefix,'');
      }).join('\n');
      return {...x,text};
    })}];
  });
  const abstract=blocks.findIndex(b=>/^реферат$|^аннотация$/iu.test(b.title?.trim()));
  if(abstract>0)blocks.unshift(...blocks.splice(abstract,1));
  return {...doc,blocks};
}

// Browser print dialogs use the page title as the suggested PDF basename.
export function pdfTitle({template, meta}, part = 'all') {
  const type = template === 'rpz'
    ? (meta.rpzType === 'thesis' ? 'ВКР' : 'Курсовая работа')
    : TEMPLATES[template]?.name.replace(' · ИУ3', '');
  const suffix = {body:'РПЗ', sheets:'Графическая часть А3'}[part];
  const clean = value => (value || '').replace(/[<>:"/\\|?*\x00-\x1f]+/g, ' ')
    .replace(/\s+/g, ' ').trim().replace(/[. ]+$/, '');
  const authors = (meta.author || '').split(/[,;\r\n]+/).map(s => s.trim()).filter(Boolean).join(', ');
  const fields = [type, meta.title, authors, suffix].map(clean).filter(Boolean);
  if (!fields.length) return 'Документ';
  // Reserve space for every field and the extension on UTF-8 filesystems.
  const encoder = new TextEncoder();
  const bytes = s => encoder.encode(s).length;
  const separator = ' — ';
  let remaining = 240 - (fields.length - 1) * bytes(separator);
  const order = fields.map((_, i) => i).sort((a,b) => bytes(fields[a]) - bytes(fields[b]));
  order.forEach((i, n) => {
    const budget = Math.floor(remaining / (order.length - n));
    if (bytes(fields[i]) > budget) {
      let prefix = '';
      for (const char of fields[i]) {
        if (bytes(prefix + char + '…') > budget) break;
        prefix += char;
      }
      fields[i] = prefix.trimEnd() + '…';
    }
    remaining -= bytes(fields[i]);
  });
  return fields.join(separator);
}
