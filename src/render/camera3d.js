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

static projectPoint(mvp, x, y, z, width, height) {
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
this.povEye = [0, 0, 2];
this.povDir = [0.25, 0.25, -0.935];
this.povYawOffset = 0;
this.povPitchOffset = 0;
this.povFov = (68 * Math.PI) / 180;
this.povNear = 0.02;
}

enterBallPov(ball) {
if (!ball) return;
this.povMode = true;
this.povBall = ball;
this.povYawOffset = 0;
this.povPitchOffset = 0;
const r = ball.r || 0.11;
this.povEye = [ball.x, ball.y, ball.z + r * 0.35];
const spd = Math.hypot(ball.vx || 0, ball.vy || 0, ball.vz || 0);
if (spd > 0.25) {
this.povDir = [ball.vx / spd, ball.vy / spd, ball.vz / spd];
} else {
// Look slightly forward and downward into the 3D surface as the ball drops
const len = Math.hypot(0.35, 0.35, -0.87);
this.povDir = [0.35 / len, 0.35 / len, -0.87 / len];
}
}

exitBallPov() {
if (!this.povMode) return;
this.povMode = false;
this.povBall = null;
this.povYawOffset = 0;
this.povPitchOffset = 0;
}

updateBallPov(dt, ball) {
if (!this.povMode || !ball) return;
this.povBall = ball;
const r = ball.r || 0.11;
const tx = ball.x;
const ty = ball.y;
const tz = ball.z + r * 0.35;
const posK = 1 - Math.exp(-26 * Math.min(dt, 0.05));
this.povEye[0] += (tx - this.povEye[0]) * posK;
this.povEye[1] += (ty - this.povEye[1]) * posK;
this.povEye[2] += (tz - this.povEye[2]) * posK;

const vx = ball.vx || 0;
const vy = ball.vy || 0;
const vz = ball.vz || 0;
const horiz = Math.hypot(vx, vy);
const spd = Math.hypot(vx, vy, vz);
if (spd > 0.18) {
// While falling fast, look downward toward the approaching surface; while rolling, look smoothly ahead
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
if (this.povMode) {
this.povYawOffset += dTheta;
this.povPitchOffset = Math.max(-1.2, Math.min(1.2, this.povPitchOffset - dPhi));
return;
}
this.targetTheta += dTheta;
this.targetPhi = Math.max(0.03, Math.min(Math.PI - 0.03, this.targetPhi + dPhi));
}

zoom(factor) {
if (this.povMode) return;
this.targetRadius = Math.max(3.5, Math.min(60, this.targetRadius * factor));
}

pan(dx, dy) {
if (this.povMode) return;
const basis = this.getBasis();
const scale = this.radius * 0.0014;
for (let i = 0; i < 3; i++) {
this.targetLook[i] += (-basis.right[i] * dx + basis.up[i] * dy) * scale;
}
}

update(dt, autoSpin) {
if (this.povMode) return;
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
if (this.povMode) {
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
if (this.povMode) {
const fwd = this._getPovForward();
const lookTarget = [eye[0] + fwd[0], eye[1] + fwd[1], eye[2] + fwd[2]];
const proj = Mat4.perspective(this.povFov, aspect, this.povNear, this.far);
const view = Mat4.lookAt(eye, lookTarget, [0, 0, 1]);
const mvp = Mat4.multiply(proj, view);
return { eye, proj, view, mvp };
}
const proj = Mat4.perspective(this.fov, aspect, this.near, this.far);
const view = Mat4.lookAt(eye, this.target, [0, 0, 1]);
const mvp = Mat4.multiply(proj, view);
return { eye, proj, view, mvp };
}
}
