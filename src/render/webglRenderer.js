import { ColorPalettes } from './colorPalettes.js';
import { Mat4 } from './camera3d.js';
import { normalizeSurfaceStyle, getSurfaceStyleShortLabel, resolveSurfaceRenderConfig, getSurfaceMaterialCode } from './surfaceStyles.js';
import { BallPhysicsEngine } from '../engines/ballPhysicsEngine.js';
import { SurfaceAnalysis } from '../math/surfaceAnalysis.js';

/* =========================================================================
8. WEBGL RENDERER + 2D OVERLAY (AXES, ORIGIN (0,0,0), BLINN-PHONG, PROBE)
========================================================================= */
export class WebGLRenderer3D {
constructor(glCanvas, overlayCanvas, stateStore, surfaceEngine, camera, probeEngine, vectorEngine = null, laplacianSurface = null, ballPhysics = null) {
this.glCanvas = glCanvas;
this.overlayCanvas = overlayCanvas;
this.ctx = overlayCanvas.getContext('2d');
this.store = stateStore;
this.surface = surfaceEngine;
this.laplacianSurface = laplacianSurface;
this.camera = camera;
this.probe = probeEngine;
this.vectors = vectorEngine;
this.balls = ballPhysics;

this.width = 1;
this.height = 1;
this.dpr = Math.min(window.devicePixelRatio || 1, 2);

const opts = { antialias: true, alpha: true, preserveDrawingBuffer: true };
this.gl = glCanvas.getContext('webgl2', opts);
this.isWebGL2 = Boolean(this.gl);
if (!this.gl) {
this.gl = glCanvas.getContext('webgl', opts) || glCanvas.getContext('experimental-webgl', opts);
}
if (!this.gl) {
document.getElementById('webglError').classList.add('visible');
throw new Error('WebGL not supported');
}

this.useUint32 = this.isWebGL2 || Boolean(this.gl.getExtension('OES_element_index_uint'));
this.indexType = this.useUint32 ? this.gl.UNSIGNED_INT : this.gl.UNSIGNED_SHORT;
this.instancedExt = this.isWebGL2 ? null : this.gl.getExtension('ANGLE_instanced_arrays');
this.supportsInstancing = this.isWebGL2 || Boolean(this.instancedExt);

this.initShaders();
this.initBuffers();
this.uploadColormap(this.store.get('colormap'));
this.uploadLaplacianColormap(this.store.get('laplacianColormap') || 'thermal');
}

compileShader(type, src) {
const gl = this.gl;
const sh = gl.createShader(type);
gl.shaderSource(sh, src);
gl.compileShader(sh);
if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
const log = gl.getShaderInfoLog(sh);
gl.deleteShader(sh);
throw new Error(`Shader error: ${log}`);
}
return sh;
}

createProgram(vsSrc, fsSrc) {
const gl = this.gl;
const prog = gl.createProgram();
gl.attachShader(prog, this.compileShader(gl.VERTEX_SHADER, vsSrc));
gl.attachShader(prog, this.compileShader(gl.FRAGMENT_SHADER, fsSrc));
gl.linkProgram(prog);
if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
throw new Error(`Program link error: ${gl.getProgramInfoLog(prog)}`);
}
return prog;
}

