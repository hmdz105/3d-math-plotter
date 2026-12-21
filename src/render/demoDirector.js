import { SurfaceAnalysis } from '../math/surfaceAnalysis.js';
import { BallPhysicsEngine } from '../engines/ballPhysicsEngine.js';

/* =========================================================================
7.9. FREE-CAM CINEMATIC DEMO / REPLAY DIRECTOR
========================================================================= */
export class DemoDirector {
  constructor() {
    this.active = false;
    this.shotIndex = 0;
    this.shotElapsed = 0;
    this.shotDuration = 5.5;
    this.currentShot = null;
    this.lastShotType = null;
    this.surfaceSig = '';
    this.features = null;
    this._rngState = 2463534242;
  }

  _rand() {
    let x = this._rngState >>> 0;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this._rngState = x >>> 0;
    return (this._rngState >>> 0) / 4294967296;
  }

  start(surface, balls = null) {
    this.active = true;
    this.shotIndex = 0;
    this.lastShotType = null;
    this.features = DemoDirector.analyzeSurface(surface);
    this.surfaceSig = DemoDirector._signature(surface);
    return this.nextShot(surface, balls);
  }

  stop() {
    this.active = false;
    this.currentShot = null;
  }

  static _signature(surface) {
    if (!surface || !surface.bounds) return '';
    const b = surface.bounds;
    return `${surface.res}|${b.xMin}|${b.xMax}|${b.yMin}|${b.yMax}|${b.zScale}|${surface.surfaceMode}`;
  }

  /**
   * Extracts surface bounds and ranked mathematical points of interest (peaks, valleys, saddles,
   * and steep-curvature zones) so the director always frames the most interesting geometry.
   */
  static analyzeSurface(surface) {
    const fallback = {
      halfX: 4.0,
      halfY: 4.0,
      wzMin: -1.0,
      wzMax: 1.0,
      zMid: 0.0,
      zSpan: 2.0,
      peaks: [],
      valleys: [],
      saddles: [],
      hotspots: [[0, 0, 0]],
    };
    if (!surface || !surface.positions || !surface.validMask || surface.res < 2) {
      return fallback;
    }

    const pos = surface.positions;
    const valid = surface.validMask;
    let xMin = Infinity, xMax = -Infinity;
    let yMin = Infinity, yMax = -Infinity;
    let wzMin = Infinity, wzMax = -Infinity;
    let maxZPt = [0, 0, 0];
    let minZPt = [0, 0, 0];

    for (let i = 0; i < valid.length; i++) {
      if (!valid[i]) continue;
      const wx = pos[i * 3];
      const wy = pos[i * 3 + 1];
      const wz = pos[i * 3 + 2];
      if (wx < xMin) xMin = wx;
      if (wx > xMax) xMax = wx;
      if (wy < yMin) yMin = wy;
      if (wy > yMax) yMax = wy;
      if (wz < wzMin) { wzMin = wz; minZPt = [wx, wy, wz]; }
      if (wz > wzMax) { wzMax = wz; maxZPt = [wx, wy, wz]; }
    }

    if (!Number.isFinite(wzMin) || !Number.isFinite(wzMax)) return fallback;

    const halfX = Math.max(1.5, 0.5 * (xMax - xMin));
    const halfY = Math.max(1.5, 0.5 * (yMax - yMin));
    const zSpan = Math.max(0.4, wzMax - wzMin);
    const zMid = 0.5 * (wzMin + wzMax);

    const crit = SurfaceAnalysis.analyzeCriticalFeatures(surface, { maxPoints: 16 });
    const peaks = crit.points.filter((p) => p.type === 'max').map((p) => p.world);
    const valleys = crit.points.filter((p) => p.type === 'min').map((p) => p.world);
    const saddles = crit.points.filter((p) => p.type === 'saddle').map((p) => p.world);

    if (peaks.length === 0) peaks.push(maxZPt);
    if (valleys.length === 0) valleys.push(minZPt);

    const hotspots = [];
    if (peaks[0]) hotspots.push(peaks[0]);
    if (saddles[0]) hotspots.push(saddles[0]);
    if (valleys[0]) hotspots.push(valleys[0]);
    if (peaks[1]) hotspots.push(peaks[1]);
    if (hotspots.length === 0) hotspots.push([0, 0, zMid]);

    return { halfX, halfY, wzMin, wzMax, zMid, zSpan, peaks, valleys, saddles, hotspots };
  }

