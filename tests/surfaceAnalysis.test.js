import test from 'node:test';
import assert from 'node:assert/strict';
import { MathEngine } from '../src/math/mathEngine.js';
import { SurfaceEngine } from '../src/engines/surfaceEngine.js';
import { SurfaceAnalysis } from '../src/math/surfaceAnalysis.js';

function buildTestSurface(expr, res = 48) {
  const math = new MathEngine();
  math.compile(expr);
  const surface = new SurfaceEngine(math);
  surface.build(
    {
      resolution: res,
      xMin: -4,
      xMax: 4,
      yMin: -4,
      yMax: 4,
      zScale: 1.0,
      t: 0,
      surfaceMode: 'scalar',
    },
    true
  );
  return surface;
}

test('SurfaceAnalysis.buildContours generates valid 3D and base-projected contour segments', () => {
  const bowl = buildTestSurface('0.2 * (x^2 + y^2)');
  const contours = SurfaceAnalysis.buildContours(bowl, { levelCount: 8, projectToBase: true });

  assert.ok(contours.positions instanceof Float32Array);
  assert.ok(contours.colors instanceof Float32Array);
  assert.equal(contours.levels.length, 8);
  assert.ok(contours.vertCount > 100, `Expected >100 contour vertices, got ${contours.vertCount}`);
  assert.equal(contours.vertCount % 2, 0, 'Contour lines must be emitted as vertex pairs');
  assert.equal(contours.positions.length, contours.vertCount * 3);
  assert.equal(contours.colors.length, contours.vertCount * 3);

  // Flat plane produces empty contours cleanly
  const flat = buildTestSurface('1');
  const flatContours = SurfaceAnalysis.buildContours(flat);
  assert.equal(flatContours.vertCount, 0);
});

test('SurfaceAnalysis.analyzeCriticalFeatures finds local min, local max, and saddle points accurately', () => {
  // Paraboloid bowl: unique local minimum at (0, 0)
  const bowl = buildTestSurface('0.2 * (x^2 + y^2)', 50);
  const bowlCrit = SurfaceAnalysis.analyzeCriticalFeatures(bowl);
  assert.ok(bowlCrit.points.some((p) => p.type === 'min' && Math.hypot(p.math.x, p.math.y) < 0.35));
  assert.equal(bowlCrit.points.filter((p) => p.type === 'max').length, 0);

  // Inverted Gaussian peak: unique local maximum at (0, 0)
  const peak = buildTestSurface('2 * exp(-0.3 * (x^2 + y^2))', 50);
  const peakCrit = SurfaceAnalysis.analyzeCriticalFeatures(peak);
  assert.ok(peakCrit.points.some((p) => p.type === 'max' && Math.hypot(p.math.x, p.math.y) < 0.35));

  // Hyperbolic paraboloid: saddle point at (0, 0)
  const saddle = buildTestSurface('0.2 * (x^2 - y^2)', 50);
  const saddleCrit = SurfaceAnalysis.analyzeCriticalFeatures(saddle);
  assert.ok(saddleCrit.points.some((p) => p.type === 'saddle' && Math.hypot(p.math.x, p.math.y) < 0.35));
  assert.ok(saddleCrit.lineVertCount > 0, 'Critical features should emit 3D drop-line vertices');

  // Ridge/trough surface sin(x): emits continuous critical crest/trough lines
  const wave = buildTestSurface('sin(x)', 50);
  const waveCrit = SurfaceAnalysis.analyzeCriticalFeatures(wave);
  assert.ok(waveCrit.lineVertCount > 20, `Expected critical ridge/trough line segments for sin(x), got ${waveCrit.lineVertCount}`);
});
