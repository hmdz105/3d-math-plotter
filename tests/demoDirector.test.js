import test from 'node:test';
import assert from 'node:assert/strict';
import { MathEngine } from '../src/math/mathEngine.js';
import { SurfaceEngine } from '../src/engines/surfaceEngine.js';
import { Camera3D } from '../src/render/camera3d.js';
import { DemoDirector } from '../src/render/demoDirector.js';
import { BallPhysicsEngine } from '../src/engines/ballPhysicsEngine.js';

function makeSurface(expr, res = 40) {
  const math = new MathEngine();
  math.compile(expr);
  const surface = new SurfaceEngine(math);
  surface.build(
    {
      resolution: res,
      xMin: -5,
      xMax: 5,
      yMin: -5,
      yMax: 5,
      zScale: 1.0,
      t: 0,
      surfaceMode: 'scalar',
    },
    true
  );
  return surface;
}

test('DemoDirector.analyzeSurface discovers surface peaks, valleys, saddles, and bounds', () => {
  const saddle = makeSurface('0.2 * (x^2 - y^2)');
  const info = DemoDirector.analyzeSurface(saddle);
  assert.ok(info.halfX > 1 && info.halfY > 1);
  assert.ok(info.hotspots.length >= 1);
  assert.ok(info.saddles.length >= 1, 'Should detect saddle hotspot on hyperbolic paraboloid');
});

test('DemoDirector drives Free Cam along smooth paths with surface clearance and cycles replay shots', () => {
  const wave = makeSurface('2.2 * exp(-0.25 * (x^2 + y^2))');
  const cam = new Camera3D();
  cam.enterFreeCam();
  const director = new DemoDirector();

  const first = director.start(wave);
  assert.ok(director.active);
  assert.ok(first && first.label);

  // Step through 1 full second and verify smooth motion & safe clearance above surface
  const startEye = [...cam.freeEye];
  for (let i = 0; i < 60; i++) {
    director.update(1 / 60, cam, wave);
    const hit = BallPhysicsEngine.sampleSurface(wave, cam.freeEye[0], cam.freeEye[1]);
    if (hit) {
      assert.ok(
        cam.freeEye[2] >= hit.z + 0.6,
        `Camera z=${cam.freeEye[2].toFixed(2)} should stay safely above surface z=${hit.z.toFixed(2)}`
      );
    }
  }
  const moved = Math.hypot(
    cam.freeEye[0] - startEye[0],
    cam.freeEye[1] - startEye[1],
    cam.freeEye[2] - startEye[2]
  );
  assert.ok(moved > 0.1, `Expected Free Cam to glide during demo shot, moved=${moved.toFixed(3)}`);

  // Cycling to next shot switches to a distinct camera angle
  const prevType = director.currentShot.type;
  const second = director.nextShot(wave);
  assert.notEqual(second.type, prevType, 'Next replay shot should not repeat back-to-back');

  director.stop();
  assert.equal(director.active, false);
});
