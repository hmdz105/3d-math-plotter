import test from 'node:test';
import assert from 'node:assert/strict';
import { MathEngine } from '../src/math/mathEngine.js';
import { LaplacianEngine } from '../src/math/laplacianEngine.js';
import { SurfaceEngine } from '../src/engines/surfaceEngine.js';
import {
  SURFACE_STYLES,
  normalizeSurfaceStyle,
  getSurfaceStyleShortLabel,
  resolveSurfaceRenderConfig,
  getVisibleSurfaceControls,
} from '../src/render/surfaceStyles.js';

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

test('Dual-surface mode builds primary f(x,y,t) and secondary ∇²f meshes independently', () => {
  const math = new MathEngine();
  math.compile('sin(x) * cos(y)');
  const primary = new SurfaceEngine(math);
  const lapSurface = new SurfaceEngine(math, primary.laplacian);

  const st = {
    resolution: 16,
    xMin: -3,
    xMax: 3,
    yMin: -3,
    yMax: 3,
    zScale: 1.0,
    t: 0,
    laplacianSymmetric: true,
  };

  primary.build({ ...st, surfaceMode: 'scalar' }, true);
  lapSurface.build({ ...st, surfaceMode: 'laplacian-surface' }, true);

  assert.equal(primary.vertCount, lapSurface.vertCount);
  // At (x=0, y=0) sin(0)*cos(0)=0, at (x=1.5, y=0) f ≈ sin(1.5) while ∇²f ≈ -2*sin(1.5)
  const testIdx = 8 * 17 + 12; // i=12 => x=1.5, j=8 => y=0
  const pMath = primary.worldToMath(
    primary.positions[testIdx * 3 + 0],
    primary.positions[testIdx * 3 + 1],
    primary.positions[testIdx * 3 + 2]
  );
  const lMath = lapSurface.worldToMath(
    lapSurface.positions[testIdx * 3 + 0],
    lapSurface.positions[testIdx * 3 + 1],
    lapSurface.positions[testIdx * 3 + 2]
  );
  assert.ok(Math.abs(pMath.z - Math.sin(1.5)) < 1e-4);
  assert.ok(Math.abs(lMath.z - -2 * Math.sin(1.5)) < 1e-3);
});

test('SURFACE_STYLES registry validates and formats all supported surface types', () => {
  const ids = SURFACE_STYLES.map((s) => s.id);
  for (const expected of ['surface-wire', 'surface', 'mesh', 'wireframe', 'points']) {
    assert.ok(ids.includes(expected), `Missing surface style "${expected}"`);
    assert.equal(normalizeSurfaceStyle(expected), expected);
    const short = getSurfaceStyleShortLabel(expected);
    assert.equal(typeof short, 'string');
    assert.ok(short.length > 0);
  }
  assert.equal(normalizeSurfaceStyle('unknown-style', 'mesh'), 'mesh');
  assert.equal(normalizeSurfaceStyle(undefined), 'surface-wire');
  assert.equal(getSurfaceStyleShortLabel('unknown-style'), 'Solid+Wire');
});

test('SurfaceEngine generates valid coarseWireIndices for Colored Mesh rendering', () => {
  const math = new MathEngine();
  math.compile('sin(x) * cos(y)');
  const surface = new SurfaceEngine(math);

  surface.build({
    resolution: 96,
    xMin: -5,
    xMax: 5,
    yMin: -5,
    yMax: 5,
    zScale: 1.0,
    t: 0,
    surfaceMode: 'scalar',
  }, true);

  assert.ok(surface.coarseWireCount > 0);
  assert.equal(surface.coarseWireCount % 2, 0);
  assert.ok(surface.coarseWireCount < surface.wireCount);
  for (let i = 0; i < surface.coarseWireCount; i++) {
    assert.ok(surface.coarseWireIndices[i] < surface.vertCount);
  }
});

