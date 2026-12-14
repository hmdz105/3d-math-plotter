export const SURFACE_STYLES = [
  { id: 'surface-wire', label: 'Solid + Wireframe', shortLabel: 'Solid+Wire' },
  { id: 'surface', label: 'Solid (Smooth)', shortLabel: 'Solid' },
  { id: 'mesh', label: 'Colored Mesh', shortLabel: 'Mesh' },
  { id: 'wireframe', label: 'Wireframe Only', shortLabel: 'Wire' },
  { id: 'points', label: 'Point Cloud', shortLabel: 'Points' },
];

export function normalizeSurfaceStyle(style, fallback = 'surface-wire') {
  return SURFACE_STYLES.some((s) => s.id === style) ? style : fallback;
}

export function getSurfaceStyleShortLabel(style) {
  const found = SURFACE_STYLES.find((s) => s.id === style);
  return found ? found.shortLabel : 'Solid+Wire';
}
