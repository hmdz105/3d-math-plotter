import test from 'node:test';
import assert from 'node:assert/strict';
import { MathEngine } from '../src/math/mathEngine.js';
import { LaplacianEngine } from '../src/math/laplacianEngine.js';
import { SurfaceEngine } from '../src/engines/surfaceEngine.js';

test('LaplacianEngine accurately computes ∇²f for paraboloid, harmonic saddle, and trig eigenfunction', () => {
  const math = new MathEngine();
  const lap = new LaplacianEngine(math);

  // f(x, y) = x^2 + y^2 => ∇²f = 4
  math.compile('x^2 + y^2');
  assert.ok(Math.abs(lap.evaluate(1.2, -0.7, 0) - 4.0) < 1e-4);

  // f(x, y) = x^2 - y^2 (harmonic) => ∇²f = 0
  math.compile('x^2 - y^2');
  assert.ok(Math.abs(lap.evaluate(2.1, 1.3, 0)) < 1e-4);

  // f(x, y) = sin(x) * cos(y) => ∇²f = -2 * sin(x) * cos(y)
  math.compile('sin(x) * cos(y)');
  const x = 0.8;
  const y = -0.4;
  const expected = -2 * Math.sin(x) * Math.cos(y);
  assert.ok(Math.abs(lap.evaluate(x, y, 0) - expected) < 1e-4);
});

test('LaplacianEngine.normalizeField supports symmetric zero-centered and min-max modes', () => {
  const raw = new Float32Array([-2, 0, 4]);
  const out = new Float32Array(3);

  // Symmetric around 0 with absMax = 4: -2 -> 0.25, 0 -> 0.5, 4 -> 1.0
  LaplacianEngine.normalizeField(raw, out, -2, 4, true);
  assert.ok(Math.abs(out[0] - 0.25) < 1e-6);
  assert.ok(Math.abs(out[1] - 0.5) < 1e-6);
  assert.ok(Math.abs(out[2] - 1.0) < 1e-6);

  // Non-symmetric min-max [-2, 4]: -2 -> 0.0, 0 -> 1/3, 4 -> 1.0
  LaplacianEngine.normalizeField(raw, out, -2, 4, false);
  assert.ok(Math.abs(out[0] - 0.0) < 1e-6);
  assert.ok(Math.abs(out[1] - 1 / 3) < 1e-6);
  assert.ok(Math.abs(out[2] - 1.0) < 1e-6);
});

test('SurfaceEngine builds laplacian-surface and laplacian-color modes cleanly', () => {
  const math = new MathEngine();
  math.compile('x^2 + y^2');
  const surface = new SurfaceEngine(math);

  const baseState = {
    resolution: 16,
    xMin: -2,
    xMax: 2,
    yMin: -2,
    yMax: 2,
    zScale: 1.0,
    t: 0,
    laplacianSymmetric: true,
  };

  // Mode 1: laplacian-surface -> z = ∇²(x^2 + y^2) = 4 everywhere
  surface.build({ ...baseState, surfaceMode: 'laplacian-surface' }, true);
  assert.equal(surface.surfaceMode, 'laplacian-surface');
  assert.ok(Math.abs(surface.lapMin - 4.0) < 1e-3);
  assert.ok(Math.abs(surface.lapMax - 4.0) < 1e-3);
  const centerIdx = 8 * 17 + 8; // (x=0, y=0)
  const centerMath = surface.worldToMath(
    surface.positions[centerIdx * 3 + 0],
    surface.positions[centerIdx * 3 + 1],
    surface.positions[centerIdx * 3 + 2]
  );
  assert.ok(Math.abs(centerMath.z - 4.0) < 1e-3);

  // Mode 2: laplacian-color -> geometry stays at f(0,0)=0, color reflects ∇²f=4 (> 0.5)
  surface.build({ ...baseState, surfaceMode: 'laplacian-color' }, true);
  assert.equal(surface.surfaceMode, 'laplacian-color');
  const geomCenter = surface.worldToMath(
    surface.positions[centerIdx * 3 + 0],
    surface.positions[centerIdx * 3 + 1],
    surface.positions[centerIdx * 3 + 2]
  );
  assert.ok(Math.abs(geomCenter.z - 0.0) < 1e-5);
  assert.ok(surface.heights[centerIdx] > 0.99);
});
