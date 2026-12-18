/* =========================================================================
7.8. BALL PHYSICS ENGINE (GRAVITY, SURFACE COLLISION & ROLLING SPHERES)
========================================================================= */
export class BallPhysicsEngine {
  static PALETTE = [
    [0.98, 0.36, 0.44], // coral red
    [0.99, 0.76, 0.18], // warm gold
    [0.20, 0.83, 0.98], // sky cyan
    [0.24, 0.88, 0.56], // emerald mint
    [0.75, 0.48, 0.99], // bright violet
    [1.00, 0.54, 0.22], // tangerine
    [0.96, 0.44, 0.74], // magenta rose
    [0.94, 0.96, 0.99], // glossy pearl
  ];

  constructor(options = {}) {
    this.gravity = options.gravity ?? 9.8;
    this.restitution = options.restitution ?? 0.28;
    this.rollingDrag = options.rollingDrag ?? 0.35;
    this.friction = Math.max(0, Math.min(2.0, options.friction ?? 0.45));
    this.airDrag = options.airDrag ?? 0.04;
    this.ballRadius = options.ballRadius ?? 0.11;
    this.ballMass = Math.max(0.1, Math.min(20.0, options.ballMass ?? 1.0));
    this.maxBalls = options.maxBalls ?? Infinity;
    this.substeps = options.substeps ?? 4;
    this.killZ = options.killZ ?? -14;
    this.colorMode = options.colorMode ?? 'multi';
    this.customColor = BallPhysicsEngine.hexToRgb(options.customColor ?? '#38bdf8');
    this.balls = [];
    this.colorCursor = 0;
  }

  static hexToRgb(hex) {
    const h = String(hex || '#38bdf8').replace('#', '');
    const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
    const num = parseInt(full, 16);
    if (!Number.isFinite(num)) return [0.22, 0.74, 0.97];
    return [((num >> 16) & 255) / 255, ((num >> 8) & 255) / 255, (num & 255) / 255];
  }

  setRadius(radius) {
    const r = Math.max(0.04, Math.min(0.5, Number(radius) || 0.15));
    this.ballRadius = r;
    for (let i = 0; i < this.balls.length; i++) {
      this.balls[i].r = r;
    }
  }

  setMass(mass) {
    const m = Number(mass);
    const clamped = Number.isFinite(m) ? Math.max(0.1, Math.min(20.0, m)) : 1.0;
    this.ballMass = clamped;
    for (let i = 0; i < this.balls.length; i++) {
      this.balls[i].m = clamped;
    }
  }

  setFriction(mu) {
    const f = Number(mu);
    this.friction = Number.isFinite(f) ? Math.max(0, Math.min(2.0, f)) : 0.45;
  }

  setColorConfig(mode, hex) {
    this.colorMode = mode === 'single' ? 'single' : 'multi';
    if (hex) this.customColor = BallPhysicsEngine.hexToRgb(hex);
    for (let i = 0; i < this.balls.length; i++) {
      this.balls[i].color =
        this.colorMode === 'single'
          ? this.customColor
          : BallPhysicsEngine.PALETTE[i % BallPhysicsEngine.PALETTE.length];
    }
  }

  get count() {
    return this.balls.length;
  }

  clear() {
    this.balls.length = 0;
  }

  /**
   * Generates a unit UV sphere mesh for crisp 3D Blinn-Phong rendering.
   */
  static createSphereGeometry(latBands = 12, lonBands = 16) {
    const vertCount = (latBands + 1) * (lonBands + 1);
    const positions = new Float32Array(vertCount * 3);
    const normals = new Float32Array(vertCount * 3);
    const indices = new Uint16Array(latBands * lonBands * 6);

    let vi = 0;
    for (let lat = 0; lat <= latBands; lat++) {
      const theta = (lat * Math.PI) / latBands;
      const sinT = Math.sin(theta);
      const cosT = Math.cos(theta);
      for (let lon = 0; lon <= lonBands; lon++) {
        const phi = (lon * 2 * Math.PI) / lonBands;
        const nx = Math.cos(phi) * sinT;
        const ny = Math.sin(phi) * sinT;
        const nz = cosT;
        positions[vi] = nx;
        positions[vi + 1] = ny;
        positions[vi + 2] = nz;
        normals[vi] = nx;
        normals[vi + 1] = ny;
        normals[vi + 2] = nz;
        vi += 3;
      }
    }

    let ii = 0;
    const cols = lonBands + 1;
    for (let lat = 0; lat < latBands; lat++) {
      for (let lon = 0; lon < lonBands; lon++) {
        const a = lat * cols + lon;
        const b = a + cols;
        indices[ii++] = a;
        indices[ii++] = b;
        indices[ii++] = a + 1;
        indices[ii++] = b;
        indices[ii++] = b + 1;
        indices[ii++] = a + 1;
      }
    }

    return { positions, normals, indices, indexCount: ii };
  }

