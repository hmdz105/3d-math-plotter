import { MathEngine } from '../math/mathEngine.js';
import { ColorPalettes } from '../render/colorPalettes.js';
import { getVisibleSurfaceControls } from '../render/surfaceStyles.js';
import { SessionManager, createDefaultState, DEFAULT_CUSTOM_PALETTE_STOPS } from '../core/sessionManager.js';

/* =========================================================================
11. UI CONTROLLER & KEYBOARD CONTROLLER
========================================================================= */
export class UIController {
constructor(bus, store, math, latex, renderer, camera, anim, probe, exporter, vectorEngine = null) {
this.bus = bus;
this.store = store;
this.math = math;
this.latex = latex;
this.renderer = renderer;
this.camera = camera;
this.anim = anim;
this.probe = probe;
this.exporter = exporter;
this.vectors = vectorEngine;
this.toastTimer = null;
this.lastValidTex = '';

this.bindTabs();
this.bindEquationAndPresets();
this.bindAnimationControls();
this.bindDisplayControls();
this.bindVectorControls();
this.bindPanelControls();
this.bindSessionControls();
this.bindViewportInteractions();
this.bindHud();
this.syncInitialUI();
}

showToast(msg) {
const el = document.getElementById('toast');
el.textContent = msg;
el.classList.add('visible');
clearTimeout(this.toastTimer);
this.toastTimer = setTimeout(() => el.classList.remove('visible'), 1700);
}

bindTabs() {
const btns = document.querySelectorAll('.tab-btn');
const panes = document.querySelectorAll('.tab-pane');
btns.forEach(btn => {
btn.addEventListener('click', () => {
const target = btn.dataset.tab;
btns.forEach(b => {
b.classList.toggle('active', b === btn);
b.setAttribute('aria-selected', String(b === btn));
});
panes.forEach(p => p.classList.toggle('active', p.id === `tab-${target}`));
});
});
}

bindEquationAndPresets() {
const eqInput = document.getElementById('equationInput');
const eqWrap = document.getElementById('eqInputWrap');
const eqStatus = document.getElementById('eqStatus');
const latexModePill = document.getElementById('latexModePill');
const latexRender = document.getElementById('latexMathRender');
const latexRawCode = document.getElementById('latexRawCode');
const copyTexBtn = document.getElementById('copyTexBtn');
const errBanner = document.getElementById('errorBanner');
const presetGrid = document.getElementById('presetGrid');

const applyEquation = (raw, presetId = null) => {
if (latexModePill) {
latexModePill.classList.toggle('visible', MathEngine.isLatexInput(raw));
}
try {
this.math.compile(raw);
eqWrap.classList.remove('invalid');
eqStatus.textContent = 'Valid';
eqStatus.style.color = 'var(--success)';
errBanner.classList.remove('visible');
latexRender.classList.remove('dimmed');
latexRender.innerHTML = this.latex.toHTML(raw);
this.lastValidTex = this.latex.toLatex(raw);
if (latexRawCode) {
latexRawCode.classList.remove('dimmed');
latexRawCode.textContent = this.lastValidTex;
}
this.store.set({ equation: raw });

presetGrid.querySelectorAll('.preset-btn').forEach(b => {
b.classList.toggle('active', presetId ? b.dataset.id === presetId : b.dataset.expr === raw);
});
} catch (err) {
eqWrap.classList.add('invalid');
eqStatus.textContent = 'Error';
eqStatus.style.color = 'var(--danger)';
errBanner.textContent = err.message;
errBanner.classList.add('visible');
latexRender.classList.add('dimmed');
if (latexRawCode) latexRawCode.classList.add('dimmed');
}
};

presetGrid.innerHTML = '';
for (const p of MathEngine.PRESETS) {
const btn = document.createElement('button');
btn.type = 'button';
btn.className = 'preset-btn';
btn.dataset.id = p.id;
btn.dataset.expr = p.expr;
btn.innerHTML = `<span class="preset-name">${p.name}</span><span class="preset-formula">${p.expr}</span>`;
btn.addEventListener('click', () => {
eqInput.value = p.expr;
applyEquation(p.expr, p.id);
});
presetGrid.appendChild(btn);
}

eqInput.addEventListener('input', () => applyEquation(eqInput.value));

copyTexBtn.addEventListener('click', () => {
if (!this.lastValidTex) return;
const ta = document.createElement('textarea');
ta.value = this.lastValidTex;
ta.style.position = 'fixed';
ta.style.opacity = '0';
document.body.appendChild(ta);
ta.select();
try {
document.execCommand('copy');
this.showToast('Copied LaTeX to clipboard');
} catch (_) {
this.showToast('Unable to copy');
}
document.body.removeChild(ta);
});

this._applyEquation = applyEquation;
}

bindAnimationControls() {
const sidebarPlayBtn = document.getElementById('sidebarPlayBtn');
const resetTimeBtn = document.getElementById('resetTimeBtn');
const tSlider = document.getElementById('tSlider');
const tValLabel = document.getElementById('tValLabel');
const speedSlider = document.getElementById('speedSlider');
const speedValLabel = document.getElementById('speedValLabel');
const tMinInput = document.getElementById('tMinInput');
const tMaxInput = document.getElementById('tMaxInput');
const loopModeSeg = document.getElementById('loopModeSeg');

const vpPlayBtn = document.getElementById('vpPlayBtn');
const vpPauseBtn = document.getElementById('vpPauseBtn');
const vpStepBackBtn = document.getElementById('vpStepBackBtn');
const vpStepFwdBtn = document.getElementById('vpStepFwdBtn');

sidebarPlayBtn.addEventListener('click', () => {
this.store.set({ playing: !this.store.get('playing') });
});
vpPlayBtn.addEventListener('click', () => this.store.set({ playing: true }));
vpPauseBtn.addEventListener('click', () => this.store.set({ playing: false }));
vpStepBackBtn.addEventListener('click', () => this.anim.stepTime(-1));
vpStepFwdBtn.addEventListener('click', () => this.anim.stepTime(1));

resetTimeBtn.addEventListener('click', () => {
this.store.set({ t: this.store.get('tMin') });
});

tSlider.addEventListener('input', () => {
this.store.set({ t: parseFloat(tSlider.value) });
});

speedSlider.addEventListener('input', () => {
const v = parseFloat(speedSlider.value);
speedValLabel.textContent = `${v.toFixed(1)}×`;
this.store.set({ speed: v });
});

const updateTRange = () => {
const mn = parseFloat(tMinInput.value);
const mx = parseFloat(tMaxInput.value);
if (Number.isFinite(mn) && Number.isFinite(mx) && mx > mn) {
tSlider.min = mn;
tSlider.max = mx;
this.store.set({ tMin: mn, tMax: mx, t: Math.max(mn, Math.min(mx, this.store.get('t'))) });
}
};
tMinInput.addEventListener('change', updateTRange);
tMaxInput.addEventListener('change', updateTRange);

loopModeSeg.querySelectorAll('button').forEach(btn => {
btn.addEventListener('click', () => {
loopModeSeg.querySelectorAll('button').forEach(b => b.classList.toggle('active', b === btn));
this.store.set({ loopMode: btn.dataset.mode });
});
});

this.bus.on('state:playing', (playing) => {
sidebarPlayBtn.textContent = playing ? '❚❚ Pause' : '▶ Animate';
vpPlayBtn.classList.toggle('active-play', playing);
vpPauseBtn.classList.toggle('active-pause', !playing);
});

this.bus.on('state:t', (t) => {
tSlider.value = t;
tValLabel.textContent = t.toFixed(2);
document.getElementById('hudT').textContent = t.toFixed(2);
});
}

bindDisplayControls() {
const renderStyleSelect = document.getElementById('renderStyleSelect');
const colormapSelect = document.getElementById('colormapSelect');
const paletteSwatch = document.getElementById('paletteSwatch');
const resSlider = document.getElementById('resSlider');
const resValLabel = document.getElementById('resValLabel');
const opacitySlider = document.getElementById('opacitySlider');
const opacityValLabel = document.getElementById('opacityValLabel');
const lightSlider = document.getElementById('lightSlider');
const lightValLabel = document.getElementById('lightValLabel');
const zScaleSlider = document.getElementById('zScaleSlider');
const zScaleValLabel = document.getElementById('zScaleValLabel');
const showAxesToggle = document.getElementById('showAxesToggle');
const showGridToggle = document.getElementById('showGridToggle');
const themeSeg = document.getElementById('themeSeg');
const viewport = document.getElementById('viewport');

const customPaletteEditor = document.getElementById('customPaletteEditor');
const customGradientTrack = document.getElementById('customGradientTrack');
const customStopColorInput = document.getElementById('customStopColorInput');
const customStopPosInput = document.getElementById('customStopPosInput');
const customAddStopBtn = document.getElementById('customAddStopBtn');
const customRemoveStopBtn = document.getElementById('customRemoveStopBtn');

let nextStopId = 1;
let customInitialized = false;
let customStops = ColorPalettes.getCustomStops().map(([pos, rgb]) => ({ id: nextStopId++, pos, rgb }));
let selectedStopId = customStops[0]?.id ?? null;

const updateSwatch = (name) => {
const grad = ColorPalettes.toCssGradient(name);
paletteSwatch.style.background = grad;
if (customGradientTrack && name === 'custom') {
customGradientTrack.style.background = grad;
}
};

const getSelectedStop = () => customStops.find((s) => s.id === selectedStopId) || customStops[0] || null;

const syncStopInputs = () => {
const sel = getSelectedStop();
if (!sel) return;
selectedStopId = sel.id;
if (customStopColorInput) customStopColorInput.value = ColorPalettes.rgbToHex(sel.rgb);
if (customStopPosInput) customStopPosInput.value = String(Math.round(sel.pos * 100));
if (customRemoveStopBtn) customRemoveStopBtn.disabled = customStops.length <= 2;
};

const commitCustomStops = () => {
ColorPalettes.setCustomStops(customStops.map((s) => [s.pos, s.rgb]));
updateSwatch('custom');
this.store.set({ customPaletteRev: (this.store.get('customPaletteRev') || 0) + 1 });
};

const renderCustomHandles = () => {
if (!customGradientTrack) return;
customGradientTrack.innerHTML = '';
for (const stop of customStops) {
const btn = document.createElement('button');
btn.type = 'button';
btn.className = `cp-handle${stop.id === selectedStopId ? ' selected' : ''}`;
btn.style.left = `${(stop.pos * 100).toFixed(2)}%`;
btn.style.backgroundColor = ColorPalettes.rgbToHex(stop.rgb);
btn.title = `${Math.round(stop.pos * 100)}% (${ColorPalettes.rgbToHex(stop.rgb)})`;

btn.addEventListener('pointerdown', (e) => {
e.stopPropagation();
selectedStopId = stop.id;
syncStopInputs();
customGradientTrack.querySelectorAll('.cp-handle').forEach((el) => el.classList.remove('selected'));
btn.classList.add('selected', 'dragging');
btn.setPointerCapture(e.pointerId);

const onMove = (ev) => {
const rect = customGradientTrack.getBoundingClientRect();
if (rect.width <= 0) return;
stop.pos = Math.max(0, Math.min(1, (ev.clientX - rect.left) / rect.width));
btn.style.left = `${(stop.pos * 100).toFixed(2)}%`;
btn.title = `${Math.round(stop.pos * 100)}% (${ColorPalettes.rgbToHex(stop.rgb)})`;
if (customStopPosInput) customStopPosInput.value = String(Math.round(stop.pos * 100));
commitCustomStops();
};
const onUp = (ev) => {
btn.classList.remove('dragging');
if (btn.hasPointerCapture(ev.pointerId)) btn.releasePointerCapture(ev.pointerId);
btn.removeEventListener('pointermove', onMove);
btn.removeEventListener('pointerup', onUp);
btn.removeEventListener('pointercancel', onUp);
};
btn.addEventListener('pointermove', onMove);
btn.addEventListener('pointerup', onUp);
btn.addEventListener('pointercancel', onUp);
});

btn.addEventListener('dblclick', (e) => {
e.stopPropagation();
selectedStopId = stop.id;
syncStopInputs();
if (customStopColorInput) customStopColorInput.click();
});

customGradientTrack.appendChild(btn);
}
syncStopInputs();
};

const syncCustomEditorVisibility = (name) => {
const isCustom = name === 'custom';
if (customPaletteEditor) customPaletteEditor.style.display = isCustom ? 'flex' : 'none';
if (paletteSwatch) paletteSwatch.style.display = isCustom ? 'none' : 'block';
if (isCustom) {
updateSwatch('custom');
renderCustomHandles();
}
};

if (customGradientTrack) {
customGradientTrack.addEventListener('click', (e) => {
if (e.target !== customGradientTrack) return;
const rect = customGradientTrack.getBoundingClientRect();
if (rect.width <= 0) return;
const u = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
const rgb = ColorPalettes.sampleColor('custom', u);
const newStop = { id: nextStopId++, pos: u, rgb };
customStops.push(newStop);
selectedStopId = newStop.id;
commitCustomStops();
renderCustomHandles();
});
}

if (customStopColorInput) {
customStopColorInput.addEventListener('input', () => {
const sel = getSelectedStop();
if (!sel) return;
sel.rgb = ColorPalettes.hexToRgb(customStopColorInput.value);
commitCustomStops();
renderCustomHandles();
});
}

if (customStopPosInput) {
customStopPosInput.addEventListener('input', () => {
const sel = getSelectedStop();
if (!sel) return;
const pct = parseFloat(customStopPosInput.value);
if (!Number.isFinite(pct)) return;
sel.pos = Math.max(0, Math.min(1, pct / 100));
commitCustomStops();
renderCustomHandles();
});
}

if (customAddStopBtn) {
customAddStopBtn.addEventListener('click', () => {
const sorted = [...customStops].sort((a, b) => a.pos - b.pos);
let bestU = 0.5;
let maxGap = -1;
for (let i = 0; i < sorted.length - 1; i++) {
const gap = sorted[i + 1].pos - sorted[i].pos;
if (gap > maxGap) {
maxGap = gap;
bestU = (sorted[i].pos + sorted[i + 1].pos) * 0.5;
}
}
const newStop = { id: nextStopId++, pos: bestU, rgb: ColorPalettes.sampleColor('custom', bestU) };
customStops.push(newStop);
selectedStopId = newStop.id;
commitCustomStops();
renderCustomHandles();
});
}

if (customRemoveStopBtn) {
customRemoveStopBtn.addEventListener('click', () => {
if (customStops.length <= 2) return;
const idx = customStops.findIndex((s) => s.id === selectedStopId);
if (idx === -1) return;
customStops.splice(idx, 1);
selectedStopId = customStops[Math.max(0, idx - 1)].id;
commitCustomStops();
renderCustomHandles();
});
}

const initRenderStyle = this.store.get('renderStyle') || 'surface-wire';
renderStyleSelect.value = initRenderStyle;
renderStyleSelect.addEventListener('change', () => this.store.set({ renderStyle: renderStyleSelect.value }));

const surfaceMaterialSelect = document.getElementById('surfaceMaterialSelect');
const reflectivitySlider = document.getElementById('reflectivitySlider');
const reflectivityValLabel = document.getElementById('reflectivityValLabel');
const iorRow = document.getElementById('iorRow');
const iorSlider = document.getElementById('iorSlider');
const iorValLabel = document.getElementById('iorValLabel');
const thicknessSlider = document.getElementById('thicknessSlider');
const thicknessValLabel = document.getElementById('thicknessValLabel');

const syncIorVisibility = (mat) => {
if (iorRow) iorRow.style.display = mat === 'glass' ? '' : 'none';
};

if (surfaceMaterialSelect) {
const initMat = this.store.get('surfaceMaterial') || 'phong';
surfaceMaterialSelect.value = initMat;
syncIorVisibility(initMat);
surfaceMaterialSelect.addEventListener('change', () => {
const mat = surfaceMaterialSelect.value;
syncIorVisibility(mat);
this.store.set({ surfaceMaterial: mat });
});
}
if (reflectivitySlider) {
const initRefl = Number.isFinite(this.store.get('materialReflectivity')) ? this.store.get('materialReflectivity') : 0.6;
reflectivitySlider.value = initRefl;
if (reflectivityValLabel) reflectivityValLabel.textContent = `${Math.round(initRefl * 100)}%`;
reflectivitySlider.addEventListener('input', () => {
const v = parseFloat(reflectivitySlider.value);
if (reflectivityValLabel) reflectivityValLabel.textContent = `${Math.round(v * 100)}%`;
this.store.set({ materialReflectivity: v });
});
}
if (iorSlider) {
const initIor = Number.isFinite(this.store.get('materialIor')) ? this.store.get('materialIor') : 1.52;
iorSlider.value = initIor;
if (iorValLabel) iorValLabel.textContent = initIor.toFixed(2);
iorSlider.addEventListener('input', () => {
const v = parseFloat(iorSlider.value);
if (iorValLabel) iorValLabel.textContent = v.toFixed(2);
this.store.set({ materialIor: v });
});
}
if (thicknessSlider) {
const initThick = Number.isFinite(this.store.get('surfaceThickness')) ? this.store.get('surfaceThickness') : 0;
thicknessSlider.value = initThick;
if (thicknessValLabel) thicknessValLabel.textContent = `${initThick} cm`;
thicknessSlider.addEventListener('input', () => {
const v = parseFloat(thicknessSlider.value);
if (thicknessValLabel) thicknessValLabel.textContent = `${v} cm`;
this.store.set({ surfaceThickness: v });
});
}

const initColormap = this.store.get('colormap') || 'viridis';
colormapSelect.value = initColormap;
colormapSelect.addEventListener('change', () => {
const prev = this.store.get('colormap') || 'viridis';
const next = colormapSelect.value;
if (next === 'custom' && !customInitialized && prev !== 'custom' && ColorPalettes.MAPS[prev]) {
customStops = ColorPalettes.MAPS[prev].map(([pos, rgb]) => ({ id: nextStopId++, pos, rgb: [...rgb] }));
selectedStopId = customStops[0]?.id ?? null;
ColorPalettes.setCustomStops(customStops.map((s) => [s.pos, s.rgb]));
customInitialized = true;
}
if (next === 'custom') customInitialized = true;
updateSwatch(next);
syncCustomEditorVisibility(next);
this.store.set({ colormap: next });
});
updateSwatch(initColormap);
syncCustomEditorVisibility(initColormap);

this._syncCustomPaletteUI = (stops, colormapName, initialized = true) => {
customStops = ColorPalettes.normalizeStops(stops).map(([pos, rgb]) => ({ id: nextStopId++, pos, rgb }));
selectedStopId = customStops[0]?.id ?? null;
customInitialized = initialized;
ColorPalettes.setCustomStops(customStops.map((s) => [s.pos, s.rgb]));
colormapSelect.value = colormapName;
updateSwatch(colormapName);
syncCustomEditorVisibility(colormapName);
};

resSlider.addEventListener('input', () => {
const v = parseInt(resSlider.value, 10);
resValLabel.textContent = `${v} × ${v}`;
this.store.set({ resolution: v });
});

const initOpacity = Number.isFinite(this.store.get('opacity')) ? this.store.get('opacity') : 1.0;
opacitySlider.value = initOpacity;
opacityValLabel.textContent = `${Math.round(initOpacity * 100)}%`;
opacitySlider.addEventListener('input', () => {
const v = parseFloat(opacitySlider.value);
opacityValLabel.textContent = `${Math.round(v * 100)}%`;
this.store.set({ opacity: v });
});

lightSlider.addEventListener('input', () => {
const v = parseFloat(lightSlider.value);
lightValLabel.textContent = `${Math.round(v * 100)}%`;
this.store.set({ lighting: v });
});

zScaleSlider.addEventListener('input', () => {
const v = parseFloat(zScaleSlider.value);
zScaleValLabel.textContent = `${v.toFixed(1)}×`;
this.store.set({ zScale: v });
});

const bindNum = (id, key) => {
const el = document.getElementById(id);
el.addEventListener('change', () => {
const v = parseFloat(el.value);
if (Number.isFinite(v)) this.store.set({ [key]: v });
});
};
bindNum('xMinInput', 'xMin');
bindNum('xMaxInput', 'xMax');
bindNum('yMinInput', 'yMin');
bindNum('yMaxInput', 'yMax');

showAxesToggle.addEventListener('change', () => this.store.set({ showAxes: showAxesToggle.checked }));
showGridToggle.addEventListener('change', () => this.store.set({ showGrid: showGridToggle.checked }));

const showContoursToggle = document.getElementById('showContoursToggle');
const contourLevelsRow = document.getElementById('contourLevelsRow');
const contourLevelsSlider = document.getElementById('contourLevelsSlider');
const contourLevelsValLabel = document.getElementById('contourLevelsValLabel');
const showCriticalPointsToggle = document.getElementById('showCriticalPointsToggle');

if (showContoursToggle) {
showContoursToggle.addEventListener('change', () => {
if (contourLevelsRow) contourLevelsRow.style.display = showContoursToggle.checked ? '' : 'none';
this.store.set({ showContours: showContoursToggle.checked });
});
}
if (contourLevelsSlider) {
contourLevelsSlider.addEventListener('input', () => {
const v = parseInt(contourLevelsSlider.value, 10);
if (contourLevelsValLabel) contourLevelsValLabel.textContent = String(v);
this.store.set({ contourLevels: v });
});
}
if (showCriticalPointsToggle) {
showCriticalPointsToggle.addEventListener('change', () => {
this.store.set({ showCriticalPoints: showCriticalPointsToggle.checked });
});
}

themeSeg.querySelectorAll('button').forEach(btn => {
btn.addEventListener('click', () => {
themeSeg.querySelectorAll('button').forEach(b => b.classList.toggle('active', b === btn));
const theme = btn.dataset.theme;
viewport.classList.toggle('light-theme', theme === 'light');
this.store.set({ theme });
});
});

const surfaceModeSeg = document.getElementById('surfaceModeSeg');
const laplacianSymRow = document.getElementById('laplacianSymRow');
const laplacianSymmetricToggle = document.getElementById('laplacianSymmetricToggle');
const laplacianRangeLabel = document.getElementById('laplacianRangeLabel');
const laplacianRenderStyleRow = document.getElementById('laplacianRenderStyleRow');
const laplacianColormapRow = document.getElementById('laplacianColormapRow');
const laplacianOpacityRow = document.getElementById('laplacianOpacityRow');
const laplacianRenderStyleSelect = document.getElementById('laplacianRenderStyleSelect');
const laplacianColormapSelect = document.getElementById('laplacianColormapSelect');
const laplacianPaletteSwatch = document.getElementById('laplacianPaletteSwatch');
const laplacianOpacitySlider = document.getElementById('laplacianOpacitySlider');
const laplacianOpacityValLabel = document.getElementById('laplacianOpacityValLabel');
const primaryRenderStyleRow = document.getElementById('primaryRenderStyleRow');
const primaryColormapRow = document.getElementById('primaryColormapRow');
const primaryOpacityRow = document.getElementById('primaryOpacityRow');

const updateLapSwatch = (name) => {
if (laplacianPaletteSwatch) {
laplacianPaletteSwatch.style.background = ColorPalettes.toCssGradient(name);
}
};

if (surfaceModeSeg) {
const syncLaplacianUI = (mode) => {
const vis = getVisibleSurfaceControls(mode);
if (laplacianSymRow) laplacianSymRow.style.display = vis.showLaplacianSymmetric ? '' : 'none';
if (laplacianRenderStyleRow) laplacianRenderStyleRow.style.display = vis.showLaplacianStyle ? '' : 'none';
if (laplacianColormapRow) laplacianColormapRow.style.display = vis.showLaplacianColormap ? '' : 'none';
if (laplacianOpacityRow) laplacianOpacityRow.style.display = vis.showLaplacianOpacity ? '' : 'none';
if (primaryRenderStyleRow) primaryRenderStyleRow.style.display = vis.showPrimaryStyle ? '' : 'none';
if (primaryColormapRow) primaryColormapRow.style.display = vis.showPrimaryColormap ? '' : 'none';
if (primaryOpacityRow) primaryOpacityRow.style.display = vis.showPrimaryOpacity ? '' : 'none';
if (laplacianRangeLabel && !vis.showLaplacianSymmetric) laplacianRangeLabel.textContent = 'f(x, y, t)';
};

surfaceModeSeg.querySelectorAll('button').forEach(btn => {
btn.addEventListener('click', () => {
surfaceModeSeg.querySelectorAll('button').forEach(b => b.classList.toggle('active', b === btn));
const surfaceMode = btn.dataset.surfaceMode;
syncLaplacianUI(surfaceMode);
this.store.set({ surfaceMode, showSurface: true });
});
});
syncLaplacianUI(this.store.get('surfaceMode') || 'scalar');
}

if (laplacianSymmetricToggle) {
laplacianSymmetricToggle.addEventListener('change', () => {
this.store.set({ laplacianSymmetric: laplacianSymmetricToggle.checked });
});
}

if (laplacianRenderStyleSelect) {
laplacianRenderStyleSelect.value = this.store.get('laplacianRenderStyle') || 'mesh';
laplacianRenderStyleSelect.addEventListener('change', () => {
this.store.set({ laplacianRenderStyle: laplacianRenderStyleSelect.value });
});
}

if (laplacianColormapSelect) {
const initLapColormap = this.store.get('laplacianColormap') || 'thermal';
laplacianColormapSelect.value = initLapColormap;
laplacianColormapSelect.addEventListener('change', () => {
updateLapSwatch(laplacianColormapSelect.value);
this.store.set({ laplacianColormap: laplacianColormapSelect.value });
});
updateLapSwatch(initLapColormap);
}

if (laplacianOpacitySlider) {
const initLapOpacity = Number.isFinite(this.store.get('laplacianOpacity')) ? this.store.get('laplacianOpacity') : 0.80;
laplacianOpacitySlider.value = initLapOpacity;
if (laplacianOpacityValLabel) laplacianOpacityValLabel.textContent = `${Math.round(initLapOpacity * 100)}%`;
laplacianOpacitySlider.addEventListener('input', () => {
const v = parseFloat(laplacianOpacitySlider.value);
if (laplacianOpacityValLabel) laplacianOpacityValLabel.textContent = `${Math.round(v * 100)}%`;
this.store.set({ laplacianOpacity: v });
});
}
}

bindVectorControls() {
if (!this.vectors) return;
const showVectorsToggle = document.getElementById('showVectorsToggle');
const showSurfaceToggle = document.getElementById('showSurfaceToggle');
const vectorModeSeg = document.getElementById('vectorModeSeg');
const discreteCard = document.getElementById('vecDiscreteCard');
const fieldCard = document.getElementById('vecFieldCard');
const gradCard = document.getElementById('vecGradCard');

const labelInput = document.getElementById('vecLabelInput');
const colorInput = document.getElementById('vecColorInput');
const vxInput = document.getElementById('vecVxInput');
const vyInput = document.getElementById('vecVyInput');
const vzInput = document.getElementById('vecVzInput');
const oxInput = document.getElementById('vecOxInput');
const oyInput = document.getElementById('vecOyInput');
const ozInput = document.getElementById('vecOzInput');
const addBtn = document.getElementById('addVectorBtn');
const clearBtn = document.getElementById('clearVectorsBtn');
const projToggle = document.getElementById('vecProjToggle');
const vecErr = document.getElementById('vecErrorBanner');
const vecList = document.getElementById('vecList');

const vfFx = document.getElementById('vfFxInput');
const vfFy = document.getElementById('vfFyInput');
const vfFz = document.getElementById('vfFzInput');
const vfErr = document.getElementById('vfErrorBanner');
const vfDensitySlider = document.getElementById('vfDensitySlider');
const vfDensityVal = document.getElementById('vfDensityVal');
const vfScaleSlider = document.getElementById('vfScaleSlider');
const vfScaleVal = document.getElementById('vfScaleVal');
const vfNormToggle = document.getElementById('vfNormToggle');

const gradDensitySlider = document.getElementById('gradDensitySlider');
const gradDensityVal = document.getElementById('gradDensityVal');
const gradScaleSlider = document.getElementById('gradScaleSlider');
const gradScaleVal = document.getElementById('gradScaleVal');
const gradOnSurfaceToggle = document.getElementById('gradOnSurfaceToggle');
const gradNormToggle = document.getElementById('gradNormToggle');

const bumpRev = () => this.store.set({ vectorRev: this.store.get('vectorRev') + 1 });
const ensureVectorsVisible = () => {
if (!this.store.get('showVectors')) {
showVectorsToggle.checked = true;
this.store.set({ showVectors: true });
}
};

const renderVectorList = () => {
const list = this.vectors.discreteVectors;
const t = this.store.get('t');
if (list.length === 0) {
vecList.innerHTML = '<div class="vec-empty">No vectors yet. Add one above or choose a preset.</div>';
return;
}
vecList.innerHTML = '';
for (const v of list) {
const ev = this.vectors.evaluateDiscrete(v, t);
const row = document.createElement('div');
row.className = `vec-item${v.visible ? '' : ' hidden-vec'}`;
row.innerHTML = `
<span class="vec-swatch" style="background:${v.color}"></span>
<div class="vec-meta">
<div class="vec-name">${v.label}</div>
<div class="vec-coords">(${ev.vx.toFixed(2)}, ${ev.vy.toFixed(2)}, ${ev.vz.toFixed(2)}) |v|=${ev.mag.toFixed(2)}</div>
</div>
<div class="vec-actions">
<button type="button" class="vec-icon-btn" data-act="toggle" title="Toggle visibility">${v.visible ? '●' : '○'}</button>
<button type="button" class="vec-icon-btn danger" data-act="del" title="Remove vector">×</button>
</div>
`;
row.querySelector('[data-act="toggle"]').addEventListener('click', () => {
this.vectors.toggleVector(v.id);
renderVectorList();
bumpRev();
});
row.querySelector('[data-act="del"]').addEventListener('click', () => {
this.vectors.removeVector(v.id);
renderVectorList();
bumpRev();
});
vecList.appendChild(row);
}
};
this._renderVectorList = renderVectorList;

showVectorsToggle.addEventListener('change', () => {
this.store.set({ showVectors: showVectorsToggle.checked });
});

showSurfaceToggle.addEventListener('change', () => {
this.store.set({ showSurface: showSurfaceToggle.checked });
});

vectorModeSeg.querySelectorAll('button').forEach(btn => {
btn.addEventListener('click', () => {
const mode = btn.dataset.mode;
vectorModeSeg.querySelectorAll('button').forEach(b => b.classList.toggle('active', b === btn));
discreteCard.style.display = mode === 'discrete' ? '' : 'none';
fieldCard.style.display = mode === 'field' ? '' : 'none';
gradCard.style.display = mode === 'gradient' ? '' : 'none';
if (mode === 'gradient') ensureVectorsVisible();
this.store.set({ vectorMode: mode });
});
});

addBtn.addEventListener('click', () => {
try {
this.vectors.addVector(
labelInput.value,
vxInput.value,
vyInput.value,
vzInput.value,
oxInput.value,
oyInput.value,
ozInput.value,
colorInput.value
);
vecErr.classList.remove('visible');
ensureVectorsVisible();
renderVectorList();
bumpRev();
this.showToast(`Added vector "${labelInput.value || 'v'}"`);
} catch (err) {
vecErr.textContent = err.message;
vecErr.classList.add('visible');
}
});

clearBtn.addEventListener('click', () => {
this.vectors.clearVectors();
renderVectorList();
bumpRev();
});

projToggle.addEventListener('change', () => {
this.store.set({ vectorShowProj: projToggle.checked });
});

document.querySelectorAll('#vecDiscretePresets .preset-btn').forEach(btn => {
btn.addEventListener('click', () => {
this.vectors.applyDiscretePreset(btn.dataset.vpreset);
ensureVectorsVisible();
renderVectorList();
bumpRev();
});
});

const applyFieldInputs = () => {
try {
this.vectors.setFieldExprs(vfFx.value, vfFy.value, vfFz.value);
vfErr.classList.remove('visible');
bumpRev();
} catch (err) {
vfErr.textContent = err.message;
vfErr.classList.add('visible');
}
};
vfFx.addEventListener('input', applyFieldInputs);
vfFy.addEventListener('input', applyFieldInputs);
vfFz.addEventListener('input', applyFieldInputs);

vfDensitySlider.addEventListener('input', () => {
const d = parseInt(vfDensitySlider.value, 10);
vfDensityVal.textContent = `${d} × ${d} × ${d} (${(d * d * d).toLocaleString()})`;
this.store.set({ vfDensity: d });
});

vfScaleSlider.addEventListener('input', () => {
const sc = parseFloat(vfScaleSlider.value);
vfScaleVal.textContent = `${sc.toFixed(1)}×`;
this.store.set({ vfScale: sc });
});

vfNormToggle.addEventListener('change', () => {
this.store.set({ vfNormalize: vfNormToggle.checked });
});

gradDensitySlider.addEventListener('input', () => {
const d = parseInt(gradDensitySlider.value, 10);
gradDensityVal.textContent = `${d} × ${d} (${(d * d).toLocaleString()})`;
this.store.set({ gradDensity: d });
});

gradScaleSlider.addEventListener('input', () => {
const sc = parseFloat(gradScaleSlider.value);
gradScaleVal.textContent = `${sc.toFixed(2)}×`;
this.store.set({ gradScale: sc });
});

gradOnSurfaceToggle.addEventListener('change', () => {
this.store.set({ gradOnSurface: gradOnSurfaceToggle.checked });
});

gradNormToggle.addEventListener('change', () => {
this.store.set({ gradNormalize: gradNormToggle.checked });
});

document.querySelectorAll('#vecFieldPresets .preset-btn').forEach(btn => {
btn.addEventListener('click', () => {
const p = this.vectors.applyFieldPreset(btn.dataset.fpreset);
vfFx.value = p.fx;
vfFy.value = p.fy;
vfFz.value = p.fz;
vfErr.classList.remove('visible');
ensureVectorsVisible();
bumpRev();
});
});

// Refresh live evaluated magnitudes on HUD ticks when discrete vectors are active
this.bus.on('hud:stats', () => {
if (this.store.get('showVectors') && this.store.get('vectorMode') === 'discrete' && this.vectors.discreteVectors.length > 0) {
renderVectorList();
}
});

renderVectorList();
}

bindPanelControls() {
const appShell = document.querySelector('.app-shell');
const pinBtn = document.getElementById('pinPanelBtn');
const hideBtn = document.getElementById('hidePanelBtn');
const showBtn = document.getElementById('showPanelBtn');
const glCanvas = document.getElementById('glCanvas');
if (!appShell || !pinBtn || !hideBtn || !showBtn) return;

const syncPanelUI = () => {
const hidden = Boolean(this.store.get('panelHidden'));
const pinned = this.store.get('panelPinned') !== false;

appShell.classList.toggle('panel-hidden', hidden);
appShell.classList.toggle('panel-unpinned', !pinned);

pinBtn.classList.toggle('active', pinned);
pinBtn.setAttribute('aria-pressed', String(pinned));
pinBtn.title = pinned ? 'Unpin panel (float over viewport)' : 'Pin panel (dock beside viewport)';
showBtn.style.display = hidden ? 'inline-flex' : 'none';
};

pinBtn.addEventListener('click', () => {
const nextPinned = !(this.store.get('panelPinned') !== false);
this.store.set({ panelPinned: nextPinned, panelHidden: false });
this.showToast(nextPinned ? 'Panel pinned' : 'Panel unpinned (auto-hides on canvas click)');
});

hideBtn.addEventListener('click', () => {
this.store.set({ panelHidden: true });
});

showBtn.addEventListener('click', () => {
this.store.set({ panelHidden: false });
});

// When unpinned, interacting with the 3D viewport auto-hides the floating panel
glCanvas.addEventListener('pointerdown', () => {
if (this.store.get('panelPinned') === false && !this.store.get('panelHidden')) {
this.store.set({ panelHidden: true });
}
});

this.bus.on('state:panelHidden', syncPanelUI);
this.bus.on('state:panelPinned', syncPanelUI);
syncPanelUI();
}

bindViewportInteractions() {
const viewport = document.getElementById('viewport');
const canvas = document.getElementById('glCanvas');
const camBtns = document.querySelectorAll('#cameraToolbar .cam-btn');
const autoSpinBtn = document.getElementById('autoSpinBtn');
const probeToggleBtn = document.getElementById('probeToggleBtn');
const pngExportBtn = document.getElementById('pngExportBtn');

const ro = new ResizeObserver((entries) => {
for (const entry of entries) {
const { width, height } = entry.contentRect;
if (width > 0 && height > 0) {
this.renderer.resize(width, height);
}
}
});
ro.observe(viewport);

camBtns.forEach(btn => {
btn.addEventListener('click', () => {
const v = btn.dataset.view;
if (v === 'auto') {
this.store.set({ autoSpin: !this.store.get('autoSpin') });
} else {
if (this.camera.povMode) this.anim.exitBallPov();
if (this.camera.freeMode) this.anim.exitFreeCam();
this.camera.setPreset(v);
}
});
});

this.bus.on('state:autoSpin', (on) => {
autoSpinBtn.classList.toggle('active', on);
});

const setProbe = (on) => {
this.probe.enabled = on;
if (!on) { this.probe.hit = null; this.probe.meshGeometry = null; this.probe.vectorHit = null; }
probeToggleBtn.classList.toggle('active', on);
canvas.classList.toggle('probe-cursor', on);
this.store.set({ probeEnabled: on });
};
probeToggleBtn.addEventListener('click', () => setProbe(!this.probe.enabled));
this._setProbe = setProbe;

pngExportBtn.addEventListener('click', () => {
this.exporter.exportPNG();
this.showToast('High-res PNG downloaded');
});

const pourBallsBtn = document.getElementById('pourBallsBtn');
const clearBallsBtn = document.getElementById('clearBallsBtn');
const clearBallsLabel = document.getElementById('clearBallsLabel');

const syncBallsUI = (count) => {
if (clearBallsBtn) clearBallsBtn.style.display = count > 0 ? 'inline-flex' : 'none';
if (clearBallsLabel) clearBallsLabel.textContent = `Clear (${count})`;
if (pourBallsBtn) pourBallsBtn.classList.toggle('active', count > 0);
};

if (pourBallsBtn) {
pourBallsBtn.addEventListener('click', () => {
this.anim.pourBalls();
});
}
if (clearBallsBtn) {
clearBallsBtn.addEventListener('click', () => {
this.anim.clearBalls();
});
}
this.bus.on('balls:change', ({ count }) => syncBallsUI(count));
syncBallsUI(0);

const ballPovBtn = document.getElementById('ballPovBtn');
const ballPovLabel = document.getElementById('ballPovLabel');
const nextBallBtn = document.getElementById('nextBallBtn');
const nextBallLabel = document.getElementById('nextBallLabel');
const povStabilizerBtn = document.getElementById('povStabilizerBtn');
const povStabilizerLabel = document.getElementById('povStabilizerLabel');
const freeCamBtn = document.getElementById('freeCamBtn');
const freeCamLabel = document.getElementById('freeCamLabel');
const freeFovSelect = document.getElementById('freeFovSelect');
const freeDemoBtn = document.getElementById('freeDemoBtn');
const freeDemoLabel = document.getElementById('freeDemoLabel');
const freeDemoNextBtn = document.getElementById('freeDemoNextBtn');
const freeDemoNextLabel = document.getElementById('freeDemoNextLabel');

const syncPovUI = ({ active, index, total, stabilized = true }) => {
if (ballPovBtn) ballPovBtn.classList.toggle('active', Boolean(active));
if (ballPovLabel) {
ballPovLabel.innerHTML = active
? 'Exit PO<span class="shortcut-key">V</span>'
: 'Ball PO<span class="shortcut-key">V</span>';
}
if (nextBallBtn) nextBallBtn.style.display = active && total > 1 ? 'inline-flex' : 'none';
if (nextBallLabel && active) nextBallLabel.textContent = `Ball #${index}/${total} »`;
if (povStabilizerBtn) {
povStabilizerBtn.style.display = active ? 'inline-flex' : 'none';
povStabilizerBtn.classList.toggle('active', Boolean(stabilized));
}
if (povStabilizerLabel) {
povStabilizerLabel.textContent = stabilized ? 'Stabilizer: ON' : 'Stabilizer: OFF';
}
};

const syncFreeCamUI = ({ active, fovDeg = 125, demoActive = false, demoLabel = '' }) => {
if (freeCamBtn) freeCamBtn.classList.toggle('active', Boolean(active));
if (freeCamLabel) {
freeCamLabel.innerHTML = active
? 'Exit <span class="shortcut-key">F</span>ree'
: '<span class="shortcut-key">F</span>ree Cam';
}
if (freeFovSelect) {
freeFovSelect.style.display = active ? 'inline-block' : 'none';
freeFovSelect.value = String(fovDeg);
}
if (freeDemoBtn) {
freeDemoBtn.style.display = active ? 'inline-flex' : 'none';
freeDemoBtn.classList.toggle('active', Boolean(active && demoActive));
}
if (freeDemoLabel) {
freeDemoLabel.innerHTML = active && demoActive
? '<span class="shortcut-key">C</span>inema: ON'
: '<span class="shortcut-key">C</span>inema Demo';
}
if (freeDemoNextBtn) {
freeDemoNextBtn.style.display = active && demoActive ? 'inline-flex' : 'none';
}
if (freeDemoNextLabel && demoActive) {
freeDemoNextLabel.textContent = demoLabel ? `${demoLabel} »` : 'Next Cam »';
}
};

if (ballPovBtn) {
ballPovBtn.addEventListener('click', () => {
const entered = this.anim.toggleBallPov();
if (entered) {
this.showToast('Ball POV active (Stabilizer ON) — drag to aim, Esc or V to exit');
}
});
}
if (nextBallBtn) {
nextBallBtn.addEventListener('click', () => {
this.anim.nextPovBall();
});
}
if (povStabilizerBtn) {
povStabilizerBtn.addEventListener('click', () => {
const on = this.anim.togglePovStabilized();
this.showToast(on ? 'Stabilizer ON — steady locked heading' : 'Stabilizer OFF — follows ball velocity');
});
}
if (freeCamBtn) {
freeCamBtn.addEventListener('click', () => {
const entered = this.anim.toggleFreeCam();
if (entered) {
this.showToast('Free Cam active (125°) — drag to look, WASD + Q/E to roam, or click Cinema Demo (C)');
}
});
}
if (freeFovSelect) {
freeFovSelect.addEventListener('change', () => {
const deg = parseInt(freeFovSelect.value, 10);
const applied = this.anim.setFreeFovDeg(deg);
this.showToast(`Free Cam viewing angle: ${applied}°${applied > 135 ? ' (Fisheye)' : ''}`);
});
}
if (freeDemoBtn) {
freeDemoBtn.addEventListener('click', () => {
const on = this.anim.toggleFreeDemo();
this.showToast(on ? 'Cinema Demo active — automated surface replay tour (N for next angle, WASD to take over)' : 'Cinema Demo stopped — manual Free Cam');
});
}
if (freeDemoNextBtn) {
freeDemoNextBtn.addEventListener('click', () => {
const shot = this.anim.nextFreeDemoShot();
if (shot) this.showToast(`Replay angle: ${shot.label}`);
});
}
this.bus.on('pov:change', (info) => syncPovUI(info));
this.bus.on('free:change', (info) => syncFreeCamUI(info));
syncPovUI({ active: false, index: 0, total: 0, stabilized: true });
syncFreeCamUI({ active: false, fovDeg: 125, demoActive: false, demoLabel: '' });

const ballCountSlider = document.getElementById('ballCountSlider');
const ballCountValLabel = document.getElementById('ballCountValLabel');
const ballRadiusSlider = document.getElementById('ballRadiusSlider');
const ballRadiusValLabel = document.getElementById('ballRadiusValLabel');
const ballMassSlider = document.getElementById('ballMassSlider');
const ballMassValLabel = document.getElementById('ballMassValLabel');
const ballFrictionSlider = document.getElementById('ballFrictionSlider');
const ballFrictionValLabel = document.getElementById('ballFrictionValLabel');
const ballColorModeSeg = document.getElementById('ballColorModeSeg');
const ballCustomColorRow = document.getElementById('ballCustomColorRow');
const ballColorInput = document.getElementById('ballColorInput');

if (ballCountSlider) {
ballCountSlider.addEventListener('input', () => {
const v = parseInt(ballCountSlider.value, 10);
if (ballCountValLabel) ballCountValLabel.textContent = String(v);
this.store.set({ ballCount: v });
});
}
if (ballRadiusSlider) {
ballRadiusSlider.addEventListener('input', () => {
const v = parseFloat(ballRadiusSlider.value);
if (ballRadiusValLabel) ballRadiusValLabel.textContent = v.toFixed(2);
this.store.set({ ballRadius: v });
});
}
if (ballMassSlider) {
ballMassSlider.addEventListener('input', () => {
const v = parseFloat(ballMassSlider.value);
if (ballMassValLabel) ballMassValLabel.textContent = v.toFixed(1);
this.store.set({ ballMass: v });
});
}
if (ballFrictionSlider) {
ballFrictionSlider.addEventListener('input', () => {
const v = parseFloat(ballFrictionSlider.value);
if (ballFrictionValLabel) ballFrictionValLabel.textContent = v.toFixed(2);
this.store.set({ ballFriction: v });
});
}
if (ballColorModeSeg) {
ballColorModeSeg.querySelectorAll('button').forEach(btn => {
btn.addEventListener('click', () => {
ballColorModeSeg.querySelectorAll('button').forEach(b => b.classList.toggle('active', b === btn));
const mode = btn.dataset.ballColorMode;
if (ballCustomColorRow) ballCustomColorRow.style.display = mode === 'single' ? '' : 'none';
this.store.set({ ballColorMode: mode });
});
});
}
if (ballColorInput) {
ballColorInput.addEventListener('input', () => {
this.store.set({ ballColor: ballColorInput.value });
});
}

let dragMode = null;
let lastX = 0, lastY = 0;
const activePointers = new Map();
let lastPinchDist = null;

const updateProbeCoords = (clientX, clientY) => {
const rect = canvas.getBoundingClientRect();
if (rect.width <= 0 || rect.height <= 0) return;
const nx = ((clientX - rect.left) / rect.width) * 2 - 1;
const ny = 1 - ((clientY - rect.top) / rect.height) * 2;
this.probe.pointerNorm = { nx, ny };
};

canvas.addEventListener('contextmenu', e => e.preventDefault());

canvas.addEventListener('pointerdown', (e) => {
canvas.setPointerCapture(e.pointerId);
activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
if (activePointers.size === 1) {
dragMode = (e.button === 2 || e.shiftKey) ? 'pan' : 'orbit';
lastX = e.clientX;
lastY = e.clientY;
if (this.probe.enabled) updateProbeCoords(e.clientX, e.clientY);
} else if (activePointers.size === 2) {
const pts = Array.from(activePointers.values());
lastPinchDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
dragMode = 'pinch';
}
});

canvas.addEventListener('pointermove', (e) => {
if (this.probe.enabled) updateProbeCoords(e.clientX, e.clientY);

if (!activePointers.has(e.pointerId)) return;
activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

if (dragMode === 'pinch' && activePointers.size === 2) {
const pts = Array.from(activePointers.values());
const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
if (lastPinchDist && dist > 1) {
this.camera.zoom(lastPinchDist / dist);
}
lastPinchDist = dist;
return;
}

const dx = e.clientX - lastX;
const dy = e.clientY - lastY;
lastX = e.clientX;
lastY = e.clientY;

if (dragMode === 'orbit') {
this.camera.orbit(-dx * 0.0075, -dy * 0.0075);
} else if (dragMode === 'pan') {
this.camera.pan(dx, dy);
}
});

const endPointer = (e) => {
activePointers.delete(e.pointerId);
if (activePointers.size === 0) {
dragMode = null;
lastPinchDist = null;
} else if (activePointers.size === 1) {
const pt = Array.from(activePointers.values())[0];
lastX = pt.x; lastY = pt.y;
dragMode = 'orbit';
lastPinchDist = null;
}
};

canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);
canvas.addEventListener('pointerleave', () => {
if (activePointers.size === 0) this.probe.pointerNorm = null;
});

canvas.addEventListener('wheel', (e) => {
e.preventDefault();
const factor = Math.exp(e.deltaY * 0.0011);
this.camera.zoom(factor);
}, { passive: false });
}

