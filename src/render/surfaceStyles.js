export const SURFACE_STYLES = [
  { id: 'surface-wire', label: 'Solid + Wireframe', shortLabel: 'Solid+Wire' },
  { id: 'surface', label: 'Solid (Smooth)', shortLabel: 'Solid' },
  { id: 'mesh', label: 'Colored Mesh', shortLabel: 'Mesh' },
  { id: 'wireframe', label: 'Wireframe Only', shortLabel: 'Wire' },
  { id: 'points', label: 'Point Cloud', shortLabel: 'Points' },
];

export const SURFACE_MATERIALS = [
  { id: 'phong', label: 'Phong', code: 0 },
  { id: 'plastic', label: 'Plastic', code: 1 },
  { id: 'metal', label: 'Metal', code: 2 },
  { id: 'glass', label: 'Glass', code: 3 },
];

export function normalizeSurfaceStyle(style, fallback = 'surface-wire') {
  return SURFACE_STYLES.some((s) => s.id === style) ? style : fallback;
}

export function normalizeSurfaceMaterial(material, fallback = 'phong') {
  return SURFACE_MATERIALS.some((m) => m.id === material) ? material : fallback;
}

export function getSurfaceMaterialCode(material) {
  const found = SURFACE_MATERIALS.find((m) => m.id === material);
  return found ? found.code : 0;
}

export function getSurfaceStyleShortLabel(style) {
  const found = SURFACE_STYLES.find((s) => s.id === style);
  return found ? found.shortLabel : 'Solid+Wire';
}

export function resolveSurfaceRenderConfig(state = {}) {
  const mode = state.surfaceMode || 'scalar';
  const fStyle = normalizeSurfaceStyle(state.renderStyle, 'surface-wire');
  const fMaterial = normalizeSurfaceMaterial(state.surfaceMaterial, 'phong');
  const fOpacity = Number.isFinite(state.opacity) ? state.opacity : 1.0;
  const fColormap = state.colormap || 'viridis';

  const lapStyle = normalizeSurfaceStyle(state.laplacianRenderStyle, 'mesh');
  const lapOpacity = Number.isFinite(state.laplacianOpacity) ? state.laplacianOpacity : 0.80;
  const lapColormap = state.laplacianColormap || 'thermal';

  if (mode === 'both') {
    return {
      mode,
      primary: {
        role: 'scalar',
        style: fStyle,
        material: fMaterial,
        opacity: fOpacity,
        colormap: fColormap,
        colormapSlot: 'primary',
        isSecondary: false,
      },
      secondary: {
        role: 'laplacian',
        style: lapStyle,
        material: fMaterial,
        opacity: lapOpacity,
        colormap: lapColormap,
        colormapSlot: 'laplacian',
        isSecondary: true,
      },
    };
  }

  if (mode === 'laplacian-surface') {
    return {
      mode,
      primary: {
        role: 'laplacian',
        style: lapStyle,
        material: fMaterial,
        opacity: lapOpacity,
        colormap: lapColormap,
        colormapSlot: 'laplacian',
        isSecondary: true,
      },
      secondary: null,
    };
  }

  if (mode === 'laplacian-color') {
    return {
      mode,
      primary: {
        role: 'scalar',
        style: fStyle,
        material: fMaterial,
        opacity: fOpacity,
        colormap: lapColormap,
        colormapSlot: 'laplacian',
        isSecondary: false,
      },
      secondary: null,
    };
  }

  return {
    mode,
    primary: {
      role: 'scalar',
      style: fStyle,
      material: fMaterial,
      opacity: fOpacity,
      colormap: fColormap,
      colormapSlot: 'primary',
      isSecondary: false,
    },
    secondary: null,
  };
}

export function getVisibleSurfaceControls(mode = 'scalar') {
  return {
    showLaplacianSymmetric: mode === 'laplacian-surface' || mode === 'laplacian-color' || mode === 'both',
    showLaplacianStyle: mode === 'laplacian-surface' || mode === 'both',
    showLaplacianColormap: mode === 'laplacian-surface' || mode === 'laplacian-color' || mode === 'both',
    showLaplacianOpacity: mode === 'laplacian-surface' || mode === 'both',
    showPrimaryStyle: mode !== 'laplacian-surface',
    showPrimaryColormap: mode !== 'laplacian-surface' && mode !== 'laplacian-color',
    showPrimaryOpacity: mode !== 'laplacian-surface',
  };
}