initShaders() {
const gl = this.gl;
const fisheyeVs = `
uniform mat4 uView;
uniform float uFisheyeFov;
uniform float uAspect;
vec4 projectWorld(vec3 wp, mat4 mvp) {
  if (uFisheyeFov <= 0.0) return mvp * vec4(wp, 1.0);
  vec4 vp = uView * vec4(wp, 1.0);
  float r = length(vp.xyz);
  float theta = acos(clamp(-vp.z / max(r, 1e-5), -1.0, 1.0));
  float rho = theta / (0.5 * uFisheyeFov);
  float xyLen = length(vp.xy);
  vec2 dir = xyLen > 1e-5 ? (vp.xy / xyLen) : vec2(0.0);
  float nx = uAspect >= 1.0 ? (dir.x * rho / uAspect) : (dir.x * rho);
  float ny = uAspect >= 1.0 ? (dir.y * rho) : (dir.y * rho * uAspect);
  float nz = clamp((r - 0.03) / (200.0 - 0.03), 0.0, 1.0) * 2.0 - 1.0;
  return vec4(nx, ny, nz, 1.0);
}
`;

this.surfaceProg = this.createProgram(
`attribute vec3 aPos;
attribute vec3 aNormal;
attribute float aHeight;
uniform mat4 uMVP;
${fisheyeVs}
varying vec3 vPos;
varying vec3 vNormal;
varying float vHeight;
void main() {
vPos = aPos;
vNormal = aNormal;
vHeight = aHeight;
gl_Position = projectWorld(aPos, uMVP);
}`,
`precision highp float;
varying vec3 vPos;
varying vec3 vNormal;
varying float vHeight;
uniform sampler2D uColormap;
uniform sampler2D uSceneTex;
uniform vec2 uResolution;
uniform mat4 uView;
uniform vec3 uEye;
uniform float uOpacity;
uniform float uLightStrength;
uniform float uMaterial;
uniform float uReflectivity;
uniform float uIor;
uniform float uThickness;
uniform float uIsLight;
uniform float uShowGrid;
uniform sampler2D uHeightTex;
uniform vec4 uSurfBounds;
uniform int uBallCount;
uniform vec4 uBallPosR[24];
uniform vec3 uBallCol[24];
uniform vec4 uBallQuat[24];

vec3 qRotateInv(vec4 q, vec3 v) {
  vec3 t = 2.0 * cross(-q.xyz, v);
  return v + q.w * t + cross(-q.xyz, t);
}

vec3 sampleStudioEnv(vec3 d, float isLight, float sharpness) {
  vec3 dir = normalize(d);
  float s = clamp(sharpness, 0.0, 1.0);

  // Studio sky dome (z >= 0) vs dark studio floor (z < 0)
  vec3 skyDark = mix(vec3(0.08, 0.13, 0.24), vec3(0.28, 0.42, 0.64), pow(max(dir.z, 0.0), 0.65));
  vec3 skyLight = mix(vec3(0.76, 0.84, 0.94), vec3(0.98, 0.99, 1.0), pow(max(dir.z, 0.0), 0.55));
  vec3 skyCol = mix(skyDark, skyLight, isLight);

  vec3 floorDark = mix(vec3(0.03, 0.05, 0.09), vec3(0.09, 0.13, 0.20), smoothstep(-0.85, 0.0, dir.z));
  vec3 floorLight = mix(vec3(0.32, 0.37, 0.44), vec3(0.62, 0.68, 0.76), smoothstep(-0.85, 0.0, dir.z));
  vec3 floorCol = mix(floorDark, floorLight, isLight);

  // Crisp horizon transition (sharpens into a mirror horizon line at high reflectivity)
  float horizSharp = mix(0.18, 0.018, s);
  vec3 env = mix(floorCol, skyCol, smoothstep(-horizSharp, horizSharp, dir.z));
  float horizGlow = exp(-pow(dir.z * mix(4.5, 16.0, s), 2.0)) * mix(0.22, 0.55, s);
  env += mix(vec3(0.38, 0.54, 0.78), vec3(0.95, 0.98, 1.0), isLight) * horizGlow;

  // Crisp studio softbox light panels + overhead key strips
  vec3 b1 = normalize(vec3(0.55, 0.45, 0.85));
  vec3 b2 = normalize(vec3(-0.65, -0.35, 0.68));
  vec3 b3 = normalize(vec3(0.45, -0.55, -0.78));
  float softExp = mix(18.0, 96.0, s);
  float s1 = pow(max(dot(dir, b1), 0.0), softExp) * mix(1.1, 1.65, s);
  float s2 = pow(max(dot(dir, b2), 0.0), softExp * 0.8) * mix(0.65, 1.15, s);
  float s3 = pow(max(dot(dir, b3), 0.0), softExp * 0.85) * mix(0.55, 0.95, s);

  // Hard-edged studio softbox panels visible at high mirror reflectivity
  float panel1 = smoothstep(0.84, 0.89, dot(dir, b1)) * s * 1.15;
  float panel2 = smoothstep(0.86, 0.91, dot(dir, b2)) * s * 0.82;
  float rimStrip = smoothstep(0.88, 0.93, abs(dir.x) * (1.0 - abs(dir.z))) * s * 0.42;

  return env + vec3(s1 + s2 + s3 + panel1 + panel2 + rimStrip);
}

vec3 sampleMirrorReflection(vec3 P, vec3 R, float isLight, float reflGain) {
  vec3 col = sampleStudioEnv(R, isLight, reflGain);
  float bestT = 1e6;

  // Precompute 3D ray-plane intersection with the coordinate grid at z = 0 ([-4, 4] x [-4, 4])
  float tGrid = 1e6;
  float gridAlpha = 0.0;
  if (uShowGrid > 0.5 && abs(R.z) > 1e-4) {
    float tg = -P.z / R.z;
    if (tg > 0.004) {
      vec2 gp = P.xy + R.xy * tg;
      if (abs(gp.x) <= 4.02 && abs(gp.y) <= 4.02) {
        vec2 gCell = abs(fract((gp + 4.0) / 0.8 + 0.5) - 0.5) * 0.8;
        float lineW = mix(0.025, 0.012, reflGain) * (1.0 + tg * 0.08);
        float lineMask = 1.0 - smoothstep(lineW * 0.5, lineW * 1.6, min(gCell.x, gCell.y));
        tGrid = tg;
        gridAlpha = lineMask * exp(-tg * 0.06) * (isLight > 0.5 ? 0.55 : 0.48);
      }
    }
  }

  // Physically exact 3D ray-heightfield march for bent-mirror self-reflection of the 3D surface
  if (uSurfBounds.w > 0.001 && reflGain > 0.12) {
    vec2 halfXY = uSurfBounds.xy;
    bool hasPrev = false;
    float prevT = 0.07;
    float prevDiff = 0.0;
    for (int i = 0; i < 28; i++) {
      float u = float(i) / 27.0;
      float t = 0.07 + u * u * 10.0;
      vec3 q = P + t * R;
      if (abs(q.x) > halfXY.x || abs(q.y) > halfXY.y) {
        if (hasPrev) break;
        continue;
      }
      vec2 uv = (q.xy + halfXY) / (2.0 * halfXY);
      vec4 hs = texture2D(uHeightTex, uv);
      if (hs.a < 0.015) {
        hasPrev = false;
        continue;
      }
      float surfZ = uSurfBounds.z + hs.r * uSurfBounds.w;
      float d = q.z - surfZ;
      if (!hasPrev) {
        if (abs(d) > 0.018) {
          prevT = t;
          prevDiff = d;
          hasPrev = true;
        }
      } else if (prevDiff * d <= 0.0) {
        float lo = prevT;
        float hi = t;
        for (int k = 0; k < 5; k++) {
          float mid = 0.5 * (lo + hi);
          vec3 qm = P + mid * R;
          vec2 uvm = clamp((qm.xy + halfXY) / (2.0 * halfXY), vec2(0.001), vec2(0.999));
          float zm = uSurfBounds.z + texture2D(uHeightTex, uvm).r * uSurfBounds.w;
          if ((qm.z - zm) * prevDiff > 0.0) lo = mid;
          else hi = mid;
        }
        float tHit = 0.5 * (lo + hi);
        if (tHit < bestT) {
          vec3 hitP = P + tHit * R;
          vec2 hitUV = clamp((hitP.xy + halfXY) / (2.0 * halfXY), vec2(0.001), vec2(0.999));
          vec4 hsHit = texture2D(uHeightTex, hitUV);
          if (hsHit.a >= 0.015) {
            bestT = tHit;
            vec2 nxy = hsHit.gb * 2.0 - 1.0;
            float nz = sqrt(max(0.0, 1.0 - dot(nxy, nxy)));
            vec3 hitN = normalize(vec3(nxy, nz));
            if (dot(hitN, -R) < 0.0) hitN = -hitN;
            vec3 hitBase = texture2D(uColormap, vec2(clamp((hsHit.a - 0.02) / 0.98, 0.0, 1.0), 0.5)).rgb;
            vec3 L1 = normalize(vec3(0.55, 0.45, 0.85));
            vec3 L2 = normalize(vec3(-0.60, -0.45, 0.72));
            vec3 L3 = normalize(vec3(0.55, -0.45, -0.85));
            vec3 L4 = normalize(vec3(-0.60, 0.45, -0.72));
            float dSurf = min(
              max(dot(hitN, L1), 0.0) * 0.78 +
              max(dot(hitN, L2), 0.0) * 0.42 +
              max(dot(hitN, L3), 0.0) * 0.78 +
              max(dot(hitN, L4), 0.0) * 0.42,
              1.15
            );
            vec3 V2 = -R;
            float sSurf = min(
              pow(max(dot(hitN, normalize(L1 + V2)), 0.0), 64.0) * 0.65 +
              pow(max(dot(hitN, normalize(L2 + V2)), 0.0), 64.0) * 0.38 +
              pow(max(dot(hitN, normalize(L3 + V2)), 0.0), 64.0) * 0.60,
              1.0
            ) * uLightStrength;
            vec3 shadedSelf = hitBase * mix(1.0, 0.26 + 0.74 * dSurf, uLightStrength) + vec3(sSurf);
            // 2nd-bounce studio reflection when reflecting a glossy/mirror surface in itself
            vec3 env2 = sampleStudioEnv(reflect(R, hitN), isLight, reflGain) * 0.88;
            float selfMirror = pow(reflGain, 3.2);
            col = mix(shadedSelf, env2 + vec3(sSurf * 0.6), selfMirror * 0.85);
          }
        }
        break;
      } else {
        prevT = t;
        prevDiff = d;
      }
    }
  }

  // Physically exact 3D ray-sphere intersection along reflected ray P + t * R (with rotating checkerboard)
  if (uBallCount > 0) {
    bool hitBall = false;
    vec3 hitCol = vec3(0.0);
    vec3 hitN = vec3(0.0, 0.0, 1.0);
    vec4 hitQuat = vec4(0.0, 0.0, 0.0, 1.0);
    for (int i = 0; i < 24; i++) {
      if (i >= uBallCount) break;
      vec4 b = uBallPosR[i];
      vec3 oc = P - b.xyz;
      float proj = dot(oc, R);
      float c2 = dot(oc, oc) - b.w * b.w;
      float disc = proj * proj - c2;
      if (disc > 0.0) {
        float tHit = -proj - sqrt(disc);
        if (tHit > 0.002 && tHit < bestT) {
          bestT = tHit;
          hitCol = uBallCol[i];
          hitN = normalize((P + tHit * R) - b.xyz);
          hitQuat = uBallQuat[i];
          hitBall = true;
        }
      }
    }
    if (hitBall) {
      // Exact rotating ball checkerboard matching sphereProg
      vec3 pLocal = normalize(qRotateInv(hitQuat, hitN));
      float lon = atan(pLocal.y, (abs(pLocal.x) < 1e-5 && abs(pLocal.y) < 1e-5) ? 1e-5 : pLocal.x);
      float lat = asin(clamp(pLocal.z, -1.0, 1.0));
      float cu = floor((lon / 3.14159265 + 1.0) * 4.0);
      float cv = floor((lat / 1.57079633 + 1.0) * 2.0);
      float checker = mod(cu + cv, 2.0);
      float luma = dot(hitCol, vec3(0.299, 0.587, 0.114));
      vec3 altCol = luma > 0.72 ? vec3(0.10, 0.13, 0.20) : vec3(0.96, 0.97, 0.99);
      vec3 ballSurfCol = mix(hitCol, altCol, checker);

      vec3 L1 = normalize(vec3(0.55, 0.45, 0.85));
      vec3 L2 = normalize(vec3(-0.60, -0.45, 0.72));
      vec3 L3 = normalize(vec3(0.55, -0.45, -0.85));
      vec3 L4 = normalize(vec3(-0.60, 0.45, -0.72));
      vec3 Vb = -R;
      float dBall = min(
        max(dot(hitN, L1), 0.0) * 0.80 +
        max(dot(hitN, L2), 0.0) * 0.40 +
        max(dot(hitN, L3), 0.0) * 0.55 +
        max(dot(hitN, L4), 0.0) * 0.30,
        1.15
      );
      float sBall = min(
        pow(max(dot(hitN, normalize(L1 + Vb)), 0.0), 48.0) * 0.60 +
        pow(max(dot(hitN, normalize(L2 + Vb)), 0.0), 48.0) * 0.35 +
        pow(max(dot(hitN, normalize(L3 + Vb)), 0.0), 48.0) * 0.40,
        0.95
      );
      float rimBall = pow(1.0 - max(dot(hitN, Vb), 0.0), 2.5) * 0.22;
      col = clamp(ballSurfCol * (0.28 + 0.72 * dBall) + vec3(sBall) + ballSurfCol * rimBall, 0.0, 1.0);
    }
  }

  // Composite reflected grid lines only when closer than any reflected surface/ball hit
  if (gridAlpha > 0.001 && tGrid < bestT) {
    vec3 gridCol = isLight > 0.5 ? vec3(0.25, 0.32, 0.45) : vec3(0.62, 0.72, 0.88);
    col = mix(col, gridCol, gridAlpha);
  }
  return col;
}

void main() {
vec3 baseCol = texture2D(uColormap, vec2(clamp(vHeight, 0.0, 1.0), 0.5)).rgb;
vec3 N = normalize(vNormal);
if (!gl_FrontFacing) N = -N;
vec3 L1 = normalize(vec3(0.55, 0.45, 0.85));
vec3 L2 = normalize(vec3(-0.60, -0.45, 0.72));
vec3 L3 = normalize(vec3(0.55, -0.45, -0.85));
vec3 L4 = normalize(vec3(-0.60, 0.45, -0.72));
vec3 V = normalize(uEye - vPos);
float NdotV = max(dot(N, V), 0.0);
vec3 R = reflect(-V, N);
vec3 H1 = normalize(L1 + V);
vec3 H2 = normalize(L2 + V);
vec3 H3 = normalize(L3 + V);
vec3 H4 = normalize(L4 + V);

float diff = min(
  max(dot(N, L1), 0.0) * 0.78 +
  max(dot(N, L2), 0.0) * 0.42 +
  max(dot(N, L3), 0.0) * 0.78 +
  max(dot(N, L4), 0.0) * 0.42,
  1.15
);
float reflGain = clamp(uReflectivity, 0.0, 1.0);
float pureMirror = pow(reflGain, 3.2);
float mirrorGlint = min(
  pow(max(dot(N, H1), 0.0), 320.0) * 1.45 +
  pow(max(dot(N, H2), 0.0), 320.0) * 0.95 +
  pow(max(dot(N, H3), 0.0), 320.0) * 1.25 +
  pow(max(dot(N, H4), 0.0), 320.0) * 0.80,
  1.8
) * uLightStrength * pureMirror;

if (uMaterial < 0.5) {
  // 0: Phong (Classic -> full mirror at 100% reflectivity)
  float spec = min(
    pow(max(dot(N, H1), 0.0), 36.0) * 0.38 +
    pow(max(dot(N, H2), 0.0), 36.0) * 0.24 +
    pow(max(dot(N, H3), 0.0), 36.0) * 0.38 +
    pow(max(dot(N, H4), 0.0), 36.0) * 0.24,
    0.85
  ) * uLightStrength * (0.35 + 0.95 * reflGain);
  float shade = mix(1.0, 0.28 + 0.72 * diff, uLightStrength);
  vec3 phongCol = baseCol * shade + vec3(spec);
  vec3 mirrorCol = sampleMirrorReflection(vPos, R, uIsLight, reflGain) + vec3(mirrorGlint);
  float fres = 0.04 + 0.96 * pow(1.0 - NdotV, 5.0);
  float reflMix = mix(fres * reflGain * 0.45, 1.0, pureMirror);
  vec3 col = mix(phongCol, mirrorCol, reflMix);
  gl_FragColor = vec4(clamp(col, 0.0, 1.0), uOpacity);
} else if (uMaterial < 1.5) {
  // 1: Plastic (Glossy dielectric clearcoat -> full mirror at 100% reflectivity)
  float fresnel = 0.04 + 0.96 * pow(1.0 - NdotV, 5.0);
  float specTight = min(
    pow(max(dot(N, H1), 0.0), 110.0) * 0.72 +
    pow(max(dot(N, H2), 0.0), 110.0) * 0.42 +
    pow(max(dot(N, H3), 0.0), 110.0) * 0.65 +
    pow(max(dot(N, H4), 0.0), 110.0) * 0.38,
    1.0
  ) * uLightStrength * (0.25 + 1.15 * reflGain);
  float shade = mix(1.0, 0.24 + 0.76 * diff, uLightStrength);
  vec3 plasticCol = baseCol * shade + vec3(specTight);
  vec3 mirrorCol = sampleMirrorReflection(vPos, R, uIsLight, reflGain) + vec3(mirrorGlint);
  float reflMix = mix(fresnel * reflGain * 0.85, 1.0, pureMirror);
  vec3 col = mix(plasticCol, mirrorCol, reflMix);
  gl_FragColor = vec4(clamp(col, 0.0, 1.0), uOpacity);
} else if (uMaterial < 2.5) {
  // 2: Metal (Conductor Fresnel -> polished chrome mirror at 100% reflectivity)
  vec3 F = baseCol + (vec3(1.0) - baseCol) * pow(1.0 - NdotV, 5.0);
  vec3 mirrorCol = sampleMirrorReflection(vPos, R, uIsLight, reflGain);
  float specM = min(
    pow(max(dot(N, H1), 0.0), 52.0) * 0.65 +
    pow(max(dot(N, H2), 0.0), 52.0) * 0.38 +
    pow(max(dot(N, H3), 0.0), 52.0) * 0.60 +
    pow(max(dot(N, H4), 0.0), 52.0) * 0.35,
    1.0
  ) * uLightStrength * (0.25 + 1.15 * reflGain);
  vec3 specTint = mix(baseCol, vec3(1.0), mix(0.35, 0.85, pureMirror));
  vec3 metalDiffuse = baseCol * (0.14 + 0.24 * diff) * (1.0 - pureMirror);
  vec3 mirrorTint = mix(F, mix(baseCol, vec3(1.0), 0.78), pureMirror);
  vec3 metalRefl = mirrorCol * mirrorTint * mix(0.22, 1.0, reflGain);
  vec3 col = metalDiffuse + metalRefl + specTint * (specM * (1.0 - 0.65 * pureMirror) + mirrorGlint);
  gl_FragColor = vec4(clamp(col, 0.0, 1.0), uOpacity);
} else {
  // 3: Physically-Based Glass (IOR + Snell screen-space refraction + RGB dispersion + TIR + Beer-Lambert -> silvered mirror at 100% reflectivity)
  vec2 screenUV = gl_FragCoord.xy / max(uResolution, vec2(1.0));
  vec3 Nv = normalize((uView * vec4(N, 0.0)).xyz);
  vec3 Vv = normalize((uView * vec4(V, 0.0)).xyz);
  if (dot(Nv, Vv) < 0.0) Nv = -Nv;

  float ior = max(1.0, uIor);
  float disp = (ior - 1.0) * 0.065;
  vec3 rR = refract(-Vv, Nv, 1.0 / max(1.0, ior - disp));
  vec3 rG = refract(-Vv, Nv, 1.0 / ior);
  vec3 rB = refract(-Vv, Nv, 1.0 / (ior + disp));
  float tir = step(dot(rG, rG), 1e-4);

  // Bend screen-space rays through the live scene behind the glass (scales with IOR & physical thickness)
  float thickFactor = 1.0 + uThickness * 0.14;
  float bendScale = 0.085 * clamp((ior - 1.0) / 0.52, 0.0, 2.5) * thickFactor * (0.4 + 0.6 * uOpacity);
  vec2 uvR = clamp(screenUV + (rR.xy + Vv.xy) * bendScale, vec2(0.002), vec2(0.998));
  vec2 uvG = clamp(screenUV + (rG.xy + Vv.xy) * bendScale, vec2(0.002), vec2(0.998));
  vec2 uvB = clamp(screenUV + (rB.xy + Vv.xy) * bendScale, vec2(0.002), vec2(0.998));

  vec3 rawScene = texture2D(uSceneTex, screenUV).rgb;
  vec3 refrScene = vec3(
    texture2D(uSceneTex, uvR).r,
    texture2D(uSceneTex, uvG).g,
    texture2D(uSceneTex, uvB).b
  );

  // Beer-Lambert optical thickness & glass body tint absorption
  float thickness = (1.0 / max(NdotV, 0.24)) * (1.0 + uThickness * 0.18);
  vec3 absorption = exp(-(vec3(1.0) - baseCol) * (0.42 * thickness * uOpacity));
  vec3 transmitted = refrScene * absorption;

  // Subtle internal caustic focusing along curved glass ridges
  vec3 refrWorld = refract(-V, N, 1.0 / ior);
  float caustic = (
    pow(max(dot(refrWorld, -L1), 0.0), 10.0) * 0.22 +
    pow(max(dot(refrWorld, -L3), 0.0), 10.0) * 0.18
  ) * uLightStrength;
  transmitted += baseCol * caustic;

  // Exact dielectric Schlick Fresnel from IOR + Total Internal Reflection
  float r0 = (ior - 1.0) / (ior + 1.0);
  float f0 = r0 * r0;
  float fresnel = max(tir, f0 + (1.0 - f0) * pow(1.0 - NdotV, 5.0));
  vec3 reflected = sampleMirrorReflection(vPos, R, uIsLight, reflGain);

  // Dual-layer glass specular scaled by reflectivity
  float specOuter = min(
    pow(max(dot(N, H1), 0.0), 220.0) * 1.05 +
    pow(max(dot(N, H2), 0.0), 220.0) * 0.60 +
    pow(max(dot(N, H3), 0.0), 220.0) * 0.95 +
    pow(max(dot(N, H4), 0.0), 220.0) * 0.55,
    1.35
  ) * uLightStrength * (0.2 + 1.2 * reflGain);
  float specInner = min(
    pow(max(dot(N, H1), 0.0), 42.0) * 0.20 +
    pow(max(dot(N, H3), 0.0), 42.0) * 0.16,
    0.34
  ) * uLightStrength * (0.2 + 1.0 * reflGain) * (1.0 - pureMirror);

  vec3 edgeRim = baseCol * (pow(1.0 - NdotV, 3.0) * 0.28 * (1.0 - pureMirror));
  float reflMix = mix(clamp(fresnel * (0.25 + 1.15 * reflGain) * (0.65 + 0.35 * uOpacity), 0.0, 1.0), 1.0, pureMirror);
  vec3 glassCol = mix(transmitted, reflected, reflMix) + edgeRim + vec3(specOuter + specInner + mirrorGlint);
  vec3 finalCol = mix(rawScene, glassCol, clamp(0.25 + 0.75 * uOpacity, 0.0, 1.0));
  gl_FragColor = vec4(clamp(finalCol, 0.0, 1.0), 1.0);
}
}`
);

this.pointProg = this.createProgram(
`attribute vec3 aPos;
attribute float aHeight;
uniform mat4 uMVP;
uniform float uPointSize;
${fisheyeVs}
varying float vHeight;
void main() {
vHeight = aHeight;
gl_Position = projectWorld(aPos, uMVP);
gl_PointSize = uPointSize;
}`,
`precision mediump float;
varying float vHeight;
uniform sampler2D uColormap;
uniform float uOpacity;
void main() {
vec2 d = gl_PointCoord - vec2(0.5);
if (dot(d, d) > 0.25) discard;
vec3 col = texture2D(uColormap, vec2(clamp(vHeight, 0.0, 1.0), 0.5)).rgb;
gl_FragColor = vec4(col, uOpacity);
}`
);

this.flatProg = this.createProgram(
`attribute vec3 aPos;
uniform mat4 uMVP;
${fisheyeVs}
void main() {
gl_Position = projectWorld(aPos, uMVP);
}`,
`precision mediump float;
uniform vec4 uColor;
void main() {
gl_FragColor = uColor;
}`
);

this.lineProg = this.createProgram(
`attribute vec3 aPos;
attribute vec4 aColor;
uniform mat4 uMVP;
${fisheyeVs}
varying vec4 vColor;
void main() {
vColor = aColor;
gl_Position = projectWorld(aPos, uMVP);
}`,
`precision mediump float;
varying vec4 vColor;
void main() {
gl_FragColor = vColor;
}`
);

this.colorWireProg = this.createProgram(
`attribute vec3 aPos;
attribute float aHeight;
uniform mat4 uMVP;
${fisheyeVs}
varying float vHeight;
void main() {
vHeight = aHeight;
gl_Position = projectWorld(aPos, uMVP);
}`,
`precision mediump float;
varying float vHeight;
uniform sampler2D uColormap;
uniform float uOpacity;
void main() {
vec3 col = texture2D(uColormap, vec2(clamp(vHeight, 0.0, 1.0), 0.5)).rgb;
gl_FragColor = vec4(col, uOpacity);
}`
);

this.sphereProg = this.createProgram(
`attribute vec3 aPos;
attribute vec3 aNormal;
uniform mat4 uMVP;
uniform mat3 uRot;
uniform vec3 uCenter;
uniform float uRadius;
${fisheyeVs}
varying vec3 vPos;
varying vec3 vNormal;
varying vec3 vLocalPos;
void main() {
vec3 worldPos = uCenter + (uRot * aPos) * uRadius;
vPos = worldPos;
vNormal = uRot * aNormal;
vLocalPos = aPos;
gl_Position = projectWorld(worldPos, uMVP);
}`,
`precision highp float;
varying vec3 vPos;
varying vec3 vNormal;
varying vec3 vLocalPos;
uniform vec3 uColor;
uniform vec3 uEye;
void main() {
vec3 N = normalize(vNormal);
vec3 p = normalize(vLocalPos);
float lon = atan(p.y, (abs(p.x) < 1e-5 && abs(p.y) < 1e-5) ? 1e-5 : p.x);
float lat = asin(clamp(p.z, -1.0, 1.0));
float cu = floor((lon / 3.14159265 + 1.0) * 4.0);
float cv = floor((lat / 1.57079633 + 1.0) * 2.0);
float checker = mod(cu + cv, 2.0);
float luma = dot(uColor, vec3(0.299, 0.587, 0.114));
vec3 altCol = luma > 0.72 ? vec3(0.10, 0.13, 0.20) : vec3(0.96, 0.97, 0.99);
vec3 surfCol = mix(uColor, altCol, checker);
vec3 L1 = normalize(vec3(0.55, 0.45, 0.85));
vec3 L2 = normalize(vec3(-0.60, -0.45, 0.72));
vec3 L3 = normalize(vec3(0.55, -0.45, -0.85));
vec3 L4 = normalize(vec3(-0.60, 0.45, -0.72));
vec3 V = normalize(uEye - vPos);
vec3 H1 = normalize(L1 + V);
vec3 H2 = normalize(L2 + V);
vec3 H3 = normalize(L3 + V);
vec3 H4 = normalize(L4 + V);
float diff = min(
  max(dot(N, L1), 0.0) * 0.75 +
  max(dot(N, L2), 0.0) * 0.35 +
  max(dot(N, L3), 0.0) * 0.45 +
  max(dot(N, L4), 0.0) * 0.25,
  1.15
);
float spec = min(
  pow(max(dot(N, H1), 0.0), 48.0) * 0.55 +
  pow(max(dot(N, H2), 0.0), 48.0) * 0.30 +
  pow(max(dot(N, H3), 0.0), 48.0) * 0.35 +
  pow(max(dot(N, H4), 0.0), 48.0) * 0.20,
  0.90
);
float rim = pow(1.0 - max(dot(N, V), 0.0), 2.5) * 0.20;
vec3 col = clamp(surfCol * (0.26 + 0.74 * diff) + vec3(spec) + surfCol * rim, 0.0, 1.0);
gl_FragColor = vec4(col, 1.0);
}`
);

this.sphereInstProg = this.supportsInstancing ? this.createProgram(
`attribute vec3 aPos;
attribute vec3 aNormal;
attribute vec4 aInstPosRad;
attribute vec3 aInstColor;
attribute vec4 aInstQuat;
uniform mat4 uMVP;
${fisheyeVs}
varying vec3 vPos;
varying vec3 vNormal;
varying vec3 vLocalPos;
varying vec3 vColor;
vec3 qrot(vec4 q, vec3 v) {
vec3 t = 2.0 * cross(q.xyz, v);
return v + q.w * t + cross(q.xyz, t);
}
void main() {
vec3 rPos = qrot(aInstQuat, aPos);
vec3 worldPos = aInstPosRad.xyz + rPos * aInstPosRad.w;
vPos = worldPos;
vNormal = qrot(aInstQuat, aNormal);
vLocalPos = aPos;
vColor = aInstColor;
gl_Position = projectWorld(worldPos, uMVP);
}`,
`precision highp float;
varying vec3 vPos;
varying vec3 vNormal;
varying vec3 vLocalPos;
varying vec3 vColor;
uniform vec3 uEye;
void main() {
vec3 N = normalize(vNormal);
vec3 p = normalize(vLocalPos);
float lon = atan(p.y, (abs(p.x) < 1e-5 && abs(p.y) < 1e-5) ? 1e-5 : p.x);
float lat = asin(clamp(p.z, -1.0, 1.0));
float cu = floor((lon / 3.14159265 + 1.0) * 4.0);
float cv = floor((lat / 1.57079633 + 1.0) * 2.0);
float checker = mod(cu + cv, 2.0);
float luma = dot(vColor, vec3(0.299, 0.587, 0.114));
vec3 altCol = luma > 0.72 ? vec3(0.10, 0.13, 0.20) : vec3(0.96, 0.97, 0.99);
vec3 surfCol = mix(vColor, altCol, checker);
vec3 L1 = normalize(vec3(0.55, 0.45, 0.85));
vec3 L2 = normalize(vec3(-0.60, -0.45, 0.72));
vec3 L3 = normalize(vec3(0.55, -0.45, -0.85));
vec3 L4 = normalize(vec3(-0.60, 0.45, -0.72));
vec3 V = normalize(uEye - vPos);
vec3 H1 = normalize(L1 + V);
vec3 H2 = normalize(L2 + V);
vec3 H3 = normalize(L3 + V);
vec3 H4 = normalize(L4 + V);
float diff = min(
  max(dot(N, L1), 0.0) * 0.75 +
  max(dot(N, L2), 0.0) * 0.35 +
  max(dot(N, L3), 0.0) * 0.45 +
  max(dot(N, L4), 0.0) * 0.25,
  1.15
);
float spec = min(
  pow(max(dot(N, H1), 0.0), 48.0) * 0.55 +
  pow(max(dot(N, H2), 0.0), 48.0) * 0.30 +
  pow(max(dot(N, H3), 0.0), 48.0) * 0.35 +
  pow(max(dot(N, H4), 0.0), 48.0) * 0.20,
  0.90
);
float rim = pow(1.0 - max(dot(N, V), 0.0), 2.5) * 0.20;
vec3 col = clamp(surfCol * (0.26 + 0.74 * diff) + vec3(spec) + surfCol * rim, 0.0, 1.0);
gl_FragColor = vec4(col, 1.0);
}`
) : null;

const projLocs = (prog) => ({
uMVP: gl.getUniformLocation(prog, 'uMVP'),
uView: gl.getUniformLocation(prog, 'uView'),
uFisheyeFov: gl.getUniformLocation(prog, 'uFisheyeFov'),
uAspect: gl.getUniformLocation(prog, 'uAspect')
});

this.loc = {
surf: {
aPos: gl.getAttribLocation(this.surfaceProg, 'aPos'),
aNormal: gl.getAttribLocation(this.surfaceProg, 'aNormal'),
aHeight: gl.getAttribLocation(this.surfaceProg, 'aHeight'),
...projLocs(this.surfaceProg),
uColormap: gl.getUniformLocation(this.surfaceProg, 'uColormap'),
uSceneTex: gl.getUniformLocation(this.surfaceProg, 'uSceneTex'),
uResolution: gl.getUniformLocation(this.surfaceProg, 'uResolution'),
uEye: gl.getUniformLocation(this.surfaceProg, 'uEye'),
uOpacity: gl.getUniformLocation(this.surfaceProg, 'uOpacity'),
uLightStrength: gl.getUniformLocation(this.surfaceProg, 'uLightStrength'),
uMaterial: gl.getUniformLocation(this.surfaceProg, 'uMaterial'),
uReflectivity: gl.getUniformLocation(this.surfaceProg, 'uReflectivity'),
uIor: gl.getUniformLocation(this.surfaceProg, 'uIor'),
uThickness: gl.getUniformLocation(this.surfaceProg, 'uThickness'),
uIsLight: gl.getUniformLocation(this.surfaceProg, 'uIsLight'),
uShowGrid: gl.getUniformLocation(this.surfaceProg, 'uShowGrid'),
uHeightTex: gl.getUniformLocation(this.surfaceProg, 'uHeightTex'),
uSurfBounds: gl.getUniformLocation(this.surfaceProg, 'uSurfBounds'),
uBallCount: gl.getUniformLocation(this.surfaceProg, 'uBallCount'),
uBallPosR: gl.getUniformLocation(this.surfaceProg, 'uBallPosR'),
uBallCol: gl.getUniformLocation(this.surfaceProg, 'uBallCol'),
uBallQuat: gl.getUniformLocation(this.surfaceProg, 'uBallQuat')
},
pt: {
aPos: gl.getAttribLocation(this.pointProg, 'aPos'),
aHeight: gl.getAttribLocation(this.pointProg, 'aHeight'),
...projLocs(this.pointProg),
uPointSize: gl.getUniformLocation(this.pointProg, 'uPointSize'),
uColormap: gl.getUniformLocation(this.pointProg, 'uColormap'),
uOpacity: gl.getUniformLocation(this.pointProg, 'uOpacity')
},
flat: {
aPos: gl.getAttribLocation(this.flatProg, 'aPos'),
...projLocs(this.flatProg),
uColor: gl.getUniformLocation(this.flatProg, 'uColor')
},
line: {
aPos: gl.getAttribLocation(this.lineProg, 'aPos'),
aColor: gl.getAttribLocation(this.lineProg, 'aColor'),
...projLocs(this.lineProg)
},
colorWire: {
aPos: gl.getAttribLocation(this.colorWireProg, 'aPos'),
aHeight: gl.getAttribLocation(this.colorWireProg, 'aHeight'),
...projLocs(this.colorWireProg),
uColormap: gl.getUniformLocation(this.colorWireProg, 'uColormap'),
uOpacity: gl.getUniformLocation(this.colorWireProg, 'uOpacity')
},
sphere: {
aPos: gl.getAttribLocation(this.sphereProg, 'aPos'),
aNormal: gl.getAttribLocation(this.sphereProg, 'aNormal'),
...projLocs(this.sphereProg),
uRot: gl.getUniformLocation(this.sphereProg, 'uRot'),
uCenter: gl.getUniformLocation(this.sphereProg, 'uCenter'),
uRadius: gl.getUniformLocation(this.sphereProg, 'uRadius'),
uColor: gl.getUniformLocation(this.sphereProg, 'uColor'),
uEye: gl.getUniformLocation(this.sphereProg, 'uEye')
},
sphereInst: this.sphereInstProg ? {
aPos: gl.getAttribLocation(this.sphereInstProg, 'aPos'),
aNormal: gl.getAttribLocation(this.sphereInstProg, 'aNormal'),
aInstPosRad: gl.getAttribLocation(this.sphereInstProg, 'aInstPosRad'),
aInstColor: gl.getAttribLocation(this.sphereInstProg, 'aInstColor'),
aInstQuat: gl.getAttribLocation(this.sphereInstProg, 'aInstQuat'),
...projLocs(this.sphereInstProg),
uEye: gl.getUniformLocation(this.sphereInstProg, 'uEye')
} : null
};
}

