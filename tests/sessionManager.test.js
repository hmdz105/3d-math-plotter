import test from 'node:test';
import assert from 'node:assert/strict';
import { SessionManager, createDefaultState, DEFAULT_CUSTOM_PALETTE_STOPS } from '../src/core/sessionManager.js';
import { MathEngine } from '../src/math/mathEngine.js';
import { SurfaceEngine } from '../src/engines/surfaceEngine.js';
import { VectorEngine } from '../src/engines/vectorEngine.js';

test('SessionManager round-trips equation, animate, display (with custom palette), and vector settings', () => {
  const math = new MathEngine();
  math.compile('x^2 - y^2');
  const surface = new SurfaceEngine(math);
  const vectors = new VectorEngine(math, surface);
  vectors.setFieldExprs('y', '-x', 'z * 0.5');
  vectors.clearVectors();
  const added = vectors.addVector('a', '1', '2', '3', '0.5', '-0.5', '0', '#ff00aa');
  added.visible = false;

  const state = {
    ...createDefaultState(),
    equation: 'sin(x) * cos(y) * cos(t)',
    xMin: -6,
    xMax: 6,
    yMin: -4,
    yMax: 4,
    t: 2.35,
    tMin: 0,
    tMax: 10,
    speed: 2.5,
    playing: false,
    loopMode: 'pingpong',
    renderStyle: 'surface',
    surfaceMaterial: 'glass',
    materialReflectivity: 0.85,
    materialIor: 1.76,
    surfaceThickness: 4.5,
    colormap: 'custom',
    resolution: 128,
    opacity: 0.65,
    lighting: 0.9,
    theme: 'light',
    ballRadius: 0.14,
    showVectors: true,
    vectorMode: 'field',
    vfDensity: 10,
  };

  const customStops = [
    [0.0, [10, 20, 30]],
    [0.4, [200, 100, 50]],
    [1.0, [255, 255, 255]],
  ];

  const exported = SessionManager.exportSession(state, vectors, customStops);
  const json = JSON.stringify(exported);
  const parsed = SessionManager.parseSession(json);

  assert.equal(parsed.statePatch.equation, 'sin(x) * cos(y) * cos(t)');
  assert.equal(parsed.statePatch.xMin, -6);
  assert.equal(parsed.statePatch.t, 2.35);
  assert.equal(parsed.statePatch.speed, 2.5);
  assert.equal(parsed.statePatch.playing, false);
  assert.equal(parsed.statePatch.loopMode, 'pingpong');
  assert.equal(parsed.statePatch.colormap, 'custom');
  assert.equal(parsed.statePatch.surfaceMaterial, 'glass');
  assert.equal(parsed.statePatch.materialReflectivity, 0.85);
  assert.equal(parsed.statePatch.materialIor, 1.76);
  assert.equal(parsed.statePatch.surfaceThickness, 4.5);
  assert.equal(parsed.statePatch.opacity, 0.65);
  assert.equal(parsed.statePatch.theme, 'light');
  assert.equal(parsed.statePatch.showVectors, true);
  assert.equal(parsed.statePatch.vectorMode, 'field');
  assert.deepEqual(parsed.customPaletteStops, customStops);
  assert.deepEqual(parsed.vectorsData.fieldExprs, { fx: 'y', fy: '-x', fz: 'z * 0.5' });
  assert.equal(parsed.vectorsData.discreteVectors.length, 1);
  assert.equal(parsed.vectorsData.discreteVectors[0].label, 'a');
  assert.equal(parsed.vectorsData.discreteVectors[0].visible, false);

  // Restore into a fresh VectorEngine and verify resetToDefaults
  const restoredVectors = new VectorEngine(math, surface);
  restoredVectors.loadSessionData(parsed.vectorsData);
  assert.equal(restoredVectors.discreteVectors.length, 1);
  assert.equal(restoredVectors.discreteVectors[0].visible, false);
  assert.equal(restoredVectors.fieldExprs.fx, 'y');

  restoredVectors.resetToDefaults();
  assert.equal(restoredVectors.discreteVectors.length, 3);
  assert.equal(restoredVectors.fieldExprs.fx, '-y');
});

test('SessionManager rejects invalid JSON or unrecognized formats cleanly', () => {
  assert.throws(() => SessionManager.parseSession('{bad json'), /Invalid JSON/);
  assert.throws(() => SessionManager.parseSession({ format: 'other-app' }), /Unrecognized session file format/);
  assert.ok(DEFAULT_CUSTOM_PALETTE_STOPS.length >= 2);
});
