import { ColorPalettes } from '../render/colorPalettes.js';

export const SESSION_FORMAT = '3d-math-plotter-session';
export const SESSION_SCHEMA_VERSION = 1;

export const DEFAULT_CUSTOM_PALETTE_STOPS = [
  [0.0, [30, 64, 175]],
  [0.5, [16, 185, 129]],
  [1.0, [250, 204, 21]],
];

export function createDefaultState(defaultExpr = 'sin(2*r - 2*t) / (1 + 0.35*r)') {
  return {
    equation: defaultExpr,
    t: 0,
    tMin: 0,
    tMax: 6.283,
    speed: 1.0,
    playing: true,
    loopMode: 'loop',
    renderStyle: 'surface-wire',
    surfaceMaterial: 'phong',
    materialReflectivity: 0.6,
    materialIor: 1.52,
    surfaceThickness: 0,
    colormap: 'viridis',
    resolution: 96,
    opacity: 1.0,
    lighting: 0.7,
    xMin: -5,
    xMax: 5,
    yMin: -5,
    yMax: 5,
    zScale: 1.0,
    showAxes: true,
    showGrid: true,
    theme: 'dark',
    autoSpin: false,
    probeEnabled: false,
    showSurface: true,
    surfaceMode: 'scalar',
    laplacianSymmetric: true,
    laplacianRenderStyle: 'mesh',
    laplacianOpacity: 0.80,
    laplacianColormap: 'thermal',
    showVectors: false,
    vectorMode: 'discrete',
    vectorShowProj: false,
    vfDensity: 8,
    vfScale: 0.8,
    vfNormalize: true,
    gradDensity: 14,
    gradScale: 0.85,
    gradNormalize: true,
    gradOnSurface: true,
    vectorRev: 0,
    customPaletteRev: 0,
    panelHidden: false,
    panelPinned: true,
    ballCount: 16,
    ballRadius: 0.11,
    ballMass: 1.0,
    ballFriction: 0.45,
    ballColorMode: 'multi',
    ballColor: '#38bdf8',
    showContours: false,
    contourLevels: 12,
    showCriticalPoints: false,
  };
}

function pickNum(val, fallback, min = -Infinity, max = Infinity) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function pickBool(val, fallback) {
  return typeof val === 'boolean' ? val : fallback;
}

function pickEnum(val, allowed, fallback) {
  return allowed.includes(val) ? val : fallback;
}

export class SessionManager {
  static exportSession(state, vectorEngine = null, customPaletteStops = null) {
    const stops = customPaletteStops
      ? ColorPalettes.normalizeStops(customPaletteStops)
      : ColorPalettes.getCustomStops();

    const fieldExprs = vectorEngine?.fieldExprs
      ? {
          fx: String(vectorEngine.fieldExprs.fx ?? '-y'),
          fy: String(vectorEngine.fieldExprs.fy ?? 'x'),
          fz: String(vectorEngine.fieldExprs.fz ?? '0.4*sin(t)'),
        }
      : { fx: '-y', fy: 'x', fz: '0.4*sin(t)' };

    const discreteVectors = Array.isArray(vectorEngine?.discreteVectors)
      ? vectorEngine.discreteVectors.map((v) => ({
          label: String(v.label ?? 'v'),
          vxExpr: String(v.vxExpr ?? '0'),
          vyExpr: String(v.vyExpr ?? '0'),
          vzExpr: String(v.vzExpr ?? '0'),
          oxExpr: String(v.oxExpr ?? '0'),
          oyExpr: String(v.oyExpr ?? '0'),
          ozExpr: String(v.ozExpr ?? '0'),
          color: String(v.color ?? '#38bdf8'),
          visible: v.visible !== false,
        }))
      : [];

    return {
      format: SESSION_FORMAT,
      schemaVersion: SESSION_SCHEMA_VERSION,
      savedAt: new Date().toISOString(),
      equation: {
        expression: String(state.equation ?? ''),
        xMin: state.xMin,
        xMax: state.xMax,
        yMin: state.yMin,
        yMax: state.yMax,
      },
      animate: {
        t: state.t,
        tMin: state.tMin,
        tMax: state.tMax,
        speed: state.speed,
        playing: Boolean(state.playing),
        loopMode: state.loopMode,
      },
      display: {
        showSurface: state.showSurface !== false,
        surfaceMode: state.surfaceMode,
        renderStyle: state.renderStyle,
        surfaceMaterial: state.surfaceMaterial || 'phong',
        materialReflectivity: state.materialReflectivity,
        materialIor: state.materialIor,
        surfaceThickness: state.surfaceThickness,
        colormap: state.colormap,
        customPaletteStops: stops,
        resolution: state.resolution,
        opacity: state.opacity,
        lighting: state.lighting,
        zScale: state.zScale,
        showAxes: Boolean(state.showAxes),
        showGrid: Boolean(state.showGrid),
        theme: state.theme,
        autoSpin: Boolean(state.autoSpin),
        laplacianSymmetric: Boolean(state.laplacianSymmetric),
        laplacianRenderStyle: state.laplacianRenderStyle,
        laplacianOpacity: state.laplacianOpacity,
        laplacianColormap: state.laplacianColormap,
        ballCount: state.ballCount,
        ballRadius: state.ballRadius,
        ballMass: state.ballMass,
        ballFriction: state.ballFriction,
        ballColorMode: state.ballColorMode,
        ballColor: state.ballColor,
      },
      vectors: {
        showVectors: Boolean(state.showVectors),
        vectorMode: state.vectorMode,
        vectorShowProj: Boolean(state.vectorShowProj),
        vfDensity: state.vfDensity,
        vfScale: state.vfScale,
        vfNormalize: Boolean(state.vfNormalize),
        gradDensity: state.gradDensity,
        gradScale: state.gradScale,
        gradNormalize: Boolean(state.gradNormalize),
        gradOnSurface: Boolean(state.gradOnSurface),
        fieldExprs,
        discreteVectors,
      },
    };
  }