_setProjUniforms(loc, mvp) {
const gl = this.gl;
gl.uniformMatrix4fv(loc.uMVP, false, mvp);
if (loc.uView && this._curView) gl.uniformMatrix4fv(loc.uView, false, this._curView);
if (loc.uFisheyeFov) gl.uniform1f(loc.uFisheyeFov, this._curFisheyeFov || 0);
if (loc.uAspect) gl.uniform1f(loc.uAspect, this._curAspect || 1);
}

_createMeshBuffers() {
const gl = this.gl;
return {
posBuf: gl.createBuffer(),
normBuf: gl.createBuffer(),
heightBuf: gl.createBuffer(),
triIdxBuf: gl.createBuffer(),
sortedTriIdxBuf: gl.createBuffer(),
sortedQuadrant: -1,
meshRevision: 0,
sortedRevision: -1,
wireIdxBuf: gl.createBuffer(),
coarseWireIdxBuf: gl.createBuffer()
};
}

_createColormapTexture() {
const gl = this.gl;
const tex = gl.createTexture();
gl.bindTexture(gl.TEXTURE_2D, tex);
gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
return tex;
}

initBuffers() {
const gl = this.gl;
this.primaryBufs = this._createMeshBuffers();
this.laplacianBufs = this._createMeshBuffers();
this.posBuf = this.primaryBufs.posBuf;
this.normBuf = this.primaryBufs.normBuf;
this.heightBuf = this.primaryBufs.heightBuf;
this.triIdxBuf = this.primaryBufs.triIdxBuf;
this.wireIdxBuf = this.primaryBufs.wireIdxBuf;

this.guidePosBuf = gl.createBuffer();
this.guideColBuf = gl.createBuffer();
this.guideVertCount = 0;

this.probeBuf = gl.createBuffer();
this.probeBufCapacity = 0;

this.vecLinePosBuf = gl.createBuffer();
this.vecLineColBuf = gl.createBuffer();
this.vecTriPosBuf = gl.createBuffer();
this.vecTriColBuf = gl.createBuffer();

const sphereGeo = BallPhysicsEngine.createSphereGeometry(12, 16);
this.spherePosBuf = gl.createBuffer();
gl.bindBuffer(gl.ARRAY_BUFFER, this.spherePosBuf);
gl.bufferData(gl.ARRAY_BUFFER, sphereGeo.positions, gl.STATIC_DRAW);

this.sphereNormBuf = gl.createBuffer();
gl.bindBuffer(gl.ARRAY_BUFFER, this.sphereNormBuf);
gl.bufferData(gl.ARRAY_BUFFER, sphereGeo.normals, gl.STATIC_DRAW);

this.sphereIdxBuf = gl.createBuffer();
gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.sphereIdxBuf);
gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, sphereGeo.indices, gl.STATIC_DRAW);
this.sphereIdxCount = sphereGeo.indexCount;
this.sphereInstBuf = gl.createBuffer();
this._ballInstData = new Float32Array(0);

