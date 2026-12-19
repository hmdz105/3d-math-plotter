/* =========================================================================
5. MAT4 & CAMERA3D (SPHERICAL ORBIT + DAMPED MOTION + PAN)
========================================================================= */
export class Mat4 {
static perspective(fovRad, aspect, near, far) {
const f = 1.0 / Math.tan(fovRad * 0.5);
const nf = 1 / (near - far);
const out = new Float32Array(16);
out[0] = f / aspect;
out[5] = f;
out[10] = (far + near) * nf;
out[11] = -1;
out[14] = (2 * far * near) * nf;
return out;
}

static lookAt(eye, target, up) {
let zx = eye[0] - target[0], zy = eye[1] - target[1], zz = eye[2] - target[2];
let zLen = Math.hypot(zx, zy, zz) || 1;
zx /= zLen; zy /= zLen; zz /= zLen;

let xx = up[1] * zz - up[2] * zy;
let xy = up[2] * zx - up[0] * zz;
let xz = up[0] * zy - up[1] * zx;
let xLen = Math.hypot(xx, xy, xz);
if (xLen < 1e-6) {
xx = 1; xy = 0; xz = 0;
} else {
xx /= xLen; xy /= xLen; xz /= xLen;
}

const yx = zy * xz - zz * xy;
const yy = zz * xx - zx * xz;
const yz = zx * xy - zy * xx;

const out = new Float32Array(16);
out[0] = xx; out[1] = yx; out[2] = zx; out[3] = 0;
out[4] = xy; out[5] = yy; out[6] = zy; out[7] = 0;
out[8] = xz; out[9] = yz; out[10] = zz; out[11] = 0;
out[12] = -(xx * eye[0] + xy * eye[1] + xz * eye[2]);
out[13] = -(yx * eye[0] + yy * eye[1] + yz * eye[2]);
out[14] = -(zx * eye[0] + zy * eye[1] + zz * eye[2]);
out[15] = 1;
return out;
}

static multiply(a, b) {
const out = new Float32Array(16);
for (let c = 0; c < 4; c++) {
const b0 = b[c * 4 + 0], b1 = b[c * 4 + 1], b2 = b[c * 4 + 2], b3 = b[c * 4 + 3];
out[c * 4 + 0] = a[0] * b0 + a[4] * b1 + a[8] * b2 + a[12] * b3;
out[c * 4 + 1] = a[1] * b0 + a[5] * b1 + a[9] * b2 + a[13] * b3;
out[c * 4 + 2] = a[2] * b0 + a[6] * b1 + a[10] * b2 + a[14] * b3;
out[c * 4 + 3] = a[3] * b0 + a[7] * b1 + a[11] * b2 + a[15] * b3;
}
return out;
}

static projectPoint(mvp, x, y, z, width, height, view = null, fisheyeFov = 0, aspect = 1) {
if (fisheyeFov > 0 && view) {
const vx = view[0] * x + view[4] * y + view[8] * z + view[12];
const vy = view[1] * x + view[5] * y + view[9] * z + view[13];
const vz = view[2] * x + view[6] * y + view[10] * z + view[14];
const r = Math.hypot(vx, vy, vz);
if (r < 1e-5) return null;
const theta = Math.acos(Math.max(-1, Math.min(1, -vz / r)));
const rho = theta / (0.5 * fisheyeFov);
if (rho > 1.25) return null;
const xyLen = Math.hypot(vx, vy);
const dx = xyLen > 1e-5 ? vx / xyLen : 0;
const dy = xyLen > 1e-5 ? vy / xyLen : 0;
const ndcX = aspect >= 1 ? (dx * rho) / aspect : dx * rho;
const ndcY = aspect >= 1 ? dy * rho : dy * rho * aspect;
const ndcZ = Math.max(0, Math.min(1, (r - 0.03) / (200.0 - 0.03))) * 2 - 1;
return {
x: (ndcX * 0.5 + 0.5) * width,
y: (0.5 - ndcY * 0.5) * height,
ndcZ,
visible: rho <= 1.0
};
}
const cx = mvp[0] * x + mvp[4] * y + mvp[8] * z + mvp[12];
const cy = mvp[1] * x + mvp[5] * y + mvp[9] * z + mvp[13];
const cz = mvp[2] * x + mvp[6] * y + mvp[10] * z + mvp[14];
const cw = mvp[3] * x + mvp[7] * y + mvp[11] * z + mvp[15];
if (cw <= 1e-5) return null;
const ndcX = cx / cw;
const ndcY = cy / cw;
const ndcZ = cz / cw;
return {
x: (ndcX * 0.5 + 0.5) * width,
y: (0.5 - ndcY * 0.5) * height,
ndcZ,
visible: ndcZ >= -1 && ndcZ <= 1
};
}
}

