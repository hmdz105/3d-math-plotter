/* =========================================================================
7.5. 3D VECTOR ENGINE (DISCRETE VECTORS + 3D VECTOR FIELDS)
========================================================================= */
export class VectorEngine {
constructor(mathEngine, surfaceEngine) {
this.math = mathEngine;
this.surface = surfaceEngine;
this.nextId = 1;
this.discreteVectors = [];
this.fieldExprs = { fx: '-y', fy: 'x', fz: '0.4*sin(t)' };
this.fieldFns = {
fx: this.math.compile3D(this.fieldExprs.fx),
fy: this.math.compile3D(this.fieldExprs.fy),
fz: this.math.compile3D(this.fieldExprs.fz)
};

this.linePos = new Float32Array(0);
this.lineCol = new Float32Array(0);
this.triPos = new Float32Array(0);
this.triCol = new Float32Array(0);
this.lineVertCount = 0;
this.triVertCount = 0;
this.labels = [];
this.probeVectors = [];

// Seed with 3 classic demo vectors
this.addVector('u', '2', '0', '1', '0', '0', '0', '#fb7185');
this.addVector('v', '0', '2', '1', '0', '0', '0', '#34d399');
this.addVector('w', '-1.5', '1.5', '2', '0', '0', '0', '#38bdf8');
}

static hexToRgba(hex, alpha = 1.0) {
const h = (hex || '#38bdf8').replace('#', '');
const num = parseInt(h.length === 3 ? h.split('').map(c => c + c).join('') : h, 16);
if (!Number.isFinite(num)) return [0.22, 0.74, 0.97, alpha];
return [((num >> 16) & 255) / 255, ((num >> 8) & 255) / 255, (num & 255) / 255, alpha];
}

static magToRgba(u) {
const t = Math.max(0, Math.min(1, u));
// Smooth cyan -> lime -> amber -> coral magnitude gradient
if (t < 0.33) {
const k = t / 0.33;
return [0.22 + 0.04 * k, 0.55 + 0.35 * k, 0.96 - 0.16 * k, 0.95];
} else if (t < 0.66) {
const k = (t - 0.33) / 0.33;
return [0.26 + 0.72 * k, 0.90 - 0.12 * k, 0.80 - 0.65 * k, 0.95];
} else {
const k = (t - 0.66) / 0.34;
return [0.98, 0.78 - 0.45 * k, 0.15 + 0.25 * k, 0.95];
}
}

addVector(label, vxExpr, vyExpr, vzExpr, oxExpr = '0', oyExpr = '0', ozExpr = '0', color = '#38bdf8') {
const vxFn = this.math.compile3D(String(vxExpr));
const vyFn = this.math.compile3D(String(vyExpr));
const vzFn = this.math.compile3D(String(vzExpr));
const oxFn = this.math.compile3D(String(oxExpr || '0'));
const oyFn = this.math.compile3D(String(oyExpr || '0'));
const ozFn = this.math.compile3D(String(ozExpr || '0'));

const item = {
id: this.nextId++,
label: (label || 'v').trim() || 'v',
vxExpr: String(vxExpr),
vyExpr: String(vyExpr),
vzExpr: String(vzExpr),
oxExpr: String(oxExpr || '0'),
oyExpr: String(oyExpr || '0'),
ozExpr: String(ozExpr || '0'),
color,
visible: true,
vxFn, vyFn, vzFn, oxFn, oyFn, ozFn
};
this.discreteVectors.push(item);
return item;
}

removeVector(id) {
this.discreteVectors = this.discreteVectors.filter(v => v.id !== id);
}

resetToDefaults() {
this.nextId = 1;
this.discreteVectors = [];
this.setFieldExprs('-y', 'x', '0.4*sin(t)');
this.addVector('u', '2', '0', '1', '0', '0', '0', '#fb7185');
this.addVector('v', '0', '2', '1', '0', '0', '0', '#34d399');
this.addVector('w', '-1.5', '1.5', '2', '0', '0', '0', '#38bdf8');
}

loadSessionData(vectorsData) {
if (!vectorsData || typeof vectorsData !== 'object') return;
if (vectorsData.fieldExprs) {
const { fx, fy, fz } = vectorsData.fieldExprs;
this.setFieldExprs(fx, fy, fz);
}
if (Array.isArray(vectorsData.discreteVectors)) {
this.nextId = 1;
this.discreteVectors = [];
for (const v of vectorsData.discreteVectors) {
if (!v || typeof v !== 'object') continue;
const item = this.addVector(
v.label ?? 'v',
v.vxExpr ?? '0',
v.vyExpr ?? '0',
v.vzExpr ?? '0',
v.oxExpr ?? '0',
v.oyExpr ?? '0',
v.ozExpr ?? '0',
v.color ?? '#38bdf8'
);
item.visible = v.visible !== false;
}
}
}

toggleVector(id) {
const v = this.discreteVectors.find(item => item.id === id);
if (v) v.visible = !v.visible;
}

clearVectors() {
this.discreteVectors = [];
}

applyDiscretePreset(id) {
this.discreteVectors = [];
if (id === 'basis') {
this.addVector('i', '2', '0', '0', '0', '0', '0', '#fb7185');
this.addVector('j', '0', '2', '0', '0', '0', '0', '#34d399');
this.addVector('k', '0', '0', '2', '0', '0', '0', '#38bdf8');
} else if (id === 'rotating') {
this.addVector('r(t)', '2.5*cos(t)', '2.5*sin(t)', '1.5', '0', '0', '0', '#38bdf8');
this.addVector('v(t)', '-1.8*sin(t)', '1.8*cos(t)', '0', '2.5*cos(t)', '2.5*sin(t)', '1.5', '#fbbf24');
} else if (id === 'cross') {
this.addVector('a', '2.2', '0.5', '0', '0', '0', '0', '#fb7185');
this.addVector('b', '0.5', '2.2', '0', '0', '0', '0', '#34d399');
this.addVector('a x b', '0', '0', '3.0', '0', '0', '0', '#a78bfa');
} else if (id === 'helix') {
this.addVector('p(t)', '2*cos(t)', '2*sin(t)', '0.4*t - 1.2', '0', '0', '0', '#38bdf8');
this.addVector('T(t)', '-1.4*sin(t)', '1.4*cos(t)', '0.6', '2*cos(t)', '2*sin(t)', '0.4*t - 1.2', '#f472b6');
}
}

setFieldExprs(fx, fy, fz) {
const fxFn = this.math.compile3D(fx);
const fyFn = this.math.compile3D(fy);
const fzFn = this.math.compile3D(fz);
this.fieldExprs = { fx, fy, fz };
this.fieldFns = { fx: fxFn, fy: fyFn, fz: fzFn };
}

applyFieldPreset(id) {
const presets = {
swirl: { fx: '-y', fy: 'x', fz: '0.4*sin(t)' },
radial: { fx: 'x*cos(t)', fy: 'y*cos(t)', fz: 'z*cos(t)' },
saddle: { fx: 'x', fy: '-y', fz: '0.5*z' },
wave: { fx: 'sin(y - t)', fy: 'cos(x)', fz: '0.5*sin(r - t)' }
};
const p = presets[id] || presets.swirl;
this.setFieldExprs(p.fx, p.fy, p.fz);
return p;
}

evaluateDiscrete(v, t) {
const vx = v.vxFn(0, 0, 0, t);
const vy = v.vyFn(0, 0, 0, t);
const vz = v.vzFn(0, 0, 0, t);
const ox = v.oxFn(0, 0, 0, t);
const oy = v.oyFn(0, 0, 0, t);
const oz = v.ozFn(0, 0, 0, t);
return { vx, vy, vz, ox, oy, oz, mag: Math.hypot(vx, vy, vz) };
}

_pushArrow(linePos, lineCol, triPos, triCol, p0, p1, rgba, headScale = 1.0) {
const dx = p1[0] - p0[0];
const dy = p1[1] - p0[1];
const dz = p1[2] - p0[2];
const len = Math.hypot(dx, dy, dz);
if (len < 1e-4) return;

const ux = dx / len, uy = dy / len, uz = dz / len;
const headLen = Math.min(len * 0.32, 0.28 * headScale);
const headRad = headLen * 0.38;

const bx = p1[0] - ux * headLen;
const by = p1[1] - uy * headLen;
const bz = p1[2] - uz * headLen;

// Shaft line
linePos.push(p0[0], p0[1], p0[2], bx, by, bz);
lineCol.push(...rgba, ...rgba);

// Build orthonormal basis around (ux, uy, uz)
let ax = 0, ay = 0, az = 1;
if (Math.abs(uz) > 0.9) { ax = 1; ay = 0; az = 0; }
let t1x = ay * uz - az * uy;
let t1y = az * ux - ax * uz;
let t1z = ax * uy - ay * ux;
const t1Len = Math.hypot(t1x, t1y, t1z) || 1;
t1x /= t1Len; t1y /= t1Len; t1z /= t1Len;

const t2x = uy * t1z - uz * t1y;
const t2y = uz * t1x - ux * t1z;
const t2z = ux * t1y - uy * t1x;

// 6-sided shaded conical arrowhead
const segs = 6;
for (let k = 0; k < segs; k++) {
const a0 = (k / segs) * Math.PI * 2;
const a1 = ((k + 1) / segs) * Math.PI * 2;
const c0 = Math.cos(a0) * headRad, s0 = Math.sin(a0) * headRad;
const c1 = Math.cos(a1) * headRad, s1 = Math.sin(a1) * headRad;

const r0x = bx + t1x * c0 + t2x * s0;
const r0y = by + t1y * c0 + t2y * s0;
const r0z = bz + t1z * c0 + t2z * s0;

const r1x = bx + t1x * c1 + t2x * s1;
const r1y = by + t1y * c1 + t2y * s1;
const r1z = bz + t1z * c1 + t2z * s1;

const shade = 0.72 + 0.28 * (0.5 + 0.5 * Math.cos(a0 - 0.8));
const faceCol = [rgba[0] * shade, rgba[1] * shade, rgba[2] * shade, rgba[3]];

triPos.push(p1[0], p1[1], p1[2], r0x, r0y, r0z, r1x, r1y, r1z);
triCol.push(...faceCol, ...faceCol, ...faceCol);
}
}

build(state) {
const linePos = [];
const lineCol = [];
const triPos = [];
const triCol = [];
const labels = [];
const probeVectors = [];
const t = state.t;

if (state.vectorMode === 'discrete') {
for (const v of this.discreteVectors) {
if (!v.visible) continue;
const ev = this.evaluateDiscrete(v, t);
const p0 = this.surface.mathToWorld(ev.ox, ev.oy, ev.oz);
const p1 = this.surface.mathToWorld(ev.ox + ev.vx, ev.oy + ev.vy, ev.oz + ev.vz);
const rgba = VectorEngine.hexToRgba(v.color, 0.98);
this._pushArrow(linePos, lineCol, triPos, triCol, p0, p1, rgba, 1.15);

if (state.vectorShowProj) {
const projCol = [rgba[0], rgba[1], rgba[2], 0.35];
const pXY = this.surface.mathToWorld(ev.ox + ev.vx, ev.oy + ev.vy, 0);
const p0XY = this.surface.mathToWorld(ev.ox, ev.oy, 0);
linePos.push(p1[0], p1[1], p1[2], pXY[0], pXY[1], pXY[2]);
lineCol.push(...projCol, ...projCol);
linePos.push(p0XY[0], p0XY[1], p0XY[2], pXY[0], pXY[1], pXY[2]);
lineCol.push(...projCol, ...projCol);
}

labels.push({ world: p1, text: v.label, color: v.color });
probeVectors.push({
p0, p1,
ox: ev.ox, oy: ev.oy, oz: ev.oz,
vx: ev.vx, vy: ev.vy, vz: ev.vz,
mag: ev.mag,
label: v.label,
color: v.color
});
}
} else if (state.vectorMode === 'field') {
// 3D Vector Field Mode
const dens = Math.max(2, Math.min(14, Math.round(state.vfDensity || 8)));
const xMin = state.xMin, xMax = state.xMax > xMin ? state.xMax : xMin + 1;
const yMin = state.yMin, yMax = state.yMax > yMin ? state.yMax : yMin + 1;
const zHalf = Math.max(1.5, Math.min(4.0, (xMax - xMin) * 0.35));
const samples = [];
let maxMag = 1e-4;

for (let kz = 0; kz < dens; kz++) {
const mz = -zHalf + (dens > 1 ? (kz / (dens - 1)) * (2 * zHalf) : 0);
for (let jy = 0; jy < dens; jy++) {
const my = yMin + (dens > 1 ? (jy / (dens - 1)) * (yMax - yMin) : 0);
for (let ix = 0; ix < dens; ix++) {
const mx = xMin + (dens > 1 ? (ix / (dens - 1)) * (xMax - xMin) : 0);
const fx = this.fieldFns.fx(mx, my, mz, t);
const fy = this.fieldFns.fy(mx, my, mz, t);
const fz = this.fieldFns.fz(mx, my, mz, t);
const mag = Math.hypot(fx, fy, fz);
if (mag > maxMag) maxMag = mag;
samples.push({ mx, my, mz, fx, fy, fz, mag });
}
}
}

const cellSpacing = (xMax - xMin) / Math.max(1, dens - 1);
const baseLen = cellSpacing * 0.55 * (state.vfScale || 0.8);
const headScale = Math.min(0.75, Math.max(0.22, (4.0 / dens) * 0.72));

for (const s of samples) {
if (s.mag < 1e-5) continue;
const scale = state.vfNormalize
? (baseLen / s.mag)
: (baseLen * (s.mag / maxMag) / s.mag);
const p0 = this.surface.mathToWorld(s.mx, s.my, s.mz);
const p1 = this.surface.mathToWorld(s.mx + s.fx * scale, s.my + s.fy * scale, s.mz + s.fz * scale);
const rgba = VectorEngine.magToRgba(s.mag / maxMag);
this._pushArrow(linePos, lineCol, triPos, triCol, p0, p1, rgba, headScale);
probeVectors.push({
p0, p1,
ox: s.mx, oy: s.my, oz: s.mz,
vx: s.fx, vy: s.fy, vz: s.fz,
mag: s.mag,
label: 'F',
color: '#38bdf8'
});
}
} else if (state.vectorMode === 'gradient') {
// Surface Scalar Field Gradient Mode: grad f(x, y, t) = (df/dx, df/dy)
const dens = Math.max(4, Math.min(24, Math.round(state.gradDensity || 14)));
const xMin = state.xMin, xMax = state.xMax > xMin ? state.xMax : xMin + 1;
const yMin = state.yMin, yMax = state.yMax > yMin ? state.yMax : yMin + 1;
const h = Math.max(1e-4, Math.min(xMax - xMin, yMax - yMin) * 1e-4);
const samples = [];
let maxMag = 1e-4;

for (let jy = 0; jy < dens; jy++) {
const my = yMin + (dens > 1 ? (jy / (dens - 1)) * (yMax - yMin) : 0);
for (let ix = 0; ix < dens; ix++) {
const mx = xMin + (dens > 1 ? (ix / (dens - 1)) * (xMax - xMin) : 0);
const z0 = this.math.evaluate(mx, my, t);
if (!Number.isFinite(z0)) continue;
const zx1 = this.math.evaluate(mx + h, my, t);
const zx0 = this.math.evaluate(mx - h, my, t);
const zy1 = this.math.evaluate(mx, my + h, t);
const zy0 = this.math.evaluate(mx, my - h, t);
if (!Number.isFinite(zx1) || !Number.isFinite(zx0) || !Number.isFinite(zy1) || !Number.isFinite(zy0)) continue;
const gx = (zx1 - zx0) / (2 * h);
const gy = (zy1 - zy0) / (2 * h);
const mag = Math.hypot(gx, gy);
if (mag > maxMag) maxMag = mag;
samples.push({ mx, my, z0, gx, gy, mag });
}
}

const cellSpacing = Math.max(xMax - xMin, yMax - yMin) / Math.max(1, dens - 1);
const baseLen = cellSpacing * 0.65 * (state.gradScale || 0.85);
const headScale = Math.min(0.85, Math.max(0.28, (6.0 / dens) * 0.85));

for (const s of samples) {
if (s.mag < 1e-5) continue;
const scale = state.gradNormalize
? (baseLen / s.mag)
: (baseLen * (s.mag / maxMag) / s.mag);
const dx = s.gx * scale;
const dy = s.gy * scale;
let p0, p1;
if (state.gradOnSurface) {
p0 = this.surface.mathToWorld(s.mx, s.my, s.z0);
let z1 = this.math.evaluate(s.mx + dx, s.my + dy, t);
if (!Number.isFinite(z1)) z1 = s.z0 + (s.gx * dx + s.gy * dy);
p1 = this.surface.mathToWorld(s.mx + dx, s.my + dy, z1);
p0[2] += 0.05;
p1[2] += 0.05;
} else {
p0 = this.surface.mathToWorld(s.mx, s.my, 0);
p1 = this.surface.mathToWorld(s.mx + dx, s.my + dy, 0);
p0[2] += 0.02;
p1[2] += 0.02;
}
const rgba = VectorEngine.magToRgba(s.mag / maxMag);
this._pushArrow(linePos, lineCol, triPos, triCol, p0, p1, rgba, headScale);
probeVectors.push({
p0, p1,
ox: s.mx, oy: s.my, oz: state.gradOnSurface ? s.z0 : 0,
vx: s.gx, vy: s.gy, vz: 0,
mag: s.mag,
label: '∇f',
color: '#fbbf24'
});
}
}

this.linePos = new Float32Array(linePos);
this.lineCol = new Float32Array(lineCol);
this.triPos = new Float32Array(triPos);
this.triCol = new Float32Array(triCol);
this.lineVertCount = linePos.length / 3;
this.triVertCount = triPos.length / 3;
this.labels = labels;
this.probeVectors = probeVectors;
}
}
