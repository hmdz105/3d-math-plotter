import test from 'node:test';
import assert from 'node:assert/strict';
import { MathEngine } from '../src/math/mathEngine.js';
import { SurfaceEngine } from '../src/engines/surfaceEngine.js';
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

test('BallPhysicsEngine.createSphereGeometry builds valid unit sphere buffers', () => {
  const geo = BallPhysicsEngine.createSphereGeometry(8, 12);
  assert.ok(geo.positions instanceof Float32Array);
  assert.ok(geo.normals instanceof Float32Array);
  assert.ok(geo.indices instanceof Uint16Array);
  assert.equal(geo.positions.length, geo.normals.length);
  assert.equal(geo.indexCount, geo.indices.length);
  assert.equal(geo.indexCount % 3, 0);

  const vertCount = geo.positions.length / 3;
  for (let i = 0; i < vertCount; i++) {
    const len = Math.hypot(geo.positions[i * 3], geo.positions[i * 3 + 1], geo.positions[i * 3 + 2]);
    assert.ok(Math.abs(len - 1.0) < 1e-5);
  }
  for (let i = 0; i < geo.indexCount; i++) {
    assert.ok(geo.indices[i] < vertCount);
  }
});

test('Ball rolls down a paraboloid bowl and settles near the local minimum at (0, 0)', () => {
  const bowl = makeSurface('0.15 * (x^2 + y^2)');
  const physics = new BallPhysicsEngine({ ballRadius: 0.15 });
  physics.balls.push({
    x: 2.0,
    y: 0.0,
    z: 2.5,
    vx: 0,
    vy: 0,
    vz: 0,
    r: 0.15,
    color: [1, 0, 0],
  });

  // Simulate 5 seconds at 60 FPS
  for (let f = 0; f < 300; f++) {
    physics.step(1 / 60, [bowl]);
  }

  assert.equal(physics.count, 1, 'Ball should remain trapped inside the bowl');
  const b = physics.balls[0];
  assert.ok(Math.hypot(b.x, b.y) < 1.2, `Ball should roll toward center, got (${b.x.toFixed(2)}, ${b.y.toFixed(2)})`);
  const surfAtBall = BallPhysicsEngine.sampleSurface(bowl, b.x, b.y);
  assert.ok(surfAtBall !== null);
  assert.ok(b.z >= surfAtBall.z - 0.05, 'Ball should rest on top of the surface, not fall through');
});

test('Ball rolls off an inverted dome, falls under -Z gravity, and is pruned out of view', () => {
  const dome = makeSurface('-0.25 * (x^2 + y^2)');
  const physics = new BallPhysicsEngine({ ballRadius: 0.15, killZ: -10 });
  physics.balls.push({
    x: 1.5,
    y: 0.5,
    z: 1.0,
    vx: 0,
    vy: 0,
    vz: 0,
    r: 0.15,
    color: [0, 1, 0],
  });

  // Simulate 4 seconds at 60 FPS
  for (let f = 0; f < 240; f++) {
    physics.step(1 / 60, [dome]);
  }

  assert.equal(physics.count, 0, 'Ball should roll off the inverted dome and fall out of view');
});

test('Ball collides with multiple plotted surfaces (e.g. Both f + ∇²f mode)', () => {
  const lower = makeSurface('0');
  const upper = makeSurface('2');
  const physics = new BallPhysicsEngine({ ballRadius: 0.15 });
  physics.balls.push({
    x: 0,
    y: 0,
    z: 3.0,
    vx: 0,
    vy: 0,
    vz: 0,
    r: 0.15,
    color: [0, 0, 1],
  });

  for (let f = 0; f < 180; f++) {
    physics.step(1 / 60, [lower, upper]);
  }

  assert.equal(physics.count, 1);
  const upperSample = BallPhysicsEngine.sampleSurface(upper, 0, 0);
  assert.ok(Math.abs(physics.balls[0].z - (upperSample.z + 0.15)) < 0.06);
});

test('BallPhysicsEngine.pour enforces maxBalls cap and clear() removes all balls', () => {
  const flat = makeSurface('0');
  const physics = new BallPhysicsEngine({ maxBalls: 25 });
  let seed = 42;
  const rng = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  assert.equal(physics.pour([flat], 16, rng), 16);
  assert.equal(physics.pour([flat], 16, rng), 25);
  physics.clear();
  assert.equal(physics.count, 0);
});