export class Camera3D {
constructor() {
this.fov = (42 * Math.PI) / 180;
this.near = 0.1;
this.far = 200;

this.theta = Math.PI * 0.25;
this.phi = 1.02;
this.radius = 16.5;
this.target = [0, 0, 0];

this.targetTheta = this.theta;
this.targetPhi = this.phi;
this.targetRadius = this.radius;
this.targetLook = [0, 0, 0];

this.povMode = false;
this.povBall = null;
this.povStabilized = true;
this.povEye = [0, 0, 2];
this.povDir = [0.25, 0.25, -0.935];
this.povYawOffset = 0;
this.povPitchOffset = 0;
this.povFov = (68 * Math.PI) / 180;
this.povNear = 0.02;

this.freeMode = false;
this.freeEye = [10, 10, 8];
this.freeYaw = -Math.PI * 0.75;
this.freePitch = -0.5;
this.freeVel = [0, 0, 0];
this.freeFovDeg = 125;
this.freeFov = (125 * Math.PI) / 180;
this.freeNear = 0.03;
}

setFreeFovDeg(deg) {
const d = Math.max(30, Math.min(360, Number(deg) || 125));
this.freeFovDeg = d;
this.freeFov = (d * Math.PI) / 180;
}

enterBallPov(ball) {
if (!ball) return;
this.freeMode = false;
this.povMode = true;
this.povBall = ball;
this.povYawOffset = 0;
this.povPitchOffset = 0;
const r = ball.r || 0.11;
this.povEye = [ball.x, ball.y, ball.z + r * 0.35];
if (this.povStabilized) {
// Steady horizon-locked direction angled slightly downward into the surface
const len = Math.hypot(0.65, 0.65, -0.39);
this.povDir = [0.65 / len, 0.65 / len, -0.39 / len];
} else {
const spd = Math.hypot(ball.vx || 0, ball.vy || 0, ball.vz || 0);
if (spd > 0.25) {
this.povDir = [ball.vx / spd, ball.vy / spd, ball.vz / spd];
} else {
const len = Math.hypot(0.35, 0.35, -0.87);
this.povDir = [0.35 / len, 0.35 / len, -0.87 / len];
}
}
}

setPovStabilized(enabled) {
this.povStabilized = Boolean(enabled);
}

exitBallPov() {
if (!this.povMode) return;
this.povMode = false;
this.povBall = null;
this.povYawOffset = 0;
this.povPitchOffset = 0;
}

enterFreeCam() {
const basis = this.getBasis();
this.povMode = false;
this.povBall = null;
this.freeMode = true;
this.freeEye = [basis.eye[0], basis.eye[1], basis.eye[2]];
this.freeYaw = Math.atan2(basis.forward[1], basis.forward[0]);
this.freePitch = Math.asin(Math.max(-0.98, Math.min(0.98, basis.forward[2])));
this.freeVel = [0, 0, 0];
}

exitFreeCam() {
if (!this.freeMode) return;
this.freeMode = false;
this.freeVel = [0, 0, 0];
}

_getFreeForward() {
const cp = Math.cos(this.freePitch);
return [cp * Math.cos(this.freeYaw), cp * Math.sin(this.freeYaw), Math.sin(this.freePitch)];
}

moveFreeCam(dt, input = {}) {
if (!this.freeMode) return;
const clampedDt = Math.min(dt, 0.05);
const basis = this.getBasis();
const moveFwd = (input.forward ? 1 : 0) - (input.back ? 1 : 0);
const moveRight = (input.right ? 1 : 0) - (input.left ? 1 : 0);
const moveUp = (input.up ? 1 : 0) - (input.down ? 1 : 0);

let ax = basis.forward[0] * moveFwd + basis.right[0] * moveRight;
let ay = basis.forward[1] * moveFwd + basis.right[1] * moveRight;
let az = basis.forward[2] * moveFwd + basis.right[2] * moveRight + moveUp;
const len = Math.hypot(ax, ay, az);
const speed = input.fast ? 11.0 : 5.5;
if (len > 1e-6) {
ax = (ax / len) * speed;
ay = (ay / len) * speed;
az = (az / len) * speed;
} else {
ax = 0; ay = 0; az = 0;
}

const k = 1 - Math.exp(-10 * clampedDt);
this.freeVel[0] += (ax - this.freeVel[0]) * k;
this.freeVel[1] += (ay - this.freeVel[1]) * k;
this.freeVel[2] += (az - this.freeVel[2]) * k;

this.freeEye[0] += this.freeVel[0] * clampedDt;
this.freeEye[1] += this.freeVel[1] * clampedDt;
this.freeEye[2] += this.freeVel[2] * clampedDt;
}

updateBallPov(dt, ball) {
if (!this.povMode || !ball) return;
this.povBall = ball;
const r = ball.r || 0.11;
const tx = ball.x;
const ty = ball.y;
const tz = ball.z + r * 0.35;
// Stabilizer uses heavier damping to eliminate bounce/collision micro-shakes and keeps heading locked in one direction
const posRate = this.povStabilized ? 8.5 : 26;
const posK = 1 - Math.exp(-posRate * Math.min(dt, 0.05));
this.povEye[0] += (tx - this.povEye[0]) * posK;
this.povEye[1] += (ty - this.povEye[1]) * posK;
this.povEye[2] += (tz - this.povEye[2]) * posK;

if (this.povStabilized) return;

const vx = ball.vx || 0;
const vy = ball.vy || 0;
const vz = ball.vz || 0;
const horiz = Math.hypot(vx, vy);
const spd = Math.hypot(vx, vy, vz);
if (spd > 0.18) {
const dz = vz < -1.2 && horiz < 0.8 ? vz : vz * 0.65 - 0.18 * Math.min(1, horiz);
const len = Math.hypot(vx, vy, dz) || 1;
const dx = vx / len;
const dy = vy / len;
const ndz = Math.max(-0.92, Math.min(0.75, dz / len));
const dirK = 1 - Math.exp(-5.5 * Math.min(dt, 0.05));
this.povDir[0] += (dx - this.povDir[0]) * dirK;
this.povDir[1] += (dy - this.povDir[1]) * dirK;
this.povDir[2] += (ndz - this.povDir[2]) * dirK;
const nLen = Math.hypot(this.povDir[0], this.povDir[1], this.povDir[2]) || 1;
this.povDir[0] /= nLen;
this.povDir[1] /= nLen;
this.povDir[2] /= nLen;
}
}

_getPovForward() {
const baseYaw = Math.atan2(this.povDir[1], this.povDir[0]);
const basePitch = Math.asin(Math.max(-0.95, Math.min(0.95, this.povDir[2])));
const yaw = baseYaw + this.povYawOffset;
const pitch = Math.max(-1.35, Math.min(1.35, basePitch + this.povPitchOffset));
const cp = Math.cos(pitch);
return [cp * Math.cos(yaw), cp * Math.sin(yaw), Math.sin(pitch)];
}

setPreset(name) {
this.exitBallPov();
this.exitFreeCam();
if (name === 'iso' || name === 'reset') {
this.targetTheta = Math.PI * 0.25;
this.targetPhi = 1.02;
this.targetRadius = 16.5;
this.targetLook = [0, 0, 0];
} else if (name === 'top') {
this.targetTheta = 0;
this.targetPhi = 0.04;
this.targetRadius = 17.5;
this.targetLook = [0, 0, 0];
} else if (name === 'side') {
this.targetTheta = Math.PI * 0.5;
this.targetPhi = Math.PI * 0.5 - 0.04;
this.targetRadius = 16.5;
this.targetLook = [0, 0, 0];
}
}

orbit(dTheta, dPhi) {
if (this.freeMode) {
this.freeYaw += dTheta;
this.freePitch = Math.max(-1.42, Math.min(1.42, this.freePitch - dPhi));
return;
}
if (this.povMode) {
this.povYawOffset += dTheta;
this.povPitchOffset = Math.max(-1.2, Math.min(1.2, this.povPitchOffset - dPhi));
return;
}
this.targetTheta += dTheta;
this.targetPhi = Math.max(0.03, Math.min(Math.PI - 0.03, this.targetPhi + dPhi));
}

zoom(factor) {
if (this.freeMode) {
const fwd = this._getFreeForward();
const step = (1 - factor) * 6.5;
this.freeEye[0] += fwd[0] * step;
this.freeEye[1] += fwd[1] * step;
this.freeEye[2] += fwd[2] * step;
return;
}
if (this.povMode) return;
this.targetRadius = Math.max(3.5, Math.min(60, this.targetRadius * factor));
}

pan(dx, dy) {
if (this.freeMode) {
const basis = this.getBasis();
const scale = 0.014;
for (let i = 0; i < 3; i++) {
this.freeEye[i] += (-basis.right[i] * dx + basis.up[i] * dy) * scale;
}
return;
}
if (this.povMode) return;
const basis = this.getBasis();
const scale = this.radius * 0.0014;
for (let i = 0; i < 3; i++) {
this.targetLook[i] += (-basis.right[i] * dx + basis.up[i] * dy) * scale;
}
}

update(dt, autoSpin) {
if (this.povMode || this.freeMode) return;
if (autoSpin) this.targetTheta += dt * 0.35;
const k = 1 - Math.exp(-12 * Math.min(dt, 0.05));
this.theta += (this.targetTheta - this.theta) * k;
this.phi += (this.targetPhi - this.phi) * k;
this.radius += (this.targetRadius - this.radius) * k;
for (let i = 0; i < 3; i++) {
this.target[i] += (this.targetLook[i] - this.target[i]) * k;
}
}

getEye() {
if (this.freeMode) {
return [this.freeEye[0], this.freeEye[1], this.freeEye[2]];
}
if (this.povMode) {
return [this.povEye[0], this.povEye[1], this.povEye[2]];
}
const sp = Math.sin(this.phi);
return [
this.target[0] + this.radius * sp * Math.cos(this.theta),
this.target[1] + this.radius * sp * Math.sin(this.theta),
this.target[2] + this.radius * Math.cos(this.phi)
];
}

getBasis() {
const eye = this.getEye();
const upWorld = [0, 0, 1];
let fx, fy, fz;
if (this.freeMode) {
[fx, fy, fz] = this._getFreeForward();
} else if (this.povMode) {
[fx, fy, fz] = this._getPovForward();
} else {
fx = this.target[0] - eye[0];
fy = this.target[1] - eye[1];
fz = this.target[2] - eye[2];
const fLen = Math.hypot(fx, fy, fz) || 1;
fx /= fLen; fy /= fLen; fz /= fLen;
}

let rx = fy * upWorld[2] - fz * upWorld[1];
let ry = fz * upWorld[0] - fx * upWorld[2];
let rz = fx * upWorld[1] - fy * upWorld[0];
const rLen = Math.hypot(rx, ry, rz);
if (rLen < 1e-6) {
rx = 1; ry = 0; rz = 0;
} else {
rx /= rLen; ry /= rLen; rz /= rLen;
}

const ux = ry * fz - rz * fy;
const uy = rz * fx - rx * fz;
const uz = rx * fy - ry * fx;

return {
eye,
forward: [fx, fy, fz],
right: [rx, ry, rz],
up: [ux, uy, uz]
};
}

getMatrices(aspect) {
const eye = this.getEye();
if (this.freeMode) {
const fwd = this._getFreeForward();
const lookTarget = [eye[0] + fwd[0], eye[1] + fwd[1], eye[2] + fwd[2]];
const useFisheye = this.freeFovDeg > 135;
const fisheyeFov = useFisheye ? this.freeFov : 0;
const projFov = useFisheye ? (125 * Math.PI) / 180 : this.freeFov;
const proj = Mat4.perspective(projFov, aspect, this.freeNear, this.far);
const view = Mat4.lookAt(eye, lookTarget, [0, 0, 1]);
const mvp = Mat4.multiply(proj, view);
return { eye, proj, view, mvp, fisheyeFov, aspect };
}
if (this.povMode) {
const fwd = this._getPovForward();
const lookTarget = [eye[0] + fwd[0], eye[1] + fwd[1], eye[2] + fwd[2]];
const proj = Mat4.perspective(this.povFov, aspect, this.povNear, this.far);
const view = Mat4.lookAt(eye, lookTarget, [0, 0, 1]);
const mvp = Mat4.multiply(proj, view);
return { eye, proj, view, mvp, fisheyeFov: 0, aspect };
}
const proj = Mat4.perspective(this.fov, aspect, this.near, this.far);
const view = Mat4.lookAt(eye, this.target, [0, 0, 1]);
const mvp = Mat4.multiply(proj, view);
return { eye, proj, view, mvp, fisheyeFov: 0, aspect };
}
}
