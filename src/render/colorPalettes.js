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
]
};

static buildTextureBytes(name, width = 256) {
const stops = ColorPalettes.MAPS[name] || ColorPalettes.MAPS.viridis;
const data = new Uint8Array(width * 4);
for (let i = 0; i < width; i++) {
const u = i / (width - 1);
let s0 = stops[0];
let s1 = stops[stops.length - 1];
for (let j = 0; j < stops.length - 1; j++) {
if (u >= stops[j][0] && u <= stops[j + 1][0]) {
s0 = stops[j];
s1 = stops[j + 1];
break;
}
}
const span = Math.max(1e-6, s1[0] - s0[0]);
const f = (u - s0[0]) / span;
data[i * 4 + 0] = Math.round(s0[1][0] + (s1[1][0] - s0[1][0]) * f);
data[i * 4 + 1] = Math.round(s0[1][1] + (s1[1][1] - s0[1][1]) * f);
data[i * 4 + 2] = Math.round(s0[1][2] + (s1[1][2] - s0[1][2]) * f);
data[i * 4 + 3] = 255;
}
return data;
}

static toCssGradient(name) {
const stops = ColorPalettes.MAPS[name] || ColorPalettes.MAPS.viridis;
const parts = stops.map(([p, [r, g, b]]) => `rgb(${r},${g},${b}) ${(p * 100).toFixed(0)}%`);
return `linear-gradient(90deg, ${parts.join(', ')})`;
}
}
