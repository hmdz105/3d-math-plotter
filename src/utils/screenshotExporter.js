/* =========================================================================
9. HIGH-RESOLUTION PNG SCREENSHOT EXPORTER
========================================================================= */
export class ScreenshotExporter {
constructor(renderer, store) {
this.renderer = renderer;
this.store = store;
}

exportPNG() {
const r = this.renderer;
const gl = r.gl;
const origW = r.width;
const origH = r.height;
const origDpr = r.dpr;

const maxRB = gl.getParameter(gl.MAX_RENDERBUFFER_SIZE) || 4096;
const longest = Math.max(origW, origH, 1);
const targetLong = Math.min(2560, maxRB);
const scale = Math.max(2, targetLong / longest);
const outW = Math.min(maxRB, Math.round(origW * scale));
const outH = Math.min(maxRB, Math.round(origH * scale));
const hiDpr = outW / origW;

try {
r.resize(origW, origH, hiDpr);
r.render();

const outCanvas = document.createElement('canvas');
outCanvas.width = r.glCanvas.width;
outCanvas.height = r.glCanvas.height;
const ctx = outCanvas.getContext('2d');

ctx.fillStyle = this.store.get('theme') === 'light' ? '#f1f5f9' : '#070b14';
ctx.fillRect(0, 0, outCanvas.width, outCanvas.height);
ctx.drawImage(r.glCanvas, 0, 0);
ctx.drawImage(r.overlayCanvas, 0, 0);

const ts = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
const link = document.createElement('a');
link.download = `3d_plot_${ts}.png`;
link.href = outCanvas.toDataURL('image/png');
document.body.appendChild(link);
link.click();
document.body.removeChild(link);
} finally {
r.resize(origW, origH, origDpr);
r.render();
}
}
}