  static parseSession(rawInput, defaultExpr) {
    let data = rawInput;
    if (typeof rawInput === 'string') {
      try {
        data = JSON.parse(rawInput);
      } catch {
        throw new Error('Invalid JSON file.');
      }
    }
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      throw new Error('Session file must contain a JSON object.');
    }
    if (data.format && data.format !== SESSION_FORMAT) {
      throw new Error('Unrecognized session file format.');
    }

    const def = createDefaultState(defaultExpr);
    const eq = data.equation && typeof data.equation === 'object' ? data.equation : {};
    const anim = data.animate && typeof data.animate === 'object' ? data.animate : {};
    const disp = data.display && typeof data.display === 'object' ? data.display : {};
    const vec = data.vectors && typeof data.vectors === 'object' ? data.vectors : {};

    const validStyles = ['surface-wire', 'surface', 'mesh', 'wireframe', 'points'];
    const validMaterials = ['phong', 'plastic', 'metal', 'glass'];
    const validMaps = ['viridis', 'thermal', 'plasma', 'inferno', 'ocean', 'rainbow', 'custom'];
    const validLapMaps = ['viridis', 'thermal', 'plasma', 'inferno', 'ocean', 'rainbow'];
    const validModes = ['scalar', 'laplacian-surface', 'laplacian-color', 'both'];

    const xMin = pickNum(eq.xMin, def.xMin, -1e4, 1e4);
    const xMax = pickNum(eq.xMax, def.xMax, -1e4, 1e4);
    const yMin = pickNum(eq.yMin, def.yMin, -1e4, 1e4);
    const yMax = pickNum(eq.yMax, def.yMax, -1e4, 1e4);
    const tMin = pickNum(anim.tMin, def.tMin, -1e4, 1e4);
    const tMax = pickNum(anim.tMax, def.tMax, -1e4, 1e4);

