import { LaplacianEngine } from '../math/laplacianEngine.js';

/* =========================================================================
6. SURFACE ENGINE (HIGH-RES MESH, CENTRAL-DIFF NORMALS, INDEX BUFFERS)
========================================================================= */
export class SurfaceEngine {
constructor(mathEngine, laplacianEngine = null) {
this.math = mathEngine;
this.laplacian = laplacianEngine || new LaplacianEngine(mathEngine);
this.res = 0;
this.positions = null;
this.normals = null;
this.heights = null;
this.rawColorValues = null;
this.validMask = null;
this.triIndices = null;
this.wireIndices = null;
this.coarseWireIndices = null;
this.triCount = 0;
this.wireCount = 0;
this.coarseWireCount = 0;
this.vertCount = 0;
this.zMin = -1;
this.zMax = 1;
this.lapMin = -1;
this.lapMax = 1;
this.surfaceMode = 'scalar';
this.bounds = { xMin: -5, xMax: 5, yMin: -5, yMax: 5, zScale: 1 };
this.worldScale = 1;
this.useUint32 = true;
}

build(state, useUint32) {
this.useUint32 = useUint32;
const mode = state.surfaceMode || 'scalar';
const lapSymmetric = state.laplacianSymmetric !== false;
this.surfaceMode = mode;

const thicknessCm = Number.isFinite(state.surfaceThickness) ? Math.max(0, Math.min(10, state.surfaceThickness)) : 0;
const hasSlab = thicknessCm > 1e-4;
const N = Math.max(12, Math.min(useUint32 ? 180 : 120, Math.round(state.resolution)));
const cols = N + 1;
const rows = N + 1;
const baseVertCount = cols * rows;
const totalVerts = hasSlab ? baseVertCount * 2 : baseVertCount;
const maxTriIndices = hasSlab ? (N * N * 12 + N * 24) : (N * N * 6);
const coarseStride = Math.max(1, Math.round(N / 24));

if (this.res !== N || this.hasSlab !== hasSlab || !this.positions) {
this.res = N;
this.hasSlab = hasSlab;
this.baseVertCount = baseVertCount;
this.vertCount = totalVerts;
this.positions = new Float32Array(totalVerts * 3);
this.normals = new Float32Array(totalVerts * 3);
this.heights = new Float32Array(totalVerts);
this.rawColorValues = new Float32Array(baseVertCount);
this.validMask = new Uint8Array(baseVertCount);
const IdxArray = useUint32 ? Uint32Array : Uint16Array;
this.triIndices = new IdxArray(maxTriIndices);
this.wireIndices = new IdxArray(N * (N + 1) * 4);
this.coarseWireIndices = new IdxArray(4 * N * (Math.floor(N / coarseStride) + 3));
}
this.thicknessCm = thicknessCm;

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
let lapMin = Infinity;
let lapMax = -Infinity;

for (let j = 0; j < rows; j++) {
const vy = yMin + (j / N) * spanY;
const wy = (vy - cy) * worldScale;
for (let i = 0; i < cols; i++) {
const vx = xMin + (i / N) * spanX;
const wx = (vx - cx) * worldScale;
const idx = j * cols + i;

let z = 0;
let colorVal = 0;
let isValid = false;

if (mode === 'laplacian-surface') {
const lap = this.laplacian.evaluate(vx, vy, t);
if (Number.isFinite(lap) && Math.abs(lap) < 1e5) {
isValid = true;
z = lap;
colorVal = lap;
if (lap < lapMin) lapMin = lap;
if (lap > lapMax) lapMax = lap;
if (z < zMin) zMin = z;
if (z > zMax) zMax = z;
}
} else if (mode === 'laplacian-color') {
const fVal = this.math.evaluate(vx, vy, t);
const lap = this.laplacian.evaluate(vx, vy, t);
if (Number.isFinite(fVal) && Math.abs(fVal) < 1e5) {
isValid = true;
z = fVal;
if (z < zMin) zMin = z;
if (z > zMax) zMax = z;
if (Number.isFinite(lap) && Math.abs(lap) < 1e5) {
colorVal = lap;
if (lap < lapMin) lapMin = lap;
if (lap > lapMax) lapMax = lap;
}
}
} else {
const fVal = this.math.evaluate(vx, vy, t);
if (Number.isFinite(fVal) && Math.abs(fVal) < 1e5) {
isValid = true;
z = fVal;
colorVal = fVal;
if (z < zMin) zMin = z;
if (z > zMax) zMax = z;
}
}

this.validMask[idx] = isValid ? 1 : 0;
const wz = z * worldScale * zScale;
this.positions[idx * 3 + 0] = wx;
this.positions[idx * 3 + 1] = wy;
this.positions[idx * 3 + 2] = wz;
this.rawColorValues[idx] = colorVal;
}
}

if (!Number.isFinite(zMin) || !Number.isFinite(zMax)) {
zMin = -1; zMax = 1;
}

if (mode === 'laplacian-surface' || mode === 'laplacian-color') {
if (!Number.isFinite(lapMin) || !Number.isFinite(lapMax)) {
lapMin = -1; lapMax = 1;
}
const lapRange = this._getFixedColorRange(state, mode, lapMin, lapMax, lapSymmetric);
this.zMin = zMin;
this.zMax = zMax;
this.lapMin = lapRange.min;
this.lapMax = lapRange.max;
LaplacianEngine.normalizeField(this.rawColorValues, this.heights, lapRange.min, lapRange.max, lapSymmetric);
} else {
const zRange = this._getFixedColorRange(state, mode, zMin, zMax, false);
this.zMin = zRange.min;
this.zMax = zRange.max;
LaplacianEngine.normalizeField(this.rawColorValues, this.heights, zRange.min, zRange.max, false);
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

if (hasSlab) {
const slabWorld = (thicknessCm / 10) * 0.48;
for (let k = 0; k < baseVertCount; k++) {
const bk = baseVertCount + k;
pos[bk * 3 + 0] = pos[k * 3 + 0] - norm[k * 3 + 0] * slabWorld;
pos[bk * 3 + 1] = pos[k * 3 + 1] - norm[k * 3 + 1] * slabWorld;
pos[bk * 3 + 2] = pos[k * 3 + 2] - norm[k * 3 + 2] * slabWorld;
norm[bk * 3 + 0] = -norm[k * 3 + 0];
norm[bk * 3 + 1] = -norm[k * 3 + 1];
norm[bk * 3 + 2] = -norm[k * 3 + 2];
this.heights[bk] = this.heights[k];
}
// Bottom surface (reversed winding)
for (let j = 0; j < N; j++) {
for (let i = 0; i < N; i++) {
const a = j * cols + i;
const b = a + 1;
const c = a + cols;
const d = c + 1;
if (vm[a] && vm[b] && vm[c] && vm[d]) {
const ba = baseVertCount + a;
const bb = baseVertCount + b;
const bc = baseVertCount + c;
const bd = baseVertCount + d;
this.triIndices[ti++] = ba;
this.triIndices[ti++] = bd;
this.triIndices[ti++] = bb;
this.triIndices[ti++] = ba;
this.triIndices[ti++] = bc;
this.triIndices[ti++] = bd;
}
}
}
// Stitch 4 boundary side walls (j=0, j=N, i=0, i=N)
const addWallQuad = (v0, v1) => {
if (!vm[v0] || !vm[v1]) return;
const b0 = baseVertCount + v0;
const b1 = baseVertCount + v1;
this.triIndices[ti++] = v0;
this.triIndices[ti++] = b1;
this.triIndices[ti++] = v1;
this.triIndices[ti++] = v0;
this.triIndices[ti++] = b0;
this.triIndices[ti++] = b1;
};
for (let i = 0; i < N; i++) {
addWallQuad(i, i + 1);
addWallQuad(N * cols + i + 1, N * cols + i);
}
for (let j = 0; j < N; j++) {
addWallQuad((j + 1) * cols, j * cols);
addWallQuad(j * cols + N, (j + 1) * cols + N);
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

let cwi = 0;
const coarseLines = [];
for (let k = 0; k <= N; k += coarseStride) coarseLines.push(k);
if (coarseLines[coarseLines.length - 1] !== N) coarseLines.push(N);

for (let r = 0; r < coarseLines.length; r++) {
const j = coarseLines[r];
for (let i = 0; i < N; i++) {
const a = j * cols + i;
const b = a + 1;
if (vm[a] && vm[b]) {
this.coarseWireIndices[cwi++] = a;
this.coarseWireIndices[cwi++] = b;
}
}
}
for (let c = 0; c < coarseLines.length; c++) {
const i = coarseLines[c];
for (let j = 0; j < N; j++) {
const a = j * cols + i;
const cIdx = a + cols;
if (vm[a] && vm[cIdx]) {
this.coarseWireIndices[cwi++] = a;
this.coarseWireIndices[cwi++] = cIdx;
}
}
}
this.coarseWireCount = cwi;
this._sortedTriCache = null;
}

getSortQuadrant(eyeX, eyeY) {
return (eyeX < 0 ? 1 : 0) | (eyeY < 0 ? 2 : 0);
}

buildSortedTriIndices(eyeX, eyeY) {
const N = this.res;
const cols = N + 1;
const vm = this.validMask;
if (!vm || !this.triIndices || this.triCount === 0) {
return this.triIndices ? this.triIndices.subarray(0, 0) : new Uint16Array(0);
}
const q = this.getSortQuadrant(eyeX, eyeY);
if (q === 0) return this.triIndices.subarray(0, this.triCount);
if (this._sortedTriCache && this._sortedTriCache[q]) {
return this._sortedTriCache[q];
}
if (!this._sortedTriCache) this._sortedTriCache = [null, null, null, null];
const IdxArray = this.triIndices.constructor;
const out = new IdxArray(this.triCount);
const revX = (q & 1) !== 0;
const revY = (q & 2) !== 0;
const jStart = revY ? N - 1 : 0;
const jEnd = revY ? -1 : N;
const jStep = revY ? -1 : 1;
const iStart = revX ? N - 1 : 0;
const iEnd = revX ? -1 : N;
const iStep = revX ? -1 : 1;
let ti = 0;
for (let j = jStart; j !== jEnd; j += jStep) {
for (let i = iStart; i !== iEnd; i += iStep) {
const a = j * cols + i;
const b = a + 1;
const c = a + cols;
const d = c + 1;
if (vm[a] && vm[b] && vm[c] && vm[d]) {
out[ti++] = a;
out[ti++] = b;
out[ti++] = d;
out[ti++] = a;
out[ti++] = d;
out[ti++] = c;
}
}
}
if (this.hasSlab) {
const base = this.baseVertCount || (cols * cols);
for (let j = jStart; j !== jEnd; j += jStep) {
for (let i = iStart; i !== iEnd; i += iStep) {
const a = j * cols + i;
const b = a + 1;
const c = a + cols;
const d = c + 1;
if (vm[a] && vm[b] && vm[c] && vm[d]) {
out[ti++] = base + a;
out[ti++] = base + d;
out[ti++] = base + b;
out[ti++] = base + a;
out[ti++] = base + c;
out[ti++] = base + d;
}
}
}
const addWallQuad = (v0, v1) => {
if (!vm[v0] || !vm[v1]) return;
out[ti++] = v0;
out[ti++] = base + v1;
out[ti++] = v1;
out[ti++] = v0;
out[ti++] = base + v0;
out[ti++] = base + v1;
};
for (let i = 0; i < N; i++) {
addWallQuad(i, i + 1);
addWallQuad(N * cols + i + 1, N * cols + i);
}
for (let j = 0; j < N; j++) {
addWallQuad((j + 1) * cols, j * cols);
addWallQuad(j * cols + N, (j + 1) * cols + N);
}
}
this._sortedTriCache[q] = out;
return out;
}

_getFixedColorRange(state, mode, curMin, curMax, lapSymmetric) {
const { xMin, xMax, yMin, yMax } = state;
const tMin = Number.isFinite(state.tMin) ? state.tMin : null;
const tMax = Number.isFinite(state.tMax) ? state.tMax : null;
const fn = this.math.compiledFn;
const key = `${mode}|${xMin}|${xMax}|${yMin}|${yMax}|${tMin}|${tMax}|${lapSymmetric ? 1 : 0}`;

if (this._colorRangeCache && this._colorRangeCache.fn === fn && this._colorRangeCache.key === key) {
return this._colorRangeCache;
}

let min = curMin;
let max = curMax;

if (tMin !== null && tMax !== null && tMax > tMin) {
const spanX = Math.max(1e-6, xMax - xMin);
const spanY = Math.max(1e-6, yMax - yMin);
const gridSamples = 12;
const timeSamples = 12;
const isLap = mode === 'laplacian-surface' || mode === 'laplacian-color';
for (let ti = 0; ti <= timeSamples; ti++) {
const ts = tMin + (ti / timeSamples) * (tMax - tMin);
for (let j = 0; j <= gridSamples; j++) {
const vy = yMin + (j / gridSamples) * spanY;
for (let i = 0; i <= gridSamples; i++) {
const vx = xMin + (i / gridSamples) * spanX;
const v = isLap ? this.laplacian.evaluate(vx, vy, ts) : this.math.evaluate(vx, vy, ts);
if (Number.isFinite(v) && Math.abs(v) < 1e5) {
if (v < min) min = v;
if (v > max) max = v;
}
}
}
}
}

if (!Number.isFinite(min) || !Number.isFinite(max)) {
min = -1;
max = 1;
}

this._colorRangeCache = { fn, key, min, max };
return this._colorRangeCache;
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