this.contourPosBuf = gl.createBuffer();
this.contourColBuf = gl.createBuffer();
this.contourVertCount = 0;

this.critLinePosBuf = gl.createBuffer();
this.critLineColBuf = gl.createBuffer();
this.critLineVertCount = 0;
this.criticalPoints = [];

this.colormapTex = this._createColormapTexture();
this.lapColormapTex = this._createColormapTexture();
this.sceneTex = this._createColormapTexture();
this.sceneTexW = 0;
this.sceneTexH = 0;
}

_captureSceneTex() {
const gl = this.gl;
const w = this.glCanvas.width;
const h = this.glCanvas.height;
if (w <= 0 || h <= 0) return;
gl.activeTexture(gl.TEXTURE1);
gl.bindTexture(gl.TEXTURE_2D, this.sceneTex);
if (this.sceneTexW !== w || this.sceneTexH !== h) {
gl.copyTexImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 0, 0, w, h, 0);
this.sceneTexW = w;
this.sceneTexH = h;
} else {
gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 0, 0, w, h);
}
}

_uploadColormapTo(tex, name) {
const gl = this.gl;
const bytes = ColorPalettes.buildTextureBytes(name, 256);
gl.bindTexture(gl.TEXTURE_2D, tex);
gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 256, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
}

uploadColormap(name) {
this._uploadColormapTo(this.colormapTex, name);
}

uploadLaplacianColormap(name) {
this._uploadColormapTo(this.lapColormapTex, name);
}

_uploadMeshTo(s, bufs) {
const gl = this.gl;
if (!s || !s.positions) return;

gl.bindBuffer(gl.ARRAY_BUFFER, bufs.posBuf);
gl.bufferData(gl.ARRAY_BUFFER, s.positions, gl.DYNAMIC_DRAW);

gl.bindBuffer(gl.ARRAY_BUFFER, bufs.normBuf);
gl.bufferData(gl.ARRAY_BUFFER, s.normals, gl.DYNAMIC_DRAW);

gl.bindBuffer(gl.ARRAY_BUFFER, bufs.heightBuf);
gl.bufferData(gl.ARRAY_BUFFER, s.heights, gl.DYNAMIC_DRAW);

gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, bufs.triIdxBuf);
gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, s.triIndices.subarray(0, s.triCount), gl.DYNAMIC_DRAW);
bufs.meshRevision = (bufs.meshRevision || 0) + 1;
bufs.sortedQuadrant = -1;

gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, bufs.wireIdxBuf);
gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, s.wireIndices.subarray(0, s.wireCount), gl.DYNAMIC_DRAW);

if (s.coarseWireIndices && bufs.coarseWireIdxBuf) {
gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, bufs.coarseWireIdxBuf);
gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, s.coarseWireIndices.subarray(0, s.coarseWireCount), gl.DYNAMIC_DRAW);
}

// Pack top-surface heightfield (R=zNorm, G=nx, B=ny, A=vHeight/valid) for 3D ray-traced self-reflection
if (s.res >= 1 && s.validMask && s.bounds) {
const cols = s.res + 1;
const count = cols * cols;
let zMin = Infinity;
let zMax = -Infinity;
for (let idx = 0; idx < count; idx++) {
if (!s.validMask[idx]) continue;
const z = s.positions[idx * 3 + 2];
if (z < zMin) zMin = z;
if (z > zMax) zMax = z;
}
if (zMin <= zMax) {
zMin -= 0.05;
zMax += 0.05;
const zSpan = Math.max(0.1, zMax - zMin);
const halfX = 0.5 * (s.bounds.spanX ?? (s.bounds.xMax - s.bounds.xMin)) * (s.worldScale || 1);
const halfY = 0.5 * (s.bounds.spanY ?? (s.bounds.yMax - s.bounds.yMin)) * (s.worldScale || 1);
if (!bufs.heightTex) bufs.heightTex = this._createColormapTexture();
if (!bufs._heightTexData || bufs._heightTexData.length !== count * 4) {
bufs._heightTexData = new Uint8Array(count * 4);
}
const data = bufs._heightTexData;
for (let idx = 0; idx < count; idx++) {
const o = idx * 4;
if (!s.validMask[idx]) {
data[o] = 0;
data[o + 1] = 128;
data[o + 2] = 128;
data[o + 3] = 0;
continue;
}
const zn = Math.max(0, Math.min(1, (s.positions[idx * 3 + 2] - zMin) / zSpan));
const nx = Math.max(-1, Math.min(1, s.normals[idx * 3]));
const ny = Math.max(-1, Math.min(1, s.normals[idx * 3 + 1]));
const vh = Math.max(0, Math.min(1, s.heights[idx]));
data[o] = Math.round(zn * 255);
data[o + 1] = Math.round((nx * 0.5 + 0.5) * 255);
data[o + 2] = Math.round((ny * 0.5 + 0.5) * 255);
data[o + 3] = Math.round((0.02 + vh * 0.98) * 255);
}
gl.activeTexture(gl.TEXTURE2);
gl.bindTexture(gl.TEXTURE_2D, bufs.heightTex);
gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, cols, cols, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
bufs.heightBounds = [halfX, halfY, zMin, zSpan];
} else {
bufs.heightBounds = [4, 4, -1, 0];
}
}
}