    const statePatch = {
      equation: typeof eq.expression === 'string' && eq.expression.trim() ? eq.expression.trim() : def.equation,
      xMin,
      xMax: xMax > xMin ? xMax : xMin + 1,
      yMin,
      yMax: yMax > yMin ? yMax : yMin + 1,
      tMin,
      tMax: tMax > tMin ? tMax : tMin + 1,
      t: pickNum(anim.t, def.t, -1e4, 1e4),
      speed: pickNum(anim.speed, def.speed, 0.05, 10),
      playing: pickBool(anim.playing, def.playing),
      loopMode: pickEnum(anim.loopMode, ['loop', 'pingpong'], def.loopMode),
      showSurface: pickBool(disp.showSurface, def.showSurface),
      surfaceMode: pickEnum(disp.surfaceMode, validModes, def.surfaceMode),
      renderStyle: pickEnum(disp.renderStyle, validStyles, def.renderStyle),
      surfaceMaterial: pickEnum(disp.surfaceMaterial, validMaterials, def.surfaceMaterial),
      materialReflectivity: pickNum(disp.materialReflectivity, def.materialReflectivity, 0, 1),
      materialIor: pickNum(disp.materialIor, def.materialIor, 1.0, 2.5),
      surfaceThickness: pickNum(disp.surfaceThickness, def.surfaceThickness, 0, 10),
      colormap: pickEnum(disp.colormap, validMaps, def.colormap),
      resolution: Math.round(pickNum(disp.resolution, def.resolution, 20, 180)),
      opacity: pickNum(disp.opacity, def.opacity, 0.2, 1.0),
      lighting: pickNum(disp.lighting, def.lighting, 0, 1),
      zScale: pickNum(disp.zScale, def.zScale, 0.1, 5),
      showAxes: pickBool(disp.showAxes, def.showAxes),
      showGrid: pickBool(disp.showGrid, def.showGrid),
      theme: pickEnum(disp.theme, ['dark', 'light'], def.theme),
      autoSpin: pickBool(disp.autoSpin, def.autoSpin),
      laplacianSymmetric: pickBool(disp.laplacianSymmetric, def.laplacianSymmetric),
      laplacianRenderStyle: pickEnum(disp.laplacianRenderStyle, validStyles, def.laplacianRenderStyle),
      laplacianOpacity: pickNum(disp.laplacianOpacity, def.laplacianOpacity, 0.15, 1.0),
      laplacianColormap: pickEnum(disp.laplacianColormap, validLapMaps, def.laplacianColormap),
      ballCount: Math.round(pickNum(disp.ballCount, def.ballCount, 4, 400)),
      ballRadius: pickNum(disp.ballRadius, def.ballRadius, 0.06, 0.35),
      ballMass: pickNum(disp.ballMass, def.ballMass, 0.2, 5.0),
      ballFriction: pickNum(disp.ballFriction, def.ballFriction, 0, 1.5),
      ballColorMode: pickEnum(disp.ballColorMode, ['multi', 'single'], def.ballColorMode),
      ballColor: typeof disp.ballColor === 'string' && /^#[0-9a-fA-F]{3,6}$/.test(disp.ballColor) ? disp.ballColor : def.ballColor,
      showVectors: pickBool(vec.showVectors, def.showVectors),
      vectorMode: pickEnum(vec.vectorMode, ['discrete', 'field', 'gradient'], def.vectorMode),
      vectorShowProj: pickBool(vec.vectorShowProj, def.vectorShowProj),
      vfDensity: Math.round(pickNum(vec.vfDensity, def.vfDensity, 2, 20)),
      vfScale: pickNum(vec.vfScale, def.vfScale, 0.1, 3),
      vfNormalize: pickBool(vec.vfNormalize, def.vfNormalize),
      gradDensity: Math.round(pickNum(vec.gradDensity, def.gradDensity, 4, 30)),
      gradScale: pickNum(vec.gradScale, def.gradScale, 0.1, 3),
      gradNormalize: pickBool(vec.gradNormalize, def.gradNormalize),
      gradOnSurface: pickBool(vec.gradOnSurface, def.gradOnSurface),
    };

    const customPaletteStops = Array.isArray(disp.customPaletteStops) && disp.customPaletteStops.length >= 2
      ? ColorPalettes.normalizeStops(disp.customPaletteStops)
      : DEFAULT_CUSTOM_PALETTE_STOPS.map(([p, rgb]) => [p, [...rgb]]);

    const vectorsData = {
      fieldExprs: vec.fieldExprs && typeof vec.fieldExprs === 'object'
        ? {
            fx: String(vec.fieldExprs.fx ?? '-y'),
            fy: String(vec.fieldExprs.fy ?? 'x'),
            fz: String(vec.fieldExprs.fz ?? '0.4*sin(t)'),
          }
        : null,
      discreteVectors: Array.isArray(vec.discreteVectors) ? vec.discreteVectors : null,
    };

    return { statePatch, customPaletteStops, vectorsData };
  }
}
