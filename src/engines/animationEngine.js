import { DemoDirector } from '../render/demoDirector.js';

/* =========================================================================
10. ANIMATION ENGINE (RENDER LOOP, TIME STEPPING, FPS HUD)
========================================================================= */
export class AnimationEngine {
constructor(bus, store, surface, renderer, camera, probe, vectorEngine = null, laplacianSurface = null, ballPhysics = null) {
this.bus = bus;
this.store = store;
this.surface = surface;
this.laplacianSurface = laplacianSurface;
this.renderer = renderer;
this.camera = camera;
this.probe = probe;
this.vectors = vectorEngine;
this.balls = ballPhysics;
this.demoDirector = new DemoDirector();

this.meshDirty = true;
this.guidesDirty = true;
this.vectorsDirty = true;
this.direction = 1;
this.lastTime = 0;
this.fpsFrames = 0;
this.fpsAccum = 0;
this.rafId = null;

this.bus.on('state:change', ({ changed }) => {
const meshKeys = ['equation', 't', 'resolution', 'xMin', 'xMax', 'yMin', 'yMax', 'zScale', 'surfaceMode', 'laplacianSymmetric', 'surfaceThickness'];
const guideKeys = ['showAxes', 'showGrid', 'theme', 'xMin', 'xMax', 'yMin', 'yMax', 'zScale'];
const vecKeys = ['equation', 't', 'xMin', 'xMax', 'yMin', 'yMax', 'zScale', 'showVectors', 'vectorMode', 'vectorShowProj', 'vfDensity', 'vfScale', 'vfNormalize', 'gradDensity', 'gradScale', 'gradNormalize', 'gradOnSurface', 'vectorRev'];
if (changed.some(k => meshKeys.includes(k))) this.meshDirty = true;
if (changed.some(k => guideKeys.includes(k))) this.guidesDirty = true;
if (changed.some(k => vecKeys.includes(k))) this.vectorsDirty = true;
if (changed.includes('colormap') || changed.includes('customPaletteRev')) {
this.renderer.uploadColormap(this.store.get('colormap'));
}
if (changed.includes('laplacianColormap') && this.renderer.uploadLaplacianColormap) {
this.renderer.uploadLaplacianColormap(this.store.get('laplacianColormap'));
}
if (this.balls) {
if (changed.includes('ballRadius')) this.balls.setRadius(this.store.get('ballRadius'));
if (changed.includes('ballMass')) this.balls.setMass(this.store.get('ballMass'));
if (changed.includes('ballFriction')) this.balls.setFriction(this.store.get('ballFriction'));
if (changed.includes('ballColorMode') || changed.includes('ballColor')) {
this.balls.setColorConfig(this.store.get('ballColorMode'), this.store.get('ballColor'));
}
}
const analysisKeys = ['showContours', 'contourLevels', 'showCriticalPoints', 'theme', 'showGrid'];
if (changed.some(k => analysisKeys.includes(k)) && this.renderer.uploadAnalysis) {
this.renderer.uploadAnalysis();
}
});
}

getActiveSurfaces() {
const st = this.store.state;
if (st.showSurface === false) return [];
if (st.surfaceMode === 'both' && this.laplacianSurface) {
return [this.surface, this.laplacianSurface];
}
return [this.surface];
}

pourBalls(count) {
if (!this.balls) return 0;
const n = Number.isFinite(count) ? count : (this.store.get('ballCount') || 16);
const total = this.balls.pour(this.getActiveSurfaces(), n);
this.bus.emit('balls:change', { count: total });
return total;
}

clearBalls() {
if (!this.balls) return;
if (this.camera.povMode) this.exitBallPov();
this.balls.clear();
this.bus.emit('balls:change', { count: 0 });
}

enterBallPov() {
if (!this.balls) return false;
if (this.camera.freeMode) this.exitFreeCam();
if (this.balls.count === 0) {
this.pourBalls();
}
const list = this.balls.balls;
if (!list || list.length === 0) return false;
// Pick the newest (highest / freshly falling) ball
const idx = list.length - 1;
this.povBall = list[idx];
this.camera.enterBallPov(this.povBall);
this.bus.emit('pov:change', { active: true, index: idx + 1, total: list.length, stabilized: this.camera.povStabilized });
return true;
}

exitBallPov() {
this.povBall = null;
this.camera.exitBallPov();
this.bus.emit('pov:change', { active: false, index: 0, total: this.balls ? this.balls.count : 0, stabilized: this.camera.povStabilized });
}

toggleBallPov() {
if (this.camera.povMode) {
this.exitBallPov();
return false;
}
return this.enterBallPov();
}

togglePovStabilized() {
this.camera.setPovStabilized(!this.camera.povStabilized);
const list = this.balls ? this.balls.balls : [];
const idx = list.indexOf(this.povBall);
this.bus.emit('pov:change', {
active: this.camera.povMode,
index: idx === -1 ? 0 : idx + 1,
total: list.length,
stabilized: this.camera.povStabilized
});
return this.camera.povStabilized;
}

nextPovBall() {
if (!this.balls || this.balls.count === 0) {
this.exitBallPov();
return false;
}
const list = this.balls.balls;
const curIdx = list.indexOf(this.povBall);
const nextIdx = curIdx === -1 ? 0 : (curIdx + 1) % list.length;
this.povBall = list[nextIdx];
this.camera.enterBallPov(this.povBall);
this.bus.emit('pov:change', { active: true, index: nextIdx + 1, total: list.length, stabilized: this.camera.povStabilized });
return true;
}

_emitFreeChange() {
this.bus.emit('free:change', {
active: this.camera.freeMode,
fovDeg: this.camera.freeFovDeg,
demoActive: this.demoDirector.active,
demoLabel: this.demoDirector.currentShot ? this.demoDirector.currentShot.label : ''
});
}

enterFreeCam() {
if (this.camera.povMode) this.exitBallPov();
this.freeMoveKeys = { forward: false, back: false, left: false, right: false, up: false, down: false, fast: false };
this.camera.enterFreeCam();
this._emitFreeChange();
return true;
}

exitFreeCam() {
this.freeMoveKeys = { forward: false, back: false, left: false, right: false, up: false, down: false, fast: false };
this.demoDirector.stop();
this.camera.exitFreeCam();
this._emitFreeChange();
}

toggleFreeCam() {
if (this.camera.freeMode) {
this.exitFreeCam();
return false;
}
return this.enterFreeCam();
}

startFreeDemo() {
if (!this.camera.freeMode) this.enterFreeCam();
this.freeMoveKeys = { forward: false, back: false, left: false, right: false, up: false, down: false, fast: false };
this.demoDirector.start(this.surface, this.balls);
this._emitFreeChange();
return true;
}

stopFreeDemo() {
if (!this.demoDirector.active) return;
this.demoDirector.stop();
this._emitFreeChange();
}

toggleFreeDemo() {
if (this.camera.freeMode && this.demoDirector.active) {
this.stopFreeDemo();
return false;
}
return this.startFreeDemo();
}

nextFreeDemoShot() {
if (!this.camera.freeMode || !this.demoDirector.active) return null;
const shot = this.demoDirector.nextShot(this.surface, this.balls);
this._emitFreeChange();
return shot;
}

setFreeFovDeg(deg) {
this.camera.setFreeFovDeg(deg);
this._emitFreeChange();
return this.camera.freeFovDeg;
}

stepTime(dir) {
this.store.set({ playing: false });
const st = this.store.state;
const tMin = st.tMin;
const tMax = st.tMax > tMin ? st.tMax : tMin + 1;
const span = tMax - tMin;
let nextT = st.t + dir * 0.1;
if (nextT > tMax) nextT = tMin + ((nextT - tMin) % span);
if (nextT < tMin) nextT = tMax - ((tMin - nextT) % span);
this.store.set({ t: Number(nextT.toFixed(3)) });
}

start() {
this.lastTime = performance.now();
const tick = (now) => {
this.step(now);
this.rafId = requestAnimationFrame(tick);
};
this.rafId = requestAnimationFrame(tick);
}

step(now) {
const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
this.lastTime = now;

const st = this.store.state;
if (st.playing) {
const tMin = st.tMin;
const tMax = st.tMax > tMin ? st.tMax : tMin + 1;
let nextT = st.t + dt * st.speed * this.direction;
if (st.loopMode === 'pingpong') {
if (nextT >= tMax) { nextT = tMax; this.direction = -1; }
else if (nextT <= tMin) { nextT = tMin; this.direction = 1; }
} else {
this.direction = 1;
if (nextT > tMax) nextT = tMin + ((nextT - tMin) % (tMax - tMin));
if (nextT < tMin) nextT = tMin;
}
this.store.set({ t: nextT });
}

this.camera.update(dt, st.autoSpin);

if (this.meshDirty) {
if (st.surfaceMode === 'both' && this.laplacianSurface) {
this.surface.build({ ...st, surfaceMode: 'scalar' }, this.renderer.useUint32);
this.laplacianSurface.build({ ...st, surfaceMode: 'laplacian-surface' }, this.renderer.useUint32);
this.renderer.uploadMesh();
if (this.renderer.uploadLaplacianMesh) this.renderer.uploadLaplacianMesh();
} else {
this.surface.build(st, this.renderer.useUint32);
this.renderer.uploadMesh();
}
this.probe.rebuildAccel();
this.meshDirty = false;
}
if (this.guidesDirty) {
this.renderer.buildAxesAndGrid();
this.guidesDirty = false;
}
if (this.vectors && this.vectorsDirty && st.showVectors) {
this.vectors.build(this.store.state);
this.renderer.uploadVectors();
this.vectorsDirty = false;
}

if (this.balls && this.balls.count > 0) {
const prevCount = this.balls.count;
this.balls.step(dt, this.getActiveSurfaces());
if (this.balls.count !== prevCount) {
this.bus.emit('balls:change', { count: this.balls.count });
}
}

if (this.camera.povMode) {
const list = this.balls ? this.balls.balls : [];
if (!list || list.length === 0) {
this.exitBallPov();
} else {
let idx = list.indexOf(this.povBall);
if (idx === -1) {
idx = list.length - 1;
this.povBall = list[idx];
this.camera.enterBallPov(this.povBall);
this.bus.emit('pov:change', { active: true, index: idx + 1, total: list.length, stabilized: this.camera.povStabilized });
}
this.camera.updateBallPov(dt, this.povBall);
}
} else if (this.camera.freeMode) {
const k = this.freeMoveKeys || {};
const manualMove = Boolean(k.forward || k.back || k.left || k.right || k.up || k.down);
if (this.demoDirector.active) {
if (manualMove) {
this.stopFreeDemo();
this.camera.moveFreeCam(dt, this.freeMoveKeys);
} else {
const res = this.demoDirector.update(dt, this.camera, this.surface, this.balls);
if (res.switched) this._emitFreeChange();
}
} else {
this.camera.moveFreeCam(dt, this.freeMoveKeys);
}
}

const aspect = this.renderer.width / Math.max(1, this.renderer.height);
this.probe.update(aspect);
this.renderer.render();

this.fpsFrames++;
this.fpsAccum += dt;
if (this.fpsAccum >= 0.25) {
const fps = Math.round(this.fpsFrames / this.fpsAccum);
const isBoth = st.surfaceMode === 'both' && this.laplacianSurface;
this.bus.emit('hud:stats', {
fps,
verts: isBoth ? this.surface.vertCount + this.laplacianSurface.vertCount : this.surface.vertCount,
tris: Math.floor((isBoth ? this.surface.triCount + this.laplacianSurface.triCount : this.surface.triCount) / 3),
t: this.store.get('t'),
surfaceMode: st.surfaceMode || 'scalar',
lapMin: isBoth ? this.laplacianSurface.lapMin : this.surface.lapMin,
lapMax: isBoth ? this.laplacianSurface.lapMax : this.surface.lapMax
});
this.fpsFrames = 0;
this.fpsAccum = 0;
}
}
}
