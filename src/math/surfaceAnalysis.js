/* =========================================================================
6.5. SURFACE ANALYSIS (MARCHING-SQUARES CONTOUR LINES & CRITICAL POINTS/LINES)
========================================================================= */
export class SurfaceAnalysis {
  /**
   * Generates 3D contour line segments (level curves z = c) on the surface
   * plus optional subtle projected level curves on the z = 0 base plane.
   */
  static buildContours(surface, options = {}) {
    const empty = {
      positions: new Float32Array(0),
      colors: new Float32Array(0),
      vertCount: 0,
      levels: [],
    };
    if (!surface || !surface.positions || !surface.normals || !surface.validMask || surface.res < 2) {
      return empty;
    }

    const N = surface.res;
    const cols = N + 1;
    const pos = surface.positions;
    const norm = surface.normals;
    const valid = surface.validMask;

    const levelCount = Math.max(3, Math.min(30, Math.round(options.levelCount ?? 12)));
    const isLight = Boolean(options.isLight);
    const projectToBase = options.projectToBase !== false;

    let wzMin = Infinity;
    let wzMax = -Infinity;
    for (let idx = 0; idx < valid.length; idx++) {
      if (!valid[idx]) continue;
      const wz = pos[idx * 3 + 2];
      if (wz < wzMin) wzMin = wz;
      if (wz > wzMax) wzMax = wz;
    }

    if (!Number.isFinite(wzMin) || !Number.isFinite(wzMax) || wzMax - wzMin < 1e-5) {
      return empty;
    }

    const levels = [];
    for (let k = 1; k <= levelCount; k++) {
      const frac = k / (levelCount + 1);
      levels.push({
        wz: wzMin + frac * (wzMax - wzMin),
        frac,
      });
    }

    const segPos = [];
    const segCol = [];
    const surfLift = 0.012;

    // Marching-squares edge table: 4 quad corners (00, 10, 11, 01)
    const cornerIdx = [0, 0, 0, 0];
    const cornerZ = [0, 0, 0, 0];
    const edgeA = [0, 1, 2, 3];
    const edgeB = [1, 2, 3, 0];
    const pts = [
      [0, 0, 0],
      [0, 0, 0],
      [0, 0, 0],
      [0, 0, 0],
    ];

    for (let j = 0; j < N; j++) {
      const row0 = j * cols;
      const row1 = row0 + cols;
      for (let i = 0; i < N; i++) {
        const i00 = row0 + i;
        const i10 = i00 + 1;
        const i11 = row1 + i + 1;
        const i01 = row1 + i;
        if (!valid[i00] || !valid[i10] || !valid[i11] || !valid[i01]) continue;

        cornerIdx[0] = i00;
        cornerIdx[1] = i10;
        cornerIdx[2] = i11;
        cornerIdx[3] = i01;

        const z0 = pos[i00 * 3 + 2];
        const z1 = pos[i10 * 3 + 2];
        const z2 = pos[i11 * 3 + 2];
        const z3 = pos[i01 * 3 + 2];
        cornerZ[0] = z0;
        cornerZ[1] = z1;
        cornerZ[2] = z2;
        cornerZ[3] = z3;

        const cellMin = Math.min(z0, z1, z2, z3);
        const cellMax = Math.max(z0, z1, z2, z3);

        for (let li = 0; li < levels.length; li++) {
          const lvl = levels[li];
          const c = lvl.wz;
          if (c < cellMin || c > cellMax) continue;

          let hitCount = 0;
          for (let e = 0; e < 4; e++) {
            const a = edgeA[e];
            const b = edgeB[e];
            const za = cornerZ[a] - c;
            const zb = cornerZ[b] - c;
            if ((za <= 0 && zb > 0) || (zb <= 0 && za > 0)) {
              const t = za / (za - zb);
              const ia = cornerIdx[a] * 3;
              const ib = cornerIdx[b] * 3;
              const wx = pos[ia] + (pos[ib] - pos[ia]) * t;
              const wy = pos[ia + 1] + (pos[ib + 1] - pos[ia + 1]) * t;
              const nx = norm[ia] + (norm[ib] - norm[ia]) * t;
              const ny = norm[ia + 1] + (norm[ib + 1] - norm[ia + 1]) * t;
              const nz = norm[ia + 2] + (norm[ib + 2] - norm[ia + 2]) * t;
              const nLen = Math.hypot(nx, ny, nz) || 1;
              pts[hitCount][0] = wx + (nx / nLen) * surfLift;
              pts[hitCount][1] = wy + (ny / nLen) * surfLift;
              pts[hitCount][2] = c + (nz / nLen) * surfLift;
              hitCount++;
            }
          }

          if (hitCount >= 2) {
            const pairCount = hitCount === 4 ? 2 : 1;
            const sr = isLight ? 0.08 : 0.96;
            const sg = isLight ? 0.12 : 0.98;
            const sb = isLight ? 0.22 : 1.00;
            // Subtle height-tinted base contour color (cool blue -> cyan -> warm amber)
            const f = lvl.frac;
            const br = isLight ? 0.20 + 0.55 * f : 0.18 + 0.52 * f;
            const bg = isLight ? 0.36 + 0.20 * (1 - Math.abs(2 * f - 1)) : 0.42 + 0.32 * (1 - Math.abs(2 * f - 1));
            const bb = isLight ? 0.72 - 0.45 * f : 0.78 - 0.48 * f;

            for (let p = 0; p < pairCount; p++) {
              const p0 = pts[p * 2];
              const p1 = pts[p * 2 + 1];
              // On-surface level curve
              segPos.push(p0[0], p0[1], p0[2], p1[0], p1[1], p1[2]);
              segCol.push(sr, sg, sb, sr, sg, sb);

              // Base-plane projected level curve (z = 0.002)
              if (projectToBase) {
                segPos.push(p0[0], p0[1], 0.002, p1[0], p1[1], 0.002);
                segCol.push(br, bg, bb, br, bg, bb);
              }
            }
          }
        }
      }
    }

    return {
      positions: new Float32Array(segPos),
      colors: new Float32Array(segCol),
      vertCount: segPos.length / 3,
      levels: levels.map((l) => l.wz),
    };
  }

