import {makeDocument,readDocument,TEMPLATES} from './model.mjs';

export function templateJSON(kind) {
  // Omit volatile identifiers. The editor assigns them when importing the reply.
  return JSON.stringify(makeDocument(kind),(key,value)=>key==='id'||key==='level'?undefined:value);
}

export function aiPrompt(kind) {
  return `Подготовь работу «${TEMPLATES[kind].name}» для редактора «Лист». Правила https://germavalid.github.io/Hakaton-ASM/llms.txt
Если инструментов list-bmstu нет, работай прямо в чате. Шаблон уже ниже, его запрашивать не нужно. Если сайт недоступен, используй этот шаблон. Сохрани template, структуру и роли разделов. Заполни meta и вложенные blocks. В text каждый абзац с новой строки, в formula пиши expression, в table нужны caption и rows с заголовками. Не добавляй пустых блоков. В списке источников укажи проверенные записи по одной на строку, в тексте дай ссылки [1], [2]. Не придумывай персональные данные, источники и результаты. Если данных мало, оставь неизвестные поля пустыми и перечисли, что осталось заполнить.
${kind==='rpz'?'Для РПЗ заполни реферат, раскрой расчёты и выводы в нескольких содержательных абзацах. В meta.title оставь только тему. Заверши строки сокращений точками. Источники без ручной нумерации, URL ведут к публикациям. Для приложений используй кириллические буквы А, Б. Подпись не заменяет рисунок.':''}
Верни весь документ одним валидным JSON в блоке кода без комментариев и многоточий. Переносы внутри строк экранируй как \\n. Проверку запустит сайт после вставки. Если доступны инструменты list-bmstu, выполни check_report и render_report по инструкции.
Шаблон
${templateJSON(kind)}
Моё задание — `;
}

export function readReply(raw) {
  if(new Blob([raw]).size>48*1024*1024)throw Error('Размер ответа превышает 48 МБ.');
  const source=raw.trim();
  const fenced=[...source.matchAll(/^```(?:json)?[ \t]*\r?\n([\s\S]*?)^```[ \t]*\r?$/gim)];
  const documents=fenced.filter(m=>m[1].trimStart().startsWith('{'));
  if(documents.length>1)throw Error('В ответе несколько документов. Вставьте один блок JSON.');
  let value;
  try { value=JSON.parse(documents[0]?.[1]??source); }
  catch { throw Error('Не удалось прочитать JSON. Скопируйте целиком блок от первой { до последней } и проверьте, что ответ не оборвался.'); }
  const input=value?.document??value;
  if(!Object.hasOwn(TEMPLATES,input?.template)||!Array.isArray(input.blocks)||!input.blocks.length)
    throw Error('Нужен документ «Листа» с полями template и непустым массивом blocks.');
  const base=makeDocument(input.template);
  return readDocument({...input,meta:{...base.meta,...input.meta}});
}