bindHud() {
document.getElementById('hudGlVer').textContent = this.renderer.isWebGL2 ? 'WebGL2' : 'WebGL1';
const fpsEl = document.getElementById('hudFps');
const vertsEl = document.getElementById('hudVerts');
const tEl = document.getElementById('hudT');
const lapRangeEl = document.getElementById('laplacianRangeLabel');

this.bus.on('hud:stats', ({ fps, verts, t, surfaceMode, lapMin, lapMax }) => {
fpsEl.textContent = fps;
vertsEl.textContent = verts.toLocaleString();
tEl.textContent = t.toFixed(2);
if (lapRangeEl && (surfaceMode === 'laplacian-surface' || surfaceMode === 'laplacian-color' || surfaceMode === 'both')) {
if (Number.isFinite(lapMin) && Number.isFinite(lapMax)) {
lapRangeEl.textContent = `[${lapMin.toFixed(2)}, ${lapMax.toFixed(2)}]`;
}
}
});
}

bindSessionControls() {
const saveBtn = document.getElementById('saveSessionBtn');
const loadBtn = document.getElementById('loadSessionBtn');
const loadInput = document.getElementById('loadSessionInput');
const resetBtn = document.getElementById('resetSessionBtn');

if (saveBtn) {
saveBtn.addEventListener('click', () => {
const payload = SessionManager.exportSession(this.store.state, this.vectors, ColorPalettes.getCustomStops());
const json = JSON.stringify(payload, null, 2);
const blob = new Blob([json], { type: 'application/json' });
const url = URL.createObjectURL(blob);
const a = document.createElement('a');
a.href = url;
a.download = '3d-math-plotter-session.json';
document.body.appendChild(a);
a.click();
a.remove();
URL.revokeObjectURL(url);
this.showToast('Session settings downloaded');
});
}

if (loadBtn && loadInput) {
loadBtn.addEventListener('click', () => {
loadInput.value = '';
loadInput.click();
});
loadInput.addEventListener('change', async () => {
const file = loadInput.files && loadInput.files[0];
if (!file) return;
try {
const text = await file.text();
const { statePatch, customPaletteStops, vectorsData } = SessionManager.parseSession(text, MathEngine.PRESETS[0].expr);
this.math.compile(statePatch.equation);
ColorPalettes.setCustomStops(customPaletteStops);
if (this.vectors && vectorsData) {
this.vectors.loadSessionData(vectorsData);
}
this.store.set({
...statePatch,
vectorRev: (this.store.get('vectorRev') || 0) + 1,
customPaletteRev: (this.store.get('customPaletteRev') || 0) + 1
});
this.syncAllControlsFromStore(customPaletteStops, true);
this.showToast('Session settings loaded');
} catch (err) {
this.showToast(`Load failed: ${err && err.message ? err.message : 'Invalid file'}`);
}
});
}

if (resetBtn) {
resetBtn.addEventListener('click', () => {
const defaults = createDefaultState(MathEngine.PRESETS[0].expr);
const defaultStops = DEFAULT_CUSTOM_PALETTE_STOPS.map(([p, rgb]) => [p, [...rgb]]);
this.math.compile(defaults.equation);
ColorPalettes.setCustomStops(defaultStops);
if (this.vectors && typeof this.vectors.resetToDefaults === 'function') {
this.vectors.resetToDefaults();
}
if (this.anim && typeof this.anim.clearBalls === 'function') {
this.anim.clearBalls();
}
if (this.camera && typeof this.camera.setPreset === 'function') {
this.camera.setPreset('iso');
}
this.store.set({
...defaults,
vectorRev: (this.store.get('vectorRev') || 0) + 1,
customPaletteRev: (this.store.get('customPaletteRev') || 0) + 1
});
this.syncAllControlsFromStore(defaultStops, false);
this.showToast('Settings reset to defaults');
});
}
}

