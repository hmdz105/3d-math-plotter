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

test('BallPhysicsEngine.pour adds new balls cumulatively without removing previous balls', () => {
  const flat = makeSurface('0');
  let seed = 42;
  const rng = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  // Default engine accumulates pours (e.g. 400 + 400 = 800) without clearing previous balls
  const physics = new BallPhysicsEngine();
  assert.equal(physics.pour([flat], 400, rng), 400);
  const firstBall = physics.balls[0];
  assert.equal(physics.pour([flat], 400, rng), 800);
  assert.equal(physics.balls[0], firstBall, 'Previously poured balls must remain untouched');
  physics.clear();
  assert.equal(physics.count, 0);

  // Explicit maxBalls caps total without evicting existing balls
  const capped = new BallPhysicsEngine({ maxBalls: 25 });
  assert.equal(capped.pour([flat], 16, rng), 16);
  const keptFirst = capped.balls[0];
  assert.equal(capped.pour([flat], 16, rng), 25);
  assert.equal(capped.balls[0], keptFirst, 'Explicit maxBalls cap must not evict existing balls');
});

test('BallPhysicsEngine updates ball size and color mode live for existing and new balls', () => {
  const flat = makeSurface('0');
  const physics = new BallPhysicsEngine();
  physics.pour([flat], 10);

  physics.setRadius(0.28);
  assert.equal(physics.ballRadius, 0.28);
  assert.ok(physics.balls.every((b) => b.r === 0.28));

  physics.setColorConfig('single', '#ff0080');
  assert.equal(physics.colorMode, 'single');
  for (const b of physics.balls) {
    assert.ok(Math.abs(b.color[0] - 1.0) < 1e-3);
    assert.ok(Math.abs(b.color[1] - 0.0) < 1e-3);
    assert.ok(Math.abs(b.color[2] - 128 / 255) < 1e-3);
  }

  // Newly poured balls inherit updated radius and single custom color
  physics.pour([flat], 4);
  assert.equal(physics.count, 14);
  assert.equal(physics.balls[13].r, 0.28);
  assert.ok(Math.abs(physics.balls[13].color[0] - 1.0) < 1e-3);

  // Switching back to multi-color restores palette variety
  physics.setColorConfig('multi');
  assert.notDeepEqual(physics.balls[0].color, physics.balls[1].color);
});

test('BallPhysicsEngine tracks true 3D rolling quaternion and builds orthonormal rotation matrix', () => {
  const id = BallPhysicsEngine.quatToMat3([0, 0, 0, 1]);
  assert.deepEqual(Array.from(id), [1, 0, 0, 0, 1, 0, 0, 0, 1]);

  const flat = makeSurface('0');
  const physics = new BallPhysicsEngine({ ballRadius: 0.2 });
  physics.balls.push({
    x: 0,
    y: 0,
    z: 0.2,
    vx: 1.0,
    vy: 0,
    vz: 0,
    wx: 0,
    wy: 0,
    wz: 0,
    q: [0, 0, 0, 1],
    r: 0.2,
    color: [1, 0, 0],
  });

  // Roll in +X for 0.1s; top pole (0, 0, 1) should tilt toward +X with positive wy
  for (let f = 0; f < 6; f++) {
    physics.step(1 / 60, [flat]);
  }
  const b = physics.balls[0];
  assert.ok(b.wy > 0, `Expected positive wy when rolling in +X, got ${b.wy}`);

  const m = BallPhysicsEngine.quatToMat3(b.q);
  // Column-major mat3 * (0, 0, 1) is the 3rd column (m[6], m[7], m[8])
  assert.ok(m[6] > 0.1, `Expected +Z pole to rotate toward +X, got x=${m[6]}`);
  assert.ok(Math.abs(m[7]) < 1e-4, `Expected no Y drift, got y=${m[7]}`);

  // Verify orthonormality: columns are unit length and mutually orthogonal
  for (let c = 0; c < 3; c++) {
    const len = Math.hypot(m[c * 3], m[c * 3 + 1], m[c * 3 + 2]);
    assert.ok(Math.abs(len - 1.0) < 1e-5, `Column ${c} should have unit length, got ${len}`);
  }
  const dot01 = m[0] * m[3] + m[1] * m[4] + m[2] * m[5];
  const dot02 = m[0] * m[6] + m[1] * m[7] + m[2] * m[8];
  const dot12 = m[3] * m[6] + m[4] * m[7] + m[5] * m[8];
  assert.ok(Math.abs(dot01) < 1e-5 && Math.abs(dot02) < 1e-5 && Math.abs(dot12) < 1e-5);
});

