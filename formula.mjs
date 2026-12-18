const greek = new Map([
  ...'alpha beta gamma delta epsilon zeta eta theta iota kappa lambda mu nu xi omicron pi rho sigma tau upsilon phi chi psi omega'
    .split(' ').map((name, index) => [name, [...'αβγδεζηθικλμνξοπρστυφχψω'][index]]),
  ...'Gamma Delta Theta Lambda Xi Pi Sigma Upsilon Phi Psi Omega'
    .split(' ').map((name, index) => [name, [...'ΓΔΘΛΞΠΣΥΦΨΩ'][index]]),
  ['varepsilon', 'ϵ'], ['vartheta', 'ϑ'], ['varrho', 'ϱ'], ['varsigma', 'ς'],
  ['varphi', 'ϕ'], ['varkappa', 'ϰ'],
]);

const greekNames = new Map([...greek].map(([name, glyph]) => [glyph, name]));
const relations = new Map([
  ['=', '='], ['<', '<'], ['>', '>'], ['<=', '≤'], ['>=', '≥'], ['!=', '≠'],
  ['≤', '≤'], ['≥', '≥'], ['≠', '≠'], ['≈', '≈'], ['∼', '∼'],
]);
const operators = new Map([
  ['le', '≤'], ['leq', '≤'], ['ge', '≥'], ['geq', '≥'], ['ne', '≠'], ['neq', '≠'],
  ['approx', '≈'], ['sim', '∼'], ['equiv', '≡'], ['cdot', '·'], ['times', '×'],
  ['div', '÷'], ['pm', '±'], ['mp', '∓'], ['colon', ':'], ['mid', '|'],
  ['in', '∈'], ['notin', '∉'], ['to', '→'], ['rightarrow', '→'], ['leftarrow', '←'],
  ['partial', '∂'], ['nabla', '∇'], ['infty', '∞'], ['ldots', '…'], ['dots', '…'],
  ['cdots', '⋯'], ['langle', '⟨'], ['rangle', '⟩'], ['lvert', '|'], ['rvert', '|'],
  ['{', '{'], ['}', '}'], ['%', '%'], ['&', '&'], ['_', '_'], ['#', '#'], ['$', '$'],
  ['circ','∘'], ['bullet','∙'], ['ast','∗'], ['star','⋆'], ['propto','∝'], ['angle','∠'],
  ['Rightarrow','⇒'], ['Leftarrow','⇐'], ['Leftrightarrow','⇔'], ['leftrightarrow','↔'],
  ['forall','∀'], ['exists','∃'], ['subseteq','⊆'], ['cup','∪'], ['cap','∩'], ['perp','⊥'],
  ['ll','≪'], ['gg','≫'], ['simeq','≃'], ['parallel','∥'], ['vert','|'], ['|','‖'],
  ['Vert', '‖'], ['lVert', '‖'], ['rVert', '‖'],
]);
const texOperators = new Map([
  ['≤', '\\leq'], ['≥', '\\geq'], ['≠', '\\neq'], ['≈', '\\approx'],
  ['∼', '\\sim'], ['×', '\\times'], ['·', '\\cdot'], ['±', '\\pm'], ['∞', '\\infty'],
]);
const functions = new Set(['sin', 'cos', 'tan', 'cot', 'arcsin', 'arccos', 'arctan', 'ln', 'exp', 'max', 'min', 'det']);
const largeOperators = new Map([['sum', '∑'], ['int', '∫'], ['prod', '∏'], ['lim', 'lim']]);
const styles = new Map([
  ['mathrm', 'normal'], ['mathit', 'italic'], ['mathbf', 'bold'], ['mathsf', 'sans-serif'],
  ['mathtt', 'monospace'], ['mathbb', 'double-struck'], ['mathcal', 'script'],
]);
const accents = new Map([
  ['bar', '¯'], ['overline', '¯'], ['hat', '^'], ['widehat', '^'],
  ['tilde', '~'], ['widetilde', '~'], ['vec', '→'], ['dot', '˙'], ['ddot', '¨'],
]);
const spaces = new Map([
  [',', '0.167em'], [';', '0.278em'], [':', '0.222em'], ['!', '-0.167em'],
  [' ', '0.333em'], ['quad', '1em'], ['qquad', '2em'],
]);