uploadAnalysis() {
const gl = this.gl;
const st = this.store.state;

if (st.showContours && this.surface && this.surface.positions) {
const c = SurfaceAnalysis.buildContours(this.surface, {
levelCount: st.contourLevels || 12,
isLight: st.theme === 'light',
projectToBase: st.showGrid !== false
});
this.contourVertCount = c.vertCount;
if (c.vertCount > 0) {
gl.bindBuffer(gl.ARRAY_BUFFER, this.contourPosBuf);
gl.bufferData(gl.ARRAY_BUFFER, c.positions, gl.DYNAMIC_DRAW);
gl.bindBuffer(gl.ARRAY_BUFFER, this.contourColBuf);
gl.bufferData(gl.ARRAY_BUFFER, c.colors, gl.DYNAMIC_DRAW);
}
} else {
this.contourVertCount = 0;
}

if (st.showCriticalPoints && this.surface && this.surface.positions) {
const crit = SurfaceAnalysis.analyzeCriticalFeatures(this.surface);
this.criticalPoints = crit.points;
this.critLineVertCount = crit.lineVertCount;
if (crit.lineVertCount > 0) {
gl.bindBuffer(gl.ARRAY_BUFFER, this.critLinePosBuf);
gl.bufferData(gl.ARRAY_BUFFER, crit.linePositions, gl.DYNAMIC_DRAW);
gl.bindBuffer(gl.ARRAY_BUFFER, this.critLineColBuf);
gl.bufferData(gl.ARRAY_BUFFER, crit.lineColors, gl.DYNAMIC_DRAW);
}
} else {
this.criticalPoints = [];
this.critLineVertCount = 0;
}
}

uploadMesh() {
this._uploadMeshTo(this.surface, this.primaryBufs);
this.uploadAnalysis();
}

uploadLaplacianMesh() {
this._uploadMeshTo(this.laplacianSurface, this.laplacianBufs);
}

uploadVectors() {
if (!this.vectors) return;
const gl = this.gl;
const v = this.vectors;

gl.bindBuffer(gl.ARRAY_BUFFER, this.vecLinePosBuf);
gl.bufferData(gl.ARRAY_BUFFER, v.linePos, gl.DYNAMIC_DRAW);
gl.bindBuffer(gl.ARRAY_BUFFER, this.vecLineColBuf);
gl.bufferData(gl.ARRAY_BUFFER, v.lineCol, gl.DYNAMIC_DRAW);

gl.bindBuffer(gl.ARRAY_BUFFER, this.vecTriPosBuf);
gl.bufferData(gl.ARRAY_BUFFER, v.triPos, gl.DYNAMIC_DRAW);
gl.bindBuffer(gl.ARRAY_BUFFER, this.vecTriColBuf);
gl.bufferData(gl.ARRAY_BUFFER, v.triCol, gl.DYNAMIC_DRAW);
}

drawVectors3D(mvp) {
const v = this.vectors;
if (!v || (v.lineVertCount === 0 && v.triVertCount === 0)) return;
const gl = this.gl;

gl.useProgram(this.lineProg);
this._setProjUniforms(this.loc.line, mvp);
gl.enableVertexAttribArray(this.loc.line.aPos);
gl.enableVertexAttribArray(this.loc.line.aColor);

if (v.lineVertCount > 0) {
gl.bindBuffer(gl.ARRAY_BUFFER, this.vecLinePosBuf);
gl.vertexAttribPointer(this.loc.line.aPos, 3, gl.FLOAT, false, 0, 0);
gl.bindBuffer(gl.ARRAY_BUFFER, this.vecLineColBuf);
gl.vertexAttribPointer(this.loc.line.aColor, 4, gl.FLOAT, false, 0, 0);
gl.drawArrays(gl.LINES, 0, v.lineVertCount);
}

if (v.triVertCount > 0) {
gl.bindBuffer(gl.ARRAY_BUFFER, this.vecTriPosBuf);
gl.vertexAttribPointer(this.loc.line.aPos, 3, gl.FLOAT, false, 0, 0);
gl.bindBuffer(gl.ARRAY_BUFFER, this.vecTriColBuf);
gl.vertexAttribPointer(this.loc.line.aColor, 4, gl.FLOAT, false, 0, 0);
gl.drawArrays(gl.TRIANGLES, 0, v.triVertCount);
}

gl.disableVertexAttribArray(this.loc.line.aPos);
gl.disableVertexAttribArray(this.loc.line.aColor);
}

buildAxesAndGrid() {
const gl = this.gl;
const st = this.store.state;
const isLight = st.theme === 'light';
const pos = [];
const col = [];

const pushLine = (p1, p2, rgba) => {
pos.push(p1[0], p1[1], p1[2], p2[0], p2[1], p2[2]);
col.push(...rgba, ...rgba);
};

const half = 4.0;
const gridColor = isLight ? [0.25, 0.32, 0.45, 0.22] : [0.58, 0.65, 0.78, 0.18];

if (st.showGrid) {
const steps = 10;
for (let i = 0; i <= steps; i++) {
const v = -half + (i / steps) * (half * 2);
pushLine([v, -half, 0], [v, half, 0], gridColor);
pushLine([-half, v, 0], [half, v, 0], gridColor);
}
}

if (st.showAxes) {
const orig = this.surface.mathToWorld(0, 0, 0);
const ox = orig[0], oy = orig[1], oz = orig[2];
const axLen = 4.6;

pushLine([ox - axLen, oy, oz], [ox + axLen, oy, oz], [0.96, 0.35, 0.42, 0.92]);
pushLine([ox, oy - axLen, oz], [ox, oy + axLen, oz], [0.22, 0.85, 0.56, 0.92]);
pushLine([ox, oy, oz - axLen * 0.7], [ox, oy, oz + axLen * 0.9], [0.28, 0.66, 0.98, 0.92]);
}

this.guideVertCount = pos.length / 3;
gl.bindBuffer(gl.ARRAY_BUFFER, this.guidePosBuf);
gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(pos), gl.DYNAMIC_DRAW);
gl.bindBuffer(gl.ARRAY_BUFFER, this.guideColBuf);
gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(col), gl.DYNAMIC_DRAW);
}

resize(cssWidth, cssHeight, overrideDpr = null) {
this.width = Math.max(1, Math.floor(cssWidth));
this.height = Math.max(1, Math.floor(cssHeight));
this.dpr = overrideDpr || Math.min(window.devicePixelRatio || 1, 2);

const pw = Math.max(1, Math.floor(this.width * this.dpr));
const ph = Math.max(1, Math.floor(this.height * this.dpr));

this.glCanvas.width = pw;
this.glCanvas.height = ph;
this.overlayCanvas.width = pw;
this.overlayCanvas.height = ph;
this.gl.viewport(0, 0, pw, ph);
}

ensureProbeBuffer(byteLen) {
const gl = this.gl;
gl.bindBuffer(gl.ARRAY_BUFFER, this.probeBuf);
if (byteLen > this.probeBufCapacity) {
this.probeBufCapacity = Math.max(byteLen, 4096);
gl.bufferData(gl.ARRAY_BUFFER, this.probeBufCapacity, gl.DYNAMIC_DRAW);
}
}

drawProbe3D(mvp) {
const g = this.probe.meshGeometry;
if (!g) return;
const gl = this.gl;
const isLight = this.store.get('theme') === 'light';

gl.useProgram(this.flatProg);
this._setProjUniforms(this.loc.flat, mvp);
gl.enableVertexAttribArray(this.loc.flat.aPos);

const drawArray = (verts, mode, rgba) => {
if (!verts || verts.length < 6) return;
this.ensureProbeBuffer(verts.byteLength);
gl.bufferSubData(gl.ARRAY_BUFFER, 0, verts);
gl.vertexAttribPointer(this.loc.flat.aPos, 3, gl.FLOAT, false, 0, 0);
gl.uniform4fv(this.loc.flat.uColor, rgba);
gl.drawArrays(mode, 0, verts.length / 3);
};

gl.enable(gl.BLEND);
gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
gl.depthMask(false);

drawArray(g.fillVerts, gl.TRIANGLE_FAN, isLight ? [0.02, 0.55, 0.85, 0.24] : [0.22, 0.78, 0.98, 0.26]);
drawArray(g.gridVerts, gl.LINES, isLight ? [0.05, 0.35, 0.58, 0.62] : [0.75, 0.93, 1.0, 0.62]);
drawArray(g.xNegVerts, gl.LINES, [0.95, 0.35, 0.42, 0.55]);
drawArray(g.xPosVerts, gl.LINES, [1.0, 0.28, 0.38, 1.0]);
drawArray(g.yNegVerts, gl.LINES, [0.22, 0.82, 0.55, 0.55]);
drawArray(g.yPosVerts, gl.LINES, [0.2, 0.98, 0.62, 1.0]);
drawArray(g.outerRingVerts, gl.LINE_STRIP, isLight ? [0.02, 0.45, 0.78, 0.98] : [0.45, 0.92, 1.0, 0.98]);
drawArray(g.needleVerts, gl.LINES, isLight ? [0.85, 0.48, 0.02, 0.98] : [1.0, 0.78, 0.22, 0.98]);

gl.depthMask(true);
gl.disableVertexAttribArray(this.loc.flat.aPos);
}

