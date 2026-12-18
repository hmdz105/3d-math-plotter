import { EventBus, StateStore } from './core/store.js';
import { createDefaultState } from './core/sessionManager.js';
import { MathEngine } from './math/mathEngine.js';
import { LatexMathEngine } from './math/latexRenderer.js';
import { Camera3D } from './render/camera3d.js';
import { SurfaceEngine } from './engines/surfaceEngine.js';
import { VectorEngine } from './engines/vectorEngine.js';
import { BallPhysicsEngine } from './engines/ballPhysicsEngine.js';
import { ProbeEngine } from './engines/probeEngine.js';
import { WebGLRenderer3D } from './render/webglRenderer.js';
import { ScreenshotExporter } from './utils/screenshotExporter.js';
import { AnimationEngine } from './engines/animationEngine.js';
import { UIController } from './ui/uiController.js';
import { KeyboardController } from './ui/keyboardController.js';

/* =========================================================================
12. BOOTSTRAP ON WINDOW LOAD
========================================================================= */
export function bootstrapApp() {
try {
const bus = new EventBus();
const store = new StateStore(bus, createDefaultState(MathEngine.PRESETS[0].expr));

const math = new MathEngine();
const latex = new LatexMathEngine(math);
const camera = new Camera3D();
const surface = new SurfaceEngine(math);
const laplacianSurface = new SurfaceEngine(math, surface.laplacian);
const vectors = new VectorEngine(math, surface);
const balls = new BallPhysicsEngine();
const probe = new ProbeEngine(surface, camera, vectors, store);
const renderer = new WebGLRenderer3D(
document.getElementById('glCanvas'),
document.getElementById('overlayCanvas'),
store,
surface,
camera,
probe,
vectors,
laplacianSurface,
balls
);
const exporter = new ScreenshotExporter(renderer, store);
const anim = new AnimationEngine(bus, store, surface, renderer, camera, probe, vectors, laplacianSurface, balls);
const ui = new UIController(bus, store, math, latex, renderer, camera, anim, probe, exporter, vectors);
new KeyboardController(store, anim, camera, ui);

const vp = document.getElementById('viewport').getBoundingClientRect();
renderer.resize(vp.width, vp.height);
anim.start();
} catch (err) {
console.error('Initialization failed:', err);
}
}

if (document.readyState === 'complete') {
  bootstrapApp();
} else {
  window.addEventListener('load', bootstrapApp);
}