const atom = (value, role = 'operator', latex) => ({ kind: 'atom', value, role, latex });
const script = (base, sub = null, sup = null, limits = false) => ({ kind: 'script', base, sub, sup, limits });
const sequence = items => items.length === 1 ? items[0] : { kind: 'sequence', items };
const fraction = (numerator, denominator) => ({ kind: 'fraction', numerator, denominator });
const group = (inner, left = '(', right = ')', latexLeft = left, latexRight = right) =>
  ({ kind: 'group', inner, left, right, latexLeft, latexRight });

function fail(message) {
  throw new SyntaxError(message);
}

function variable(value) {
  if (greek.has(value)) return atom(greek.get(value), 'variable', value === 'omicron' ? 'o' : '\\' + value);
  if (greekNames.has(value)) return variable(greekNames.get(value));
  return atom(value, /^[A-Za-z]+$/.test(value) ? 'variable' : 'identifier');
}

function withoutParentheses(node) {
  return node.kind === 'group' && node.left === '(' && node.right === ')' ? node.inner : node;
}

function scriptBase(node) {
  return ['script', 'sequence', 'binary'].includes(node.kind) ? group(node) : node;
}

function sumTerm(node) {
  return node.kind === 'binary' && (relations.has(node.glyph) || ['+', '−', '±'].includes(node.glyph))
    ? group(node)
    : node;
}