  /**
   * Ensures the camera eye always stays safely above the plotted surface so low-altitude
   * flythroughs never clip through ridges or peaks.
   */
  static ensureClearance(surface, x, y, z, minClearance = 0.72) {
    if (!surface || !surface.positions) return z;
    const hit = BallPhysicsEngine.sampleSurface(surface, x, y);
    if (!hit) return z;
    return Math.max(z, hit.z + minClearance);
  }

  /**
   * Picks the next cinematic racing-replay camera shot tailored to the surface features
   * and any active gravity balls.
   */
  nextShot(surface, balls = null) {
    const f = this.features || DemoDirector.analyzeSurface(surface);
    const activeBalls = balls && balls.balls && balls.balls.length > 0 ? balls.balls : null;

    const pool = ['terrain-skim', 'hero-orbit', 'trackside-pan', 'sky-dive', 'valley-fly'];
    if (activeBalls) pool.push('ball-chase');

    // Cycle intelligently without repeating the same shot type consecutively
    const candidates = pool.filter((t) => t !== this.lastShotType);
    const type = candidates[this.shotIndex % candidates.length];
    this.shotIndex++;
    this.lastShotType = type;
    this.shotElapsed = 0;

    const focus = f.hotspots[(this.shotIndex - 1) % f.hotspots.length] || [0, 0, f.zMid];
    const peak = f.peaks[0] || [0, 0, f.wzMax];
    const valley = f.valleys[0] || [0, 0, f.wzMin];
    const saddle = f.saddles[0] || focus;
    const R = Math.max(f.halfX, f.halfY);
    const angle0 = (this.shotIndex * 1.6180339887 * Math.PI * 2) % (Math.PI * 2);
    const dir = this.shotIndex % 2 === 0 ? 1 : -1;

    if (type === 'terrain-skim') {
      this.shotDuration = 5.4;
      this.currentShot = {
        type,
        label: 'Terrain Skim',
        startAngle: angle0,
        sweep: dir * 1.35,
        radius: R * 0.78,
        heightAbove: Math.max(0.95, f.zSpan * 0.35),
        target: focus,
        needsSnap: true,
      };
    } else if (type === 'hero-orbit') {
      const hero = f.saddles.length > 0 && this.shotIndex % 3 === 0 ? saddle : peak;
      this.shotDuration = 5.2;
      this.currentShot = {
        type,
        label: f.saddles.length > 0 && hero === saddle ? 'Saddle Orbit' : 'Peak Orbit',
        startAngle: angle0,
        sweep: dir * 1.75,
        radius: Math.max(2.6, R * 0.62),
        elev: Math.max(1.3, f.zSpan * 0.55),
        target: hero,
        needsSnap: true,
      };
    } else if (type === 'trackside-pan') {
      this.shotDuration = 5.0;
      const sideX = Math.cos(angle0) * R * 1.25;
      const sideY = Math.sin(angle0) * R * 1.25;
      const driftX = -Math.sin(angle0) * dir * 2.4;
      const driftY = Math.cos(angle0) * dir * 2.4;
      this.currentShot = {
        type,
        label: 'Trackside Cam',
        p0: [sideX - driftX * 0.5, sideY - driftY * 0.5, f.wzMax + Math.max(1.2, f.zSpan * 0.45)],
        p1: [sideX + driftX * 0.5, sideY + driftY * 0.5, f.wzMax + Math.max(0.8, f.zSpan * 0.30)],
        target0: valley,
        target1: peak,
        needsSnap: true,
      };
    } else if (type === 'sky-dive') {
      this.shotDuration = 5.8;
      this.currentShot = {
        type,
        label: 'Sky Dive',
        startAngle: angle0,
        sweep: dir * 0.95,
        r0: R * 1.65,
        r1: Math.max(2.5, R * 0.65),
        z0: f.wzMax + Math.max(5.5, R * 1.1),
        z1: focus[2] + Math.max(1.1, f.zSpan * 0.42),
        target: focus,
        needsSnap: true,
      };
    } else if (type === 'valley-fly') {
      this.shotDuration = 5.4;
      const p0 = [
        valley[0] + Math.cos(angle0) * R * 0.95,
        valley[1] + Math.sin(angle0) * R * 0.95,
        valley[2] + Math.max(1.0, f.zSpan * 0.35),
      ];
      const p1 = [
        valley[0] - Math.cos(angle0) * R * 0.85,
        valley[1] - Math.sin(angle0) * R * 0.85,
        valley[2] + Math.max(1.5, f.zSpan * 0.55),
      ];
      this.currentShot = {
        type,
        label: 'Valley Flythrough',
        p0,
        p1,
        target: [0.5 * (valley[0] + peak[0]), 0.5 * (valley[1] + peak[1]), 0.5 * (valley[2] + peak[2])],
        needsSnap: true,
      };
    } else {
      // ball-chase
      this.shotDuration = 5.6;
      this.currentShot = {
        type: 'ball-chase',
        label: 'Ball Chase Cam',
        startAngle: angle0,
        sweep: dir * 1.1,
        radius: Math.max(2.4, R * 0.55),
        elev: 1.5,
        needsSnap: true,
      };
    }

    return this.currentShot;
  }

