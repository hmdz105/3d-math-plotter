/* =========================================================================
2.5. LAPLACIAN ENGINE (NUMERICAL 2D SCALAR LAPLACIAN ∇²f = ∂²f/∂x² + ∂²f/∂y²)
========================================================================= */
export class LaplacianEngine {
  /**
   * @param {import('./mathEngine.js').MathEngine} mathEngine
   * @param {number} [step=1e-3] Finite-difference step h (h^2 = 1e-6 balances truncation & roundoff error)
   */
  constructor(mathEngine, step = 1e-3) {
    this.math = mathEngine;
    this.step = step;
  }

  /**
   * Evaluates ∇²f(x, y, t) = ∂²f/∂x² + ∂²f/∂y² using 5-point central second differences.
   */
  evaluate(x, y, t, h = this.step) {
    const f0 = this.math.evaluate(x, y, t);
    if (!Number.isFinite(f0)) return NaN;

    const fxP = this.math.evaluate(x + h, y, t);
    const fxM = this.math.evaluate(x - h, y, t);
    const fyP = this.math.evaluate(x, y + h, t);
    const fyM = this.math.evaluate(x, y - h, t);

    if (
      !Number.isFinite(fxP) ||
      !Number.isFinite(fxM) ||
      !Number.isFinite(fyP) ||
      !Number.isFinite(fyM)
    ) {
      return NaN;
    }

    const invH2 = 1 / (h * h);
    return (fxP + fxM + fyP + fyM - 4 * f0) * invH2;
  }

  /**
   * Normalizes an array of scalar values into [0, 1] for colormap lookup.
   * When symmetric=true, 0 maps to 0.5 using [-maxAbs, +maxAbs] so positive/negative
   * Laplacian regions (sinks vs. sources) stay visually balanced around zero.
   */
  static normalizeField(rawValues, outNormalized, minVal, maxVal, symmetric = true) {
    const count = rawValues.length;
    if (!Number.isFinite(minVal) || !Number.isFinite(maxVal)) {
      outNormalized.fill(0.5);
      return;
    }

    if (symmetric) {
      let absMax = Math.max(1e-5, Math.abs(minVal), Math.abs(maxVal));
      // Prevent isolated cusp singularities (e.g. r=0 in sqrt(x^2+y^2)) from washing out the colormap
      if (count >= 64) {
        const sampleCount = 128;
        const stride = count / sampleCount;
        const mags = new Float64Array(sampleCount);
        for (let s = 0; s < sampleCount; s++) {
          mags[s] = Math.abs(rawValues[Math.floor(s * stride)]);
        }
        mags.sort();
        const p98 = mags[Math.floor(sampleCount * 0.97)];
        if (p98 > 1e-4 && absMax > p98 * 6) {
          absMax = p98 * 1.5;
        }
      }
      const invTwoAbs = 0.5 / absMax;
      for (let i = 0; i < count; i++) {
        const u = 0.5 + rawValues[i] * invTwoAbs;
        outNormalized[i] = u < 0 ? 0 : u > 1 ? 1 : u;
      }
      return;
    }

    const span = Math.max(1e-5, maxVal - minVal);
    const invSpan = 1 / span;
    for (let i = 0; i < count; i++) {
      const u = (rawValues[i] - minVal) * invSpan;
      outNormalized[i] = u < 0 ? 0 : u > 1 ? 1 : u;
    }
  }
}