const simpleToken = /\s+|\d+(?:\.\d+)?|\p{L}[\p{L}\p{N}]*|\*\*|<=|>=|!=|[()+,./*^_\-=<>≤≥≠≈∼×·±∞−]/uy;
const expressionStart = token => token.type === 'name' || token.type === 'number' || token.value === '(' || token.value === '∞';

function simpleTokens(input) {
  const tokens = [];
  let position = 0;
  while (position < input.length) {
    simpleToken.lastIndex = position;
    const match = simpleToken.exec(input);
    if (!match) fail('Неожиданный символ «' + input[position] + '».');
    const value = match[0];
    position = simpleToken.lastIndex;
    if (/^\s/u.test(value)) continue;
    const type = /^\p{L}/u.test(value) ? 'name' : /^\d/.test(value) ? 'number' : 'operator';
    tokens.push({ type, value });
  }
  tokens.push({ type: 'end', value: '' });
  return tokens;
}

const simpleFunctions = new Set(['sum', 'integral', 'log', 'sign', 'sqrt', 'abs', ...functions]);
const precedence = new Map([
  ...[...relations.keys()].map(operator => [operator, 10]),
  ['+', 20], ['-', 20], ['−', 20], ['±', 20], ['*', 30], ['×', 30], ['·', 30], ['/', 30],
  ['^', 50], ['**', 50], ['_', 55],
]);

class SimpleParser {
  constructor(input) {
    this.tokens = simpleTokens(input);
    this.index = 0;
  }

  current() {
    return this.tokens[this.index];
  }

  take(value) {
    if (this.current().value !== value) return false;
    this.index++;
    return true;
  }

  require(value) {
    if (!this.take(value)) fail('Ожидается «' + value + '».');
  }

  parse() {
    const result = this.expression();
    if (this.current().type !== 'end') fail('Неожиданный символ «' + this.current().value + '».');
    return result;
  }

  expression(minimum = 0) {
    let left = this.prefix();
    while (this.current().type !== 'end') {
      const current = this.current();
      const implicit = expressionStart(current);
      const operator = implicit ? '' : current.value;
      const priority = implicit ? 30 : precedence.get(operator);
      if (priority === undefined || priority < minimum) break;

      if (!implicit) this.index++;
      const isPower = operator === '^' || operator === '**';
      const right = this.expression(isPower ? priority : priority + 1);
      if (operator === '/') {
        left = fraction(withoutParentheses(left), withoutParentheses(right));
      } else if (isPower || operator === '_') {
        const part = withoutParentheses(right);
        const prior = left.kind === 'script' && (isPower ? !left.sup : !left.sub) ? left : null;
        left = script(prior ? prior.base : scriptBase(left), isPower ? prior?.sub : part, isPower ? part : prior?.sup);
      } else {
        const glyph = relations.get(operator) ?? (operator === '*' ? '·' : operator === '-' ? '−' : operator);
        left = { kind: 'binary', left, right, glyph };
      }
    }
    return left;
  }

  prefix() {
    const token = this.current();
    if (['+', '-', '−', '±'].includes(token.value)) {
      this.index++;
      return sequence([atom(token.value === '-' ? '−' : token.value), this.expression(40)]);
    }
    if (this.take('(')) {
      const inner = this.expression();
      this.require(')');
      return group(inner);
    }
    if (this.take('∞')) return atom('∞', 'operator', '\\infty');
    if (token.type === 'number') {
      this.index++;
      return atom(token.value, 'number');
    }
    if (token.type === 'name') {
      this.index++;
      if (simpleFunctions.has(token.value) && this.take('(')) return this.call(token.value);
      return variable(token.value);
    }
    if (token.type === 'end') fail('Ожидается число, переменная или выражение.');
    fail('Неожиданный символ «' + token.value + '».');
  }

  call(name) {
    const args = [];
    if (!this.take(')')) {
      do {
        const next = this.current().value;
        args.push(next === ',' || next === ')' ? null : this.expression());
      } while (this.take(','));
      this.require(')');
    }

    const count = ['sum', 'integral', 'sign'].includes(name) ? 3 : name === 'log' ? 2 : 1;
    if (args.length !== count) fail('Для «' + name + '» требуется ' + count + ' ' + (count === 1 ? 'аргумент.' : 'аргумента.'));
    if (!args[0] || (name !== 'sign' && args.some(arg => arg === null))) {
      fail('Заполните аргументы команды «' + name + '».');
    }
    const [first, second, third] = args;
    if (name === 'sign') return second || third ? { ...script(scriptBase(first), second, third), named: true } : first;
    if (name === 'sqrt') return { kind: 'root', value: first };
    if (name === 'abs') return group(first, '|', '|');
    if (name === 'sum' || name === 'integral') {
      const command = name === 'sum' ? 'sum' : 'int';
      const base = atom(largeOperators.get(command), 'large', '\\' + command);
      return sequence([script(base, first, second, true), sumTerm(third)]);
    }
    const base = atom(name, 'function', '\\' + name);
    if (name === 'log') return sequence([script(base, first), group(second)]);
    return sequence([base, group(first)]);
  }
}

const latexToken = /\\(?:[A-Za-z]+|[^\n\r])|[0-9]+(?:\.[0-9]+)?|[^]/guy;

function latexTokens(input) {
  const tokens = [];
  for (const match of input.matchAll(latexToken)) {
    const value = match[0];
    const command = value.startsWith('\\');
    if (command && value.length === 1) fail('После обратной косой черты ожидается команда.');
    tokens.push({ value: command ? value.slice(1) : value, command });
  }
  tokens.push({ value: '', command: false });
  return tokens;
}

class LatexParser {
  constructor(input) {
    this.tokens = latexTokens(input);
    this.index = 0;
  }

  current() {
    while (!this.tokens[this.index].command && /^\s$/u.test(this.tokens[this.index].value)) this.index++;
    return this.tokens[this.index];
  }

  take(value, command = false) {
    const token = this.current();
    if (token.value !== value || token.command !== command) return false;
    this.index++;
    return true;
  }

  require(value, command = false) {
    if (!this.take(value, command)) fail('Ожидается «' + (command ? '\\' : '') + value + '».');
  }

  parse() {
    return this.row();
  }

  row(end, command = false, cell = false) {
    const parts = [];
    while (this.current().value && !(this.current().value === end && this.current().command === command)) {
      const token=this.current();
      if(cell && (token.command ? ['end','\\'].includes(token.value) : token.value==='&'))break;
      let base = this.item();
      const limits = this.take('limits', true);
      const noLimits = this.take('nolimits', true);
      if ((limits || noLimits) && base.role !== 'large') fail('Положение пределов задаётся у математического оператора.');
      let sub = null;
      let sup = null;
      while (true) {
        if (this.take('_')) {
          if (sub) fail('Нижний индекс уже задан.');
          sub = this.argument();
        } else if (this.take('^')) {
          if (sup) fail('Верхний индекс уже задан.');
          sup = this.argument();
        } else {
          break;
        }
      }
      if (sub || sup) {
        const defaultLimits = base.role === 'large' && base.value !== '∫';
        base = {
          ...script(base, sub, sup, !noLimits && (limits || defaultLimits)),
          latexPosition: limits ? '\\limits' : noLimits ? '\\nolimits' : '',
        };
      }
      parts.push(base);
    }
    return sequence(parts);
  }

  argument() {
    if (this.take('{')) {
      const inner = this.row('}');
      this.require('}');
      return inner;
    }
    return this.item(true);
  }

  bracketedText() {
    this.require('{');
    const parts = [];
    while (this.index < this.tokens.length - 1) {
      const token = this.tokens[this.index++];
      if (!token.command && token.value === '}') return parts.join('');
      if (!token.command && token.value === '{') fail('Фигурная скобка в тексте записывается как \\{.');
      if (token.command && !['{', '}', '%', '&', '_', '#', '$', ' '].includes(token.value)) {
        fail('Эта команда LaTeX внутри текста недоступна.');
      }
      parts.push(token.value);
    }
    fail('Ожидается «}».');
  }

  delimiter() {
    const token = this.current();
    this.index++;
    const value = token.command ? operators.get(token.value) : token.value;
    if (!value || !/^[()[\]{}|‖.⟨⟩]$/u.test(value)) fail('Ожидается скобка или разделитель.');
    return { value: value === '.' ? '' : value, latex: (token.command ? '\\' : '') + token.value };
  }

  item(singleCharacter = false) {
    const token = this.current();
    if (!token.value) fail('Ожидается выражение LaTeX.');
    if (singleCharacter && !token.command && /^\d/.test(token.value) && token.value.length > 1) {
      this.tokens[this.index] = { ...token, value: token.value.slice(1) };
      return atom(token.value[0], 'number');
    }
    this.index++;
    if (token.command) return this.command(token.value);
    if (token.value === '{') {
      const inner = this.row('}');
      this.require('}');
      return { kind: 'brace', inner };
    }
    if (/^\d/.test(token.value)) return atom(token.value, 'number');
    if (/^\p{L}$/u.test(token.value)) return variable(token.value);
    if ('+=−-*/×÷·<>∼≈≠≤≥∞±(),.![]|:;?'.includes(token.value)) {
      return atom(token.value === '-' ? '−' : token.value, 'operator', texOperators.get(token.value));
    }
    if (token.value === "'") return atom('′', 'operator', "'");
    fail('Неожиданный символ LaTeX «' + token.value + '».');
  }

  grid() {
    const name=this.bracketedText();
    if(!['matrix','pmatrix','bmatrix','vmatrix','Vmatrix','Bmatrix','cases','aligned','gathered'].includes(name))
      fail('Окружение «'+name+'» не поддерживается. Используйте aligned или отдельные блоки.');
    const rows=[];
    while(true){
      const cells=[];
      do {cells.push(this.row(null,false,true));} while(this.take('&'));
      if(cells.length>10)fail('Допускается до 10 столбцов в формуле.');
      rows.push(cells);
      if(this.take('end',true))break;
      this.require('\\',true);
      if(this.take('end',true))break;
    }
    if(this.bracketedText()!==name)fail('Начало и конец окружения не совпадают.');
    if(rows.some(r=>r.length!==rows[0].length))fail('Проверьте количество столбцов в строках формулы.');
    return {kind:'grid',name,rows};
  }

  command(name) {
    if(name==='begin')return this.grid();
    if(name==='boxed')return {kind:'boxed',value:this.argument()};
    if(name==='degree')return atom('°','operator','{}^{\\circ}');
    if(name==='mbox'||name==='textrm')name='text';
    if(name==='lbrack'||name==='rbrack')return atom(name==='lbrack'?'[':']');
    if(['arccot','tg','ctg'].includes(name))return {kind:'text',command:'operatorname',value:name};
    if(['sinh','cosh','tanh','lg','arg','gcd','sec','csc','cot','Re','Im'].includes(name))
      return atom(name,'function','\\'+name);

    const latex = '\\' + name;
    if (greek.has(name)) return variable(name);
    if (operators.has(name)) return atom(operators.get(name), 'operator', latex);
    if (spaces.has(name)) return { kind: 'space', width: spaces.get(name), latex };
    if (largeOperators.has(name)) return atom(largeOperators.get(name), 'large', latex);
    if (functions.has(name) || name === 'log') return atom(name, 'function', latex);
    if (['frac', 'dfrac', 'tfrac'].includes(name)) return fraction(this.argument(), this.argument());
    if (name === 'sqrt') {
      let index;
      if (this.take('[')) {
        index = this.row(']');
        this.require(']');
      }
      return { kind: 'root', index, value: this.argument() };
    }
    if (name === 'text' || name === 'operatorname') {
      return { kind: 'text', value: this.bracketedText(), command: name };
    }
    if (styles.has(name)) return { kind: 'style', value: this.argument(), command: name };
    if (accents.has(name)) return { kind: 'accent', value: this.argument(), command: name };
    if (['displaystyle', 'textstyle', 'scriptstyle', 'scriptscriptstyle'].includes(name)) {
      return { kind: 'space', width: '0em', latex };
    }
    if (name === 'left') {
      const left = this.delimiter();
      const inner = this.row('right', true);
      this.require('right', true);
      const right = this.delimiter();
      return group(inner, left.value, right.value, left.latex, right.latex);
    }
    fail('Команда LaTeX «' + latex + '» пока не поддерживается.');
  }
}

