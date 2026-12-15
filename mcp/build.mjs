// Bundle a portable stdio server with exactly the same renderer as the editor.
import { readFile, writeFile } from 'node:fs/promises';
const read = path => readFile(new URL('../' + path, import.meta.url), 'utf8');
const modules = {};
for (const name of ['model','formula','crest','paper']) {
  const source = await read(name + '.mjs');
  const names = [...source.matchAll(/^export (?:async )?(?:function|const) (\w+)/gm)].map(m => m[1]);
  modules[name] = 'const ' + name + ' = (()=>{\n' + source.replace(/^export /gm, '')
    .replace(/^import (.+) from '\.\/(\w+)\.mjs';/gm, 'const $1 = $2;') +
    '\nreturn {' + names.join(',') + '};})();\n';
}
const common = modules.model + modules.formula;
const renderer = common + modules.crest + modules.paper;
const css = await read('styles.css') + '\n' + await read('print.css');
await writeFile(process.argv[2] || 'list-mcp.mjs', common +
  'const renderer = ' + JSON.stringify(renderer) + ';\nconst css = ' + JSON.stringify(css) + ';\n' + await read('mcp/server.mjs'));
