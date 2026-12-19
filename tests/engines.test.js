import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { EventBus, StateStore } from '../src/core/store.js';
import { MathEngine } from '../src/math/mathEngine.js';
import { SurfaceEngine } from '../src/engines/surfaceEngine.js';
import { VectorEngine } from '../src/engines/vectorEngine.js';
import { buildSingleFile } from '../scripts/build-singlefile.mjs';

test('EventBus and StateStore notify subscribers and support unsubscribe', () => {
  const bus = new EventBus();
  const store = new StateStore(bus, { resolution: 64, t: 0 });
  const seen = [];

  const off = bus.on('state:change', (changed) => seen.push(changed));
  store.set({ resolution: 96 });
  assert.equal(store.get('resolution'), 96);
  assert.equal(seen.length, 1);

  off();
  store.set({ t: 1.5 });
  assert.equal(seen.length, 1);
});

test('SurfaceEngine builds mesh buffers and round-trips coordinates', () => {
  const math = new MathEngine();
  math.compile('x^2 - y^2');
  const surface = new SurfaceEngine(math);

  const state = {
    resolution: 24,
    xMin: -4,
    xMax: 4,
    yMin: -4,
    yMax: 4,
    zScale: 1.0,
    t: 0,
  };
  surface.build(state, true);

  assert.equal(surface.res, 24);
  assert.equal(surface.positions.length, 25 * 25 * 3);
  assert.equal(surface.normals.length, 25 * 25 * 3);
  assert.ok(surface.triIndices.length > 0);

  const world = surface.mathToWorld(1.5, -2.0, 0.75);
  const back = surface.worldToMath(world[0], world[1], world[2]);
  assert.ok(Math.abs(back.x - 1.5) < 1e-6);
  assert.ok(Math.abs(back.y - -2.0) < 1e-6);
  assert.ok(Math.abs(back.z - 0.75) < 1e-6);
});

test('SurfaceEngine.buildSortedTriIndices sorts grid cells back-to-front for all camera quadrants', () => {
  const math = new MathEngine();
  math.compile('x^2 + y^2');
  const surface = new SurfaceEngine(math);
  surface.build({
    resolution: 8,
    xMin: -2,
    xMax: 2,
    yMin: -2,
    yMax: 2,
    zScale: 1.0,
    t: 0,
  }, true);

  const quadrants = [
    [3, 3],
    [-3, 3],
    [3, -3],
    [-3, -3],
  ];

  for (const [eyeX, eyeY] of quadrants) {
    const sorted = surface.buildSortedTriIndices(eyeX, eyeY);
    assert.equal(sorted.length, surface.triCount);
    const firstVert = sorted[0];
    const lastVert = sorted[sorted.length - 1];
    const firstDistSq =
      (surface.positions[firstVert * 3] - eyeX) ** 2 +
      (surface.positions[firstVert * 3 + 1] - eyeY) ** 2;
    const lastDistSq =
      (surface.positions[lastVert * 3] - eyeX) ** 2 +
      (surface.positions[lastVert * 3 + 1] - eyeY) ** 2;
    assert.ok(
      firstDistSq > lastDistSq,
      `Expected first triangle to be farther from (${eyeX}, ${eyeY}) than last triangle`
    );
  }
});