export function escapeLatexText(value) {
  const substitutions = {
    '\\': '\\textbackslash{}', '{': '\\{', '}': '\\}', '#': '\\#', '$': '\\$',
    '%': '\\%', '&': '\\&', '_': '\\_', '^': '\\textasciicircum{}', '~': '\\textasciitilde{}',
  };
  return value.replace(/[\\{}#$%&_^~]/g, character => substitutions[character]);
}

function latexAtom(node) {
  if (node.role === 'identifier') return '\\text{' + escapeLatexText(node.value) + '}';
  return node.latex ?? (node.value === '−' ? '-' : node.value);
}

const texBraces = value => '{' + value + '}';
const withoutBraces = node => node.kind === 'brace' ? node.inner : node;

function serializeLatex(node) {
  switch (node.kind) {
    case 'boxed': return '\\boxed'+texBraces(serializeLatex(node.value));
    case 'grid': return '\\begin{'+node.name+'}'+node.rows.map(r=>r.map(serializeLatex).join(' & ')).join(' \\\\ ')+'\\end{'+node.name+'}';
    case 'atom': return latexAtom(node);
    case 'sequence': return node.items.map(serializeLatex).join(' ');
    case 'binary': {
      const operator = texOperators.get(node.glyph) ?? (node.glyph === '−' ? '-' : node.glyph);
      return [serializeLatex(node.left), operator, serializeLatex(node.right)].filter(Boolean).join(' ');
    }
    case 'fraction': return '\\frac' + texBraces(serializeLatex(node.numerator)) + texBraces(serializeLatex(node.denominator));
    case 'brace': return texBraces(serializeLatex(node.inner));
    case 'group': return '\\left' + node.latexLeft + ' ' + serializeLatex(node.inner) + ' \\right' + node.latexRight;
    case 'script': {
      const base = serializeLatex(node.base);
      const limits = node.latexPosition ?? (node.limits && node.base.role === 'large' ? '\\limits' : '');
      const sub = node.sub ? '_' + texBraces(serializeLatex(withoutBraces(node.sub))) : '';
      const sup = node.sup ? '^' + texBraces(serializeLatex(withoutBraces(node.sup))) : '';
      return base + limits + sub + sup;
    }
    case 'root': {
      const index = node.index ? '[' + serializeLatex(node.index) + ']' : '';
      return '\\sqrt' + index + texBraces(serializeLatex(node.value));
    }
    case 'space': return node.latex;
    case 'text': return '\\' + node.command + texBraces(escapeLatexText(node.value));
    case 'style':
    case 'accent': return '\\' + node.command + texBraces(serializeLatex(node.value));
  }
}

const htmlEntities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escapeHtml = text => text.replace(/[&<>"']/g, character => htmlEntities[character]);

function mathTag(tag, content, attributes = '') {
  return '<' + tag + attributes + '>' + content + '</' + tag + '>';
}

function serializeMathML(node) {
  switch (node.kind) {
    case 'atom': {
      const glyph = escapeHtml(node.value);
      if (node.role === 'identifier') return mathTag('mtext', glyph);
      if (node.role === 'variable') return mathTag('mi', glyph, ' mathvariant="italic"');
      if (node.role === 'number') return mathTag('mn', glyph);
      if (node.role === 'large') return mathTag('mo', glyph, ' largeop="true" movablelimits="false"');
      if (node.role === 'function') return mathTag('mi', glyph, ' mathvariant="normal"');
      return mathTag('mo', glyph);
    }
    case 'boxed': return mathTag('menclose',serializeMathML(node.value),' notation="box"');
    case 'grid': {
      const pair=({pmatrix:'()',bmatrix:'[]',Bmatrix:'{}',vmatrix:'||',Vmatrix:'‖‖',cases:'{'})[node.name]||'';
      const table=mathTag('mtable',node.rows.map(row=>mathTag('mtr',row.map((cell,i)=>{
        const align=node.name==='cases'?'left':node.name==='aligned'?(i%2?'left':'right'):'center';
        return mathTag('mtd',serializeMathML(cell),' style="text-align:'+align+'"');
      }).join(''))).join(''));
      return mathTag('mrow',(pair?mathTag('mo',pair[0]):'')+table+(pair[1]?mathTag('mo',pair[1]):''));
    }
    case 'sequence': return mathTag('mrow', node.items.map(serializeMathML).join(''));
    case 'binary': {
      const glyph = escapeHtml(node.glyph || '⁢');
      return mathTag('mrow', serializeMathML(node.left) + mathTag('mo', glyph) + serializeMathML(node.right));
    }
    case 'fraction': return mathTag('mfrac', serializeMathML(node.numerator) + serializeMathML(node.denominator));
    case 'brace': return mathTag('mrow', serializeMathML(node.inner));
    case 'group': {
      const left = node.left ? mathTag('mo', escapeHtml(node.left), ' stretchy="true"') : '';
      const right = node.right ? mathTag('mo', escapeHtml(node.right), ' stretchy="true"') : '';
      return mathTag('mrow', left + serializeMathML(node.inner) + right);
    }
    case 'script': {
      const sub = node.sub ? serializeMathML(node.sub) : '';
      const sup = node.sup ? serializeMathML(node.sup) : '';
      const tag = node.limits
        ? (sub && sup ? 'munderover' : sub ? 'munder' : 'mover')
        : (sub && sup ? 'msubsup' : sub ? 'msub' : 'msup');
      return mathTag(tag, serializeMathML(node.base) + sub + sup);
    }
    case 'root': return node.index
      ? mathTag('mroot', serializeMathML(node.value) + serializeMathML(node.index))
      : mathTag('msqrt', serializeMathML(node.value));
    case 'space': return '<mspace width="' + node.width + '"></mspace>';
    case 'text': return mathTag('mtext', escapeHtml(node.value));
    case 'style': return mathTag('mstyle', serializeMathML(node.value), ' mathvariant="' + styles.get(node.command) + '"');
    case 'accent': return mathTag('mover', serializeMathML(node.value) + mathTag('mo', accents.get(node.command)), ' accent="true"');
  }
}

function trimMathDelimiters(source) {
  const delimiters = [['$$', '$$'], ['$', '$'], ['\\[', '\\]'], ['\\(', '\\)']];
  for (const [left, right] of delimiters) {
    if (source.length >= left.length + right.length && source.startsWith(left) && source.endsWith(right)) {
      return source.slice(left.length, -right.length).trim();
    }
  }
  return source;
}

function parseTree(input, mode) {
  let source = String(input ?? '').trim();
  if(mode==='latex'){
    source=trimMathDelimiters(source);
    const wrapper=/^\\begin\{(equation\*?|align\*?|gather\*?)\}([\s\S]*)\\end\{\1\}$/u.exec(source);
    if(wrapper){
      const env=wrapper[1].startsWith('align')?'aligned':wrapper[1].startsWith('gather')?'gathered':'';
      source=env?'\\begin{'+env+'}'+wrapper[2]+'\\end{'+env+'}':wrapper[2].trim();
    }
  }
  if (!source) fail('Запишите формулу.');
  if (source.length > 4096) fail('Разделите формулу на выражения короче 4096 символов.');
  const parser = mode === 'latex' ? new LatexParser(source) : new SimpleParser(source);
  return parser.parse();
}

export function parseFormula(input, mode = 'simple') {
  return serializeLatex(parseTree(input, mode));
}

export function renderFormula(input, mode = 'simple', display = 'block') {
  const layout = display === 'inline' ? 'inline' : 'block';
  return '<math xmlns="http://www.w3.org/1998/Math/MathML" display="' + layout + '">' +
    serializeMathML(parseTree(input, mode)) + '</math>';
}

function isVariable(node) {
  return node.kind === 'atom' && ['variable', 'identifier'].includes(node.role);
}

function simpleVariableLabel(node) {
  switch (node.kind) {
    case 'atom': return node.value;
    case 'script': {
      const base = simpleVariableLabel(node.base);
      const sub = node.sub ? simpleVariableLabel(node.sub) : '';
      const sup = node.sup ? simpleVariableLabel(node.sup) : '';
      return 'sign(' + base + ',' + sub + ',' + sup + ')';
    }
    case 'binary': {
      const operator = node.glyph === '·' ? '*' : node.glyph === '−' ? '-' : node.glyph;
      return simpleVariableLabel(node.left) + ' ' + operator + ' ' + simpleVariableLabel(node.right);
    }
    case 'fraction': return '(' + simpleVariableLabel(node.numerator) + ')/(' + simpleVariableLabel(node.denominator) + ')';
    case 'group': return node.left + simpleVariableLabel(node.inner) + node.right;
    case 'sequence': return node.items.map(simpleVariableLabel).join(' ');
    case 'root': return 'sqrt(' + simpleVariableLabel(node.value) + ')';
    default: return '';
  }
}

export function formulaVariables(input, mode = 'simple') {
  const variables = new Set();
  const add = node => {
    const label = mode === 'latex' ? serializeLatex(node) : simpleVariableLabel(node);
    if (label) variables.add(label);
  };
  const walk = node => {
    switch (node.kind) {
      case 'atom':
        if (isVariable(node)) add(node);
        break;
      case 'script':
        if (isVariable(node.base)) {
          if (node.named) add(node);
          else if (node.sub) add({ ...node, sup: null });
          else add(node.base);
          if (node.sup && !node.named) walk(node.sup);
        } else {
          walk(node.base);
          if (node.sub) walk(node.sub);
          if (node.sup) walk(node.sup);
        }
        break;
      case 'binary': walk(node.left); walk(node.right); break;
      case 'grid': node.rows.forEach(row=>row.forEach(walk)); break;
      case 'boxed': walk(node.value); break;
      case 'sequence': node.items.forEach(walk); break;
      case 'fraction': walk(node.numerator); walk(node.denominator); break;
      case 'group':
      case 'brace': walk(node.inner); break;
      case 'root':
        walk(node.value);
        if (node.index) walk(node.index);
        break;
      case 'style':
      case 'accent': walk(node.value); break;
    }
  };

  walk(parseTree(input, mode));
  return [...variables];
}

// The editor and the agent guide use the same examples.
export const formulaExamples = {
  simple: [
    ['sum(i=1,n,a_i)', 'Сумма. Укажите нижнюю границу, верхнюю и слагаемое.'],
    ['integral(0,1,x^2 dx)', 'Интеграл. Укажите обе границы и выражение вместе с дифференциалом.'],
    ['log(2,x)', 'Логарифм. Сначала основание, затем аргумент.'],
    ['sign(U,вх,2)', 'Символ, нижний и верхний индексы. Можно пропускать индексы, сохраняя запятые.'],
    ['sign(U,вх,)', 'Только нижний индекс. Краткая запись U_вх.'],
    ['sign(x,,n)', 'Только верхний индекс.'],
    ['a^b', 'Степень. Также можно написать a**b.'],
    ['(a*b)/(g*h)', 'Дробь a/b. Составные части заключите в скобки.'],
    ['sqrt(x)', 'Квадратный корень'], ['abs(x)', 'Модуль'],
    ...[...functions].map((name,i) => [name+'(x)', [
      'Синус','Косинус','Тангенс','Котангенс','Арксинус','Арккосинус','Арктангенс',
      'Натуральный логарифм','Экспонента','Максимум множества x','Минимум множества x','Определитель матрицы x'
    ][i]]),
    ['alpha + beta', 'Греческие буквы можно вводить по имени, например pi, omega или Delta.'],
    ['x <= 1.5', 'Сравнения =, !=, <, >, <=, >=, ≈, ∼. Десятичный разделитель — точка.']
  ],
  latex: [
    ['\\begin{pmatrix}a&b\\\\c&d\\end{pmatrix}', 'Матрица. Также доступны matrix, bmatrix, Bmatrix, vmatrix и Vmatrix.'],
    ['f(x)=\\begin{cases}x&x\\ge0\\\\-x&x<0\\end{cases}', 'Кусочная функция'],
    ['\\begin{aligned}y&=a+b\\\\z&=a-b\\end{aligned}', 'Несколько строк с выравниванием по &'],
    ['\\boxed{T=25^{\\circ}\\mathrm{C}}','Рамка и градусы'],
    ['\\frac{a}{b}', 'Дробь'], ['\\sqrt[3]{x}', 'Корень третьей степени'],
    ['\\sum_{i=1}^{n} a_i', 'Сумма'], ['\\int_0^1 x^2\\,dx', 'Интеграл'],
    ['\\log_{2}(x)', 'Логарифм'], ['U_{\\text{вх}}^{2}', 'Индексы'],
    ['\\vec{v}', 'Вектор'], ['\\alpha + \\beta', 'Греческие буквы']
  ]
};
