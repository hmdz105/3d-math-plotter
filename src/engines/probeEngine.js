/* =========================================================================
7. PROBE ENGINE (EXACT ANALYTICAL RAYCAST + DYNAMIC-RES CONFORMING CIRCLE)
========================================================================= */
export class ProbeEngine {
constructor(surfaceEngine, camera, vectorEngine = null, stateStore = null) {
this.surface = surfaceEngine;
this.camera = camera;
this.vectors = vectorEngine;
this.store = stateStore;
this.enabled = false;
this.pointerNorm = null;
this.hit = null;
this.vectorHit = null;
this.gridDim = 10;
this.cells = [];
this.meshGeometry = null;
}

rebuildAccel() {
const s = this.surface;
const N = s.res;
const cols = N + 1;
const pos = s.positions;
const vm = s.validMask;
if (!pos || N < 1) { this.cells = []; return; }

const G = this.gridDim;
const cells = [];
for (let cj = 0; cj < G; cj++) {
const j0 = Math.floor((cj * N) / G);
const j1 = Math.floor(((cj + 1) * N) / G);
for (let ci = 0; ci < G; ci++) {
const i0 = Math.floor((ci * N) / G);
const i1 = Math.floor(((ci + 1) * N) / G);

let minX = Infinity, minY = Infinity, minZ = Infinity;
let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
let hasValid = false;

for (let j = j0; j <= j1; j++) {
for (let i = i0; i <= i1; i++) {
const idx = j * cols + i;
if (!vm[idx]) continue;
hasValid = true;
const x = pos[idx * 3 + 0];
const y = pos[idx * 3 + 1];
const z = pos[idx * 3 + 2];
if (x < minX) minX = x;
if (y < minY) minY = y;
if (z < minZ) minZ = z;
if (x > maxX) maxX = x;
if (y > maxY) maxY = y;
if (z > maxZ) maxZ = z;
}
}
if (hasValid) {
cells.push({ i0, i1, j0, j1, minX, minY, minZ, maxX, maxY, maxZ });
}
}
}
this.cells = cells;
}

buildRay(nx, ny, aspect) {
const basis = this.camera.getBasis();
const tanHalfFov = Math.tan(this.camera.fov * 0.5);
const sx = nx * aspect * tanHalfFov;
const sy = ny * tanHalfFov;

let dx = basis.forward[0] + basis.right[0] * sx + basis.up[0] * sy;
let dy = basis.forward[1] + basis.right[1] * sx + basis.up[1] * sy;
let dz = basis.forward[2] + basis.right[2] * sx + basis.up[2] * sy;
const len = Math.hypot(dx, dy, dz) || 1;
return {
origin: basis.eye,
dir: [dx / len, dy / len, dz / len]
};
}

intersectAABB(ray, c) {
const o = ray.origin;
const d = ray.dir;
let tmin = -Infinity;
let tmax = Infinity;

const axes = [
[o[0], d[0], c.minX, c.maxX],
[o[1], d[1], c.minY, c.maxY],
[o[2], d[2], c.minZ, c.maxZ]
];
for (let k = 0; k < 3; k++) {
const [ok, dk, mn, mx] = axes[k];
if (Math.abs(dk) < 1e-10) {
if (ok < mn || ok > mx) return Infinity;
} else {
let t1 = (mn - ok) / dk;
let t2 = (mx - ok) / dk;
if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
if (t1 > tmin) tmin = t1;
if (t2 < tmax) tmax = t2;
if (tmin > tmax) return Infinity;
}
}
return tmax < 0 ? Infinity : Math.max(0, tmin);
}

intersectTriangle(ray, ax, ay, az, bx, by, bz, cx, cy, cz) {
const e1x = bx - ax, e1y = by - ay, e1z = bz - az;
const e2x = cx - ax, e2y = cy - ay, e2z = cz - az;
const d = ray.dir;
const px = d[1] * e2z - d[2] * e2y;
const py = d[2] * e2x - d[0] * e2z;
const pz = d[0] * e2y - d[1] * e2x;

const det = e1x * px + e1y * py + e1z * pz;
if (Math.abs(det) < 1e-9) return -1;
const invDet = 1 / det;

const tx = ray.origin[0] - ax;
const ty = ray.origin[1] - ay;
const tz = ray.origin[2] - az;
const u = (tx * px + ty * py + tz * pz) * invDet;
if (u < -1e-5 || u > 1 + 1e-5) return -1;

const qx = ty * e1z - tz * e1y;
const qy = tz * e1x - tx * e1z;
const qz = tx * e1y - ty * e1x;
const v = (d[0] * qx + d[1] * qy + d[2] * qz) * invDet;
if (v < -1e-5 || u + v > 1 + 1e-5) return -1;

const tHit = (e2x * qx + e2y * qy + e2z * qz) * invDet;
return tHit > 1e-4 ? tHit : -1;
}

raySegmentClosest(ray, p0, p1) {
const o = ray.origin;
const d = ray.dir;
const ex = p1[0] - p0[0], ey = p1[1] - p0[1], ez = p1[2] - p0[2];
const wx = o[0] - p0[0], wy = o[1] - p0[1], wz = o[2] - p0[2];
const b = d[0] * ex + d[1] * ey + d[2] * ez;
const c = ex * ex + ey * ey + ez * ez;
const dd = d[0] * wx + d[1] * wy + d[2] * wz;
const e = ex * wx + ey * wy + ez * wz;
const denom = c - b * b;

let s, u;
if (c < 1e-10 || denom < 1e-8) {
u = 0;
s = Math.max(0, -dd);
} else {
s = (b * e - c * dd) / denom;
u = (e - b * dd) / denom;
if (u < 0) {
u = 0;
s = Math.max(0, -dd);
} else if (u > 1) {
u = 1;
s = Math.max(0, b - dd);
}
if (s < 0) {
s = 0;
u = Math.max(0, Math.min(1, e / c));
}
}

const qx = o[0] + d[0] * s - (p0[0] + ex * u);
const qy = o[1] + d[1] * s - (p0[1] + ey * u);
const qz = o[2] + d[2] * s - (p0[2] + ez * u);
return { dist: Math.hypot(qx, qy, qz), tRay: s };
}

pointSegmentDist(pt, p0, p1) {
const ex = p1[0] - p0[0], ey = p1[1] - p0[1], ez = p1[2] - p0[2];
const c = ex * ex + ey * ey + ez * ez;
if (c < 1e-10) return Math.hypot(pt[0] - p0[0], pt[1] - p0[1], pt[2] - p0[2]);
const u = Math.max(0, Math.min(1, ((pt[0] - p0[0]) * ex + (pt[1] - p0[1]) * ey + (pt[2] - p0[2]) * ez) / c));
return Math.hypot(pt[0] - (p0[0] + ex * u), pt[1] - (p0[1] + ey * u), pt[2] - (p0[2] + ez * u));
}

sampleSurface(wx, wy) {
const s = this.surface;
const N = s.res;
const cols = N + 1;
const pos = s.positions;
const norm = s.normals;
const vm = s.validMask;
if (!pos || N < 1) return null;

const { xMin, xMax, yMin, yMax, spanX, spanY } = s.bounds;
const cx = (xMin + xMax) * 0.5;
const cy = (yMin + yMax) * 0.5;
const mx = wx / s.worldScale + cx;
const my = wy / s.worldScale + cy;

const fx = ((mx - xMin) / spanX) * N;
const fy = ((my - yMin) / spanY) * N;
if (fx < 0 || fx > N || fy < 0 || fy > N) return null;

const i = Math.min(N - 1, Math.floor(fx));
const j = Math.min(N - 1, Math.floor(fy));
const u = fx - i;
const v = fy - j;

const a = j * cols + i;
const b = a + 1;
const c = a + cols;
const d = c + 1;
if (!vm[a] || !vm[b] || !vm[c] || !vm[d]) return null;

let w0, w1, w2, i0, i1, i2;
if (u >= v) {
w0 = 1 - u; w1 = u - v; w2 = v;
i0 = a; i1 = b; i2 = d;
} else {
w0 = 1 - v; w1 = u; w2 = v - u;
i0 = a; i1 = d; i2 = c;
}

const pz = pos[i0 * 3 + 2] * w0 + pos[i1 * 3 + 2] * w1 + pos[i2 * 3 + 2] * w2;
let nx = norm[i0 * 3 + 0] * w0 + norm[i1 * 3 + 0] * w1 + norm[i2 * 3 + 0] * w2;
let ny = norm[i0 * 3 + 1] * w0 + norm[i1 * 3 + 1] * w1 + norm[i2 * 3 + 1] * w2;
let nz = norm[i0 * 3 + 2] * w0 + norm[i1 * 3 + 2] * w1 + norm[i2 * 3 + 2] * w2;
const len = Math.hypot(nx, ny, nz) || 1;
return {
pos: [wx, wy, pz],
normal: [nx / len, ny / len, nz / len]
};
}

buildConformingCircle(center, normal) {
const res = this.surface.res || 96;
const resT = Math.max(0, Math.min(1, (res - 20) / 160));
const R = 0.44 - resT * 0.30;
const lift = 0.014 + (1 - resT) * 0.010;

const outerSegs = Math.round(24 + resT * 72);
const innerSegs = Math.round(16 + resT * 48);
const chordSteps = Math.round(6 + resT * 18);
const crossSteps = Math.round(8 + resT * 24);

let nx = normal[0], ny = normal[1], nz = normal[2];
if (nz < 0) { nx = -nx; ny = -ny; nz = -nz; }

let t1x = 1 - nx * nx, t1y = -nx * ny, t1z = -nx * nz;
let t1Len = Math.hypot(t1x, t1y, t1z);
if (t1Len < 1e-4) { t1x = 0; t1y = 1; t1z = 0; t1Len = 1; }
t1x /= t1Len; t1y /= t1Len; t1z /= t1Len;

let t2x = ny * t1z - nz * t1y;
let t2y = nz * t1x - nx * t1z;
let t2z = nx * t1y - ny * t1x;
const t2Len = Math.hypot(t2x, t2y, t2z) || 1;
t2x /= t2Len; t2y /= t2Len; t2z /= t2Len;

const samplePatch = (u, v) => {
const tx = center[0] + t1x * u + t2x * v;
const ty = center[1] + t1y * u + t2y * v;
const tz = center[2] + t1z * u + t2z * v;
const s = this.sampleSurface(tx, ty);
if (s) {
let snx = s.normal[0], sny = s.normal[1], snz = s.normal[2];
if (snz < 0) { snx = -snx; sny = -sny; snz = -snz; }
return [s.pos[0] + snx * lift, s.pos[1] + sny * lift, s.pos[2] + snz * lift];
}
return [tx + nx * lift, ty + ny * lift, tz + nz * lift];
};

const centerLifted = [center[0] + nx * lift, center[1] + ny * lift, center[2] + nz * lift];

const fillVerts = new Float32Array((outerSegs + 2) * 3);
fillVerts[0] = centerLifted[0];
fillVerts[1] = centerLifted[1];
fillVerts[2] = centerLifted[2];

const outerRingVerts = new Float32Array((outerSegs + 1) * 3);
for (let k = 0; k <= outerSegs; k++) {
const ang = (k / outerSegs) * Math.PI * 2;
const p = samplePatch(Math.cos(ang) * R, Math.sin(ang) * R);
fillVerts[(k + 1) * 3 + 0] = p[0];
fillVerts[(k + 1) * 3 + 1] = p[1];
fillVerts[(k + 1) * 3 + 2] = p[2];
outerRingVerts[k * 3 + 0] = p[0];
outerRingVerts[k * 3 + 1] = p[1];
outerRingVerts[k * 3 + 2] = p[2];
}

const gridLineList = [];
const rInner = R * 0.52;
let prevInner = null;
for (let k = 0; k <= innerSegs; k++) {
const ang = (k / innerSegs) * Math.PI * 2;
const p = samplePatch(Math.cos(ang) * rInner, Math.sin(ang) * rInner);
if (prevInner) gridLineList.push(...prevInner, ...p);
prevInner = p;
}

const chordOffsets = [-0.62, -0.31, 0.31, 0.62];
for (const frac of chordOffsets) {
const off = frac * R;
const halfLen = Math.sqrt(Math.max(0, R * R - off * off));
let prevU = null, prevV = null;
for (let s = 0; s <= chordSteps; s++) {
const d = -halfLen + (s / chordSteps) * 2 * halfLen;
const pu = samplePatch(d, off);
if (prevU) gridLineList.push(...prevU, ...pu);
prevU = pu;

const pv = samplePatch(off, d);
if (prevV) gridLineList.push(...prevV, ...pv);
prevV = pv;
}
}

const buildAxisCross = (isX) => {
const neg = [], pos = [];
let prev = null;
for (let s = 0; s <= crossSteps; s++) {
const frac = -1 + (s / crossSteps) * 2;
const d = frac * R;
const p = isX ? samplePatch(d, 0) : samplePatch(0, d);
if (prev) {
if (frac <= 0) neg.push(...prev, ...p);
else pos.push(...prev, ...p);
}
prev = p;
}
return { neg: new Float32Array(neg), pos: new Float32Array(pos) };
};

const xCross = buildAxisCross(true);
const yCross = buildAxisCross(false);

const needleLen = R * 1.45;
const tip = [
centerLifted[0] + nx * needleLen,
centerLifted[1] + ny * needleLen,
centerLifted[2] + nz * needleLen
];
const barbBack = needleLen * 0.76;
const barbW = R * 0.18;
const b1 = [
centerLifted[0] + nx * barbBack + t1x * barbW,
centerLifted[1] + ny * barbBack + t1y * barbW,
centerLifted[2] + nz * barbBack + t1z * barbW
];
const b2 = [
centerLifted[0] + nx * barbBack - t1x * barbW,
centerLifted[1] + ny * barbBack - t1y * barbW,
centerLifted[2] + nz * barbBack - t1z * barbW
];
const b3 = [
centerLifted[0] + nx * barbBack + t2x * barbW,
centerLifted[1] + ny * barbBack + t2y * barbW,
centerLifted[2] + nz * barbBack + t2z * barbW
];
const b4 = [
centerLifted[0] + nx * barbBack - t2x * barbW,
centerLifted[1] + ny * barbBack - t2y * barbW,
centerLifted[2] + nz * barbBack - t2z * barbW
];
const needleVerts = new Float32Array([
...centerLifted, ...tip,
...tip, ...b1,
...tip, ...b2,
...tip, ...b3,
...tip, ...b4
]);

return {
fillVerts,
outerRingVerts,
gridVerts: new Float32Array(gridLineList),
xNegVerts: xCross.neg,
xPosVerts: xCross.pos,
yNegVerts: yCross.neg,
yPosVerts: yCross.pos,
needleVerts
};
}

update(aspect) {
if (!this.enabled || !this.pointerNorm) {
this.hit = null;
this.meshGeometry = null;
this.vectorHit = null;
return;
}

const ray = this.buildRay(this.pointerNorm.nx, this.pointerNorm.ny, aspect);
const showSurface = !this.store || this.store.get('showSurface') !== false;

if (showSurface && this.cells.length) {
const candidates = [];
for (let i = 0; i < this.cells.length; i++) {
const tBox = this.intersectAABB(ray, this.cells[i]);
if (tBox < Infinity) candidates.push({ cell: this.cells[i], tBox });
}
candidates.sort((a, b) => a.tBox - b.tBox);

const s = this.surface;
const cols = s.res + 1;
const pos = s.positions;
const vm = s.validMask;

let bestT = Infinity;

for (let c = 0; c < candidates.length; c++) {
if (candidates[c].tBox > bestT) break;
const cell = candidates[c].cell;
for (let j = cell.j0; j < cell.j1; j++) {
for (let i = cell.i0; i < cell.i1; i++) {
const a = j * cols + i;
const b = a + 1;
const cc = a + cols;
const d = cc + 1;
if (!vm[a] || !vm[b] || !vm[cc] || !vm[d]) continue;

const ax = pos[a * 3], ay = pos[a * 3 + 1], az = pos[a * 3 + 2];
const bx = pos[b * 3], by = pos[b * 3 + 1], bz = pos[b * 3 + 2];
const cx = pos[cc * 3], cy = pos[cc * 3 + 1], cz = pos[cc * 3 + 2];
const dx = pos[d * 3], dy = pos[d * 3 + 1], dz = pos[d * 3 + 2];

const t1 = this.intersectTriangle(ray, ax, ay, az, bx, by, bz, dx, dy, dz);
if (t1 > 0 && t1 < bestT) bestT = t1;
const t2 = this.intersectTriangle(ray, ax, ay, az, dx, dy, dz, cx, cy, cz);
if (t2 > 0 && t2 < bestT) bestT = t2;
}
}
}

if (bestT < Infinity) {
const wx = ray.origin[0] + ray.dir[0] * bestT;
const wy = ray.origin[1] + ray.dir[1] * bestT;
const wz = ray.origin[2] + ray.dir[2] * bestT;
const sampled = this.sampleSurface(wx, wy);
const center = sampled ? sampled.pos : [wx, wy, wz];
const normal = sampled ? sampled.normal : [0, 0, 1];
const mathPt = s.worldToMath(center[0], center[1], center[2]);
this.hit = { world: center, normal, math: mathPt };
this.meshGeometry = this.buildConformingCircle(center, normal);
} else {
this.hit = null;
this.meshGeometry = null;
}
} else {
this.hit = null;
this.meshGeometry = null;
}

// Snap to nearby 3D vector when vectors are visible
this.vectorHit = null;
if (this.vectors && this.store && this.store.get('showVectors') && this.vectors.probeVectors.length > 0) {
const tanHalfFov = Math.tan(this.camera.fov * 0.5);
const vecs = this.vectors.probeVectors;
let bestVec = null;
let bestScore = Infinity;

for (let i = 0; i < vecs.length; i++) {
const v = vecs[i];
const res = this.raySegmentClosest(ray, v.p0, v.p1);
const normDist = res.dist / (Math.max(0.1, res.tRay) * tanHalfFov);
const surfDist = this.hit ? this.pointSegmentDist(this.hit.world, v.p0, v.p1) : Infinity;

if (normDist < 0.065 || surfDist < 0.42) {
const score = Math.min(normDist, surfDist * 0.14) + res.tRay * 0.0004;
if (score < bestScore) {
bestScore = score;
bestVec = v;
}
}
}
this.vectorHit = bestVec;
}
}
}