syncAllControlsFromStore(customStops = null, customInitialized = true) {
const st = this.store.state;
const setVal = (id, val) => { const el = document.getElementById(id); if (el) el.value = String(val); };
const setText = (id, txt) => { const el = document.getElementById(id); if (el) el.textContent = txt; };
const setChecked = (id, val) => { const el = document.getElementById(id); if (el) el.checked = Boolean(val); };
const setSeg = (id, attr, val) => {
const root = document.getElementById(id);
if (!root) return;
root.querySelectorAll('button').forEach((b) => b.classList.toggle('active', b.dataset[attr] === val));
};

// 1. Equation & Domain
const eqInput = document.getElementById('equationInput');
if (eqInput) {
eqInput.value = st.equation;
const matchedPreset = MathEngine.PRESETS.find((p) => p.expr === st.equation);
this._applyEquation(st.equation, matchedPreset ? matchedPreset.id : null);
}
setVal('xMinInput', st.xMin);
setVal('xMaxInput', st.xMax);
setVal('yMinInput', st.yMin);
setVal('yMaxInput', st.yMax);

// 2. Animate
const tSlider = document.getElementById('tSlider');
if (tSlider) {
tSlider.min = String(st.tMin);
tSlider.max = String(st.tMax);
tSlider.value = String(st.t);
}
setText('tValLabel', Number(st.t).toFixed(2));
setVal('speedSlider', st.speed);
setText('speedValLabel', `${Number(st.speed).toFixed(1)}×`);
setVal('tMinInput', st.tMin);
setVal('tMaxInput', st.tMax);
setSeg('loopModeSeg', 'loop', st.loopMode);
const sidebarPlayBtn = document.getElementById('sidebarPlayBtn');
if (sidebarPlayBtn) sidebarPlayBtn.textContent = st.playing ? '❚❚ Pause' : '▶ Play';

// 3. Display & Custom Palette
setVal('renderStyleSelect', st.renderStyle);
setVal('surfaceMaterialSelect', st.surfaceMaterial || 'phong');
const reflVal = Number.isFinite(st.materialReflectivity) ? st.materialReflectivity : 0.6;
setVal('reflectivitySlider', reflVal);
setText('reflectivityValLabel', `${Math.round(reflVal * 100)}%`);
const iorVal = Number.isFinite(st.materialIor) ? st.materialIor : 1.52;
setVal('iorSlider', iorVal);
setText('iorValLabel', Number(iorVal).toFixed(2));
const thickVal = Number.isFinite(st.surfaceThickness) ? st.surfaceThickness : 0;
setVal('thicknessSlider', thickVal);
setText('thicknessValLabel', `${thickVal} cm`);
const iorRowEl = document.getElementById('iorRow');
if (iorRowEl) iorRowEl.style.display = (st.surfaceMaterial || 'phong') === 'glass' ? '' : 'none';
setVal('resSlider', st.resolution);
setText('resValLabel', `${st.resolution} × ${st.resolution}`);
setVal('opacitySlider', st.opacity);
setText('opacityValLabel', `${Math.round(st.opacity * 100)}%`);
setVal('lightSlider', st.lighting);
setText('lightValLabel', `${Math.round(st.lighting * 100)}%`);
setVal('zScaleSlider', st.zScale);
setText('zScaleValLabel', `${Number(st.zScale).toFixed(1)}×`);
setChecked('showAxesToggle', st.showAxes);
setChecked('showGridToggle', st.showGrid);
setSeg('themeSeg', 'theme', st.theme);
const viewport = document.getElementById('viewport');
if (viewport) viewport.classList.toggle('light-theme', st.theme === 'light');
const autoSpinBtn = document.getElementById('autoSpinBtn');
if (autoSpinBtn) autoSpinBtn.classList.toggle('active', Boolean(st.autoSpin));

setSeg('surfaceModeSeg', 'surfaceMode', st.surfaceMode);
setChecked('laplacianSymmetricToggle', st.laplacianSymmetric);
setVal('laplacianRenderStyleSelect', st.laplacianRenderStyle);
setVal('laplacianColormapSelect', st.laplacianColormap);
const lapSwatch = document.getElementById('laplacianPaletteSwatch');
if (lapSwatch) lapSwatch.style.background = ColorPalettes.toCssGradient(st.laplacianColormap);
setVal('laplacianOpacitySlider', st.laplacianOpacity);
setText('laplacianOpacityValLabel', `${Math.round(st.laplacianOpacity * 100)}%`);
const vis = getVisibleSurfaceControls(st.surfaceMode);
const setDisp = (id, show) => { const el = document.getElementById(id); if (el) el.style.display = show ? '' : 'none'; };
setDisp('laplacianSymRow', vis.showLaplacianSymmetric);
setDisp('laplacianRenderStyleRow', vis.showLaplacianStyle);
setDisp('laplacianColormapRow', vis.showLaplacianColormap);
setDisp('laplacianOpacityRow', vis.showLaplacianOpacity);
setDisp('primaryRenderStyleRow', vis.showPrimaryStyle);
setDisp('primaryColormapRow', vis.showPrimaryColormap);
setDisp('primaryOpacityRow', vis.showPrimaryOpacity);

if (this._syncCustomPaletteUI) {
this._syncCustomPaletteUI(customStops || ColorPalettes.getCustomStops(), st.colormap, customInitialized);
}

// Gravity balls
setVal('ballCountSlider', st.ballCount);
setText('ballCountValLabel', String(st.ballCount));
setVal('ballRadiusSlider', st.ballRadius);
setText('ballRadiusValLabel', Number(st.ballRadius).toFixed(2));
setVal('ballMassSlider', st.ballMass);
setText('ballMassValLabel', Number(st.ballMass).toFixed(1));
setVal('ballFrictionSlider', st.ballFriction);
setText('ballFrictionValLabel', Number(st.ballFriction).toFixed(2));
setSeg('ballColorModeSeg', 'ballColorMode', st.ballColorMode);
setVal('ballColorInput', st.ballColor);
setDisp('ballCustomColorRow', st.ballColorMode === 'single');

// 4. Vectors
setChecked('showVectorsToggle', st.showVectors);
setChecked('showSurfaceToggle', st.showSurface !== false);
setSeg('vectorModeSeg', 'mode', st.vectorMode);
setDisp('vecDiscreteCard', st.vectorMode === 'discrete');
setDisp('vecFieldCard', st.vectorMode === 'field');
setDisp('vecGradCard', st.vectorMode === 'gradient');
setChecked('vecProjToggle', st.vectorShowProj);
setVal('vfDensitySlider', st.vfDensity);
setText('vfDensityVal', `${st.vfDensity} × ${st.vfDensity} × ${st.vfDensity} (${st.vfDensity ** 3})`);
setVal('vfScaleSlider', st.vfScale);
setText('vfScaleVal', `${Number(st.vfScale).toFixed(1)}×`);
setChecked('vfNormToggle', st.vfNormalize);
setVal('gradDensitySlider', st.gradDensity);
setText('gradDensityVal', `${st.gradDensity} × ${st.gradDensity} (${st.gradDensity ** 2})`);
setVal('gradScaleSlider', st.gradScale);
setText('gradScaleVal', `${Number(st.gradScale).toFixed(2)}×`);
setChecked('gradNormToggle', st.gradNormalize);
setChecked('gradOnSurfaceToggle', st.gradOnSurface);
if (this.vectors) {
setVal('vfFxInput', this.vectors.fieldExprs.fx);
setVal('vfFyInput', this.vectors.fieldExprs.fy);
setVal('vfFzInput', this.vectors.fieldExprs.fz);
if (this._renderVectorList) this._renderVectorList();
}
}

syncInitialUI() {
const eqInput = document.getElementById('equationInput');
eqInput.value = this.store.get('equation');
this._applyEquation(eqInput.value, 'ripple');
}
}