  /**
   * O(1) bilinear interpolation of a SurfaceEngine's world Z height and upward unit normal at (wx, wy).
   * Returns null when (wx, wy) is outside the surface footprint or over an invalid/NaN cell.
   */
  static sampleSurface(surface, wx, wy) {
    if (!surface || !surface.positions || !surface.normals || !surface.validMask || surface.res < 1) {
      return null;
    }

    const N = surface.res;
    const cols = N + 1;
    const halfX = 0.5 * (surface.bounds.spanX ?? (surface.bounds.xMax - surface.bounds.xMin)) * surface.worldScale;
    const halfY = 0.5 * (surface.bounds.spanY ?? (surface.bounds.yMax - surface.bounds.yMin)) * surface.worldScale;
    if (!(halfX > 1e-6) || !(halfY > 1e-6)) return null;

    const u = ((wx + halfX) / (2 * halfX)) * N;
    const v = ((wy + halfY) / (2 * halfY)) * N;
    if (u < 0 || u > N || v < 0 || v > N) return null;

    const i0 = Math.min(N - 1, Math.max(0, Math.floor(u)));
    const j0 = Math.min(N - 1, Math.max(0, Math.floor(v)));
    const fx = u - i0;
    const fy = v - j0;

    const idx00 = j0 * cols + i0;
    const idx10 = idx00 + 1;
    const idx01 = idx00 + cols;
    const idx11 = idx01 + 1;

    const vm = surface.validMask;
    if (!vm[idx00] || !vm[idx10] || !vm[idx01] || !vm[idx11]) return null;

    const w00 = (1 - fx) * (1 - fy);
    const w10 = fx * (1 - fy);
    const w01 = (1 - fx) * fy;
    const w11 = fx * fy;

    const pos = surface.positions;
    const z =
      pos[idx00 * 3 + 2] * w00 +
      pos[idx10 * 3 + 2] * w10 +
      pos[idx01 * 3 + 2] * w01 +
      pos[idx11 * 3 + 2] * w11;

    const norm = surface.normals;
    let nx =
      norm[idx00 * 3 + 0] * w00 +
      norm[idx10 * 3 + 0] * w10 +
      norm[idx01 * 3 + 0] * w01 +
      norm[idx11 * 3 + 0] * w11;
    let ny =
      norm[idx00 * 3 + 1] * w00 +
      norm[idx10 * 3 + 1] * w10 +
      norm[idx01 * 3 + 1] * w01 +
      norm[idx11 * 3 + 1] * w11;
    let nz =
      norm[idx00 * 3 + 2] * w00 +
      norm[idx10 * 3 + 2] * w10 +
      norm[idx01 * 3 + 2] * w01 +
      norm[idx11 * 3 + 2] * w11;

    const len = Math.hypot(nx, ny, nz);
    if (len > 1e-6) {
      nx /= len;
      ny /= len;
      nz /= len;
    } else {
      nx = 0;
      ny = 0;
      nz = 1;
    }

    if (nz < 0) {
      nx = -nx;
      ny = -ny;
      nz = -nz;
    }

    return { z, nx, ny, nz };
  }