_drawSurfaceMesh(mesh, bufs, colormapTex, opacity, style, mvp, eye, isLight, isSecondary = false, disableDepthWrite = false) {
const gl = this.gl;
const st = this.store.state;
if (!mesh) return;

if (disableDepthWrite) gl.depthMask(false);

if ((style === 'surface' || style === 'surface-wire') && mesh.triCount > 0) {
gl.useProgram(this.surfaceProg);
this._setProjUniforms(this.loc.surf, mvp);
gl.uniform3fv(this.loc.surf.uEye, eye);
gl.uniform1f(this.loc.surf.uOpacity, opacity);
gl.uniform1f(this.loc.surf.uLightStrength, st.lighting);
if (this.loc.surf.uMaterial) {
gl.uniform1f(this.loc.surf.uMaterial, getSurfaceMaterialCode(st.surfaceMaterial));
}
if (this.loc.surf.uReflectivity) {
gl.uniform1f(this.loc.surf.uReflectivity, Number.isFinite(st.materialReflectivity) ? st.materialReflectivity : 0.6);
}
if (this.loc.surf.uIor) {
gl.uniform1f(this.loc.surf.uIor, Number.isFinite(st.materialIor) ? st.materialIor : 1.52);
}
if (this.loc.surf.uThickness) {
gl.uniform1f(this.loc.surf.uThickness, Number.isFinite(st.surfaceThickness) ? st.surfaceThickness : 0);
}
if (this.loc.surf.uIsLight) {
gl.uniform1f(this.loc.surf.uIsLight, isLight ? 1.0 : 0.0);
}
if (this.loc.surf.uShowGrid) {
gl.uniform1f(this.loc.surf.uShowGrid, st.showGrid ? 1.0 : 0.0);
}
if (this.loc.surf.uSurfBounds) {
const hb = bufs.heightBounds || [4, 4, -1, 0];
gl.uniform4f(this.loc.surf.uSurfBounds, hb[0], hb[1], hb[2], hb[3]);
}
if (this.loc.surf.uHeightTex && bufs.heightTex) {
gl.activeTexture(gl.TEXTURE2);
gl.bindTexture(gl.TEXTURE_2D, bufs.heightTex);
gl.uniform1i(this.loc.surf.uHeightTex, 2);
}
if (this.loc.surf.uBallCount) {
const balls = (this.balls && this.balls.balls) ? this.balls.balls : null;
const maxBalls = 24;
const count = balls ? Math.min(balls.length, maxBalls) : 0;
gl.uniform1i(this.loc.surf.uBallCount, count);
if (count > 0 && this.loc.surf.uBallPosR && this.loc.surf.uBallCol) {
if (!this._reflBallPosR) {
this._reflBallPosR = new Float32Array(maxBalls * 4);
this._reflBallCol = new Float32Array(maxBalls * 3);
this._reflBallQuat = new Float32Array(maxBalls * 4);
}
const startIdx = balls.length - count;
for (let i = 0; i < count; i++) {
const b = balls[startIdx + i];
const p4 = i * 4;
const c3 = i * 3;
this._reflBallPosR[p4] = b.x;
this._reflBallPosR[p4 + 1] = b.y;
this._reflBallPosR[p4 + 2] = b.z;
this._reflBallPosR[p4 + 3] = b.r;
this._reflBallCol[c3] = b.color[0];
this._reflBallCol[c3 + 1] = b.color[1];
this._reflBallCol[c3 + 2] = b.color[2];
const q = b.q;
this._reflBallQuat[p4] = q ? q[0] : 0;
this._reflBallQuat[p4 + 1] = q ? q[1] : 0;
this._reflBallQuat[p4 + 2] = q ? q[2] : 0;
this._reflBallQuat[p4 + 3] = q ? q[3] : 1;
}
gl.uniform4fv(this.loc.surf.uBallPosR, this._reflBallPosR);
gl.uniform3fv(this.loc.surf.uBallCol, this._reflBallCol);
if (this.loc.surf.uBallQuat) {
gl.uniform4fv(this.loc.surf.uBallQuat, this._reflBallQuat);
}
}
}
if (this.loc.surf.uResolution) {
gl.uniform2f(this.loc.surf.uResolution, this.glCanvas.width, this.glCanvas.height);
}
if (this.loc.surf.uSceneTex && this.sceneTex) {
gl.activeTexture(gl.TEXTURE1);
gl.bindTexture(gl.TEXTURE_2D, this.sceneTex);
gl.uniform1i(this.loc.surf.uSceneTex, 1);
}

gl.activeTexture(gl.TEXTURE0);
gl.bindTexture(gl.TEXTURE_2D, colormapTex);
gl.uniform1i(this.loc.surf.uColormap, 0);

gl.bindBuffer(gl.ARRAY_BUFFER, bufs.posBuf);
gl.enableVertexAttribArray(this.loc.surf.aPos);
gl.vertexAttribPointer(this.loc.surf.aPos, 3, gl.FLOAT, false, 0, 0);

gl.bindBuffer(gl.ARRAY_BUFFER, bufs.normBuf);
gl.enableVertexAttribArray(this.loc.surf.aNormal);
gl.vertexAttribPointer(this.loc.surf.aNormal, 3, gl.FLOAT, false, 0, 0);

gl.bindBuffer(gl.ARRAY_BUFFER, bufs.heightBuf);
gl.enableVertexAttribArray(this.loc.surf.aHeight);
gl.vertexAttribPointer(this.loc.surf.aHeight, 1, gl.FLOAT, false, 0, 0);

let triBuf = bufs.triIdxBuf;
if (disableDepthWrite && typeof mesh.getSortQuadrant === 'function') {
const q = mesh.getSortQuadrant(eye[0], eye[1]);
if (q !== 0) {
if (bufs.sortedQuadrant !== q || bufs.sortedRevision !== bufs.meshRevision) {
const sorted = mesh.buildSortedTriIndices(eye[0], eye[1]);
gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, bufs.sortedTriIdxBuf);
gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, sorted, gl.DYNAMIC_DRAW);
bufs.sortedQuadrant = q;
bufs.sortedRevision = bufs.meshRevision;
}
triBuf = bufs.sortedTriIdxBuf;
}
}
gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, triBuf);
if (style === 'surface-wire') {
gl.enable(gl.POLYGON_OFFSET_FILL);
gl.polygonOffset(1.0, 1.0);
}
gl.drawElements(gl.TRIANGLES, mesh.triCount, this.indexType, 0);
if (style === 'surface-wire') {
gl.disable(gl.POLYGON_OFFSET_FILL);
}

gl.disableVertexAttribArray(this.loc.surf.aPos);
gl.disableVertexAttribArray(this.loc.surf.aNormal);
gl.disableVertexAttribArray(this.loc.surf.aHeight);
}

if (style === 'mesh' && mesh.coarseWireCount > 0 && bufs.coarseWireIdxBuf) {
gl.useProgram(this.colorWireProg);
this._setProjUniforms(this.loc.colorWire, mvp);
gl.uniform1f(this.loc.colorWire.uOpacity, opacity);

gl.activeTexture(gl.TEXTURE0);
gl.bindTexture(gl.TEXTURE_2D, colormapTex);
gl.uniform1i(this.loc.colorWire.uColormap, 0);

gl.bindBuffer(gl.ARRAY_BUFFER, bufs.posBuf);
gl.enableVertexAttribArray(this.loc.colorWire.aPos);
gl.vertexAttribPointer(this.loc.colorWire.aPos, 3, gl.FLOAT, false, 0, 0);

gl.bindBuffer(gl.ARRAY_BUFFER, bufs.heightBuf);
gl.enableVertexAttribArray(this.loc.colorWire.aHeight);
gl.vertexAttribPointer(this.loc.colorWire.aHeight, 1, gl.FLOAT, false, 0, 0);

gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, bufs.coarseWireIdxBuf);
gl.drawElements(gl.LINES, mesh.coarseWireCount, this.indexType, 0);
gl.disableVertexAttribArray(this.loc.colorWire.aPos);
gl.disableVertexAttribArray(this.loc.colorWire.aHeight);
}

if ((style === 'wireframe' || style === 'surface-wire') && mesh.wireCount > 0) {
gl.useProgram(this.flatProg);
this._setProjUniforms(this.loc.flat, mvp);
const resAlpha = Math.max(0.14, 0.36 - ((mesh.res - 20) / 160) * 0.18);
const wireAlpha = Math.max(0.2, Math.min(1, opacity));
let wireCol;
if (isSecondary) {
wireCol = style === 'wireframe'
? (isLight ? [0.85, 0.25, 0.15, wireAlpha] : [1.0, 0.52, 0.22, wireAlpha])
: (isLight ? [0.75, 0.20, 0.12, resAlpha * opacity] : [1.0, 0.65, 0.28, resAlpha * opacity]);
} else {
wireCol = style === 'wireframe'
? (isLight ? [0.18, 0.28, 0.65, wireAlpha] : [0.48, 0.68, 1.0, wireAlpha])
: (isLight ? [0.05, 0.08, 0.16, resAlpha * 0.85 * opacity] : [0.05, 0.08, 0.16, resAlpha * opacity]);
}
gl.uniform4fv(this.loc.flat.uColor, wireCol);

gl.bindBuffer(gl.ARRAY_BUFFER, bufs.posBuf);
gl.enableVertexAttribArray(this.loc.flat.aPos);
gl.vertexAttribPointer(this.loc.flat.aPos, 3, gl.FLOAT, false, 0, 0);

gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, bufs.wireIdxBuf);
gl.drawElements(gl.LINES, mesh.wireCount, this.indexType, 0);
gl.disableVertexAttribArray(this.loc.flat.aPos);
}

if (style === 'points' && mesh.vertCount > 0) {
gl.useProgram(this.pointProg);
this._setProjUniforms(this.loc.pt, mvp);
gl.uniform1f(this.loc.pt.uPointSize, Math.max(2.2, 5.2 * this.dpr * (64 / Math.max(32, mesh.res))));
gl.uniform1f(this.loc.pt.uOpacity, opacity);

gl.activeTexture(gl.TEXTURE0);
gl.bindTexture(gl.TEXTURE_2D, colormapTex);
gl.uniform1i(this.loc.pt.uColormap, 0);

gl.bindBuffer(gl.ARRAY_BUFFER, bufs.posBuf);
gl.enableVertexAttribArray(this.loc.pt.aPos);
gl.vertexAttribPointer(this.loc.pt.aPos, 3, gl.FLOAT, false, 0, 0);

gl.bindBuffer(gl.ARRAY_BUFFER, bufs.heightBuf);
gl.enableVertexAttribArray(this.loc.pt.aHeight);
gl.vertexAttribPointer(this.loc.pt.aHeight, 1, gl.FLOAT, false, 0, 0);

gl.drawArrays(gl.POINTS, 0, mesh.vertCount);
gl.disableVertexAttribArray(this.loc.pt.aPos);
gl.disableVertexAttribArray(this.loc.pt.aHeight);
}

if (disableDepthWrite) gl.depthMask(true);
}

render() {
const gl = this.gl;
const st = this.store.state;
const isLight = st.theme === 'light';
const aspect = this.width / Math.max(1, this.height);
const { eye, view, mvp, fisheyeFov } = this.camera.getMatrices(aspect);
this._curView = view;
this._curFisheyeFov = fisheyeFov || 0;
this._curAspect = aspect;

if (isLight) gl.clearColor(0.945, 0.961, 0.976, 1.0);
else gl.clearColor(0.027, 0.043, 0.078, 1.0);

gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
gl.enable(gl.DEPTH_TEST);
gl.depthFunc(gl.LEQUAL);
gl.enable(gl.BLEND);
gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

if (this.guideVertCount > 0) {
gl.useProgram(this.lineProg);
this._setProjUniforms(this.loc.line, mvp);

gl.bindBuffer(gl.ARRAY_BUFFER, this.guidePosBuf);
gl.enableVertexAttribArray(this.loc.line.aPos);
gl.vertexAttribPointer(this.loc.line.aPos, 3, gl.FLOAT, false, 0, 0);

gl.bindBuffer(gl.ARRAY_BUFFER, this.guideColBuf);
gl.enableVertexAttribArray(this.loc.line.aColor);
gl.vertexAttribPointer(this.loc.line.aColor, 4, gl.FLOAT, false, 0, 0);

gl.drawArrays(gl.LINES, 0, this.guideVertCount);
gl.disableVertexAttribArray(this.loc.line.aPos);
gl.disableVertexAttribArray(this.loc.line.aColor);
}

const opaqueSurfaces = [];
const translucentSurfaces = [];

if (st.showSurface !== false) {
const cfg = resolveSurfaceRenderConfig(st);
const getTex = (slot) => (slot === 'laplacian' ? this.lapColormapTex : this.colormapTex);

const enqueueSurface = (mesh, bufs, layerCfg) => {
if (!mesh || !layerCfg) return;
const entry = {
args: [
mesh,
bufs,
getTex(layerCfg.colormapSlot),
layerCfg.opacity,
layerCfg.style,
mvp,
eye,
isLight,
layerCfg.isSecondary
],
opacity: layerCfg.opacity,
material: layerCfg.material,
isFilled: layerCfg.style === 'surface' || layerCfg.style === 'surface-wire'
};
if (layerCfg.opacity < 0.99 || layerCfg.material === 'glass') {
translucentSurfaces.push(entry);
} else {
opaqueSurfaces.push(entry);
}
};

enqueueSurface(this.surface, this.primaryBufs, cfg.primary);
if (cfg.secondary && this.laplacianSurface) {
enqueueSurface(this.laplacianSurface, this.laplacianBufs, cfg.secondary);
}
}

// Pass 1a: Opaque 3D vectors and gravity balls (depth-tested, captured for mirror/glass reflections)
if (st.showVectors && this.vectors) {
this.drawVectors3D(mvp);
}

if (this.balls && this.balls.count > 0) {
this.drawBalls3D(mvp, eye);
}

// Pass 1b: Opaque surfaces (depth write enabled)
for (const entry of opaqueSurfaces) {
this._drawSurfaceMesh(...entry.args, false);
}

// Pass 2: Translucent surfaces (depth write disabled, back-to-front sorted)
if (translucentSurfaces.length > 1) {
translucentSurfaces.sort((a, b) => b.opacity - a.opacity);
}
for (const entry of translucentSurfaces) {
if (entry.material === 'glass') this._captureSceneTex();
this._drawSurfaceMesh(...entry.args, true);
}

if (st.showSurface !== false) {
if (st.showContours && this.contourVertCount > 0) {
this.drawColoredLines3D(this.contourPosBuf, this.contourColBuf, this.contourVertCount, mvp);
}
if (st.showCriticalPoints && this.critLineVertCount > 0) {
this.drawColoredLines3D(this.critLinePosBuf, this.critLineColBuf, this.critLineVertCount, mvp);
}
}

if (this.probe.enabled && this.probe.meshGeometry) {
this.drawProbe3D(mvp);
}

this.renderOverlay(mvp);
}