test('SurfaceEngine locks z-to-color mapping across animation frames so only z changes affect color', () => {
  const math = new MathEngine();
  math.compile('sin(x) * cos(y) * cos(t)');
  const surface = new SurfaceEngine(math);
  const baseState = {
    resolution: 16,
    xMin: -3,
    xMax: 3,
    yMin: -3,
    yMax: 3,
    zScale: 1.0,
    tMin: 0,
    tMax: Math.PI * 2,
    t: 0,
  };

  surface.build(baseState, true);
  const centerIdx = 8 * 17 + 8; // (x=0, y=0) where z is always 0
  const colorAtZeroT0 = surface.heights[centerIdx];
  const peakIdx = 8 * 17 + 12; // (x=1.5, y=0) where z = sin(1.5)*cos(t)
  const colorAtPeakT0 = surface.heights[peakIdx];
  const lockedZMin = surface.zMin;
  const lockedZMax = surface.zMax;

  // At t = pi/2, cos(t) = 0 so the entire surface flattens to z = 0
  surface.build({ ...baseState, t: Math.PI / 2 }, true);
  assert.equal(surface.zMin, lockedZMin);
  assert.equal(surface.zMax, lockedZMax);
  // Constant-z point keeps the exact same color
  assert.ok(Math.abs(surface.heights[centerIdx] - colorAtZeroT0) < 1e-6);
  // Peak point dropped to z = 0, so its color now matches the z = 0 color (not re-stretched to 1.0)
  assert.ok(Math.abs(surface.heights[peakIdx] - colorAtZeroT0) < 1e-5);
  assert.ok(colorAtPeakT0 > colorAtZeroT0 + 0.2);
});

test('SurfaceEngine extrudes a 3D slab with bottom face and side walls when surfaceThickness > 0', () => {
  const math = new MathEngine();
  math.compile('0.5 * sin(x) * cos(y)');
  const surface = new SurfaceEngine(math);
  const base = { resolution: 12, xMin: -3, xMax: 3, yMin: -3, yMax: 3, zScale: 1.0, t: 0 };

  surface.build({ ...base, surfaceThickness: 0 }, true);
  const thinVerts = surface.vertCount;
  const thinTris = surface.triCount;
  assert.equal(surface.hasSlab, false);

  surface.build({ ...base, surfaceThickness: 5 }, true);
  assert.equal(surface.hasSlab, true);
  assert.equal(surface.vertCount, thinVerts * 2);
  assert.ok(surface.triCount > thinTris * 2, 'Extruded slab should include bottom face and 4 side walls');

  // Sorted indices for translucent/glass slabs should match full slab triCount
  const sorted = surface.buildSortedTriIndices(-3, -3);
  assert.equal(sorted.length, surface.triCount);
});

test('VectorEngine builds discrete vectors, 3D vector fields, and gradient fields', () => {
  const math = new MathEngine();
  math.compile('sin(x) * cos(y)');
  const surface = new SurfaceEngine(math);
  const baseState = {
    resolution: 20,
    xMin: -4,
    xMax: 4,
    yMin: -4,
    yMax: 4,
    zScale: 1.0,
    t: 0,
    showVectors: true,
    vectorMode: 'discrete',
    vectorShowProj: true,
    vfDensity: 4,
    vfScale: 0.8,
    vfNormalize: true,
    gradDensity: 6,
    gradScale: 0.85,
    gradNormalize: true,
    gradOnSurface: true,
  };
  surface.build(baseState, true);

  const vectors = new VectorEngine(math, surface);
  vectors.addVector('v1', '2', '1', '3', '0', '0', '0', '#38bdf8');
  vectors.build(baseState);
  assert.ok(vectors.linePos.length > 0);
  assert.ok(vectors.triPos.length > 0);

  vectors.setFieldExprs('-y', 'x', '0.5 * z');
  vectors.build({ ...baseState, vectorMode: 'field' });
  assert.ok(vectors.linePos.length > 0);

  vectors.build({ ...baseState, vectorMode: 'gradient' });
  assert.ok(vectors.linePos.length > 0);
});

test('Single-file offline bundler produces a self-contained HTML with zero external links', async () => {
  const info = await buildSingleFile();
  assert.ok(info.bytes > 100_000);
  assert.ok(info.jsCount >= 14);

  const html = await fs.readFile(info.outFile, 'utf8');
  assert.ok(html.includes('<!DOCTYPE html>'));
  assert.ok(!/<script[^>]+src=/i.test(html), 'Offline bundle should not have external script tags');
  assert.ok(!/<link[^>]+rel="stylesheet"/i.test(html), 'Offline bundle should not have external stylesheet links');
});