  /**
   * Spawns a batch of glossy 3D balls above the currently plotted surface(s).
   */
  pour(surfaces = [], count = 16, rng = Math.random) {
    const active = surfaces.filter((s) => s && s.positions && s.res >= 1);
    let halfX = 3.4;
    let halfY = 3.4;
    let maxZ = 1.5;

    if (active.length > 0) {
      const ref = active[0];
      const spanX = ref.bounds.spanX ?? (ref.bounds.xMax - ref.bounds.xMin);
      const spanY = ref.bounds.spanY ?? (ref.bounds.yMax - ref.bounds.yMin);
      halfX = Math.max(0.5, 0.5 * spanX * ref.worldScale * 0.82);
      halfY = Math.max(0.5, 0.5 * spanY * ref.worldScale * 0.82);

      let foundMax = -Infinity;
      for (const s of active) {
        const wzMax = s.zMax * s.worldScale * (s.bounds.zScale || 1);
        if (Number.isFinite(wzMax)) {
          foundMax = Math.max(foundMax, Math.min(7.5, wzMax));
        }
      }
      if (Number.isFinite(foundMax)) {
        maxZ = Math.max(0.5, foundMax);
      }
    }

    for (let i = 0; i < count; i++) {
      if (this.balls.length >= this.maxBalls) {
        break;
      }
      const x = (rng() * 2 - 1) * halfX;
      const y = (rng() * 2 - 1) * halfY;
      const z = maxZ + 0.9 + rng() * 2.2;
      const color =
        this.colorMode === 'single'
          ? this.customColor
          : BallPhysicsEngine.PALETTE[this.colorCursor % BallPhysicsEngine.PALETTE.length];
      this.colorCursor++;

      this.balls.push({
        x,
        y,
        z,
        vx: (rng() - 0.5) * 0.35,
        vy: (rng() - 0.5) * 0.35,
        vz: -0.25 * rng(),
        wx: 0,
        wy: 0,
        wz: 0,
        q: [0, 0, 0, 1],
        r: this.ballRadius,
        m: this.ballMass,
        color,
      });
    }

    return this.balls.length;
  }

  /**
   * Integrates a unit quaternion q = [x, y, z, w] by angular velocity (wx, wy, wz) over dt.
   */
  static integrateQuat(q, wx, wy, wz, dt) {
    const speed = Math.hypot(wx, wy, wz);
    const angle = speed * dt;
    if (angle < 1e-8) return;

    const half = angle * 0.5;
    const s = Math.sin(half) / speed;
    const dx = wx * s;
    const dy = wy * s;
    const dz = wz * s;
    const dw = Math.cos(half);

    const qx = q[0], qy = q[1], qz = q[2], qw = q[3];
    // q_next = dq * q
    const nx = dw * qx + dx * qw + dy * qz - dz * qy;
    const ny = dw * qy - dx * qz + dy * qw + dz * qx;
    const nz = dw * qz + dx * qy - dy * qx + dz * qw;
    const nw = dw * qw - dx * qx - dy * qy - dz * qz;

    const invLen = 1 / (Math.hypot(nx, ny, nz, nw) || 1);
    q[0] = nx * invLen;
    q[1] = ny * invLen;
    q[2] = nz * invLen;
    q[3] = nw * invLen;
  }

  /**
   * Converts unit quaternion q = [x, y, z, w] to a column-major 3x3 rotation matrix for WebGL.
   */
  static quatToMat3(q, out = new Float32Array(9)) {
    const x = q ? q[0] : 0;
    const y = q ? q[1] : 0;
    const z = q ? q[2] : 0;
    const w = q ? q[3] : 1;

    const xx = x * x, yy = y * y, zz = z * z;
    const xy = x * y, xz = x * z, yz = y * z;
    const wx = w * x, wy = w * y, wz = w * z;

    // Column 0
    out[0] = 1 - 2 * (yy + zz);
    out[1] = 2 * (xy + wz);
    out[2] = 2 * (xz - wy);
    // Column 1
    out[3] = 2 * (xy - wz);
    out[4] = 1 - 2 * (xx + zz);
    out[5] = 2 * (yz + wx);
    // Column 2
    out[6] = 2 * (xz + wy);
    out[7] = 2 * (yz - wx);
    out[8] = 1 - 2 * (xx + yy);
    return out;
  }

