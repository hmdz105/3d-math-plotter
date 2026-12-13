import test from 'node:test';
import assert from 'node:assert/strict';
import { MathEngine } from '../src/math/mathEngine.js';

test('MathEngine evaluates standard 2D+t scalar expressions', () => {
  const math = new MathEngine();
  const fn = math.compile('sin(x) * cos(y) + 0.5 * t');
  assert.equal(typeof fn, 'function');
  assert.ok(Math.abs(math.evaluate(Math.PI / 2, 0, 2) - 2.0) < 1e-9);
  assert.ok(Math.abs(math.evaluate(0, 0, 0) - 0.0) < 1e-9);
});

test('MathEngine detects and compiles LaTeX expressions', () => {
  const math = new MathEngine();
  const tex = String.raw`\frac{\sin(x) + \cos(y)}{2}`;
  assert.equal(MathEngine.isLatexInput(tex), true);
  const fn = math.compile(tex);
  assert.equal(typeof fn, 'function');
  assert.ok(Math.abs(math.evaluate(Math.PI / 2, 0, 0) - 1.0) < 1e-9);
});

test('MathEngine compiles every built-in preset cleanly', () => {
  const math = new MathEngine();
  assert.ok(MathEngine.PRESETS.length > 0);
  for (const preset of MathEngine.PRESETS) {
    const fn = math.compile(preset.expr);
    assert.equal(typeof fn, 'function', `Preset "${preset.name}" did not compile`);
    const val = math.evaluate(0.5, -0.5, 0.25);
    assert.equal(Number.isFinite(val), true, `Preset "${preset.name}" produced non-finite value`);
  }
});

test('MathEngine compiles 3D vector field expressions f(x, y, z, t)', () => {
  const math = new MathEngine();
  const fn = math.compile3D('-y + 0.2 * z + t');
  assert.equal(typeof fn, 'function');
  assert.ok(Math.abs(fn(1, 2, 5, 3) - 2.0) < 1e-9);
});

test('MathEngine throws on invalid expressions', () => {
  const math = new MathEngine();
  assert.throws(() => math.compile('sin(x + * )'), /Unexpected token/);
});