  /**
   * Advances the demo camera by dt seconds and writes position + orientation directly into Camera3D.
   * Returns { switched, label } when a new camera shot begins.
   */
  update(dt, camera, surface, balls = null) {
    if (!this.active || !camera || !camera.freeMode) return { switched: false, label: '' };

    const sig = DemoDirector._signature(surface);
    if (sig !== this.surfaceSig) {
      this.features = DemoDirector.analyzeSurface(surface);
      this.surfaceSig = sig;
      if (!this.currentShot) this.nextShot(surface, balls);
    }

    let switched = false;
    if (!this.currentShot) {
      this.nextShot(surface, balls);
      switched = true;
    }

    const clampedDt = Math.min(0.05, Math.max(0.001, dt));
    this.shotElapsed += clampedDt;
    if (this.shotElapsed >= this.shotDuration) {
      this.features = DemoDirector.analyzeSurface(surface);
      this.nextShot(surface, balls);
      switched = true;
    }

    const s = this.currentShot;
    const rawU = Math.max(0, Math.min(1, this.shotElapsed / Math.max(0.1, this.shotDuration)));
    // Smooth ease-in-out curve for cinematic glide
    const u = rawU * rawU * (3 - 2 * rawU);

    let ex = 0, ey = 0, ez = 3;
    let tx = 0, ty = 0, tz = 0;
    let minClear = 0.72;

    if (s.type === 'terrain-skim') {
      const ang = s.startAngle + s.sweep * u;
      ex = Math.cos(ang) * s.radius;
      ey = Math.sin(ang) * s.radius;
      const surf = BallPhysicsEngine.sampleSurface(surface, ex, ey);
      const baseZ = surf ? surf.z : s.target[2];
      ez = baseZ + s.heightAbove;
      minClear = 0.85;
      // Look slightly ahead along the surface toward the focus feature
      const lookAng = ang + (s.sweep > 0 ? 0.55 : -0.55);
      tx = 0.65 * s.target[0] + 0.35 * Math.cos(lookAng) * s.radius * 0.5;
      ty = 0.65 * s.target[1] + 0.35 * Math.sin(lookAng) * s.radius * 0.5;
      tz = s.target[2];
    } else if (s.type === 'hero-orbit') {
      const ang = s.startAngle + s.sweep * u;
      const r = s.radius * (1.0 - 0.12 * Math.sin(u * Math.PI));
      ex = s.target[0] + Math.cos(ang) * r;
      ey = s.target[1] + Math.sin(ang) * r;
      ez = s.target[2] + s.elev * (0.85 + 0.3 * Math.sin(u * Math.PI));
      tx = s.target[0];
      ty = s.target[1];
      tz = s.target[2];
    } else if (s.type === 'trackside-pan') {
      ex = s.p0[0] + (s.p1[0] - s.p0[0]) * u;
      ey = s.p0[1] + (s.p1[1] - s.p0[1]) * u;
      ez = s.p0[2] + (s.p1[2] - s.p0[2]) * u;
      tx = s.target0[0] + (s.target1[0] - s.target0[0]) * u;
      ty = s.target0[1] + (s.target1[1] - s.target0[1]) * u;
      tz = s.target0[2] + (s.target1[2] - s.target0[2]) * u;
    } else if (s.type === 'sky-dive') {
      const ang = s.startAngle + s.sweep * u;
      const r = s.r0 + (s.r1 - s.r0) * u;
      ex = s.target[0] + Math.cos(ang) * r;
      ey = s.target[1] + Math.sin(ang) * r;
      ez = s.z0 + (s.z1 - s.z0) * u;
      tx = s.target[0];
      ty = s.target[1];
      tz = s.target[2];
    } else if (s.type === 'valley-fly') {
      ex = s.p0[0] + (s.p1[0] - s.p0[0]) * u;
      ey = s.p0[1] + (s.p1[1] - s.p0[1]) * u;
      ez = s.p0[2] + (s.p1[2] - s.p0[2]) * u;
      minClear = 0.85;
      tx = s.target[0];
      ty = s.target[1];
      tz = s.target[2];
    } else {
      // ball-chase
      const list = balls && balls.balls && balls.balls.length > 0 ? balls.balls : null;
      if (list) {
        let bx = 0, by = 0, bz = 0;
        const sampleN = Math.min(list.length, 24);
        for (let i = 0; i < sampleN; i++) {
          const b = list[list.length - 1 - i];
          bx += b.x;
          by += b.y;
          bz += b.z;
        }
        tx = bx / sampleN;
        ty = by / sampleN;
        tz = bz / sampleN;
      } else {
        const f = this.features || DemoDirector.analyzeSurface(surface);
        tx = 0; ty = 0; tz = f.zMid;
      }
      const ang = s.startAngle + s.sweep * u;
      ex = tx + Math.cos(ang) * s.radius;
      ey = ty + Math.sin(ang) * s.radius;
      ez = tz + s.elev;
    }

    ez = DemoDirector.ensureClearance(surface, ex, ey, ez, minClear);

    const dx = tx - ex;
    const dy = ty - ey;
    const dz = tz - ez;
    const dist = Math.hypot(dx, dy, dz) || 1;
    const desiredYaw = Math.atan2(dy, dx);
    const desiredPitch = Math.asin(Math.max(-0.92, Math.min(0.92, dz / dist)));

    if (s.needsSnap) {
      camera.freeEye[0] = ex;
      camera.freeEye[1] = ey;
      camera.freeEye[2] = ez;
      camera.freeYaw = desiredYaw;
      camera.freePitch = desiredPitch;
      camera.freeVel = [0, 0, 0];
      s.needsSnap = false;
      switched = true;
    } else {
      const posK = 1 - Math.exp(-7.5 * clampedDt);
      camera.freeEye[0] += (ex - camera.freeEye[0]) * posK;
      camera.freeEye[1] += (ey - camera.freeEye[1]) * posK;
      camera.freeEye[2] += (ez - camera.freeEye[2]) * posK;

      // Shortest-angle yaw interpolation
      let dYaw = desiredYaw - camera.freeYaw;
      while (dYaw > Math.PI) dYaw -= Math.PI * 2;
      while (dYaw < -Math.PI) dYaw += Math.PI * 2;
      const aimK = 1 - Math.exp(-8.5 * clampedDt);
      camera.freeYaw += dYaw * aimK;
      camera.freePitch += (desiredPitch - camera.freePitch) * aimK;
    }

    return { switched, label: s.label };
  }
}