  /**
   * Detects isolated critical points (local maxima, local minima, saddle points)
   * AND 3D critical lines/curves (ridges/troughs where ∇f ≈ 0) plus vertical drop-lines.
   */
  static analyzeCriticalFeatures(surface, options = {}) {
    const empty = {
      points: [],
      linePositions: new Float32Array(0),
      lineColors: new Float32Array(0),
      lineVertCount: 0,
    };
    if (!surface || !surface.positions || !surface.validMask || surface.res < 4) {
      return empty;
    }

    const N = surface.res;
    const cols = N + 1;
    const pos = surface.positions;
    const norm = surface.normals;
    const valid = surface.validMask;
    const maxPoints = options.maxPoints ?? 24;

    const { xMin, xMax, yMin, yMax, zScale = 1 } = surface.bounds;
    const spanX = xMax - xMin;
    const spanY = yMax - yMin;
    const dx = (spanX / N) * surface.worldScale;
    const dy = (spanY / N) * surface.worldScale;
    const inv2dx = 1 / Math.max(1e-6, 2 * dx);
    const inv2dy = 1 / Math.max(1e-6, 2 * dy);
    const invDx2 = 1 / Math.max(1e-6, dx * dx);
    const invDy2 = 1 / Math.max(1e-6, dy * dy);
    const inv4dxdy = 1 / Math.max(1e-6, 4 * dx * dy);
    const invZWorld = 1 / Math.max(1e-6, surface.worldScale * zScale);

    // Precompute gradient magnitude and Hessian terms at interior vertices
    const vertCount = cols * cols;
    const gradMag = new Float32Array(vertCount);
    const fxxArr = new Float32Array(vertCount);
    const fyyArr = new Float32Array(vertCount);
    const detArr = new Float32Array(vertCount);
    const interiorValid = new Uint8Array(vertCount);

    let maxGrad = 0;
    let zRange = 0;
    {
      let zLo = Infinity;
      let zHi = -Infinity;
      for (let k = 0; k < vertCount; k++) {
        if (!valid[k]) continue;
        const z = pos[k * 3 + 2];
        if (z < zLo) zLo = z;
        if (z > zHi) zHi = z;
      }
      zRange = Number.isFinite(zHi - zLo) ? zHi - zLo : 0;
    }
    if (zRange < 1e-4) {
      // Completely flat plane: no distinct critical points/lines
      return empty;
    }

    for (let j = 1; j < N; j++) {
      const row = j * cols;
      for (let i = 1; i < N; i++) {
        const idx = row + i;
        if (
          !valid[idx] ||
          !valid[idx - 1] || !valid[idx + 1] ||
          !valid[idx - cols] || !valid[idx + cols] ||
          !valid[idx - cols - 1] || !valid[idx - cols + 1] ||
          !valid[idx + cols - 1] || !valid[idx + cols + 1]
        ) {
          continue;
        }
        const zc = pos[idx * 3 + 2];
        const zl = pos[(idx - 1) * 3 + 2];
        const zr = pos[(idx + 1) * 3 + 2];
        const zd = pos[(idx - cols) * 3 + 2];
        const zu = pos[(idx + cols) * 3 + 2];
        const zdl = pos[(idx - cols - 1) * 3 + 2];
        const zdr = pos[(idx - cols + 1) * 3 + 2];
        const zul = pos[(idx + cols - 1) * 3 + 2];
        const zur = pos[(idx + cols + 1) * 3 + 2];

        const fx = (zr - zl) * inv2dx;
        const fy = (zu - zd) * inv2dy;
        const g = Math.hypot(fx, fy);
        const fxx = (zr - 2 * zc + zl) * invDx2;
        const fyy = (zu - 2 * zc + zd) * invDy2;
        const fxy = (zur - zul - zdr + zdl) * inv4dxdy;

        interiorValid[idx] = 1;
        gradMag[idx] = g;
        fxxArr[idx] = fxx;
        fyyArr[idx] = fyy;
        detArr[idx] = fxx * fyy - fxy * fxy;
        if (g > maxGrad) maxGrad = g;
      }
    }

    if (maxGrad < 1e-5) return empty;

    const gradThresh = maxGrad * 0.085;
    const curvEps = (zRange / Math.max(1e-4, spanX * surface.worldScale)) * 0.04;
    const candidates = [];

    for (let j = 2; j < N - 1; j++) {
      const row = j * cols;
      for (let i = 2; i < N - 1; i++) {
        const idx = row + i;
        if (!interiorValid[idx]) continue;

        const zc = pos[idx * 3 + 2];
        let isMax = true;
        let isMin = true;
        let isGradMin = true;
        const gc = gradMag[idx];

        for (let dj = -1; dj <= 1; dj++) {
          for (let di = -1; di <= 1; di++) {
            if (di === 0 && dj === 0) continue;
            const nIdx = idx + dj * cols + di;
            const zn = pos[nIdx * 3 + 2];
            if (zn >= zc - 1e-7) isMax = false;
            if (zn <= zc + 1e-7) isMin = false;
            if (interiorValid[nIdx] && gradMag[nIdx] < gc) isGradMin = false;
          }
        }

        let type = null;
        let score = 0;
        const det = detArr[idx];
        const tr = fxxArr[idx] + fyyArr[idx];

        if (isMax && tr < -curvEps) {
          type = 'max';
          score = Math.abs(tr);
        } else if (isMin && tr > curvEps) {
          type = 'min';
          score = Math.abs(tr);
        } else if (isGradMin && gc < gradThresh && det < -curvEps * curvEps) {
          type = 'saddle';
          score = Math.sqrt(Math.abs(det));
        }

        if (type) {
          const wx = pos[idx * 3 + 0];
          const wy = pos[idx * 3 + 1];
          const wz = zc;
          candidates.push({
            type,
            score,
            world: [wx, wy, wz],
            math: {
              x: xMin + (i / N) * spanX,
              y: yMin + (j / N) * spanY,
              z: wz * invZWorld,
            },
          });
        }
      }
    }

    // Non-maximum suppression: merge nearby candidates of the same type
    candidates.sort((a, b) => b.score - a.score);
    const minSep = 0.55;
    const minSep2 = minSep * minSep;
    const points = [];
    for (let c = 0; c < candidates.length && points.length < maxPoints; c++) {
      const cand = candidates[c];
      let tooClose = false;
      for (let p = 0; p < points.length; p++) {
        const ex = points[p];
        if (ex.type !== cand.type) continue;
        const ddx = ex.world[0] - cand.world[0];
        const ddy = ex.world[1] - cand.world[1];
        if (ddx * ddx + ddy * ddy < minSep2) {
          tooClose = true;
          break;
        }
      }
      if (!tooClose) points.push(cand);
    }

    // Build 3D critical curves (ridges/troughs where ∇f ≈ 0 along continuous lines)
    // plus vertical drop-lines from isolated critical points to the base plane z = 0
    const linePos = [];
    const lineCol = [];
    const colorOf = {
      max: [0.98, 0.44, 0.52],    // coral red
      min: [0.20, 0.83, 0.60],    // emerald green
      saddle: [0.98, 0.75, 0.14], // amber gold
    };

    const ridgeThresh = maxGrad * 0.055;
    const lift = 0.02;
    for (let j = 1; j < N - 1; j++) {
      const row = j * cols;
      for (let i = 1; i < N - 1; i++) {
        const idx = row + i;
        if (!interiorValid[idx] || gradMag[idx] > ridgeThresh) continue;

        const tr = fxxArr[idx] + fyyArr[idx];
        const det = detArr[idx];
        const type = det < -curvEps * curvEps ? 'saddle' : tr < 0 ? 'max' : 'min';
        const col = colorOf[type];

        // Connect adjacent near-zero-gradient vertices (right, up, diagonal) to form crisp critical curves
        const neighbors = [idx + 1, idx + cols];
        for (let k = 0; k < neighbors.length; k++) {
          const nIdx = neighbors[k];
          if (!interiorValid[nIdx] || gradMag[nIdx] > ridgeThresh) continue;
          const pA = idx * 3;
          const pB = nIdx * 3;
          const ax = pos[pA] + (norm ? norm[pA] * lift : 0);
          const ay = pos[pA + 1] + (norm ? norm[pA + 1] * lift : 0);
          const az = pos[pA + 2] + (norm ? norm[pA + 2] * lift : lift);
          const bx = pos[pB] + (norm ? norm[pB] * lift : 0);
          const by = pos[pB + 1] + (norm ? norm[pB + 1] * lift : 0);
          const bz = pos[pB + 2] + (norm ? norm[pB + 2] * lift : lift);
          linePos.push(ax, ay, az, bx, by, bz);
          lineCol.push(col[0], col[1], col[2], col[0], col[1], col[2]);
        }
      }
    }

    // Add vertical 3D drop-lines from each isolated critical point to z = 0
    for (let p = 0; p < points.length; p++) {
      const pt = points[p];
      const col = colorOf[pt.type];
      const [wx, wy, wz] = pt.world;
      linePos.push(wx, wy, wz, wx, wy, 0);
      lineCol.push(col[0], col[1], col[2], col[0] * 0.45, col[1] * 0.45, col[2] * 0.45);
    }

    return {
      points,
      linePositions: new Float32Array(linePos),
      lineColors: new Float32Array(lineCol),
      lineVertCount: linePos.length / 3,
    };
  }
}