drawColoredLines3D(posBuf, colBuf, vertCount, mvp) {
if (!vertCount) return;
const gl = this.gl;
gl.useProgram(this.lineProg);
this._setProjUniforms(this.loc.line, mvp);
gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
gl.enableVertexAttribArray(this.loc.line.aPos);
gl.vertexAttribPointer(this.loc.line.aPos, 3, gl.FLOAT, false, 0, 0);
gl.bindBuffer(gl.ARRAY_BUFFER, colBuf);
gl.enableVertexAttribArray(this.loc.line.aColor);
gl.vertexAttribPointer(this.loc.line.aColor, 3, gl.FLOAT, false, 0, 0);
gl.drawArrays(gl.LINES, 0, vertCount);
gl.disableVertexAttribArray(this.loc.line.aPos);
gl.disableVertexAttribArray(this.loc.line.aColor);
}

drawBalls3D(mvp, eye) {
const balls = this.balls.balls;
if (!balls || balls.length === 0) return;
const gl = this.gl;

// GPU-instanced single-draw-call path (WebGL2 native or WebGL1 ANGLE_instanced_arrays)
if (this.supportsInstancing && this.sphereInstProg) {
const count = balls.length;
const floatsPerBall = 11; // vec4(x,y,z,r) + vec3(cr,cg,cb) + vec4(qx,qy,qz,qw)
const needed = count * floatsPerBall;
if (this._ballInstData.length < needed) {
this._ballInstData = new Float32Array(Math.max(needed, 64 * floatsPerBall));
}
const data = this._ballInstData;
for (let i = 0; i < count; i++) {
const b = balls[i];
const o = i * floatsPerBall;
data[o + 0] = b.x;
data[o + 1] = b.y;
data[o + 2] = b.z;
data[o + 3] = b.r;
data[o + 4] = b.color[0];
data[o + 5] = b.color[1];
data[o + 6] = b.color[2];
const q = b.q;
data[o + 7] = q ? q[0] : 0;
data[o + 8] = q ? q[1] : 0;
data[o + 9] = q ? q[2] : 0;
data[o + 10] = q ? q[3] : 1;
}

const loc = this.loc.sphereInst;
const setDivisor = this.isWebGL2
? (a, d) => gl.vertexAttribDivisor(a, d)
: (a, d) => this.instancedExt.vertexAttribDivisorANGLE(a, d);

gl.useProgram(this.sphereInstProg);
this._setProjUniforms(loc, mvp);
gl.uniform3fv(loc.uEye, eye);

gl.bindBuffer(gl.ARRAY_BUFFER, this.spherePosBuf);
gl.enableVertexAttribArray(loc.aPos);
gl.vertexAttribPointer(loc.aPos, 3, gl.FLOAT, false, 0, 0);

gl.bindBuffer(gl.ARRAY_BUFFER, this.sphereNormBuf);
gl.enableVertexAttribArray(loc.aNormal);
gl.vertexAttribPointer(loc.aNormal, 3, gl.FLOAT, false, 0, 0);

gl.bindBuffer(gl.ARRAY_BUFFER, this.sphereInstBuf);
gl.bufferData(gl.ARRAY_BUFFER, data.subarray(0, needed), gl.STREAM_DRAW);
const stride = floatsPerBall * 4;

gl.enableVertexAttribArray(loc.aInstPosRad);
gl.vertexAttribPointer(loc.aInstPosRad, 4, gl.FLOAT, false, stride, 0);
setDivisor(loc.aInstPosRad, 1);

gl.enableVertexAttribArray(loc.aInstColor);
gl.vertexAttribPointer(loc.aInstColor, 3, gl.FLOAT, false, stride, 16);
setDivisor(loc.aInstColor, 1);

gl.enableVertexAttribArray(loc.aInstQuat);
gl.vertexAttribPointer(loc.aInstQuat, 4, gl.FLOAT, false, stride, 28);
setDivisor(loc.aInstQuat, 1);

gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.sphereIdxBuf);
if (this.isWebGL2) {
gl.drawElementsInstanced(gl.TRIANGLES, this.sphereIdxCount, gl.UNSIGNED_SHORT, 0, count);
} else {
this.instancedExt.drawElementsInstancedANGLE(gl.TRIANGLES, this.sphereIdxCount, gl.UNSIGNED_SHORT, 0, count);
}

setDivisor(loc.aInstPosRad, 0);
setDivisor(loc.aInstColor, 0);
setDivisor(loc.aInstQuat, 0);
gl.disableVertexAttribArray(loc.aInstPosRad);
gl.disableVertexAttribArray(loc.aInstColor);
gl.disableVertexAttribArray(loc.aInstQuat);
gl.disableVertexAttribArray(loc.aPos);
gl.disableVertexAttribArray(loc.aNormal);
return;
}

// Fallback per-ball draw loop when instancing is unavailable
const loc = this.loc.sphere;
gl.useProgram(this.sphereProg);
this._setProjUniforms(loc, mvp);
gl.uniform3fv(loc.uEye, eye);

gl.bindBuffer(gl.ARRAY_BUFFER, this.spherePosBuf);
gl.enableVertexAttribArray(loc.aPos);
gl.vertexAttribPointer(loc.aPos, 3, gl.FLOAT, false, 0, 0);

gl.bindBuffer(gl.ARRAY_BUFFER, this.sphereNormBuf);
gl.enableVertexAttribArray(loc.aNormal);
gl.vertexAttribPointer(loc.aNormal, 3, gl.FLOAT, false, 0, 0);

gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.sphereIdxBuf);

const rotMat = this._ballRotMat || (this._ballRotMat = new Float32Array(9));
for (let i = 0; i < balls.length; i++) {
const b = balls[i];
if (this.camera.povMode && b === this.camera.povBall) continue;
BallPhysicsEngine.quatToMat3(b.q, rotMat);
gl.uniformMatrix3fv(loc.uRot, false, rotMat);
gl.uniform3f(loc.uCenter, b.x, b.y, b.z);
gl.uniform1f(loc.uRadius, b.r);
gl.uniform3fv(loc.uColor, b.color);
gl.drawElements(gl.TRIANGLES, this.sphereIdxCount, gl.UNSIGNED_SHORT, 0);
}

gl.disableVertexAttribArray(loc.aPos);
gl.disableVertexAttribArray(loc.aNormal);
}

drawRoundedRect(ctx, x, y, w, h, r) {
ctx.beginPath();
ctx.moveTo(x + r, y);
ctx.lineTo(x + w - r, y);
ctx.quadraticCurveTo(x + w, y, x + w, y + r);
ctx.lineTo(x + w, y + h - r);
ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
ctx.lineTo(x + r, y + h);
ctx.quadraticCurveTo(x, y + h, x, y + h - r);
ctx.lineTo(x, y + r);
ctx.quadraticCurveTo(x, y, x + r, y);
ctx.closePath();
}