test('resolveSurfaceRenderConfig keeps f(x,y,t) and ∇²f independent and consistent across views', () => {
  const base = {
    renderStyle: 'surface',
    colormap: 'plasma',
    opacity: 0.75,
    laplacianRenderStyle: 'wireframe',
    laplacianColormap: 'inferno',
    laplacianOpacity: 0.45,
  };

  const singleF = resolveSurfaceRenderConfig({ ...base, surfaceMode: 'scalar' });
  const singleLap = resolveSurfaceRenderConfig({ ...base, surfaceMode: 'laplacian-surface' });
  const both = resolveSurfaceRenderConfig({ ...base, surfaceMode: 'both' });

  // Cross-view consistency: f in single view === f in mixed view
  assert.deepEqual(singleF.primary, both.primary);
  assert.equal(singleF.secondary, null);

  // Cross-view consistency: ∇²f in single view === ∇²f in mixed view
  assert.deepEqual(singleLap.primary, both.secondary);
  assert.equal(singleLap.secondary, null);

  // Independence: changing f's style/palette/opacity does NOT affect ∇²f
  const changedF = {
    ...base,
    renderStyle: 'points',
    colormap: 'ocean',
    opacity: 0.3,
  };
  assert.deepEqual(
    resolveSurfaceRenderConfig({ ...changedF, surfaceMode: 'laplacian-surface' }).primary,
    singleLap.primary
  );
  assert.deepEqual(
    resolveSurfaceRenderConfig({ ...changedF, surfaceMode: 'both' }).secondary,
    both.secondary
  );

  // Independence: changing ∇²f's style/palette/opacity does NOT affect f
  const changedLap = {
    ...base,
    laplacianRenderStyle: 'surface-wire',
    laplacianColormap: 'rainbow',
    laplacianOpacity: 0.9,
  };
  assert.deepEqual(
    resolveSurfaceRenderConfig({ ...changedLap, surfaceMode: 'scalar' }).primary,
    singleF.primary
  );
  assert.deepEqual(
    resolveSurfaceRenderConfig({ ...changedLap, surfaceMode: 'both' }).primary,
    both.primary
  );
});

test('resolveSurfaceRenderConfig handles laplacian-color hybrid mode cleanly', () => {
  const cfg = resolveSurfaceRenderConfig({
    surfaceMode: 'laplacian-color',
    renderStyle: 'surface',
    colormap: 'viridis',
    opacity: 0.85,
    laplacianRenderStyle: 'wireframe',
    laplacianColormap: 'thermal',
    laplacianOpacity: 0.4,
  });

  assert.equal(cfg.secondary, null);
  assert.deepEqual(cfg.primary, {
    role: 'scalar',
    style: 'surface',
    material: 'phong',
    opacity: 0.85,
    colormap: 'thermal',
    colormapSlot: 'laplacian',
    isSecondary: false,
  });
});

test('getVisibleSurfaceControls exposes only the relevant surface controls per view mode', () => {
  assert.deepEqual(getVisibleSurfaceControls('scalar'), {
    showLaplacianSymmetric: false,
    showLaplacianStyle: false,
    showLaplacianColormap: false,
    showLaplacianOpacity: false,
    showPrimaryStyle: true,
    showPrimaryColormap: true,
    showPrimaryOpacity: true,
  });

  assert.deepEqual(getVisibleSurfaceControls('laplacian-surface'), {
    showLaplacianSymmetric: true,
    showLaplacianStyle: true,
    showLaplacianColormap: true,
    showLaplacianOpacity: true,
    showPrimaryStyle: false,
    showPrimaryColormap: false,
    showPrimaryOpacity: false,
  });

  assert.deepEqual(getVisibleSurfaceControls('laplacian-color'), {
    showLaplacianSymmetric: true,
    showLaplacianStyle: false,
    showLaplacianColormap: true,
    showLaplacianOpacity: false,
    showPrimaryStyle: true,
    showPrimaryColormap: false,
    showPrimaryOpacity: true,
  });

  assert.deepEqual(getVisibleSurfaceControls('both'), {
    showLaplacianSymmetric: true,
    showLaplacianStyle: true,
    showLaplacianColormap: true,
    showLaplacianOpacity: true,
    showPrimaryStyle: true,
    showPrimaryColormap: true,
    showPrimaryOpacity: true,
  });
});
