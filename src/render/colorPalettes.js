/* =========================================================================
4. COLOR PALETTES (INCLUDING FLIR IRONBOW THERMAL)
========================================================================= */
export class ColorPalettes {
static MAPS = {
viridis: [
[0.0, [68, 1, 84]],
[0.25, [59, 82, 139]],
[0.5, [33, 145, 140]],
[0.75, [94, 201, 98]],
[1.0, [253, 231, 37]]
],
thermal: [
[0.0, [5, 2, 20]], // #050214
[0.22, [43, 10, 94]], // #2b0a5e
[0.45, [158, 25, 100]], // #9e1964
[0.68, [232, 74, 28]], // #e84a1c
[0.88, [252, 184, 20]], // #fcb814
[1.0, [255, 254, 242]] // #fffef2
],
plasma: [
[0.0, [13, 8, 135]],
[0.25, [126, 3, 168]],
[0.5, [204, 71, 120]],
[0.75, [248, 149, 64]],
[1.0, [240, 249, 33]]
],
inferno: [
[0.0, [0, 0, 4]],
[0.25, [87, 16, 110]],
[0.5, [188, 55, 84]],
[0.75, [249, 142, 9]],
[1.0, [252, 255, 164]]
],
ocean: [
[0.0, [7, 25, 82]],
[0.33, [11, 102, 106]],
[0.66, [53, 162, 159]],
[1.0, [151, 254, 237]]
],
rainbow: [
[0.0, [79, 70, 229]],
[0.25, [14, 165, 233]],
[0.5, [34, 197, 94]],
[0.75, [250, 204, 21]],
[1.0, [239, 68, 68]]
],
custom: [
[0.0, [30, 64, 175]],
[0.5, [16, 185, 129]],
[1.0, [250, 204, 21]]
]
};

static hexToRgb(hex) {
const clean = String(hex || '#000000').replace('#', '').trim();
const full = clean.length === 3
? clean.split('').map((c) => c + c).join('')
: clean.padEnd(6, '0').slice(0, 6);
const n = parseInt(full, 16);
if (!Number.isFinite(n)) return [0, 0, 0];
return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

static rgbToHex(rgb) {
const toHex = (v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
return `#${toHex(rgb[0])}${toHex(rgb[1])}${toHex(rgb[2])}`;
}

static normalizeStops(stops) {
if (!Array.isArray(stops) || stops.length < 2) {
return ColorPalettes.MAPS.custom.map(([p, rgb]) => [p, [...rgb]]);
}
return stops
.map(([p, rgb]) => [
Math.max(0, Math.min(1, Number(p) || 0)),
[
Math.max(0, Math.min(255, Math.round(rgb[0] || 0))),
Math.max(0, Math.min(255, Math.round(rgb[1] || 0))),
Math.max(0, Math.min(255, Math.round(rgb[2] || 0)))
]
])
.sort((a, b) => a[0] - b[0]);
}

static setCustomStops(stops) {
ColorPalettes.MAPS.custom = ColorPalettes.normalizeStops(stops);
return ColorPalettes.MAPS.custom;
}

static getCustomStops() {
return ColorPalettes.MAPS.custom.map(([p, rgb]) => [p, [...rgb]]);
}

static sampleColor(name, u) {
const stops = ColorPalettes.MAPS[name] || ColorPalettes.MAPS.viridis;
const t = Math.max(0, Math.min(1, u));
if (t <= stops[0][0]) return [...stops[0][1]];
const last = stops[stops.length - 1];
if (t >= last[0]) return [...last[1]];
for (let j = 0; j < stops.length - 1; j++) {
const s0 = stops[j];
const s1 = stops[j + 1];
if (t >= s0[0] && t <= s1[0]) {
const span = Math.max(1e-6, s1[0] - s0[0]);
const f = (t - s0[0]) / span;
return [
Math.round(s0[1][0] + (s1[1][0] - s0[1][0]) * f),
Math.round(s0[1][1] + (s1[1][1] - s0[1][1]) * f),
Math.round(s0[1][2] + (s1[1][2] - s0[1][2]) * f)
];
}
}
return [...last[1]];
}

static buildTextureBytes(name, width = 256) {
const stops = ColorPalettes.MAPS[name] || ColorPalettes.MAPS.viridis;
const data = new Uint8Array(width * 4);
const first = stops[0];
const last = stops[stops.length - 1];
for (let i = 0; i < width; i++) {
const u = i / (width - 1);
let r;
let g;
let b;
if (u <= first[0]) {
[r, g, b] = first[1];
} else if (u >= last[0]) {
[r, g, b] = last[1];
} else {
let s0 = first;
let s1 = last;
for (let j = 0; j < stops.length - 1; j++) {
if (u >= stops[j][0] && u <= stops[j + 1][0]) {
s0 = stops[j];
s1 = stops[j + 1];
break;
}
}
const span = Math.max(1e-6, s1[0] - s0[0]);
const f = (u - s0[0]) / span;
r = Math.round(s0[1][0] + (s1[1][0] - s0[1][0]) * f);
g = Math.round(s0[1][1] + (s1[1][1] - s0[1][1]) * f);
b = Math.round(s0[1][2] + (s1[1][2] - s0[1][2]) * f);
}
data[i * 4 + 0] = r;
data[i * 4 + 1] = g;
data[i * 4 + 2] = b;
data[i * 4 + 3] = 255;
}
return data;
}

static toCssGradient(name) {
const stops = ColorPalettes.MAPS[name] || ColorPalettes.MAPS.viridis;
const parts = stops.map(([p, [r, g, b]]) => `rgb(${r},${g},${b}) ${(p * 100).toFixed(1)}%`);
return `linear-gradient(90deg, ${parts.join(', ')})`;
}
}
