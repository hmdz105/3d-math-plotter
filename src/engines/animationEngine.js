/* =========================================================================
10. ANIMATION ENGINE (RENDER LOOP, TIME STEPPING, FPS HUD)
========================================================================= */
export class AnimationEngine {
constructor(bus, store, surface, renderer, camera, probe, vectorEngine = null) {
this.bus = bus;
this.store = store;
this.surface = surface;
this.renderer = renderer;
this.camera = camera;
this.probe = probe;
this.vectors = vectorEngine;

this.meshDirty = true;
this.guidesDirty = true;
this.vectorsDirty = true;
this.direction = 1;
this.lastTime = 0;
this.fpsFrames = 0;
this.fpsAccum = 0;
this.rafId = null;

this.bus.on('state:change', ({ changed }) => {
const meshKeys = ['equation', 't', 'resolution', 'xMin', 'xMax', 'yMin', 'yMax', 'zScale', 'surfaceMode', 'laplacianSymmetric'];
const guideKeys = ['showAxes', 'showGrid', 'theme', 'xMin', 'xMax', 'yMin', 'yMax', 'zScale'];
const vecKeys = ['equation', 't', 'xMin', 'xMax', 'yMin', 'yMax', 'zScale', 'showVectors', 'vectorMode', 'vectorShowProj', 'vfDensity', 'vfScale', 'vfNormalize', 'gradDensity', 'gradScale', 'gradNormalize', 'gradOnSurface', 'vectorRev'];
if (changed.some(k => meshKeys.includes(k))) this.meshDirty = true;
if (changed.some(k => guideKeys.includes(k))) this.guidesDirty = true;
if (changed.some(k => vecKeys.includes(k))) this.vectorsDirty = true;
if (changed.includes('colormap')) this.renderer.uploadColormap(this.store.get('colormap'));
});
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
this.surface.build(this.store.state, this.renderer.useUint32);
this.renderer.uploadMesh();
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

const aspect = this.renderer.width / Math.max(1, this.renderer.height);
this.probe.update(aspect);
this.renderer.render();

this.fpsFrames++;
this.fpsAccum += dt;
if (this.fpsAccum >= 0.25) {
const fps = Math.round(this.fpsFrames / this.fpsAccum);
this.bus.emit('hud:stats', {
fps,
verts: this.surface.vertCount,
tris: Math.floor(this.surface.triCount / 3),
t: this.store.get('t'),
surfaceMode: this.surface.surfaceMode,
lapMin: this.surface.lapMin,
lapMax: this.surface.lapMax
});
this.fpsFrames = 0;
this.fpsAccum = 0;
}
}
}
