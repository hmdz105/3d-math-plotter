import test from 'node:test';
import assert from 'node:assert/strict';
import { MathEngine } from '../src/math/mathEngine.js';
import { LatexMathEngine } from '../src/math/latexRenderer.js';

test('LatexMathEngine renders fractions and functions to offline HTML', () => {
  const math = new MathEngine();
  const latex = new LatexMathEngine(math);

  const html = latex.toHTML('sin(x^2 + y^2) / (1 + x^2)');
  assert.equal(typeof html, 'string');
  assert.ok(html.includes('sin'));
  assert.ok(html.length > 20);
});

test('LatexMathEngine converts expressions to copyable LaTeX', () => {
  const math = new MathEngine();
  const latex = new LatexMathEngine(math);

  const tex = latex.toLatex('sqrt(x^2 + y^2)');
  assert.equal(typeof tex, 'string');
  assert.ok(tex.includes('\\sqrt'));
});

test('LatexMathEngine handles all MathEngine presets without throwing', () => {
  const math = new MathEngine();
  const latex = new LatexMathEngine(math);

  for (const preset of MathEngine.PRESETS) {
    const html = latex.toHTML(preset.expr);
    const tex = latex.toLatex(preset.expr);
    assert.ok(html.length > 0, `Empty HTML for preset ${preset.name}`);
    assert.ok(tex.length > 0, `Empty TeX for preset ${preset.name}`);
  }
});
