import { MathEngine } from './mathEngine.js';

/* =========================================================================
3. OFFLINE LATEX MATH RENDERER (AST -> HTML & COPYABLE TEX)
========================================================================= */
export class LatexMathEngine {
static RADICAL_SVG = '<svg viewBox="0 0 14 28" preserveAspectRatio="none"><path d="M 1 16 L 4 14 L 7.5 26 L 13.5 0.65" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/></svg>';
static TRIG_POW_FNS = new Set(['sin', 'cos', 'tan', 'sinh', 'cosh', 'tanh']);

constructor(mathEngine) {
this.math = mathEngine;
}

parse(expr) {
const normalized = MathEngine.normalizeLatex(expr);
if (!normalized) throw new Error('Empty expression');
const tokens = this.math.tokenize(normalized);
let pos = 0;
const peek = () => tokens[pos];
const consume = () => tokens[pos++];

const parseExpr = () => {
let left = parseTerm();
while (peek() && peek().type === 'op' && (peek().value === '+' || peek().value === '-')) {
const op = consume().value;
left = { type: 'bin', op, left, right: parseTerm() };
}
return left;
};

const parseTerm = () => {
let left = parseUnary();
while (peek() && peek().type === 'op' && (peek().value === '*' || peek().value === '/')) {
const op = consume().value;
left = { type: 'bin', op, left, right: parseUnary() };
}
return left;
};

const parseUnary = () => {
if (peek() && peek().type === 'op' && peek().value === '-') {
consume();
return { type: 'unary', op: '-', arg: parseUnary() };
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
return { type: 'bin', op: '^', left: base, right: parseUnary() };
}
return base;
};

const parsePrimary = () => {
const tok = peek();
if (!tok) throw new Error('Unexpected end');
if (tok.type === 'num') { consume(); return { type: 'num', value: String(tok.value) }; }
if (tok.type === 'var') { consume(); return { type: 'var', value: tok.value }; }
if (tok.type === 'const') { consume(); return { type: 'const', value: tok.value }; }
if (tok.type === 'fn') {
const name = consume().value;
if (!peek() || peek().type !== 'lparen') throw new Error('Expected (');
consume();
const args = [];
if (!peek() || peek().type !== 'rparen') {
args.push(parseExpr());
while (peek() && peek().type === 'comma') {
consume();
args.push(parseExpr());
}
}
if (!peek() || peek().type !== 'rparen') throw new Error('Expected )');
consume();
return { type: 'call', name, args };
}
if (tok.type === 'lparen') {
consume();
const body = parseExpr();
if (!peek() || peek().type !== 'rparen') throw new Error('Expected )');
consume();
return { type: 'group', body };
}
throw new Error('Unexpected token');
};

const ast = parseExpr();
if (pos < tokens.length) throw new Error('Trailing tokens');
return ast;
}

unwrapGroup(node) {
let cur = node;
while (cur && cur.type === 'group') cur = cur.body;
return cur;
}

isImplicitRight(node) {
if (!node) return false;
if (node.type === 'var' || node.type === 'const' || node.type === 'call' || node.type === 'group') {
return true;
}
if (node.type === 'bin' && node.op === '^') {
const base = this.unwrapGroup(node.left);
return base.type === 'var' || base.type === 'const' || base.type === 'call';
}
return false;
}

isTrigPower(baseUnwrapped, expUnwrapped) {
if (!baseUnwrapped || baseUnwrapped.type !== 'call' || baseUnwrapped.args.length !== 1) return false;
if (!LatexMathEngine.TRIG_POW_FNS.has(baseUnwrapped.name)) return false;
if (expUnwrapped.type !== 'num') return false;
const n = Number(expUnwrapped.value);
return Number.isInteger(n) && n >= 2 && n <= 9;
}

renderHtmlNode(node) {
switch (node.type) {
case 'num': return `<span class="m-num">${node.value}</span>`;
case 'var': return `<span class="m-var">${node.value}</span>`;
case 'const':
return node.value === 'pi'
? `<span class="m-const">&pi;</span>`
: `<span class="m-const">e</span>`;
case 'group': {
const inner = this.unwrapGroup(node.body);
if (inner.type === 'bin' && inner.op === '/') return this.renderHtmlNode(inner);
if (inner.type === 'num' || inner.type === 'var' || inner.type === 'const') return this.renderHtmlNode(inner);
return `<span class="m-paren">(</span>${this.renderHtmlNode(inner)}<span class="m-paren">)</span>`;
}
case 'unary':
return `<span class="m-op">&minus;</span>${this.renderHtmlNode(node.arg)}`;
case 'bin': {
if (node.op === '/') {
const numHtml = this.renderHtmlNode(this.unwrapGroup(node.left));
const denHtml = this.renderHtmlNode(this.unwrapGroup(node.right));
return `<span class="m-frac"><span class="m-num-part">${numHtml}</span><span class="m-den-part">${denHtml}</span></span>`;
}
if (node.op === '^') {
const baseUnwrapped = this.unwrapGroup(node.left);
const expUnwrapped = this.unwrapGroup(node.right);
if (this.isTrigPower(baseUnwrapped, expUnwrapped)) {
const argHtml = this.renderHtmlNode(this.unwrapGroup(baseUnwrapped.args[0]));
return `<span class="m-fn">${baseUnwrapped.name}</span><sup class="m-sup">${this.renderHtmlNode(expUnwrapped)}</sup><span class="m-paren">(</span>${argHtml}<span class="m-paren">)</span>`;
}
const baseNeedsParens = baseUnwrapped.type === 'bin' || baseUnwrapped.type === 'unary';
const baseHtml = baseNeedsParens
? `<span class="m-paren">(</span>${this.renderHtmlNode(baseUnwrapped)}<span class="m-paren">)</span>`
: this.renderHtmlNode(baseUnwrapped);
return `${baseHtml}<sup class="m-sup">${this.renderHtmlNode(expUnwrapped)}</sup>`;
}
if (node.op === '*') {
const l = this.renderHtmlNode(node.left);
const r = this.renderHtmlNode(node.right);
const lUn = this.unwrapGroup(node.left);
const rUn = this.unwrapGroup(node.right);
if (lUn.type === 'num' && this.isImplicitRight(rUn)) {
return rUn.type === 'call' ? `${l}<span class="m-thin"></span>${r}` : `${l}${r}`;
}
if ((lUn.type === 'var' || lUn.type === 'const') && this.isImplicitRight(rUn)) {
return `${l}<span class="m-thin"></span>${r}`;
}
if (node.left.type === 'group' && (node.right.type === 'group' || rUn.type === 'call')) {
return `${l}<span class="m-thin"></span>${r}`;
}
if (lUn.type === 'call' && rUn.type === 'call') {
return `${l}<span class="m-thin"></span>${r}`;
}
return `${l}<span class="m-op">&middot;</span>${r}`;
}
const sym = node.op === '-' ? '&minus;' : '+';
return `${this.renderHtmlNode(node.left)}<span class="m-op">${sym}</span>${this.renderHtmlNode(node.right)}`;
}
case 'call': {
if (node.name === 'sqrt' && node.args.length === 1) {
return `<span class="m-sqrt"><span class="m-sqrt-sym" aria-hidden="true">${LatexMathEngine.RADICAL_SVG}</span><span class="m-sqrt-body">${this.renderHtmlNode(this.unwrapGroup(node.args[0]))}</span></span>`;
}
if (node.name === 'cbrt' && node.args.length === 1) {
return `<sup class="m-sup m-root-idx">3</sup><span class="m-sqrt"><span class="m-sqrt-sym" aria-hidden="true">${LatexMathEngine.RADICAL_SVG}</span><span class="m-sqrt-body">${this.renderHtmlNode(this.unwrapGroup(node.args[0]))}</span></span>`;
}
if (node.name === 'abs' && node.args.length === 1) {
return `<span class="m-abs">|</span>${this.renderHtmlNode(this.unwrapGroup(node.args[0]))}<span class="m-abs">|</span>`;
}
if (node.name === 'floor' && node.args.length === 1) {
return `<span class="m-abs">&lfloor;</span>${this.renderHtmlNode(this.unwrapGroup(node.args[0]))}<span class="m-abs">&rfloor;</span>`;
}
if (node.name === 'ceil' && node.args.length === 1) {
return `<span class="m-abs">&lceil;</span>${this.renderHtmlNode(this.unwrapGroup(node.args[0]))}<span class="m-abs">&rceil;</span>`;
}
if (node.name === 'exp' && node.args.length === 1) {
return `<span class="m-const">e</span><sup class="m-sup">${this.renderHtmlNode(this.unwrapGroup(node.args[0]))}</sup>`;
}
if (node.name === 'pow' && node.args.length === 2) {
const b = this.unwrapGroup(node.args[0]);
const bHtml = (b.type === 'bin' || b.type === 'unary')
? `<span class="m-paren">(</span>${this.renderHtmlNode(b)}<span class="m-paren">)</span>`
: this.renderHtmlNode(b);
return `${bHtml}<sup class="m-sup">${this.renderHtmlNode(this.unwrapGroup(node.args[1]))}</sup>`;
}
const argsHtml = node.args.map(a => this.renderHtmlNode(this.unwrapGroup(a))).join('<span class="m-op">,</span>');
return `<span class="m-fn">${node.name}</span><span class="m-paren">(</span>${argsHtml}<span class="m-paren">)</span>`;
}
default: return '';
}
}

renderLatexNode(node) {
switch (node.type) {
case 'num': return node.value;
case 'var': return node.value;
case 'const': return node.value === 'pi' ? '\\pi' : 'e';
case 'group': {
const inner = this.unwrapGroup(node.body);
if (inner.type === 'bin' && inner.op === '/') return this.renderLatexNode(inner);
if (inner.type === 'num' || inner.type === 'var' || inner.type === 'const') return this.renderLatexNode(inner);
return `\\left(${this.renderLatexNode(inner)}\\right)`;
}
case 'unary':
return `-${this.renderLatexNode(node.arg)}`;
case 'bin': {
if (node.op === '/') {
return `\\frac{${this.renderLatexNode(this.unwrapGroup(node.left))}}{${this.renderLatexNode(this.unwrapGroup(node.right))}}`;
}
if (node.op === '^') {
const baseUnwrapped = this.unwrapGroup(node.left);
const expUnwrapped = this.unwrapGroup(node.right);
if (this.isTrigPower(baseUnwrapped, expUnwrapped)) {
return `\\${baseUnwrapped.name}^{${this.renderLatexNode(expUnwrapped)}}\\left(${this.renderLatexNode(this.unwrapGroup(baseUnwrapped.args[0]))}\\right)`;
}
const baseNeedsParens = baseUnwrapped.type === 'bin' || baseUnwrapped.type === 'unary';
const base = baseNeedsParens
? `\\left(${this.renderLatexNode(baseUnwrapped)}\\right)`
: this.renderLatexNode(baseUnwrapped);
return `${base}^{${this.renderLatexNode(expUnwrapped)}}`;
}
if (node.op === '*') {
const l = this.renderLatexNode(node.left);
const r = this.renderLatexNode(node.right);
const lUn = this.unwrapGroup(node.left);
const rUn = this.unwrapGroup(node.right);
if (lUn.type === 'num' && this.isImplicitRight(rUn)) {
return rUn.type === 'call' ? `${l}\\,${r}` : `${l}${r}`;
}
if ((lUn.type === 'var' || lUn.type === 'const') && this.isImplicitRight(rUn)) {
return `${l}\\,${r}`;
}
if (node.left.type === 'group' && (node.right.type === 'group' || rUn.type === 'call')) {
return `${l}\\,${r}`;
}
if (lUn.type === 'call' && rUn.type === 'call') {
return `${l}\\,${r}`;
}
return `${l} \\cdot ${r}`;
}
return `${this.renderLatexNode(node.left)} ${node.op} ${this.renderLatexNode(node.right)}`;
}
case 'call': {
if (node.name === 'sqrt' && node.args.length === 1) {
return `\\sqrt{${this.renderLatexNode(this.unwrapGroup(node.args[0]))}}`;
}
if (node.name === 'cbrt' && node.args.length === 1) {
return `\\sqrt[3]{${this.renderLatexNode(this.unwrapGroup(node.args[0]))}}`;
}
if (node.name === 'abs' && node.args.length === 1) {
return `\\left|${this.renderLatexNode(this.unwrapGroup(node.args[0]))}\\right|`;
}
if (node.name === 'floor' && node.args.length === 1) {
return `\\lfloor ${this.renderLatexNode(this.unwrapGroup(node.args[0]))} \\rfloor`;
}
if (node.name === 'ceil' && node.args.length === 1) {
return `\\lceil ${this.renderLatexNode(this.unwrapGroup(node.args[0]))} \\rceil`;
}
if (node.name === 'exp' && node.args.length === 1) {
return `e^{${this.renderLatexNode(this.unwrapGroup(node.args[0]))}}`;
}
if (node.name === 'pow' && node.args.length === 2) {
const b = this.unwrapGroup(node.args[0]);
const bTex = (b.type === 'bin' || b.type === 'unary')
? `\\left(${this.renderLatexNode(b)}\\right)`
: this.renderLatexNode(b);
return `${bTex}^{${this.renderLatexNode(this.unwrapGroup(node.args[1]))}}`;
}
const knownLatexFns = new Set(['sin', 'cos', 'tan', 'arcsin', 'arccos', 'arctan', 'sinh', 'cosh', 'tanh', 'exp', 'ln', 'log', 'min', 'max']);
const latexAlias = { asin: 'arcsin', acos: 'arccos', atan: 'arctan' };
const mapped = latexAlias[node.name] || node.name;
const cmd = knownLatexFns.has(mapped) ? `\\${mapped}` : `\\operatorname{${mapped}}`;
const args = node.args.map(a => this.renderLatexNode(this.unwrapGroup(a))).join(', ');
return `${cmd}\\left(${args}\\right)`;
}
default: return '';
}
}

toHTML(expr) {
const ast = this.unwrapGroup(this.parse(expr));
return `<span class="m-expr"><span class="m-var">z</span><span class="m-eq">=</span>${this.renderHtmlNode(ast)}</span>`;
}

toLatex(expr) {
const ast = this.unwrapGroup(this.parse(expr));
return `z = ${this.renderLatexNode(ast)}`;
}
}