renderOverlay(mvp) {
const ctx = this.ctx;
const w = this.width;
const h = this.height;
const st = this.store.state;
const isLight = st.theme === 'light';

ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
ctx.clearRect(0, 0, w, h);

if (st.showAxes) {
const orig = this.surface.mathToWorld(0, 0, 0);
const ox = orig[0], oy = orig[1], oz = orig[2];
const axLen = 4.95;

const labels = [
{ text: '+X', pt: [ox + axLen, oy, oz], color: '#fb7185' },
{ text: '+Y', pt: [ox, oy + axLen, oz], color: '#34d399' },
{ text: '+Z', pt: [ox, oy, oz + axLen * 0.92], color: '#38bdf8' }
];

ctx.font = '700 12px "Inter", sans-serif';
ctx.textAlign = 'center';
ctx.textBaseline = 'middle';

for (const lbl of labels) {
const p = Mat4.projectPoint(mvp, lbl.pt[0], lbl.pt[1], lbl.pt[2], w, h);
if (!p || !p.visible) continue;
ctx.fillStyle = isLight ? 'rgba(255,255,255,0.85)' : 'rgba(15,23,42,0.78)';
this.drawRoundedRect(ctx, p.x - 14, p.y - 10, 28, 20, 6);
ctx.fill();
ctx.fillStyle = lbl.color;
ctx.fillText(lbl.text, p.x, p.y + 0.5);
}

// Origin (0, 0, 0) glowing ringed marker + pill label
const p0 = Mat4.projectPoint(mvp, ox, oy, oz, w, h);
if (p0 && p0.visible) {
ctx.save();
ctx.beginPath();
ctx.arc(p0.x, p0.y, 7, 0, Math.PI * 2);
ctx.fillStyle = isLight ? 'rgba(99, 102, 241, 0.22)' : 'rgba(250, 204, 21, 0.24)';
ctx.fill();

ctx.beginPath();
ctx.arc(p0.x, p0.y, 4, 0, Math.PI * 2);
ctx.fillStyle = isLight ? '#4f46e5' : '#fde047';
ctx.fill();
ctx.lineWidth = 1.5;
ctx.strokeStyle = isLight ? '#ffffff' : '#0f172a';
ctx.stroke();

const tag = '(0, 0, 0)';
ctx.font = '700 10.5px ui-monospace, SFMono-Regular, monospace';
const tw = ctx.measureText(tag).width + 12;
const bx = p0.x + 10;
const by = p0.y - 11;
ctx.fillStyle = isLight ? 'rgba(255, 255, 255, 0.9)' : 'rgba(15, 23, 42, 0.86)';
ctx.strokeStyle = isLight ? 'rgba(79, 70, 229, 0.45)' : 'rgba(250, 204, 21, 0.5)';
ctx.lineWidth = 1;
this.drawRoundedRect(ctx, bx, by, tw, 20, 6);
ctx.fill();
ctx.stroke();

ctx.fillStyle = isLight ? '#1e1b4b' : '#fef08a';
ctx.textAlign = 'left';
ctx.textBaseline = 'middle';
ctx.fillText(tag, bx + 6, by + 10.5);
ctx.restore();
}
}

// Discrete 3D vector tip labels
if (st.showVectors && this.vectors && this.vectors.labels.length > 0) {
ctx.save();
ctx.font = '700 11px ui-monospace, SFMono-Regular, monospace';
ctx.textAlign = 'left';
ctx.textBaseline = 'middle';
for (const lbl of this.vectors.labels) {
const p = Mat4.projectPoint(mvp, lbl.world[0], lbl.world[1], lbl.world[2], w, h);
if (!p || !p.visible) continue;
const tw = ctx.measureText(lbl.text).width + 10;
const bx = p.x + 8;
const by = p.y - 9;
ctx.fillStyle = isLight ? 'rgba(255, 255, 255, 0.88)' : 'rgba(15, 23, 42, 0.84)';
ctx.strokeStyle = lbl.color || '#38bdf8';
ctx.lineWidth = 1;
this.drawRoundedRect(ctx, bx, by, tw, 18, 5);
ctx.fill();
ctx.stroke();
ctx.fillStyle = lbl.color || (isLight ? '#0f172a' : '#f8fafc');
ctx.fillText(lbl.text, bx + 5, by + 9.5);
}
ctx.restore();
}

// Probe Center Pinpoint, Snapped Vector Highlight & Coordinate Callout
if (this.probe.enabled && (this.probe.hit || this.probe.vectorHit)) {
const hit = this.probe.hit;
const vh = this.probe.vectorHit;

if (vh) {
const p0 = Mat4.projectPoint(mvp, vh.p0[0], vh.p0[1], vh.p0[2], w, h);
const p1 = Mat4.projectPoint(mvp, vh.p1[0], vh.p1[1], vh.p1[2], w, h);
const anchor = (p1 && p1.visible) ? p1 : p0;

if (anchor && anchor.visible) {
ctx.save();
if (p0 && p1 && p0.visible && p1.visible) {
ctx.beginPath();
ctx.moveTo(p0.x, p0.y);
ctx.lineTo(p1.x, p1.y);
ctx.strokeStyle = isLight ? 'rgba(245, 158, 11, 0.92)' : 'rgba(250, 204, 21, 0.95)';
ctx.lineWidth = 3.2;
ctx.lineCap = 'round';
ctx.stroke();

ctx.beginPath();
ctx.arc(p0.x, p0.y, 4, 0, Math.PI * 2);
ctx.fillStyle = '#fde047';
ctx.fill();
}

ctx.beginPath();
ctx.arc(anchor.x, anchor.y, 6, 0, Math.PI * 2);
ctx.strokeStyle = isLight ? '#d97706' : '#fde047';
ctx.lineWidth = 2;
ctx.stroke();

ctx.beginPath();
ctx.arc(anchor.x, anchor.y, 3, 0, Math.PI * 2);
ctx.fillStyle = '#ffffff';
ctx.fill();

const vecTxt = `${vh.label}: (${vh.vx.toFixed(2)}i, ${vh.vy.toFixed(2)}j, ${vh.vz.toFixed(2)}k)  |v|=${vh.mag.toFixed(2)}`;
const posTxt = hit
? `x: ${hit.math.x.toFixed(2)}  y: ${hit.math.y.toFixed(2)}  z: ${hit.math.z.toFixed(2)}`
: `tail: (${vh.ox.toFixed(2)}, ${vh.oy.toFixed(2)}, ${vh.oz.toFixed(2)})`;

ctx.font = '600 11px ui-monospace, SFMono-Regular, monospace';
const padX = 10;
const boxW = Math.max(ctx.measureText(vecTxt).width, ctx.measureText(posTxt).width) + padX * 2;
const boxH = 40;
let bx = anchor.x + 14;
let by = anchor.y - boxH - 10;
if (bx + boxW > w - 10) bx = anchor.x - boxW - 14;
if (bx < 10) bx = 10;
if (by < 10) by = anchor.y + 14;
if (by + boxH > h - 10) by = h - boxH - 10;

ctx.fillStyle = isLight ? 'rgba(255, 255, 255, 0.96)' : 'rgba(10, 16, 30, 0.93)';
ctx.strokeStyle = isLight ? 'rgba(217, 119, 6, 0.8)' : 'rgba(250, 204, 21, 0.85)';
ctx.lineWidth = 1.4;
this.drawRoundedRect(ctx, bx, by, boxW, boxH, 7);
ctx.fill();
ctx.stroke();

ctx.textAlign = 'left';
ctx.textBaseline = 'middle';
ctx.fillStyle = isLight ? '#b45309' : '#fef08a';
ctx.fillText(vecTxt, bx + padX, by + 13);
ctx.fillStyle = isLight ? '#334155' : '#bae6fd';
ctx.fillText(posTxt, bx + padX, by + 28);
ctx.restore();
}
} else if (hit) {
const p = Mat4.projectPoint(mvp, hit.world[0], hit.world[1], hit.world[2], w, h);
if (p && p.visible) {
ctx.save();
ctx.beginPath();
ctx.arc(p.x, p.y, 3.4, 0, Math.PI * 2);
ctx.fillStyle = '#ffffff';
ctx.fill();
ctx.lineWidth = 1.8;
ctx.strokeStyle = '#0ea5e9';
ctx.stroke();

let txt = `x: ${hit.math.x.toFixed(2)} y: ${hit.math.y.toFixed(2)} z: ${hit.math.z.toFixed(2)}`;
if (st.surfaceMode === 'laplacian-surface') {
txt = `x: ${hit.math.x.toFixed(2)} y: ${hit.math.y.toFixed(2)} ∇²f: ${hit.math.z.toFixed(2)}`;
} else if ((st.surfaceMode === 'laplacian-color' || st.surfaceMode === 'both') && this.surface.laplacian) {
const lapVal = this.surface.laplacian.evaluate(hit.math.x, hit.math.y, st.t);
if (Number.isFinite(lapVal)) {
txt += ` ∇²f: ${lapVal.toFixed(2)}`;
}
}
ctx.font = '600 11px ui-monospace, SFMono-Regular, monospace';
const padX = 9;
const boxW = ctx.measureText(txt).width + padX * 2;
const boxH = 24;
let bx = p.x + 14;
let by = p.y - boxH - 10;
if (bx + boxW > w - 10) bx = p.x - boxW - 14;
if (bx < 10) bx = 10;
if (by < 10) by = p.y + 14;
if (by + boxH > h - 10) by = h - boxH - 10;

ctx.fillStyle = isLight ? 'rgba(255, 255, 255, 0.94)' : 'rgba(10, 16, 30, 0.9)';
ctx.strokeStyle = isLight ? 'rgba(2, 132, 199, 0.65)' : 'rgba(56, 189, 248, 0.72)';
ctx.lineWidth = 1.2;
this.drawRoundedRect(ctx, bx, by, boxW, boxH, 7);
ctx.fill();
ctx.stroke();

ctx.fillStyle = isLight ? '#0f172a' : '#e0f2fe';
ctx.textAlign = 'left';
ctx.textBaseline = 'middle';
ctx.fillText(txt, bx + padX, by + boxH * 0.5 + 0.5);
ctx.restore();
}
}
}

if (st.showCriticalPoints && st.showSurface !== false) {
this._drawCriticalOverlay(ctx, mvp, w, h, isLight);
}

if (st.surfaceMode === 'both' && st.showSurface !== false) {
this._drawDualSurfaceLegend(ctx, w, h, st, isLight);
}
}

_drawCriticalOverlay(ctx, mvp, w, h, isLight) {
const pts = this.criticalPoints || [];
ctx.save();
for (let i = 0; i < pts.length; i++) {
const pt = pts[i];
const p = Mat4.projectPoint(mvp, pt.world[0], pt.world[1], pt.world[2], w, h);
if (!p || !p.visible) continue;
const col = pt.type === 'max' ? '#fb7185' : pt.type === 'min' ? '#34d399' : '#fbbf24';
const r = 6.5;

ctx.beginPath();
if (pt.type === 'max') {
ctx.moveTo(p.x, p.y - r);
ctx.lineTo(p.x + r * 0.92, p.y + r * 0.72);
ctx.lineTo(p.x - r * 0.92, p.y + r * 0.72);
ctx.closePath();
} else if (pt.type === 'min') {
ctx.moveTo(p.x, p.y + r);
ctx.lineTo(p.x + r * 0.92, p.y - r * 0.72);
ctx.lineTo(p.x - r * 0.92, p.y - r * 0.72);
ctx.closePath();
} else {
ctx.moveTo(p.x, p.y - r);
ctx.lineTo(p.x + r, p.y);
ctx.lineTo(p.x, p.y + r);
ctx.lineTo(p.x - r, p.y);
ctx.closePath();
}
ctx.fillStyle = col;
ctx.fill();
ctx.lineWidth = 1.6;
ctx.strokeStyle = isLight ? '#0f172a' : '#020617';
ctx.stroke();
}

// Compact legend pill in bottom-left of viewport
const legendItems = [
{ sym: '▲', label: 'Max', color: '#fb7185' },
{ sym: '▼', label: 'Min', color: '#34d399' },
{ sym: '◆', label: 'Saddle', color: '#fbbf24' }
];
ctx.font = '600 11px ui-sans-serif, system-ui, -apple-system, sans-serif';
const padX = 10;
const boxH = 26;
const boxW = 196;
const bx = 14;
const by = h - boxH - 64;
ctx.fillStyle = isLight ? 'rgba(255, 255, 255, 0.92)' : 'rgba(10, 16, 30, 0.88)';
ctx.strokeStyle = isLight ? 'rgba(15, 23, 42, 0.16)' : 'rgba(148, 163, 184, 0.25)';
ctx.lineWidth = 1;
this.drawRoundedRect(ctx, bx, by, boxW, boxH, 7);
ctx.fill();
ctx.stroke();

ctx.textBaseline = 'middle';
ctx.textAlign = 'left';
let cx = bx + padX;
for (let i = 0; i < legendItems.length; i++) {
const it = legendItems[i];
ctx.fillStyle = it.color;
ctx.fillText(it.sym, cx, by + boxH * 0.5 + 0.5);
cx += 13;
ctx.fillStyle = isLight ? '#0f172a' : '#e2e8f0';
ctx.fillText(it.label, cx, by + boxH * 0.5 + 0.5);
cx += ctx.measureText(it.label).width + 14;
}
ctx.restore();
}

_drawDualSurfaceLegend(ctx, w, h, st, isLight) {
const cfg = resolveSurfaceRenderConfig({ ...st, surfaceMode: 'both' });

const items = [
{
label: `f(x,y,t) · ${getSurfaceStyleShortLabel(cfg.primary.style)} · ${Math.round(cfg.primary.opacity * 100)}%`,
palette: cfg.primary.colormap,
style: cfg.primary.style,
isSecondary: false
},
{
label: `∇²f · ${getSurfaceStyleShortLabel(cfg.secondary.style)} · ${Math.round(cfg.secondary.opacity * 100)}%`,
palette: cfg.secondary.colormap,
style: cfg.secondary.style,
isSecondary: true
}
];

ctx.save();
ctx.font = '600 11px ui-monospace, SFMono-Regular, monospace';
const swW = 34;
const swH = 9;
const maxTextWidth = Math.max(...items.map((item) => ctx.measureText(item.label).width));
const boxW = Math.max(210, Math.ceil(maxTextWidth) + swW + 28);
const boxH = 48;
const x = 14;
const y = Math.max(60, h - boxH - 68);

ctx.fillStyle = isLight ? 'rgba(255, 255, 255, 0.88)' : 'rgba(10, 16, 30, 0.84)';
ctx.strokeStyle = isLight ? 'rgba(15, 23, 42, 0.14)' : 'rgba(148, 163, 184, 0.25)';
ctx.lineWidth = 1;
this.drawRoundedRect(ctx, x, y, boxW, boxH, 8);
ctx.fill();
ctx.stroke();

ctx.textAlign = 'left';
ctx.textBaseline = 'middle';

items.forEach((item, idx) => {
const rowY = y + 15 + idx * 19;
const swX = x + 10;
if (item.style === 'wireframe') {
ctx.fillStyle = item.isSecondary
? (isLight ? '#d94026' : '#ff8538')
: (isLight ? '#2e47a6' : '#7aadff');
} else {
const bytes = ColorPalettes.buildTextureBytes(item.palette, 32);
const grad = ctx.createLinearGradient(swX, 0, swX + swW, 0);
for (let s = 0; s <= 4; s++) {
const bi = Math.min(31, Math.round((s / 4) * 31)) * 4;
grad.addColorStop(s / 4, `rgb(${bytes[bi]},${bytes[bi + 1]},${bytes[bi + 2]})`);
}
ctx.fillStyle = grad;
}
this.drawRoundedRect(ctx, swX, rowY - swH * 0.5, swW, swH, 3);
ctx.fill();

ctx.fillStyle = isLight ? '#0f172a' : '#e2e8f0';
ctx.fillText(item.label, swX + swW + 8, rowY + 0.5);
});
ctx.restore();
}
}
