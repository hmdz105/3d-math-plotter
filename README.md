# 3D Function & Vector Field Plotter

An offline-first 3D scalar field ($z = f(x, y, t)$) and 3D vector field WebGL visualizer, refactored from a 6,000-line single HTML file into clean, zero-dependency ES modules with automated unit tests and a single-file offline bundler.

## Quick Start

Requires **Node.js 20+** (no `npm install` or internet connection required).

```bash
# Start local dev server (loads native ES modules directly from src/ and styles/)
npm run dev

# Run automated unit tests (Node built-in test runner)
npm test

# Build a single standalone offline HTML file -> dist/3d-math-plotter.html
npm run build

# Run tests + build together
npm run check
```

## Project Architecture

```text
3d-math-plotter/
├── index.html                      # HTML shell linking styles/main.css and src/main.js
├── styles/
│   ├── main.css                    # @import entry preserving exact CSS cascade order
│   ├── tokens.css                  # Design tokens, dark/light themes, CSS reset
│   ├── layout.css                  # App shell layout, sidebar panel, cards, inputs
│   ├── viewport.css                # 3D viewport, floating toolbars, HUD
│   ├── responsive.css              # Mobile responsive layout (< 900px)
│   ├── vectors.css                 # 3D vector & vector field scoped styles
│   └── panel-toggle.css            # Left panel hide/pin controls
├── src/
│   ├── main.js                     # App bootstrap & dependency wiring
│   ├── core/
│   │   └── store.js                # EventBus & reactive StateStore
│   ├── math/
│   │   ├── mathEngine.js           # Standard + LaTeX expression parser, AST & safe compiler
│   │   └── latexRenderer.js        # Offline LaTeX AST -> HTML & copyable TeX renderer
│   ├── render/
│   │   ├── colorPalettes.js        # Viridis, Plasma, Inferno, FLIR Ironbow, etc.
│   │   ├── camera3d.js             # Mat4 matrix math & spherical damped Camera3D
│   │   └── webglRenderer.js        # WebGL Blinn-Phong renderer & 2D HUD/label overlay
│   ├── engines/
│   │   ├── surfaceEngine.js        # High-res surface mesh & central-diff normals
│   │   ├── probeEngine.js          # Analytical raycast & conforming surface probe
│   │   ├── vectorEngine.js         # Discrete 3D vectors, 3D vector fields & gradients
│   │   └── animationEngine.js      # Render loop, time stepping & FPS counter
│   ├── ui/
│   │   ├── uiController.js         # Sidebar controls, presets, pointer & resize bindings
│   │   └── keyboardController.js   # Keyboard shortcuts & camera view hotkeys
│   └── utils/
│       └── screenshotExporter.js   # High-resolution PNG exporter
├── scripts/
│   ├── dev.mjs                     # Zero-dependency local HTTP dev server
│   └── build-singlefile.mjs        # Dependency-graph bundler -> dist/3d-math-plotter.html
└── tests/                          # Unit tests for math, LaTeX, camera, engines & build
```

## Debugging & Modifying Tips

- **Find what you need fast:** Every subsystem lives in its own focused file (typically 50–700 lines instead of 6,000).
- **Zero-build iteration:** `npm run dev` serves `src/*.js` and `styles/*.css` directly to the browser so stack traces and DevTools line numbers map 1:1 to your source files.
- **Safe refactoring:** Run `npm test` after modifying math parsing, LaTeX rendering, mesh generation, vector fields, or camera math.
- **Offline distribution:** Run `npm run build` to emit `dist/3d-math-plotter.html`—a single self-contained HTML file that works offline by double-clicking (`file://`), with zero external network requests.
