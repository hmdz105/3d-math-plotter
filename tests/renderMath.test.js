import test from 'node:test';
import assert from 'node:assert/strict';
import { ColorPalettes } from '../src/render/colorPalettes.js';
import { Mat4, Camera3D } from '../src/render/camera3d.js';

test('ColorPalettes builds valid RGBA lookup textures and CSS gradients', () => {
  for (const name of ['viridis', 'plasma', 'ironbow', 'coolwarm']) {
    const bytes = ColorPalettes.buildTextureBytes(name);
    assert.ok(bytes instanceof Uint8Array);
    assert.equal(bytes.length, 256 * 4);
    assert.equal(bytes[3], 255); // opaque alpha

    const grad = ColorPalettes.toCssGradient(name);
    assert.ok(grad.startsWith('linear-gradient('));
  }
});

test('ColorPalettes custom mode supports unsorted stops, edge clamping, and hex conversion', () => {
  const prev = ColorPalettes.getCustomStops();
  try {
    ColorPalettes.setCustomStops([
      [0.8, ColorPalettes.hexToRgb('#0000ff')],
      [0.2, ColorPalettes.hexToRgb('#ff0000')],
      [0.5, [0, 255, 0]],
    ]);
    assert.deepEqual(ColorPalettes.sampleColor('custom', 0.0), [255, 0, 0]);
    assert.deepEqual(ColorPalettes.sampleColor('custom', 0.5), [0, 255, 0]);
    assert.deepEqual(ColorPalettes.sampleColor('custom', 1.0), [0, 0, 255]);
    assert.equal(ColorPalettes.rgbToHex([255, 0, 16]), '#ff0010');

    const bytes = ColorPalettes.buildTextureBytes('custom', 11);
    assert.equal(bytes[0], 255);
    assert.equal(bytes[1], 0);
    assert.equal(bytes[2], 0);
    assert.equal(bytes[10 * 4 + 2], 255);
    assert.ok(ColorPalettes.toCssGradient('custom').includes('20.0%'));
  } finally {
    ColorPalettes.setCustomStops(prev);
  }
});

test('Mat4 perspective, lookAt, multiply, and projectPoint produce valid projections', () => {
  const proj = Mat4.perspective(Math.PI / 4, 16 / 9, 0.1, 100);
  const view = Mat4.lookAt([0, 0, 5], [0, 0, 0], [0, 1, 0]);
  const mvp = Mat4.multiply(proj, view);

  assert.equal(mvp.length, 16);
  for (const v of mvp) assert.equal(Number.isFinite(v), true);

  const pt = Mat4.projectPoint(mvp, 0, 0, 0, 800, 600);
  assert.ok(pt !== null);
  assert.ok(Math.abs(pt.x - 400) < 1e-3);
  assert.ok(Math.abs(pt.y - 300) < 1e-3);
  assert.equal(pt.visible, true);
});

test('Camera3D orbit, zoom, presets, and damped update work deterministically', () => {
  const cam = new Camera3D();
  const initialEye = cam.getEye();
  assert.equal(initialEye.length, 3);

  cam.orbit(0.5, 0.2);
  cam.zoom(0.8);
  cam.update(0.016);
  const movedEye = cam.getEye();
  assert.notDeepEqual(movedEye, initialEye);

  cam.setPreset('top');
  cam.update(1.0);
  const { view, proj, mvp } = cam.getMatrices(1.5);
  assert.equal(view.length, 16);
  assert.equal(proj.length, 16);
  assert.equal(mvp.length, 16);
});

test('Camera3D Ball POV mode tracks a falling ball, supports free-look, and exits cleanly', () => {
  const cam = new Camera3D();
  const ball = { x: 1.0, y: -0.5, z: 3.0, vx: 0.2, vy: 0.1, vz: -4.0, r: 0.11 };

  cam.enterBallPov(ball);
  assert.equal(cam.povMode, true);
  assert.equal(cam.povBall, ball);

  ball.z = 2.2;
  ball.vz = -5.5;
  cam.updateBallPov(0.05, ball);
  const eye = cam.getEye();
  assert.ok(eye[2] < 3.0 && eye[2] >= 2.2);

  const prevRadius = cam.targetRadius;
  cam.orbit(0.4, -0.2);
  assert.equal(cam.povYawOffset, 0.4);
  assert.equal(cam.targetRadius, prevRadius);

  const { mvp } = cam.getMatrices(16 / 9);
  assert.equal(mvp.length, 16);
  for (const v of mvp) assert.equal(Number.isFinite(v), true);

  cam.setPreset('iso');
  assert.equal(cam.povMode, false);
  assert.equal(cam.povBall, null);
});

test('Camera3D Ball POV stabilizer keeps view direction locked steady despite sudden ball velocity reversals', () => {
  const cam = new Camera3D();
  const ball = { x: 0, y: 0, z: 2.0, vx: 3.0, vy: 0, vz: -2.0, r: 0.11 };
  cam.setPovStabilized(true);
  cam.enterBallPov(ball);
  const initialForward = cam.getBasis().forward;

  // Abruptly reverse ball velocity (simulating bounce/collision)
  ball.vx = -4.5;
  ball.vy = 2.5;
  ball.vz = 1.8;
  cam.updateBallPov(0.05, ball);
  const afterBounceForward = cam.getBasis().forward;

  for (let i = 0; i < 3; i++) {
    assert.ok(Math.abs(afterBounceForward[i] - initialForward[i]) < 1e-6);
  }
});

test('Camera3D Free Floating Camera roams smoothly with WASD/QE, look-around, scroll dolly, and exits cleanly', () => {
  const cam = new Camera3D();
  const startEye = cam.getEye();
  cam.enterFreeCam();
  assert.equal(cam.freeMode, true);
  assert.deepEqual(cam.getEye(), startEye);

  // Move forward and upward
  cam.moveFreeCam(0.05, { forward: true, up: true });
  const movedEye = cam.getEye();
  assert.notDeepEqual(movedEye, startEye);

  // Look around and dolly with scroll
  const prevYaw = cam.freeYaw;
  cam.orbit(0.3, -0.15);
  assert.equal(cam.freeYaw, prevYaw + 0.3);
  const beforeDolly = cam.getEye();
  cam.zoom(0.9);
  assert.notDeepEqual(cam.getEye(), beforeDolly);

  const { mvp } = cam.getMatrices(16 / 9);
  for (const v of mvp) assert.equal(Number.isFinite(v), true);

  cam.setPreset('iso');
  assert.equal(cam.freeMode, false);
});

test('Camera3D Free Cam defaults to 125° and supports 360° fisheye projection including behind the camera', () => {
  const cam = new Camera3D();
  assert.equal(cam.freeFovDeg, 125);
  cam.enterFreeCam();
  const m125 = cam.getMatrices(16 / 9);
  assert.equal(m125.fisheyeFov, 0);

  cam.setFreeFovDeg(360);
  const m360 = cam.getMatrices(16 / 9);
  assert.ok(Math.abs(m360.fisheyeFov - Math.PI * 2) < 1e-6);

  // Project a point directly behind the camera in 360° fisheye mode
  const basis = cam.getBasis();
  const behind = [
    basis.eye[0] - basis.forward[0] * 3,
    basis.eye[1] - basis.forward[1] * 3,
    basis.eye[2] - basis.forward[2] * 3,
  ];
  const pt = Mat4.projectPoint(m360.mvp, behind[0], behind[1], behind[2], 800, 450, m360.view, m360.fisheyeFov, 16 / 9);
  assert.ok(pt !== null && pt.visible === true);
});
