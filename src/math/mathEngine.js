/* =========================================================================
2. MATH ENGINE (STANDARD + LATEX INPUT PARSER & SAFE COMPILER)
========================================================================= */
export class MathEngine {
static FUNCTIONS = {
sin: { arity: 1, fn: Math.sin },
cos: { arity: 1, fn: Math.cos },
tan: { arity: 1, fn: Math.tan },
asin: { arity: 1, fn: Math.asin },
acos: { arity: 1, fn: Math.acos },
atan: { arity: 1, fn: Math.atan },
atan2: { arity: 2, fn: Math.atan2 },
sinh: { arity: 1, fn: Math.sinh },
cosh: { arity: 1, fn: Math.cosh },
tanh: { arity: 1, fn: Math.tanh },
sqrt: { arity: 1, fn: Math.sqrt },
cbrt: { arity: 1, fn: Math.cbrt },
abs: { arity: 1, fn: Math.abs },
exp: { arity: 1, fn: Math.exp },
log: { arity: 1, fn: Math.log10 },
ln: { arity: 1, fn: Math.log },
pow: { arity: 2, fn: Math.pow },
min: { arity: 2, fn: Math.min },
max: { arity: 2, fn: Math.max },
floor: { arity: 1, fn: Math.floor },
ceil: { arity: 1, fn: Math.ceil },
round: { arity: 1, fn: Math.round },
sign: { arity: 1, fn: Math.sign }
};

static PRESETS = [
{ id: 'ripple', name: 'Ripple Wave', expr: 'sin(2*r - 2*t) / (1 + 0.35*r)' },
{ id: 'saddle', name: 'Breathing Saddle', expr: '0.25*(x^2 - y^2)*cos(t)' },
{ id: 'modes', name: 'Standing Modes', expr: '1.8*sin(0.9*x)*cos(0.9*y)*cos(t)' },
{ id: 'vortex', name: 'Spiral Vortex', expr: '1.6*sin(r - 2*atan2(y, x) - t) / (1 + 0.25*r)' },
{ id: 'pulse', name: 'Gaussian Pulse', expr: '2.6*exp(-0.22*(x^2 + y^2))*cos(1.8*r - 2*t)' },
{ id: 'interf', name: 'Interference', expr: 'sin(sqrt((x-2)^2 + y^2)*2 - 2*t) + sin(sqrt((x+2)^2 + y^2)*2 - 2*t)' },
{ id: 'mexhat', name: 'Mexican Hat', expr: '2.4*(1 - 0.35*r^2)*exp(-0.18*r^2)*(0.6 + 0.4*cos(t))' },
{ id: 'latex_ex', name: 'Damped Frac (TeX)', expr: '\\frac{2\\sin(2r - t)}{1 + 0.25r^2}' }
];

constructor() {
this.mathBag = {};
for (const [k, v] of Object.entries(MathEngine.FUNCTIONS)) {
this.mathBag[k] = v.fn;
}
this.compiledFn = () => 0;
}

static isLatexInput(input) {
if (!input) return false;
return /\\[a-zA-Z]+|[\{\}\$]/.test(input);
}

static _readLatexArg(str, idx) {
const len = str.length;
while (idx < len && /\s/.test(str[idx])) idx++;
if (idx >= len) return null;

if (str[idx] === '{') {
let depth = 1;
let i = idx + 1;
while (i < len && depth > 0) {
if (str[i] === '{') depth++;
else if (str[i] === '}') depth--;
i++;
}
if (depth !== 0) return null;
return { content: str.slice(idx + 1, i - 1), endIdx: i };
}

if (str[idx] === '\\') {
let i = idx + 1;
while (i < len && /[a-zA-Z]/.test(str[i])) i++;
return { content: str.slice(idx, i), endIdx: i };
}
return { content: str[idx], endIdx: idx + 1 };
}

static _readBracketArg(str, idx) {
const len = str.length;
while (idx < len && /\s/.test(str[idx])) idx++;
if (idx >= len || str[idx] !== '[') return null;
let depth = 1;
let i = idx + 1;
while (i < len && depth > 0) {
if (str[i] === '[') depth++;
else if (str[i] === ']') depth--;
i++;
}
if (depth !== 0) return null;
return { content: str.slice(idx + 1, i - 1), endIdx: i };
}

static _readParenArg(str, idx) {
const len = str.length;
while (idx < len && /\s/.test(str[idx])) idx++;
if (idx >= len || str[idx] !== '(') return null;
let depth = 1;
let i = idx + 1;
while (i < len && depth > 0) {
if (str[i] === '(') depth++;
else if (str[i] === ')') depth--;
i++;
}
if (depth !== 0) return null;
return { content: str.slice(idx + 1, i - 1), endIdx: i };
}

static _replacePairedDelims(str, openTok, closeTok, repOpen, repClose) {
let out = '';
let i = 0;
let depth = 0;
while (i < str.length) {
if (str.startsWith(openTok, i)) {
out += repOpen;
i += openTok.length;
depth++;
} else if (depth > 0 && str.startsWith(closeTok, i)) {
out += repClose;
i += closeTok.length;
depth--;
} else {
out += str[i++];
}
}
return out;
}

static _expandLatexMacros(str) {
let out = '';
let i = 0;
const len = str.length;

while (i < len) {
if (str[i] === '\\') {
const fracMatch = str.slice(i).match(/^\\(?:d|t)?frac(?![a-zA-Z])/);
if (fracMatch) {
const afterCmd = i + fracMatch[0].length;
const numArg = MathEngine._readLatexArg(str, afterCmd);
if (numArg) {
const denArg = MathEngine._readLatexArg(str, numArg.endIdx);
if (denArg) {
const num = MathEngine._expandLatexMacros(numArg.content);
const den = MathEngine._expandLatexMacros(denArg.content);
out += `((${num})/(${den}))`;
i = denArg.endIdx;
continue;
}
}
}

const sqrtMatch = str.slice(i).match(/^\\sqrt(?![a-zA-Z])/);
if (sqrtMatch) {
let cursor = i + sqrtMatch[0].length;
const optRoot = MathEngine._readBracketArg(str, cursor);
if (optRoot) cursor = optRoot.endIdx;
const bodyArg = MathEngine._readLatexArg(str, cursor);
if (bodyArg) {
const body = MathEngine._expandLatexMacros(bodyArg.content);
if (optRoot) {
const n = MathEngine._expandLatexMacros(optRoot.content).trim();
if (n === '3') out += `cbrt(${body})`;
else out += `pow((${body}), (1/(${n})))`;
} else {
out += `sqrt(${body})`;
}
i = bodyArg.endIdx;
continue;
}
}
}
out += str[i++];
}
return out;
}

static _readFuncOperand(str, idx) {
const len = str.length;
while (idx < len && /\s/.test(str[idx])) idx++;
if (idx >= len) return null;

if (str[idx] === '(') return MathEngine._readParenArg(str, idx);
if (str[idx] === '{') return MathEngine._readLatexArg(str, idx);

const fnCallMatch = str.slice(idx).match(/^([a-zA-Z][a-zA-Z0-9]*)\s*\(/);
if (fnCallMatch && MathEngine.FUNCTIONS[fnCallMatch[1].toLowerCase()]) {
const parenStart = idx + fnCallMatch[0].length - 1;
const inner = MathEngine._readParenArg(str, parenStart);
if (inner) {
return { content: `${fnCallMatch[1]}(${inner.content})`, endIdx: inner.endIdx };
}
}

const atomMatch = str.slice(idx).match(/^[+-]?\s*(?:[0-9.]+\s*)?(?:\\pi\b|[a-zA-Z])(?:\s*\^\s*(?:\{[^{}]+\}|[+-]?[0-9a-zA-Z.]+))?/);
if (atomMatch) {
return { content: atomMatch[0], endIdx: idx + atomMatch[0].length };
}
return null;
}

static _expandPoweredFuncs(str) {
const aliasMap = { arcsin: 'asin', arccos: 'acos', arctan: 'atan' };
const re = /(?:\\|\b)(sin|cos|tan|asin|acos|atan|arcsin|arccos|arctan|sinh|cosh|tanh|ln|log)\s*\^/g;
let out = '';
let lastIdx = 0;
let m;

while ((m = re.exec(str)) !== null) {
const fnName = aliasMap[m[1]] || m[1];
const expArg = MathEngine._readLatexArg(str, re.lastIndex);
if (!expArg) continue;
const operand = MathEngine._readFuncOperand(str, expArg.endIdx);
if (!operand) continue;

out += str.slice(lastIdx, m.index);
out += `((${fnName}(${operand.content}))^(${expArg.content}))`;
lastIdx = operand.endIdx;
re.lastIndex = operand.endIdx;
}
out += str.slice(lastIdx);
return out;
}

static _expandLatexFuncCalls(str) {
const aliasMap = { arcsin: 'asin', arccos: 'acos', arctan: 'atan' };
let out = '';
let i = 0;
const len = str.length;

while (i < len) {
if (str[i] === '\\') {
let j = i + 1;
while (j < len && /[a-zA-Z0-9]/.test(str[j])) j++;
const rawName = str.slice(i + 1, j).toLowerCase();
const mapped = aliasMap[rawName] || rawName;

if (mapped && MathEngine.FUNCTIONS[mapped]) {
let k = j;
while (k < len && /\s/.test(str[k])) k++;
if (k < len && str[k] === '(') {
out += ` ${mapped}`;
i = k;
continue;
}
if (k < len && str[k] === '{') {
const braced = MathEngine._readLatexArg(str, k);
if (braced) {
out += ` ${mapped}(${MathEngine._expandLatexFuncCalls(braced.content)})`;
i = braced.endIdx;
continue;
}
}
const operand = MathEngine._readFuncOperand(str, k);
if (operand) {
out += ` ${mapped}(${MathEngine._expandLatexFuncCalls(operand.content)})`;
i = operand.endIdx;
continue;
}
out += ` ${mapped}`;
i = j;
continue;
}
}
out += str[i++];
}
return out;
}

static _replaceBareAbs(str) {
const matches = str.match(/\|/g);
if (!matches || matches.length < 2 || matches.length % 2 !== 0) return str;
let open = true;
return str.replace(/\|/g, () => {
const rep = open ? 'abs(' : ')';
open = !open;
return rep;
});
}

static normalizeLatex(input) {
let s = (input || '').trim();
if (!s) return s;

s = s.replace(/^\$\$|\$\$$/g, '').trim();
s = s.replace(/^\$|\$$/g, '').trim();
s = s.replace(/^\\\(|\\\)$/g, '').trim();
s = s.replace(/^\\\[|\\\]$/g, '').trim();
s = s.replace(/^(?:z|Z|f\s*\([^)]*\))\s*=\s*/, '');

s = s
.replace(/[\u2212\u2013\u2014]/g, '-')
.replace(/[\u00D7\u22C5\u00B7]/g, '*')
.replace(/\u00F7/g, '/')
.replace(/\u03C0/g, ' pi ');

s = s.replace(/\\(?:displaystyle|textstyle|scriptstyle|scriptscriptstyle|quad|qquad)\b/g, ' ');
s = s.replace(/\\[,;:! ]/g, ' ');
s = s.replace(/\\(?:operatorname|mathrm|text|mathit|mathbf)\s*\{([a-zA-Z0-9_]+)\}/g, ' $1 ');

s = MathEngine._replacePairedDelims(s, '\\left|', '\\right|', 'abs(', ')');
s = MathEngine._replacePairedDelims(s, '\\lvert', '\\rvert', 'abs(', ')');
s = MathEngine._replacePairedDelims(s, '\\lfloor', '\\rfloor', 'floor(', ')');
s = MathEngine._replacePairedDelims(s, '\\lceil', '\\rceil', 'ceil(', ')');

s = s.replace(/\\left\s*([(\[{])/g, '$1');
s = s.replace(/\\right\s*([)\]}])/g, '$1');
s = s.replace(/\\left\b|\\right\b/g, '');
s = s.replace(/\\\{/g, '(').replace(/\\\}/g, ')');

s = MathEngine._expandLatexMacros(s);
s = s.replace(/\\log\s*_\s*(?:\{\s*10\s*\}|10)\b/g, ' log');
s = MathEngine._expandPoweredFuncs(s);

s = s
.replace(/\\(?:cdot|times|ast)\b/g, ' * ')
.replace(/\\div\b/g, ' / ')
.replace(/\\pi\b/g, ' pi ');

s = MathEngine._expandLatexFuncCalls(s);
s = MathEngine._replaceBareAbs(s);
s = s.replace(/[\{\[]/g, '(').replace(/[\}\]]/g, ')');

return s.trim();
}

tokenize(input, allowZ = false) {
const raw = [];
let i = 0;
const len = input.length;

while (i < len) {
const ch = input[i];
if (/\s/.test(ch)) { i++; continue; }

if (/[0-9.]/.test(ch)) {
let j = i;
let dotCount = 0;
while (j < len && /[0-9.]/.test(input[j])) {
if (input[j] === '.') dotCount++;
j++;
}
if (dotCount > 1) throw new Error(`Invalid number near "${input.slice(i, j)}"`);
if (j < len && (input[j] === 'e' || input[j] === 'E')) {
const next = input[j + 1];
if (next && (/[0-9]/.test(next) || ((next === '+' || next === '-') && /[0-9]/.test(input[j + 2] || '')))) {
j++;
if (input[j] === '+' || input[j] === '-') j++;
while (j < len && /[0-9]/.test(input[j])) j++;
}
}
const num = Number(input.slice(i, j));
if (!Number.isFinite(num)) throw new Error(`Invalid number "${input.slice(i, j)}"`);
raw.push({ type: 'num', value: num });
i = j;
continue;
}

if (/[a-zA-Z_]/.test(ch)) {
let j = i;
while (j < len && /[a-zA-Z0-9_]/.test(input[j])) j++;
const id = input.slice(i, j).toLowerCase();
if (MathEngine.FUNCTIONS[id]) {
raw.push({ type: 'fn', value: id });
} else if (id === 'pi' || id === 'e') {
raw.push({ type: 'const', value: id });
} else if (id === 'x' || id === 'y' || id === 't' || id === 'r' || (allowZ && id === 'z')) {
raw.push({ type: 'var', value: id });
} else if (allowZ ? /^[xyztr]+$/.test(id) : /^[xytr]+$/.test(id)) {
for (const v of id) raw.push({ type: 'var', value: v });
} else {
throw new Error(`Unknown identifier "${id}"`);
}
i = j;
continue;
}

if ('+-*/^'.includes(ch)) {
raw.push({ type: 'op', value: ch });
i++;
continue;
}
if (ch === '(') { raw.push({ type: 'lparen', value: '(' }); i++; continue; }
if (ch === ')') { raw.push({ type: 'rparen', value: ')' }); i++; continue; }
if (ch === ',') { raw.push({ type: 'comma', value: ',' }); i++; continue; }

throw new Error(`Unexpected character "${ch}"`);
}

const out = [];
for (let k = 0; k < raw.length; k++) {
const prev = out[out.length - 1];
const curr = raw[k];
if (prev) {
const prevEndsVal = prev.type === 'num' || prev.type === 'var' || prev.type === 'const' || prev.type === 'rparen';
const currStartsVal = curr.type === 'num' || curr.type === 'var' || curr.type === 'const' || curr.type === 'fn' || curr.type === 'lparen';
if (prevEndsVal && currStartsVal) {
out.push({ type: 'op', value: '*' });
}
}
out.push(curr);
}
return out;
}

compile(expr) {
const normalized = MathEngine.normalizeLatex(expr);
if (!normalized) throw new Error('Equation cannot be empty.');

const tokens = this.tokenize(normalized);
let pos = 0;
const peek = () => tokens[pos];
const consume = () => tokens[pos++];

const parseExpr = () => {
let left = parseTerm();
while (peek() && peek().type === 'op' && (peek().value === '+' || peek().value === '-')) {
const op = consume().value;
const right = parseTerm();
left = `(${left}${op}${right})`;
}
return left;
};

const parseTerm = () => {
let left = parseUnary();
while (peek() && peek().type === 'op' && (peek().value === '*' || peek().value === '/')) {
const op = consume().value;
const right = parseUnary();
left = `(${left}${op}${right})`;
}
return left;
};

const parseUnary = () => {
if (peek() && peek().type === 'op' && peek().value === '-') {
consume();
return `(-(${parseUnary()}))`;
}
if (peek() && peek().type === 'op' && peek().value === '+') {
consume();
return parseUnary();
}
return parsePower();
};

const parsePower = () => {
let base = parsePrimary();
if (peek() && peek().type === 'op' && peek().value === '^') {
consume();
const exp = parseUnary();
return `Math.pow(${base},${exp})`;
}
return base;
};

const parsePrimary = () => {
const tok = peek();
if (!tok) throw new Error('Unexpected end of expression.');

if (tok.type === 'num') { consume(); return String(tok.value); }
if (tok.type === 'var') { consume(); return tok.value; }
if (tok.type === 'const') {
consume();
return tok.value === 'pi' ? 'Math.PI' : 'Math.E';
}
if (tok.type === 'fn') {
const fnName = consume().value;
const meta = MathEngine.FUNCTIONS[fnName];
if (!peek() || peek().type !== 'lparen') {
throw new Error(`Expected "(" after function "${fnName}".`);
}
consume();
const args = [];
if (!peek() || peek().type !== 'rparen') {
args.push(parseExpr());
while (peek() && peek().type === 'comma') {
consume();
args.push(parseExpr());
}
}
if (!peek() || peek().type !== 'rparen') {
throw new Error(`Missing closing ")" for "${fnName}".`);
}
consume();
if (args.length !== meta.arity) {
throw new Error(`"${fnName}" expects ${meta.arity} argument(s), got ${args.length}.`);
}
return `M.${fnName}(${args.join(',')})`;
}
if (tok.type === 'lparen') {
consume();
const inner = parseExpr();
if (!peek() || peek().type !== 'rparen') {
throw new Error('Missing closing parenthesis ")".');
}
consume();
return `(${inner})`;
}
throw new Error(`Unexpected token "${tok.value}".`);
};

const jsBody = parseExpr();
if (pos < tokens.length) {
throw new Error(`Unexpected trailing token "${tokens[pos].value}".`);
}

const fn = new Function('x', 'y', 't', 'r', 'M', `"use strict"; return ${jsBody};`);
fn(0.5, 0.5, 0, Math.hypot(0.5, 0.5), this.mathBag);
this.compiledFn = (x, y, t, r) => fn(x, y, t, r, this.mathBag);
return this.compiledFn;
}

compile3D(expr) {
const normalized = MathEngine.normalizeLatex(expr);
if (!normalized) throw new Error('Expression cannot be empty.');

const tokens = this.tokenize(normalized, true);
let pos = 0;
const peek = () => tokens[pos];
const consume = () => tokens[pos++];

const parseExpr = () => {
let left = parseTerm();
while (peek() && peek().type === 'op' && (peek().value === '+' || peek().value === '-')) {
const op = consume().value;
const right = parseTerm();
left = `(${left}${op}${right})`;
}
return left;
};

const parseTerm = () => {
let left = parseUnary();
while (peek() && peek().type === 'op' && (peek().value === '*' || peek().value === '/')) {
const op = consume().value;
const right = parseUnary();
left = `(${left}${op}${right})`;
}
return left;
};

const parseUnary = () => {
if (peek() && peek().type === 'op' && peek().value === '-') {
consume();
return `(-(${parseUnary()}))`;
}
if (peek() && peek().type === 'op' && peek().value === '+') {
consume();
return parseUnary();
}
return parsePower();
};

const parsePower = () => {
let base = parsePrimary();
if (peek() && peek().type === 'op' && peek().value === '^') {
consume();
const exp = parseUnary();
return `Math.pow(${base},${exp})`;
}
return base;
};

const parsePrimary = () => {
const tok = peek();
if (!tok) throw new Error('Unexpected end of expression.');

if (tok.type === 'num') { consume(); return String(tok.value); }
if (tok.type === 'var') { consume(); return tok.value; }
if (tok.type === 'const') {
consume();
return tok.value === 'pi' ? 'Math.PI' : 'Math.E';
}
if (tok.type === 'fn') {
const fnName = consume().value;
const meta = MathEngine.FUNCTIONS[fnName];
if (!peek() || peek().type !== 'lparen') {
throw new Error(`Expected "(" after function "${fnName}".`);
}
consume();
const args = [];
if (!peek() || peek().type !== 'rparen') {
args.push(parseExpr());
while (peek() && peek().type === 'comma') {
consume();
args.push(parseExpr());
}
}
if (!peek() || peek().type !== 'rparen') {
throw new Error(`Missing closing ")" for "${fnName}".`);
}
consume();
if (args.length !== meta.arity) {
throw new Error(`"${fnName}" expects ${meta.arity} argument(s), got ${args.length}.`);
}
return `M.${fnName}(${args.join(',')})`;
}
if (tok.type === 'lparen') {
consume();
const inner = parseExpr();
if (!peek() || peek().type !== 'rparen') {
throw new Error('Missing closing parenthesis ")".');
}
consume();
return `(${inner})`;
}
throw new Error(`Unexpected token "${tok.value}".`);
};

const jsBody = parseExpr();
if (pos < tokens.length) {
throw new Error(`Unexpected trailing token "${tokens[pos].value}".`);
}

const fn = new Function('x', 'y', 'z', 't', 'r', 'M', `"use strict"; return ${jsBody};`);
fn(0.5, 0.5, 0.5, 0, Math.hypot(0.5, 0.5), this.mathBag);
return (x, y, z, t) => {
const v = fn(x, y, z, t, Math.hypot(x, y), this.mathBag);
return Number.isFinite(v) ? v : 0;
};
}

evaluate(x, y, t) {
const r = Math.hypot(x, y);
const z = this.compiledFn(x, y, t, r);
return Number.isFinite(z) ? z : NaN;
}
}
