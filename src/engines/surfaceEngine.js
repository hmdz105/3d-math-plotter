/* =========================================================================
6. SURFACE ENGINE (HIGH-RES MESH, CENTRAL-DIFF NORMALS, INDEX BUFFERS)
========================================================================= */
export class SurfaceEngine {
constructor(mathEngine) {
this.math = mathEngine;
this.res = 0;
this.positions = null;
this.normals = null;
this.heights = null;
this.validMask = null;
this.triIndices = null;
this.wireIndices = null;
this.triCount = 0;
this.wireCount = 0;
this.vertCount = 0;
this.zMin = -1;
this.zMax = 1;
this.bounds = { xMin: -5, xMax: 5, yMin: -5, yMax: 5, zScale: 1 };
this.worldScale = 1;
this.useUint32 = true;
}

build(state, useUint32) {
this.useUint32 = useUint32;
const N = Math.max(12, Math.min(useUint32 ? 180 : 120, Math.round(state.resolution)));
const cols = N + 1;
const rows = N + 1;
const vertCount = cols * rows;

if (this.res !== N || !this.positions) {
this.res = N;
this.vertCount = vertCount;
this.positions = new Float32Array(vertCount * 3);
this.normals = new Float32Array(vertCount * 3);
this.heights = new Float32Array(vertCount);
this.validMask = new Uint8Array(vertCount);
const IdxArray = useUint32 ? Uint32Array : Uint16Array;
this.triIndices = new IdxArray(N * N * 6);
this.wireIndices = new IdxArray(N * (N + 1) * 4);
}

const xMin = state.xMin;
const xMax = state.xMax > xMin + 1e-4 ? state.xMax : xMin + 1;
const yMin = state.yMin;
const yMax = state.yMax > yMin + 1e-4 ? state.yMax : yMin + 1;
const zScale = state.zScale;
const t = state.t;

const spanX = xMax - xMin;
const spanY = yMax - yMin;
const maxSpan = Math.max(spanX, spanY, 1e-4);
const worldScale = 8.0 / maxSpan;
this.worldScale = worldScale;
this.bounds = { xMin, xMax, yMin, yMax, zScale, spanX, spanY };

const cx = (xMin + xMax) * 0.5;
const cy = (yMin + yMax) * 0.5;

let zMin = Infinity;
let zMax = -Infinity;

for (let j = 0; j < rows; j++) {
const vy = yMin + (j / N) * spanY;
const wy = (vy - cy) * worldScale;
for (let i = 0; i < cols; i++) {
const vx = xMin + (i / N) * spanX;
const wx = (vx - cx) * worldScale;
const idx = j * cols + i;
let z = this.math.evaluate(vx, vy, t);
if (Number.isFinite(z) && Math.abs(z) < 1e5) {
this.validMask[idx] = 1;
if (z < zMin) zMin = z;
if (z > zMax) zMax = z;
} else {
this.validMask[idx] = 0;
z = 0;
}
const wz = z * worldScale * zScale;
this.positions[idx * 3 + 0] = wx;
this.positions[idx * 3 + 1] = wy;
this.positions[idx * 3 + 2] = wz;
this.heights[idx] = z;
}
}

if (!Number.isFinite(zMin) || !Number.isFinite(zMax)) {
zMin = -1; zMax = 1;
}
const zSpan = Math.max(1e-5, zMax - zMin);
this.zMin = zMin;
this.zMax = zMax;

for (let idx = 0; idx < vertCount; idx++) {
this.heights[idx] = (this.heights[idx] - zMin) / zSpan;
}

const pos = this.positions;
const norm = this.normals;
for (let j = 0; j < rows; j++) {
const jm = Math.max(0, j - 1);
const jp = Math.min(N, j + 1);
for (let i = 0; i < cols; i++) {
const im = Math.max(0, i - 1);
const ip = Math.min(N, i + 1);
const idx = j * cols + i;

const idxL = j * cols + im;
const idxR = j * cols + ip;
const idxD = jm * cols + i;
const idxU = jp * cols + i;

const dxX = pos[idxR * 3 + 0] - pos[idxL * 3 + 0];
const dxY = pos[idxR * 3 + 1] - pos[idxL * 3 + 1];
const dxZ = pos[idxR * 3 + 2] - pos[idxL * 3 + 2];

const dyX = pos[idxU * 3 + 0] - pos[idxD * 3 + 0];
const dyY = pos[idxU * 3 + 1] - pos[idxD * 3 + 1];
const dyZ = pos[idxU * 3 + 2] - pos[idxD * 3 + 2];

let nx = dxY * dyZ - dxZ * dyY;
let ny = dxZ * dyX - dxX * dyZ;
let nz = dxX * dyY - dxY * dyX;
const len = Math.hypot(nx, ny, nz);
if (len > 1e-8) {
nx /= len; ny /= len; nz /= len;
} else {
nx = 0; ny = 0; nz = 1;
}
norm[idx * 3 + 0] = nx;
norm[idx * 3 + 1] = ny;
norm[idx * 3 + 2] = nz;
}
}

let ti = 0;
let wi = 0;
const vm = this.validMask;

for (let j = 0; j < N; j++) {
for (let i = 0; i < N; i++) {
const a = j * cols + i;
const b = a + 1;
const c = a + cols;
const d = c + 1;
if (vm[a] && vm[b] && vm[c] && vm[d]) {
this.triIndices[ti++] = a;
this.triIndices[ti++] = b;
this.triIndices[ti++] = d;
this.triIndices[ti++] = a;
this.triIndices[ti++] = d;
this.triIndices[ti++] = c;
}
}
}

for (let j = 0; j <= N; j++) {
for (let i = 0; i < N; i++) {
const a = j * cols + i;
const b = a + 1;
if (vm[a] && vm[b]) {
this.wireIndices[wi++] = a;
this.wireIndices[wi++] = b;
}
}
}
for (let i = 0; i <= N; i++) {
for (let j = 0; j < N; j++) {
const a = j * cols + i;
const c = a + cols;
if (vm[a] && vm[c]) {
this.wireIndices[wi++] = a;
this.wireIndices[wi++] = c;
}
}
}

this.triCount = ti;
this.wireCount = wi;
}

worldToMath(wx, wy, wz) {
const { xMin, xMax, yMin, yMax, zScale } = this.bounds;
const cx = (xMin + xMax) * 0.5;
const cy = (yMin + yMax) * 0.5;
const inv = 1 / this.worldScale;
return {
x: wx * inv + cx,
y: wy * inv + cy,
z: wz * inv / (zScale || 1)
};
}

mathToWorld(mx, my, mz) {
const { xMin, xMax, yMin, yMax, zScale } = this.bounds;
const cx = (xMin + xMax) * 0.5;
const cy = (yMin + yMax) * 0.5;
return [
(mx - cx) * this.worldScale,
(my - cy) * this.worldScale,
mz * this.worldScale * zScale
];
}
}