  /**
   * Advances ball physics by dt seconds against all active plotted surfaces.
   */
  step(dt, surfaces = []) {
    if (this.balls.length === 0) return;

    const clampedDt = Math.min(0.04, Math.max(0.001, dt));
    const substeps = Math.max(1, this.substeps);
    const subDt = clampedDt / substeps;
    const active = surfaces.filter((s) => s && s.positions && s.res >= 1);

    let dynamicKillZ = this.killZ;
    for (const s of active) {
      const wzMin = s.zMin * s.worldScale * (s.bounds.zScale || 1);
      if (Number.isFinite(wzMin)) {
        dynamicKillZ = Math.min(dynamicKillZ, Math.max(-40, wzMin - 10));
      }
    }

    const mu = this.friction;
    const baseRollDrag = mu > 0 ? this.rollingDrag * (0.08 + 1.8 * mu) : 0;
    const ballBallMu = Math.max(0.25, Math.min(0.85, 0.25 + 0.45 * mu));
    const ballContactDamp = Math.exp(-2.8 * subDt);
    const settleDamp = Math.exp(-10.0 * subDt);

    for (let stepIdx = 0; stepIdx < substeps; stepIdx++) {
      const n = this.balls.length;
      const groundedFlags = new Uint8Array(n);
      const ballContactFlags = new Uint8Array(n);

      for (let i = 0; i < n; i++) {
        const b = this.balls[i];
        if (!b.q) b.q = [0, 0, 0, 1];
        if (b.wx === undefined) { b.wx = 0; b.wy = 0; b.wz = 0; }
        const mass = b.m > 0 ? b.m : (b.m = this.ballMass);
        const airFactor = Math.exp(-(this.airDrag / Math.pow(mass, 0.65)) * subDt);
        const rollFactor = baseRollDrag > 0 ? Math.exp(-(baseRollDrag / Math.pow(mass, 0.45)) * subDt) : 1;

        b.vz -= this.gravity * subDt;
        b.vx *= airFactor;
        b.vy *= airFactor;
        b.vz *= airFactor;

        b.x += b.vx * subDt;
        b.y += b.vy * subDt;
        b.z += b.vz * subDt;

        let grounded = false;
        let cnx = 0, cny = 0, cnz = 1;
        let normalImpulse = 0;
        for (let si = 0; si < active.length; si++) {
          const hit = BallPhysicsEngine.sampleSurface(active[si], b.x, b.y);
          if (!hit) continue;

          // Perpendicular signed distance from sphere center to the local tangent plane
          const dist = (b.z - hit.z) * hit.nz;
          if (dist < b.r && dist > -b.r * 3.0) {
            const pen = b.r - dist;
            b.x += hit.nx * pen;
            b.y += hit.ny * pen;
            b.z += hit.nz * pen;

            const vn = b.vx * hit.nx + b.vy * hit.ny + b.vz * hit.nz;
            if (vn < 0) {
              const e = Math.abs(vn) > 0.85 ? this.restitution : 0;
              const impulse = -(1 + e) * vn;
              b.vx += impulse * hit.nx;
              b.vy += impulse * hit.ny;
              b.vz += impulse * hit.nz;
              normalImpulse += impulse;
            }
            grounded = true;
            cnx = hit.nx;
            cny = hit.ny;
            cnz = hit.nz;
          }
        }

        if (grounded) {
          groundedFlags[i] = 1;
          // Coulomb tangential friction impulse between solid sphere (I = 2/5 m r^2) and surface
          if (mu > 0) {
            const vn = b.vx * cnx + b.vy * cny + b.vz * cnz;
            const vtx = b.vx - vn * cnx;
            const vty = b.vy - vn * cny;
            const vtz = b.vz - vn * cnz;

            // Contact-point slip velocity: v_slip = v_t - r * (ω × n)
            const wxnX = b.wy * cnz - b.wz * cny;
            const wxnY = b.wz * cnx - b.wx * cnz;
            const wxnZ = b.wx * cny - b.wy * cnx;
            const sx = vtx - b.r * wxnX;
            const sy = vty - b.r * wxnY;
            const sz = vtz - b.r * wxnZ;
            const slipSpeed = Math.hypot(sx, sy, sz);

            if (slipSpeed > 1e-6) {
              // Normal impulse per unit mass during this substep: impact + gravity normal support
              const jn = Math.max(0, normalImpulse) + this.gravity * Math.max(0, cnz) * subDt;
              const jNoSlip = (2 / 7) * slipSpeed;
              const jMag = Math.min(jNoSlip, mu * jn);
              const invSlip = 1 / slipSpeed;
              const jtx = -sx * invSlip * jMag;
              const jty = -sy * invSlip * jMag;
              const jtz = -sz * invSlip * jMag;

              b.vx += jtx;
              b.vy += jty;
              b.vz += jtz;

              // Rotational impulse: Δω = -(5 / 2r) * (n × j_t)
              const inv2r = 2.5 / Math.max(0.02, b.r);
              b.wx -= (cny * jtz - cnz * jty) * inv2r;
              b.wy -= (cnz * jtx - cnx * jtz) * inv2r;
              b.wz -= (cnx * jty - cny * jtx) * inv2r;
            }

            // Rolling resistance scaled by surface friction coefficient and inverse inertia
            b.vx *= rollFactor;
            b.vy *= rollFactor;
            b.vz *= rollFactor;
            b.wx *= rollFactor;
            b.wy *= rollFactor;
            b.wz *= rollFactor;
          }
        } else {
          b.wx *= airFactor;
          b.wy *= airFactor;
          b.wz *= airFactor;
        }
      }

      // 1D sweep-and-prune along X keeps cumulative high ball counts (400-1200+) fast
      if (!this._order || this._order.length !== n) {
        this._order = new Int32Array(n);
        for (let k = 0; k < n; k++) this._order[k] = k;
      }
      const order = this._order;
      for (let k = 1; k < n; k++) {
        const idx = order[k];
        const key = this.balls[idx].x - this.balls[idx].r;
        let m = k - 1;
        while (m >= 0 && (this.balls[order[m]].x - this.balls[order[m]].r) > key) {
          order[m + 1] = order[m];
          m--;
        }
        order[m + 1] = idx;
      }

      // Mass-weighted ball-to-ball collision resolution with Coulomb friction & inelastic resting contacts
      for (let oi = 0; oi < n; oi++) {
        const i = order[oi];
        const a = this.balls[i];
        const aMaxX = a.x + a.r;
        const wa = 1 / (a.m > 0 ? a.m : this.ballMass);
        for (let oj = oi + 1; oj < n; oj++) {
          const j = order[oj];
          const b = this.balls[j];
          if (b.x - b.r >= aMaxX) break;
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const dz = b.z - a.z;
          const minDist = a.r + b.r;
          const d2 = dx * dx + dy * dy + dz * dz;
          if (d2 > 1e-10 && d2 < minDist * minDist) {
            ballContactFlags[i] = 1;
            ballContactFlags[j] = 1;

            const d = Math.sqrt(d2);
            const nx = dx / d;
            const ny = dy / d;
            const nz = dz / d;
            const wb = 1 / (b.m > 0 ? b.m : this.ballMass);
            const totalW = wa + wb;

            // Avoid pushing a grounded bottom ball downward into the surface (prevents bounce-pumping)
            const aGroundedUnderB = groundedFlags[i] && !groundedFlags[j] && nz > 0.25;
            const bGroundedUnderA = groundedFlags[j] && !groundedFlags[i] && nz < -0.25;
            const overlap = (minDist - d) * 0.85;
            let sepA = overlap * (wa / totalW);
            let sepB = overlap * (wb / totalW);
            if (aGroundedUnderB) { sepA = 0; sepB = overlap; }
            else if (bGroundedUnderA) { sepA = overlap; sepB = 0; }

            a.x -= nx * sepA;
            a.y -= ny * sepA;
            a.z -= nz * sepA;
            b.x += nx * sepB;
            b.y += ny * sepB;
            b.z += nz * sepB;

            const rvx = b.vx - a.vx;
            const rvy = b.vy - a.vy;
            const rvz = b.vz - a.vz;
            const rvn = rvx * nx + rvy * ny + rvz * nz;
            let jn = 0;
            if (rvn < 0) {
              const e = Math.abs(rvn) > 0.75 ? 0.35 : 0;
              jn = (-(1 + e) * rvn) / totalW;
              a.vx -= jn * wa * nx;
              a.vy -= jn * wa * ny;
              a.vz -= jn * wa * nz;
              b.vx += jn * wb * nx;
              b.vy += jn * wb * ny;
              b.vz += jn * wb * nz;
            }

            // Ball-to-ball tangential friction at contact point (damps relative slip & spin)
            const vcaX = a.vx + a.r * (a.wy * nz - a.wz * ny);
            const vcaY = a.vy + a.r * (a.wz * nx - a.wx * nz);
            const vcaZ = a.vz + a.r * (a.wx * ny - a.wy * nx);
            const vcbX = b.vx - b.r * (b.wy * nz - b.wz * ny);
            const vcbY = b.vy - b.r * (b.wz * nx - b.wx * nz);
            const vcbZ = b.vz - b.r * (b.wx * ny - b.wy * nx);

            const relX = vcbX - vcaX;
            const relY = vcbY - vcaY;
            const relZ = vcbZ - vcaZ;
            const relN = relX * nx + relY * ny + relZ * nz;
            const slipX = relX - relN * nx;
            const slipY = relY - relN * ny;
            const slipZ = relZ - relN * nz;
            const slipSpeed = Math.hypot(slipX, slipY, slipZ);

            if (slipSpeed > 1e-6) {
              const supportJn = (this.gravity * Math.abs(nz) * subDt) / totalW;
              const jNoSlip = slipSpeed / (3.5 * totalW);
              const jtMag = Math.min(jNoSlip, ballBallMu * (jn + supportJn));
              const invSlip = 1 / slipSpeed;
              const jtx = -slipX * invSlip * jtMag;
              const jty = -slipY * invSlip * jtMag;
              const jtz = -slipZ * invSlip * jtMag;

              a.vx -= jtx * wa;
              a.vy -= jty * wa;
              a.vz -= jtz * wa;
              b.vx += jtx * wb;
              b.vy += jty * wb;
              b.vz += jtz * wb;

              const nxjtX = ny * jtz - nz * jty;
              const nxjtY = nz * jtx - nx * jtz;
              const nxjtZ = nx * jty - ny * jtx;
              const rotA = (2.5 * wa) / Math.max(0.02, a.r);
              const rotB = (2.5 * wb) / Math.max(0.02, b.r);
              a.wx -= nxjtX * rotA;
              a.wy -= nxjtY * rotA;
              a.wz -= nxjtZ * rotA;
              b.wx -= nxjtX * rotB;
              b.wy -= nxjtY * rotB;
              b.wz -= nxjtZ * rotB;
            }

            // Resting contact damping between touching balls so clusters & stacks settle cleanly
            if (Math.abs(rvn) < 0.75) {
              a.vx *= ballContactDamp;
              a.vy *= ballContactDamp;
              a.vz *= ballContactDamp;
              a.wx *= ballContactDamp;
              a.wy *= ballContactDamp;
              a.wz *= ballContactDamp;
              b.vx *= ballContactDamp;
              b.vy *= ballContactDamp;
              b.vz *= ballContactDamp;
              b.wx *= ballContactDamp;
              b.wy *= ballContactDamp;
              b.wz *= ballContactDamp;
            }
          }
        }
      }

      // Post-collision surface re-clamp (prevents bottom balls being pushed below surface) + sleep damping + orientation integration
      for (let i = 0; i < n; i++) {
        const b = this.balls[i];
        if (ballContactFlags[i]) {
          for (let si = 0; si < active.length; si++) {
            const hit = BallPhysicsEngine.sampleSurface(active[si], b.x, b.y);
            if (!hit) continue;
            const dist = (b.z - hit.z) * hit.nz;
            if (dist < b.r && dist > -b.r * 3.0) {
              const pen = b.r - dist;
              b.x += hit.nx * pen;
              b.y += hit.ny * pen;
              b.z += hit.nz * pen;
              const vn = b.vx * hit.nx + b.vy * hit.ny + b.vz * hit.nz;
              if (vn < 0) {
                b.vx -= vn * hit.nx;
                b.vy -= vn * hit.ny;
                b.vz -= vn * hit.nz;
              }
              groundedFlags[i] = 1;
            }
          }
        }

        // Static resting stiction: smoothly bring nearly-stationary balls in contact to a dead stop
        if ((groundedFlags[i] || ballContactFlags[i]) && (mu > 0 || ballContactFlags[i])) {
          const linSpeed = Math.hypot(b.vx, b.vy, b.vz);
          const angSpeed = Math.hypot(b.wx, b.wy, b.wz);
          if (linSpeed < 0.08 && angSpeed < 0.6) {
            b.vx *= settleDamp;
            b.vy *= settleDamp;
            b.vz *= settleDamp;
            b.wx *= settleDamp;
            b.wy *= settleDamp;
            b.wz *= settleDamp;
            if (linSpeed < 0.012 && angSpeed < 0.08) {
              b.vx = 0;
              b.vy = 0;
              b.vz = 0;
              b.wx = 0;
              b.wy = 0;
              b.wz = 0;
            }
          }
        }

        BallPhysicsEngine.integrateQuat(b.q, b.wx, b.wy, b.wz, subDt);
      }
    }

    // Prune balls that have fallen out of view
    for (let i = this.balls.length - 1; i >= 0; i--) {
      const b = this.balls[i];
      if (!Number.isFinite(b.z) || b.z < dynamicKillZ || Math.hypot(b.x, b.y) > 24) {
        this.balls.splice(i, 1);
      }
    }
  }
}
