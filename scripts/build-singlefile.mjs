#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST_DIR = path.join(ROOT, 'dist');
const OUT_FILE = path.join(DIST_DIR, '3d-math-plotter.html');

/**
 * Recursively resolves @import url('./...'); directives in CSS files
 * preserving exact cascade order.
 */
async function bundleCss(entryPath, visited = new Set()) {
  const abs = path.resolve(entryPath);
  if (visited.has(abs)) return { css: '', files: [] };
  visited.add(abs);

  const raw = await fs.readFile(abs, 'utf8');
  const dir = path.dirname(abs);
  const files = [path.relative(ROOT, abs)];
  const parts = [];

  for (const line of raw.split('\n')) {
    const m = line.match(/^\s*@import\s+(?:url\()?['"]([^'"]+)['"]\)?\s*;\s*$/);
    if (m) {
      const child = await bundleCss(path.resolve(dir, m[1]), visited);
      parts.push(child.css);
      files.push(...child.files);
    } else {
      parts.push(line);
    }
  }

  return { css: parts.join('\n').trim() + '\n', files };
}

/**
 * Recursively collects ES modules in topological dependency order starting from entryPath.
 */
async function collectJsModules(entryPath, state = { visiting: new Set(), visited: new Set(), ordered: [] }) {
  const abs = path.resolve(entryPath);
  if (state.visited.has(abs)) return state.ordered;
  if (state.visiting.has(abs)) {
    throw new Error(`Circular ES module dependency detected involving ${path.relative(ROOT, abs)}`);
  }

  state.visiting.add(abs);
  const raw = await fs.readFile(abs, 'utf8');
  const dir = path.dirname(abs);

  const importRe = /^\s*import\s+(?:[\s\S]*?\s+from\s+)?['"]([^'"]+)['"]\s*;\s*$/gm;
  let match;
  while ((match = importRe.exec(raw)) !== null) {
    const spec = match[1];
    if (!spec.startsWith('.')) {
      throw new Error(`External import "${spec}" in ${path.relative(ROOT, abs)} is not allowed in offline bundle`);
    }
    await collectJsModules(path.resolve(dir, spec), state);
  }

  state.visiting.delete(abs);
  state.visited.add(abs);

  // Strip top-level import statements and `export ` prefixes for single-scope IIFE bundle
  const stripped = raw
    .replace(/^\s*import\s+(?:[\s\S]*?\s+from\s+)?['"][^'"]+['"]\s*;\s*\n?/gm, '')
    .replace(/^export\s+(?=(?:class|function|const|let|var)\s)/gm, '')
    .trim();

  state.ordered.push({
    file: path.relative(ROOT, abs),
    code: stripped,
  });

  return state.ordered;
}

export async function buildSingleFile() {
  const indexHtml = await fs.readFile(path.join(ROOT, 'index.html'), 'utf8');

  const cssLinkRe = /<link\s+rel="stylesheet"\s+href="([^"]+)"\s*\/?>/;
  const cssMatch = indexHtml.match(cssLinkRe);
  if (!cssMatch) throw new Error('Could not find stylesheet <link> in index.html');

  const jsScriptRe = /<script\s+type="module"\s+src="([^"]+)"><\/script>/;
  const jsMatch = indexHtml.match(jsScriptRe);
  if (!jsMatch) throw new Error('Could not find module <script> in index.html');

  const { css, files: cssFiles } = await bundleCss(path.resolve(ROOT, cssMatch[1]));
  const modules = await collectJsModules(path.resolve(ROOT, jsMatch[1]));

  const jsBundle = [
    '(() => {',
    "  'use strict';",
    '',
    ...modules.map(
      (m) => `  /* --- Module: ${m.file} --- */\n${m.code}`
    ),
    '})();',
  ].join('\n\n');

  const outHtml = indexHtml
    .replace(cssLinkRe, () => `<style>\n${css}  </style>`)
    .replace(jsScriptRe, () => `<script>\n${jsBundle}\n  </script>`);

  await fs.mkdir(DIST_DIR, { recursive: true });
  await fs.writeFile(OUT_FILE, outHtml, 'utf8');

  return {
    outFile: OUT_FILE,
    bytes: Buffer.byteLength(outHtml, 'utf8'),
    cssCount: cssFiles.length,
    jsCount: modules.length,
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const info = await buildSingleFile();
  console.log(
    `Built offline bundle: ${path.relative(ROOT, info.outFile)} ` +
      `(${(info.bytes / 1024).toFixed(1)} KB, ${info.cssCount} CSS files, ${info.jsCount} JS modules)`
  );
}
