# Project Development Rules

Follow these rules for all changes in this repository:

1. **Commit and push to GitHub:** After completing and verifying changes (`npm run check`), commit with a clear message and push to the `origin` remote repository on GitHub (`https://github.com/hmdz105/3d-math-plotter`), which also updates the live GitHub Pages deployment.
2. **Keep the app 100% offline:** Never introduce external runtime dependencies, CDN links, remote fonts, or network calls. Both the modular app (`index.html`, `src/`, `styles/`) and the single-file bundle (`npm run build` -> `dist/3d-math-plotter.html`) must work completely offline.
3. **Preserve strict modularity:** Keep each subsystem isolated in its own ES module (`src/core/`, `src/math/`, `src/render/`, `src/engines/`, `src/ui/`, `src/utils/`) and stylesheet (`styles/`), avoid cross-module side effects or hidden globals, and add or update unit tests in `tests/` so modifying one area does not break another.
4. **Bump the version on every commit:** Before every new git commit, increment the app version `(ver. Major.Minor)` in `index.html` (`<title>` and `.brand-title`) and keep `package.json` `"version"` in sync.
5. **Keep edits minimal:** When possible, make edits and modifications to the code as minimal as possible.
6. **Run tests selectively:** Run tests only if the change introduced in the code is a major change that might introduce new bugs or misbehaviors.
