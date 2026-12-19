export class KeyboardController {
static TEXT_INPUT_TYPES = new Set(['text', 'number', 'search', 'email', 'password', 'url', 'tel']);

constructor(store, anim, camera, ui) {
this.store = store;
this.anim = anim;
this.camera = camera;
this.ui = ui;
window.addEventListener('keydown', (e) => this.onKeyDown(e), true);
}

static shouldIgnoreTarget(target) {
if (!target) return false;
if (target.isContentEditable) return true;
const tag = target.tagName ? target.tagName.toUpperCase() : '';
if (tag === 'TEXTAREA') return true;
if (tag === 'INPUT') {
const type = (target.type || 'text').toLowerCase();
return KeyboardController.TEXT_INPUT_TYPES.has(type);
}
return false;
}

pulse(el) {
if (!el) return;
el.classList.remove('kbd-pulse');
void el.offsetWidth;
el.classList.add('kbd-pulse');
setTimeout(() => el.classList.remove('kbd-pulse'), 160);
}

onKeyDown(e) {
if (e.ctrlKey || e.metaKey || e.altKey) return;
if (KeyboardController.shouldIgnoreTarget(e.target)) {
return;
}

if (e.code === 'Space') {
e.preventDefault();
const next = !this.store.get('playing');
this.store.set({ playing: next });
this.pulse(document.getElementById(next ? 'vpPlayBtn' : 'vpPauseBtn'));
return;
}
if (e.code === 'ArrowLeft') {
e.preventDefault();
this.anim.stepTime(-1);
this.pulse(document.getElementById('vpStepBackBtn'));
return;
}
if (e.code === 'ArrowRight') {
e.preventDefault();
this.anim.stepTime(1);
this.pulse(document.getElementById('vpStepFwdBtn'));
return;
}

if (e.code === 'Escape' && this.camera.povMode) {
e.preventDefault();
this.anim.exitBallPov();
return;
}

const key = e.key.toLowerCase();
const viewMap = { i: 'iso', t: 'top', s: 'side', r: 'reset' };
if (viewMap[key]) {
e.preventDefault();
if (this.camera.povMode) this.anim.exitBallPov();
this.camera.setPreset(viewMap[key]);
this.pulse(document.querySelector(`#cameraToolbar .cam-btn[data-view="${viewMap[key]}"]`));
return;
}
if (key === 'a') {
e.preventDefault();
this.store.set({ autoSpin: !this.store.get('autoSpin') });
this.pulse(document.getElementById('autoSpinBtn'));
return;
}
if (key === 'p') {
e.preventDefault();
this.ui._setProbe(!this.store.get('probeEnabled'));
this.pulse(document.getElementById('probeToggleBtn'));
return;
}
if (key === 'b') {
e.preventDefault();
this.anim.pourBalls();
this.pulse(document.getElementById('pourBallsBtn'));
return;
}
if (key === 'v') {
e.preventDefault();
this.anim.toggleBallPov();
this.pulse(document.getElementById('ballPovBtn'));
}
}
}