test('BallPhysicsEngine surface friction controls sliding vs rolling spin and damping', () => {
  const slope = makeSurface('-0.35 * x');
  const spawnBall = () => ({
    x: -2.0,
    y: 0,
    z: BallPhysicsEngine.sampleSurface(slope, -2.0, 0).z + 0.25,
    vx: 0,
    vy: 0,
    vz: 0,
    wx: 0,
    wy: 0,
    wz: 0,
    q: [0, 0, 0, 1],
    r: 0.2,
    color: [1, 0, 0],
  });

  const ice = new BallPhysicsEngine({ ballRadius: 0.2, friction: 0.0 });
  const grippy = new BallPhysicsEngine({ ballRadius: 0.2, friction: 1.0 });
  ice.balls.push(spawnBall());
  grippy.balls.push(spawnBall());

  for (let f = 0; f < 60; f++) {
    ice.step(1 / 60, [slope]);
    grippy.step(1 / 60, [slope]);
  }

  // On frictionless ice (mu = 0), ball slides down without spinning and travels farther
  assert.equal(ice.balls[0].wy, 0, 'Frictionless surface should not impart rolling spin');
  assert.ok(grippy.balls[0].wy > 2.0, `High-friction surface should spin ball up, got wy=${grippy.balls[0].wy}`);
  assert.ok(
    ice.balls[0].x > grippy.balls[0].x,
    `Ice ball (${ice.balls[0].x.toFixed(2)}) should slide farther than high-friction ball (${grippy.balls[0].x.toFixed(2)})`
  );

  // setFriction clamps to [0, 2]
  grippy.setFriction(-5);
  assert.equal(grippy.friction, 0);
  grippy.setFriction(9);
  assert.equal(grippy.friction, 2.0);
});

test('BallPhysicsEngine mass controls rolling momentum, drag, and unequal-mass collisions', () => {
  const flat = makeSurface('0');
  const light = new BallPhysicsEngine({ ballRadius: 0.2, ballMass: 0.2, friction: 0.5 });
  const heavy = new BallPhysicsEngine({ ballRadius: 0.2, ballMass: 5.0, friction: 0.5 });
  light.balls.push({ x: 0, y: 0, z: 0.2, vx: 2.0, vy: 0, vz: 0, r: 0.2, m: 0.2, color: [1, 0, 0] });
  heavy.balls.push({ x: 0, y: 0, z: 0.2, vx: 2.0, vy: 0, vz: 0, r: 0.2, m: 5.0, color: [0, 0, 1] });

  for (let f = 0; f < 90; f++) {
    light.step(1 / 60, [flat]);
    heavy.step(1 / 60, [flat]);
  }
  assert.ok(
    heavy.balls[0].vx > light.balls[0].vx,
    `Heavy ball (${heavy.balls[0].vx.toFixed(2)}) should retain more rolling speed than light ball (${light.balls[0].vx.toFixed(2)})`
  );

  // Unequal-mass head-on collision: heavy ball barely slows while light ball is knocked away fast
  const col = new BallPhysicsEngine({ ballRadius: 0.2, friction: 0 });
  col.balls.push({ x: -0.18, y: 0, z: 0.2, vx: 2.0, vy: 0, vz: 0, r: 0.2, m: 5.0, color: [0, 0, 1] });
  col.balls.push({ x: 0.18, y: 0, z: 0.2, vx: 0.0, vy: 0, vz: 0, r: 0.2, m: 0.2, color: [1, 0, 0] });
  col.step(1 / 60, [flat]);
  assert.ok(col.balls[1].vx > 2.2, `Light ball should launch forward on impact, got vx=${col.balls[1].vx}`);
  assert.ok(col.balls[0].vx > 1.7, `Heavy ball should retain most of its forward speed, got vx=${col.balls[0].vx}`);

  // setMass updates existing balls and clamps to [0.1, 20]
  col.setMass(3.4);
  assert.equal(col.ballMass, 3.4);
  assert.ok(col.balls.every((b) => b.m === 3.4));
  col.setMass(0);
  assert.equal(col.ballMass, 0.1);
  col.setMass(999);
  assert.equal(col.ballMass, 20.0);
});

test('Stacked balls poured over existing balls in a bowl settle to a complete stop without perpetual spinning', () => {
  const bowl = makeSurface('0.2 * (x^2 + y^2)');
  const physics = new BallPhysicsEngine({ ballRadius: 0.22, friction: 0.45 });

  // Deterministic RNG so the test is 100% reproducible
  let seed = 1337;
  const rng = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  // Pour first wave and let them collect in the bowl
  physics.pour([bowl], 8, rng);
  for (let f = 0; f < 180; f++) {
    physics.step(1 / 60, [bowl]);
  }

  // Pour a second wave directly on top of the settled cluster
  physics.pour([bowl], 8, rng);
  for (let f = 0; f < 480; f++) {
    physics.step(1 / 60, [bowl]);
  }

  assert.ok(physics.count >= 10, `Expected stacked cluster in bowl, got ${physics.count} balls`);
  let maxLin = 0;
  let maxAng = 0;
  for (const b of physics.balls) {
    maxLin = Math.max(maxLin, Math.hypot(b.vx, b.vy, b.vz));
    maxAng = Math.max(maxAng, Math.hypot(b.wx, b.wy, b.wz));
  }
  assert.ok(maxLin < 0.05, `Stacked balls should come to rest linearly, got maxLin=${maxLin.toFixed(4)}`);
  assert.ok(maxAng < 0.15, `Stacked balls should stop rotating, got maxAng=${maxAng.toFixed(4)}`);
});




