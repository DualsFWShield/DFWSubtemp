import { createMat4, perspective, lookAt, composeTRS, multiplyMat4, clamp, lerpColor } from './math3d.js';
import { createProceduralTextures, loadImageTexture, loadExternalPbrTextures } from './textures.js';
import { loadGlbMesh, loadAnimatedGlbModel } from './glb-loader.js';
import {
  buildBoxGeometry,
  buildBeveledBoxGeometry,
  buildSphereGeometry,
  buildCapsuleGeometry,
  buildCylinderGeometry,
  buildTorusGeometry,
  buildConeGeometry,
  buildArchGeometry,
  buildRampGeometry,
  buildPlaneGeometry,
  buildOctahedronGeometry,
  buildPalmFrondGeometry,
  buildVineCurtainGeometry,
  buildTaperedBoxGeometry
} from './meshes.js';

export const LANE_WIDTH = 2.6;

function compileShader(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const info = gl.getShaderInfoLog(shader);
    gl.deleteShader(shader);
    throw new Error(`Shader compile error: ${info}`);
  }
  return shader;
}

function createProgram(gl, vsSource, fsSource) {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vsSource);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSource);
  const prog = gl.createProgram();
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    const info = gl.getProgramInfoLog(prog);
    gl.deleteProgram(prog);
    throw new Error(`Program link error: ${info}`);
  }
  return prog;
}

function uploadMesh(gl, data) {
  const posBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data.positions), gl.STATIC_DRAW);

  const normBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, normBuf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data.normals), gl.STATIC_DRAW);

  const uvBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, uvBuf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data.uvs), gl.STATIC_DRAW);

  const idxBuf = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(data.indices), gl.STATIC_DRAW);

  return { posBuf, normBuf, uvBuf, idxBuf, count: data.indices.length };
}

// ---------- Shaders ----------
const SKY_VS = `
attribute vec2 aPos;
varying vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.999, 1.0);
}
`;

const SKY_FS = `
precision mediump float;
varying vec2 vUv;
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform vec3 uSunColor;
uniform vec3 uFogColor;
uniform float uYawRad;
uniform float uAspect;
uniform float uTime;

void main() {
  float h = clamp(vUv.y, 0.0, 1.0);
  vec3 midSky = mix(uHorizon, uZenith, 0.42);
  vec3 col = mix(uHorizon, midSky, smoothstep(0.16, 0.54, h));
  col = mix(col, uZenith, smoothstep(0.46, 0.94, h));

  // Warm atmospheric horizon band
  float horizonGlow = exp(-abs(h - 0.27) * 6.8) * 0.42;
  col += uSunColor * horizonGlow * 0.52;
  if (h < 0.30) {
    col = mix(uFogColor, col, smoothstep(0.0, 0.30, h));
  }

  // Subtle starfield in dark zenith skies (Cyber Sanctum / Sky Viaduct / Catacombs)
  float zenithLum = dot(uZenith, vec3(0.3, 0.6, 0.1));
  if (zenithLum < 0.18 && h > 0.44) {
    vec2 starCoord = vec2(vUv.x * 110.0 * uAspect + uYawRad * 18.0, vUv.y * 110.0);
    vec2 starGrid = floor(starCoord);
    vec2 starFrac = fract(starCoord) - vec2(0.5);
    float starHash = fract(sin(dot(starGrid, vec2(127.1, 311.7))) * 43758.5453);
    if (starHash > 0.976) {
      vec2 starOff = vec2(fract(starHash * 31.7) - 0.5, fract(starHash * 73.3) - 0.5) * 0.45;
      float starDist = length(starFrac - starOff);
      float starDot = smoothstep(0.24, 0.03, starDist);
      float twinkle = 0.52 + 0.48 * sin(uTime * 2.6 + starHash * 42.0);
      vec3 starCol = mix(vec3(0.84, 0.92, 1.0), uSunColor, 0.25);
      col += starCol * starDot * twinkle * smoothstep(0.44, 0.80, h) * (1.0 - zenithLum * 4.5);
    }
  }

  // Soft radiant sun, warm atmospheric corona & subtle crepuscular light shafts
  float sunX = fract(0.58 - uYawRad * 0.14);
  vec2 dSun = vec2((vUv.x - sunX) * uAspect, vUv.y - 0.72);
  float distSun = length(dSun);
  float sunDisc = 1.0 - smoothstep(0.020, 0.036, distSun);
  float sunCorona = exp(-distSun * 5.6) * 0.72 + exp(-distSun * 2.0) * 0.26;
  float sunAngle = atan(dSun.y, dSun.x);
  float shafts = pow(0.5 + 0.5 * sin(sunAngle * 7.0 + uTime * 0.18), 3.0) * 0.6
               + pow(0.5 + 0.5 * cos(sunAngle * 11.0 - uTime * 0.12), 4.0) * 0.4;
  float shaftMask = exp(-distSun * 2.8) * smoothstep(0.03, 0.14, distSun) * smoothstep(0.24, 0.52, h);
  vec3 warmCore = mix(uSunColor, vec3(1.0, 0.98, 0.88), 0.68);
  col += warmCore * (sunDisc * 1.05) + uSunColor * (sunCorona + shafts * shaftMask * 0.24);

  // Soft sunlit layered clouds with warm sun-facing rim highlights
  float cloudU = vUv.x * 2.7 + uYawRad * 0.30 + uTime * 0.0055;
  float cWave1 = sin(cloudU * 2.8) * 0.44 + cos(cloudU * 6.3) * 0.24 + sin(cloudU * 11.2) * 0.09;
  float cWave2 = cos(cloudU * 4.5 + 1.4) * 0.34 + sin(cloudU * 8.7) * 0.18;
  float cloudTop1 = smoothstep(0.54, 0.72, vUv.y + cWave1 * 0.048);
  float cloudBand = cloudTop1 * (1.0 - smoothstep(0.78, 0.93, vUv.y));
  float cloudWisps = smoothstep(0.40, 0.58, vUv.y + cWave2 * 0.034) * (1.0 - smoothstep(0.62, 0.78, vUv.y));
  float sunAlign = exp(-distSun * 2.4);
  vec3 cloudShadow = mix(uZenith * 0.85, uHorizon, 0.46);
  vec3 cloudLit = mix(vec3(1.0, 0.97, 0.92), uSunColor, 0.32 + sunAlign * 0.38);
  vec3 cloudCol = mix(cloudShadow, cloudLit, smoothstep(0.56, 0.82, vUv.y) * 0.82 + sunAlign * 0.25);
  col = mix(col, cloudCol, clamp(cloudBand * 0.50 + cloudWisps * 0.26, 0.0, 0.72));

  // Far atmospheric mountain silhouette ridge
  float sxFar = (vUv.x + uYawRad * 0.14) * 5.0;
  float ridgeFar = 0.53 + sin(sxFar * 1.32) * 0.058 + cos(sxFar * 2.75 + 1.1) * 0.034;
  if (vUv.y < ridgeFar && vUv.y > 0.20) {
    vec3 mtnFar = mix(uFogColor, uZenith * 0.50 + vec3(0.08, 0.10, 0.18), 0.42);
    float rimFar = smoothstep(ridgeFar - 0.016, ridgeFar, vUv.y);
    mtnFar += uSunColor * rimFar * (0.20 + sunAlign * 0.18);
    float mistFar = smoothstep(0.22, ridgeFar, vUv.y);
    col = mix(col, mix(uFogColor, mtnFar, mistFar * 0.62), 0.70);
  }

  // Mid-distance stepped temple & cliff silhouette layer for depth parallax
  float sxMid = (vUv.x + uYawRad * 0.22) * 7.6;
  float mesaStep = floor(sin(sxMid * 0.95 + 0.6) * 3.0) * 0.016;
  float ridgeMid = 0.42 + sin(sxMid * 1.7 + 2.1) * 0.032 + mesaStep;
  if (vUv.y < ridgeMid && vUv.y > 0.18) {
    vec3 mtnMid = mix(uFogColor, uZenith * 0.36 + uHorizon * 0.22, 0.55);
    float rimMid = smoothstep(ridgeMid - 0.012, ridgeMid, vUv.y);
    mtnMid += uSunColor * rimMid * 0.16;
    float mistMid = smoothstep(0.19, ridgeMid, vUv.y);
    col = mix(col, mix(uFogColor, mtnMid, mistMid * 0.55), 0.62);
  }

  // Soft ACES Filmic tonemap + gentle vibrance lift
  col = (col * (2.51 * col + 0.03)) / (col * (2.43 * col + 0.59) + 0.14);
  col = clamp(col, 0.0, 1.0);
  float luma = dot(col, vec3(0.299, 0.587, 0.114));
  col = clamp(mix(vec3(luma), col, 1.12), 0.0, 1.0);
  gl_FragColor = vec4(col, 1.0);
}
`;

const WORLD_VS = `
attribute vec3 aPosition;
attribute vec3 aNormal;
attribute vec2 aUv;

uniform mat4 uModel;
uniform mat4 uView;
uniform mat4 uProj;
uniform vec3 uInvScaleSq;
uniform float uCurveX;
uniform float uCurveY;
uniform vec2 uUvScale;

varying vec3 vNormal;
varying vec2 vUv;
varying float vViewDist;
varying vec3 vWorldPos;

void main() {
  vec4 worldPos = uModel * vec4(aPosition, 1.0);
  vec4 viewPos = uView * worldPos;
  float dist = max(0.0, -viewPos.z);
  float bend = dist * dist * 0.00046;
  viewPos.x += uCurveX * bend;
  viewPos.y += uCurveY * bend;
  gl_Position = uProj * viewPos;

  // Exact inverse-transpose normal transform under non-uniform scaling
  vNormal = normalize(mat3(uModel) * (aNormal * uInvScaleSq));
  vUv = aUv * uUvScale;
  vViewDist = dist;
  vWorldPos = worldPos.xyz;
}
`;

function createWorldFragmentShader(hasDerivatives) {
  const extHeader = hasDerivatives ? '#extension GL_OES_standard_derivatives : enable\n' : '';
  const perturbFn = hasDerivatives
    ? `
vec3 perturbNormal(vec3 N, vec2 uv, vec3 mapN) {
  vec3 dp1 = dFdx(vWorldPos);
  vec3 dp2 = dFdy(vWorldPos);
  vec2 duv1 = dFdx(uv);
  vec2 duv2 = dFdy(uv);
  vec3 dp2perp = cross(dp2, N);
  vec3 dp1perp = cross(N, dp1);
  vec3 T = dp2perp * duv1.x + dp1perp * duv2.x;
  vec3 B = dp2perp * duv1.y + dp1perp * duv2.y;
  float maxLenSq = max(dot(T, T), dot(B, B));
  if (maxLenSq < 0.00001) return N;
  float invmax = inversesqrt(maxLenSq);
  mat3 TBN = mat3(T * invmax, B * invmax, N);
  return normalize(TBN * mapN);
}
`
    : '';
  const perturbApply = hasDerivatives
    ? `
  if (uNormalStrength > 0.01) {
    vec3 mapN = texture2D(uNormalTex, vUv).xyz * 2.0 - 1.0;
    mapN.xy *= uNormalStrength;
    n = perturbNormal(n, vUv, mapN);
  }
`
    : '';

  return `${extHeader}precision mediump float;

uniform sampler2D uTex;
uniform sampler2D uNormalTex;
uniform float uNormalStrength;
uniform vec3 uTint;
uniform vec3 uEmissive;
uniform vec3 uFogColor;
uniform vec3 uSkyZenith;
uniform float uTorchIntensity;
uniform float uFogNear;
uniform float uFogFar;
uniform float uAlpha;
uniform vec3 uCameraPos;
uniform float uSpecPower;
uniform float uSpecStrength;
uniform vec3 uRimColor;
uniform float uRimStrength;
uniform vec3 uPointPos0;
uniform vec3 uPointCol0;
uniform vec3 uPointPos1;
uniform vec3 uPointCol1;

varying vec3 vNormal;
varying vec2 vUv;
varying float vViewDist;
varying vec3 vWorldPos;

vec3 calcPointLight(vec3 pPos, vec3 pCol, vec3 wPos, vec3 n) {
  vec3 toL = pPos - wPos;
  float d = length(toL);
  float att = 1.0 / (1.0 + d * d * 0.028);
  float ndl = max(dot(n, normalize(toL)), 0.0) * 0.7 + 0.3;
  return pCol * att * ndl;
}
${perturbFn}
void main() {
  vec4 texel = texture2D(uTex, vUv);
  float alpha = texel.a * uAlpha;
  if (alpha < 0.02) discard;

  vec3 n = normalize(vNormal);
${perturbApply}
  vec3 lightDir = normalize(vec3(0.45, 0.85, 0.35));
  vec3 viewDir = normalize(uCameraPos - vWorldPos);

  vec3 linBase = pow(max(texel.rgb * uTint, vec3(0.0001)), vec3(2.2));
  vec3 linFog = pow(max(uFogColor, vec3(0.0001)), vec3(2.2));
  vec3 linSun = pow(max(uRimColor, vec3(0.0001)), vec3(2.2));
  vec3 linZenith = pow(max(uSkyZenith, vec3(0.0001)), vec3(2.2));
  vec3 linEmissive = pow(max(uEmissive, vec3(0.0001)), vec3(2.2));

  float diff = max(dot(n, lightDir), 0.0);
  float wrapDiff = max((dot(n, lightDir) + 0.25) / 1.25, 0.0);
  vec3 sunTint = mix(vec3(1.0), linSun, 0.48);
  vec3 skyFill = linZenith * 0.62 + vec3(0.14, 0.18, 0.25);
  vec3 groundBounce = linFog * 0.36 + vec3(0.13, 0.10, 0.07);
  vec3 hemiLight = mix(groundBounce, skyFill, n.y * 0.5 + 0.5);

  // Crisp wall-base & ground contact AO for grounded 3D depth
  float groundAo = mix(0.68, 1.0, smoothstep(-0.08, 0.92, vWorldPos.y));
  float wallProximity = smoothstep(3.4, 4.45, abs(vWorldPos.x)) * (1.0 - smoothstep(0.0, 1.25, vWorldPos.y));
  float ao = groundAo * (1.0 - wallProximity * 0.26);

  // Periodic warm wall torch bounce along the corridor
  float zMod = abs(mod(vWorldPos.z + 6.0, 12.0) - 6.0);
  float torchProx = exp(-zMod * 0.26) * smoothstep(1.1, 4.2, abs(vWorldPos.x));
  vec3 torchLight = vec3(1.0, 0.54, 0.18) * (torchProx * uTorchIntensity);

  // Specular highlight + Fresnel sky/horizon reflection on glossy materials
  vec3 halfDir = normalize(lightDir + viewDir);
  float ndv = max(dot(n, viewDir), 0.0);
  float spec = pow(max(dot(n, halfDir), 0.0), uSpecPower) * uSpecStrength * 1.15;
  float fresnel = pow(1.0 - ndv, 3.6);
  float rim = pow(1.0 - ndv, 2.8) * uRimStrength;
  vec3 reflDir = reflect(-viewDir, n);
  vec3 envRefl = mix(linFog * 0.85, linZenith * 1.15 + linSun * 0.28, smoothstep(-0.15, 0.78, reflDir.y));
  vec3 sheen = envRefl * (uSpecStrength * (0.06 + 0.30 * fresnel));

  vec3 dynLight = calcPointLight(uPointPos0, uPointCol0, vWorldPos, n)
                + calcPointLight(uPointPos1, uPointCol1, vWorldPos, n)
                + torchLight;

  vec3 lit = linBase * ((hemiLight * 0.60 + sunTint * (diff * 1.16 + wrapDiff * 0.10)) * ao + dynLight)
           + sunTint * spec
           + sheen
           + linSun * rim * 0.78
           + linEmissive;

  // Height-aware atmospheric fog with subtle warm horizon scatter
  float fogT = clamp((vViewDist - uFogNear) / (uFogFar - uFogNear), 0.0, 1.0);
  float heightMist = mix(1.08, 0.82, smoothstep(0.0, 9.5, vWorldPos.y));
  float fog = 1.0 - exp(-fogT * fogT * 2.45 * heightMist);
  vec3 fogCol = mix(linFog, linFog + linSun * 0.12, smoothstep(0.18, 0.92, fogT));
  vec3 combined = mix(lit, fogCol, fog);

  // ACES Filmic tone mapping + gamma encode + gentle vibrance lift
  vec3 mapped = (combined * (2.51 * combined + 0.03)) / (combined * (2.43 * combined + 0.59) + 0.14);
  vec3 gammaCol = pow(clamp(mapped, 0.0001, 1.0), vec3(0.4545));
  float luma = dot(gammaCol, vec3(0.299, 0.587, 0.114));
  gammaCol = clamp(mix(vec3(luma), gammaCol, 1.12), 0.0, 1.0);
  gl_FragColor = vec4(gammaCol, alpha);
}
`;
}

const PARTICLE_VS = `
attribute vec3 aPos;
attribute vec3 aColor;
attribute float aSize;
attribute float aAlpha;

uniform mat4 uView;
uniform mat4 uProj;
uniform float uCurveX;
uniform float uCurveY;
uniform float uDpr;

varying vec3 vColor;
varying float vAlpha;

void main() {
  vec4 viewPos = uView * vec4(aPos, 1.0);
  float dist = max(0.0, -viewPos.z);
  float bend = dist * dist * 0.00046;
  viewPos.x += uCurveX * bend;
  viewPos.y += uCurveY * bend;
  gl_Position = uProj * viewPos;
  gl_PointSize = clamp(aSize * uDpr * (36.0 / max(2.5, dist)), 2.0 * uDpr, 44.0 * uDpr);
  vColor = aColor;
  vAlpha = aAlpha;
}
`;

const PARTICLE_FS = `
precision mediump float;
varying vec3 vColor;
varying float vAlpha;

void main() {
  vec2 d = gl_PointCoord - vec2(0.5);
  float r = dot(d, d);
  if (r > 0.25) discard;
  float soft = pow(1.0 - r * 4.0, 1.5);
  float core = smoothstep(0.11, 0.0, r);
  vec3 col = mix(vColor, vec3(1.0, 0.98, 0.92), core * 0.55);
  gl_FragColor = vec4(col, vAlpha * soft * 0.78);
}
`;

const BLOOM_EXTRACT_FS = `
precision mediump float;
varying vec2 vUv;
uniform sampler2D uTex;

void main() {
  vec3 c = texture2D(uTex, vUv).rgb;
  float peak = max(c.r, max(c.g, c.b));
  float luma = dot(c, vec3(0.299, 0.587, 0.114));
  float contrib = smoothstep(0.66, 0.96, max(peak * 0.92, luma));
  gl_FragColor = vec4(c * contrib, 1.0);
}
`;

const BLOOM_BLUR_FS = `
precision mediump float;
varying vec2 vUv;
uniform sampler2D uTex;
uniform vec2 uStep;

void main() {
  vec3 sum = texture2D(uTex, vUv).rgb * 0.227027;
  sum += texture2D(uTex, vUv + uStep * 1.384615).rgb * 0.316216;
  sum += texture2D(uTex, vUv - uStep * 1.384615).rgb * 0.316216;
  sum += texture2D(uTex, vUv + uStep * 3.230769).rgb * 0.070270;
  sum += texture2D(uTex, vUv - uStep * 3.230769).rgb * 0.070270;
  gl_FragColor = vec4(sum, 1.0);
}
`;

const POST_COMPOSITE_FS = `
precision mediump float;
varying vec2 vUv;
uniform sampler2D uScene;
uniform sampler2D uBloom;
uniform float uBloomStrength;

void main() {
  vec3 scene = texture2D(uScene, vUv).rgb;
  vec3 bloom = texture2D(uBloom, vUv).rgb;
  // Screen-like soft bloom blend so bright skies never blow out to harsh white
  vec3 col = scene + bloom * uBloomStrength * (vec3(1.0) - scene * 0.48);
  // Subtle filmic S-curve contrast polish
  col = clamp(col, 0.0, 1.0);
  col = mix(col, col * col * (3.0 - 2.0 * col), 0.12);
  gl_FragColor = vec4(col, 1.0);
}
`;

export class Renderer3D {
  constructor(canvas) {
    this.canvas = canvas;
    this.gl = null;
    this.fallback2d = null;
    this.isWebGL = false;
    this.dpr = 1;
    this.perfMode = 'auto';
    this.reducedMotion = false;
    this.dfwsAccent = [0.96, 0.75, 0.15];

    this.projMat = createMat4();
    this.viewMat = createMat4();
    this.modelMat = createMat4();
    this.rootMat = createMat4();
    this.childMat = createMat4();
    this.subMat = createMat4();

    this.activeSkyZenith = [0.14, 0.38, 0.68];
    this.activeSkyHorizon = [0.98, 0.72, 0.36];
    this.activeFogColor = [0.84, 0.64, 0.42];
    this.activeSunColor = [1.0, 0.9, 0.58];
    this.activeStoneColor = [0.82, 0.66, 0.44];
    this.activeAccentColor = [0.16, 0.84, 0.46];

    this.maxParticles = 200;
    this.particles = [];
    this.particlePosData = new Float32Array(this.maxParticles * 3);
    this.particleColData = new Float32Array(this.maxParticles * 3);
    this.particleSizeData = new Float32Array(this.maxParticles);
    this.particleAlphaData = new Float32Array(this.maxParticles);
    this.deckMat = createMat4();
    this.headMat = createMat4();
    this.wardenHeadMat = createMat4();
    this.sortedChunkBuf = [];

    this._initContext();
  }

  _initContext() {
    const gl =
      this.canvas.getContext('webgl', { alpha: false, antialias: true, powerPreference: 'high-performance' }) ||
      this.canvas.getContext('experimental-webgl', { alpha: false, antialias: true });

    if (!gl) {
      this.fallback2d = this.canvas.getContext('2d');
      this.isWebGL = false;
      return;
    }

    this.gl = gl;
    this.isWebGL = true;
    this.hasDerivatives = Boolean(gl.getExtension('OES_standard_derivatives'));

    this.skyProg = createProgram(gl, SKY_VS, SKY_FS);
    this.worldProg = createProgram(gl, WORLD_VS, createWorldFragmentShader(this.hasDerivatives));
    this.particleProg = createProgram(gl, PARTICLE_VS, PARTICLE_FS);
    this.bloomExtractProg = createProgram(gl, SKY_VS, BLOOM_EXTRACT_FS);
    this.bloomBlurProg = createProgram(gl, SKY_VS, BLOOM_BLUR_FS);
    this.postCompositeProg = createProgram(gl, SKY_VS, POST_COMPOSITE_FS);
    this.postReady = false;
    this.postFboW = 0;
    this.postFboH = 0;

    this.skyQuadBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.skyQuadBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);

    this.meshes = {
      box: uploadMesh(gl, buildBoxGeometry()),
      bevelBox: uploadMesh(gl, buildBeveledBoxGeometry(0.08)),
      trainBody: uploadMesh(gl, buildBeveledBoxGeometry(0.06, 0.06, 0.012)),
      taperedTorso: uploadMesh(gl, buildTaperedBoxGeometry(1.0, 1.0, 0.72, 0.80)),
      taperedCape: uploadMesh(gl, buildTaperedBoxGeometry(0.65, 1.0, 1.0, 1.0)),
      sphere: uploadMesh(gl, buildSphereGeometry(10, 14)),
      capsule: uploadMesh(gl, buildCapsuleGeometry(5, 12)),
      cylinder: uploadMesh(gl, buildCylinderGeometry(16)),
      torus: uploadMesh(gl, buildTorusGeometry(0.42, 0.12, 20, 8)),
      cone: uploadMesh(gl, buildConeGeometry(12)),
      arch: uploadMesh(gl, buildArchGeometry(10)),
      ramp: uploadMesh(gl, buildRampGeometry()),
      plane: uploadMesh(gl, buildPlaneGeometry()),
      octahedron: uploadMesh(gl, buildOctahedronGeometry()),
      palmFrond: uploadMesh(gl, buildPalmFrondGeometry()),
      vineCurtain: uploadMesh(gl, buildVineCurtainGeometry())
    };

    this.textures = createProceduralTextures(gl);
    this.normalMapByTex = new Map();
    loadExternalPbrTextures(gl, this.textures, this.normalMapByTex);

    this.extModels = {};
    this.extTextures = {};
    this._loadExternalModels();

    this.particlePosBuf = gl.createBuffer();
    this.particleColBuf = gl.createBuffer();
    this.particleSizeBuf = gl.createBuffer();
    this.particleAlphaBuf = gl.createBuffer();

    this.skyLoc = {
      aPos: gl.getAttribLocation(this.skyProg, 'aPos'),
      uZenith: gl.getUniformLocation(this.skyProg, 'uZenith'),
      uHorizon: gl.getUniformLocation(this.skyProg, 'uHorizon'),
      uSunColor: gl.getUniformLocation(this.skyProg, 'uSunColor'),
      uFogColor: gl.getUniformLocation(this.skyProg, 'uFogColor'),
      uYawRad: gl.getUniformLocation(this.skyProg, 'uYawRad'),
      uAspect: gl.getUniformLocation(this.skyProg, 'uAspect'),
      uTime: gl.getUniformLocation(this.skyProg, 'uTime')
    };

    this.worldLoc = {
      aPosition: gl.getAttribLocation(this.worldProg, 'aPosition'),
      aNormal: gl.getAttribLocation(this.worldProg, 'aNormal'),
      aUv: gl.getAttribLocation(this.worldProg, 'aUv'),
      uModel: gl.getUniformLocation(this.worldProg, 'uModel'),
      uView: gl.getUniformLocation(this.worldProg, 'uView'),
      uProj: gl.getUniformLocation(this.worldProg, 'uProj'),
      uInvScaleSq: gl.getUniformLocation(this.worldProg, 'uInvScaleSq'),
      uCurveX: gl.getUniformLocation(this.worldProg, 'uCurveX'),
      uCurveY: gl.getUniformLocation(this.worldProg, 'uCurveY'),
      uUvScale: gl.getUniformLocation(this.worldProg, 'uUvScale'),
      uTex: gl.getUniformLocation(this.worldProg, 'uTex'),
      uNormalTex: gl.getUniformLocation(this.worldProg, 'uNormalTex'),
      uNormalStrength: gl.getUniformLocation(this.worldProg, 'uNormalStrength'),
      uTint: gl.getUniformLocation(this.worldProg, 'uTint'),
      uEmissive: gl.getUniformLocation(this.worldProg, 'uEmissive'),
      uFogColor: gl.getUniformLocation(this.worldProg, 'uFogColor'),
      uSkyZenith: gl.getUniformLocation(this.worldProg, 'uSkyZenith'),
      uTorchIntensity: gl.getUniformLocation(this.worldProg, 'uTorchIntensity'),
      uFogNear: gl.getUniformLocation(this.worldProg, 'uFogNear'),
      uFogFar: gl.getUniformLocation(this.worldProg, 'uFogFar'),
      uAlpha: gl.getUniformLocation(this.worldProg, 'uAlpha'),
      uCameraPos: gl.getUniformLocation(this.worldProg, 'uCameraPos'),
      uSpecPower: gl.getUniformLocation(this.worldProg, 'uSpecPower'),
      uSpecStrength: gl.getUniformLocation(this.worldProg, 'uSpecStrength'),
      uRimColor: gl.getUniformLocation(this.worldProg, 'uRimColor'),
      uRimStrength: gl.getUniformLocation(this.worldProg, 'uRimStrength'),
      uPointPos0: gl.getUniformLocation(this.worldProg, 'uPointPos0'),
      uPointCol0: gl.getUniformLocation(this.worldProg, 'uPointCol0'),
      uPointPos1: gl.getUniformLocation(this.worldProg, 'uPointPos1'),
      uPointCol1: gl.getUniformLocation(this.worldProg, 'uPointCol1')
    };

    this.particleLoc = {
      aPos: gl.getAttribLocation(this.particleProg, 'aPos'),
      aColor: gl.getAttribLocation(this.particleProg, 'aColor'),
      aSize: gl.getAttribLocation(this.particleProg, 'aSize'),
      aAlpha: gl.getAttribLocation(this.particleProg, 'aAlpha'),
      uView: gl.getUniformLocation(this.particleProg, 'uView'),
      uProj: gl.getUniformLocation(this.particleProg, 'uProj'),
      uCurveX: gl.getUniformLocation(this.particleProg, 'uCurveX'),
      uCurveY: gl.getUniformLocation(this.particleProg, 'uCurveY'),
      uDpr: gl.getUniformLocation(this.particleProg, 'uDpr')
    };

    this.bloomExtractLoc = {
      aPos: gl.getAttribLocation(this.bloomExtractProg, 'aPos'),
      uTex: gl.getUniformLocation(this.bloomExtractProg, 'uTex')
    };
    this.bloomBlurLoc = {
      aPos: gl.getAttribLocation(this.bloomBlurProg, 'aPos'),
      uTex: gl.getUniformLocation(this.bloomBlurProg, 'uTex'),
      uStep: gl.getUniformLocation(this.bloomBlurProg, 'uStep')
    };
    this.postCompositeLoc = {
      aPos: gl.getAttribLocation(this.postCompositeProg, 'aPos'),
      uScene: gl.getUniformLocation(this.postCompositeProg, 'uScene'),
      uBloom: gl.getUniformLocation(this.postCompositeProg, 'uBloom'),
      uBloomStrength: gl.getUniformLocation(this.postCompositeProg, 'uBloomStrength')
    };

    gl.bindBuffer(gl.ARRAY_BUFFER, this.particlePosBuf);
    gl.bufferData(gl.ARRAY_BUFFER, this.particlePosData.byteLength, gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.particleColBuf);
    gl.bufferData(gl.ARRAY_BUFFER, this.particleColData.byteLength, gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.particleSizeBuf);
    gl.bufferData(gl.ARRAY_BUFFER, this.particleSizeData.byteLength, gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.particleAlphaBuf);
    gl.bufferData(gl.ARRAY_BUFFER, this.particleAlphaData.byteLength, gl.DYNAMIC_DRAW);

    this.resize();
  }

  _loadExternalModels() {
    const gl = this.gl;
    this.charModels = {};
    this.extTextures = {
      platformer: loadImageTexture(gl, './assets/models/platformer-colormap.png'),
      miniSkate: loadImageTexture(gl, './assets/models/mini-skate-colormap.png'),
      miniCharacters: loadImageTexture(gl, './assets/models/mini-characters-colormap.png'),
      graveyard: loadImageTexture(gl, './assets/models/graveyard-colormap.png'),
      spaceStation: loadImageTexture(gl, './assets/models/space-station-colormap.png')
    };

    const specs = [
      ['coinGold', './assets/models/coin-gold.glb', { normalizeMode: 'centerUniform' }],
      ['jewel', './assets/models/jewel.glb', { normalizeMode: 'centerUniform' }],
      ['cyberPillar', './assets/models/wall-pillar.glb', { normalizeMode: 'groundStretch' }]
    ];

    const staticPromises = specs.map(([key, url, opts]) =>
      loadGlbMesh(url, opts)
        .then((data) => {
          this.extModels[key] = uploadMesh(gl, data);
        })
        .catch(() => {})
    );

    this.assetsReadyPromise = Promise.allSettled(staticPromises);
  }

  setThemeInfo({ perfMode, reducedMotion, accentRgb }) {
    this.perfMode = perfMode || 'auto';
    this.reducedMotion = Boolean(reducedMotion);
    if (Array.isArray(accentRgb) && accentRgb.length === 3) {
      this.dfwsAccent = accentRgb;
    }
    this.resize();
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    const w = Math.max(1, rect.width || window.innerWidth);
    const h = Math.max(1, rect.height || window.innerHeight);
    const maxDpr = this.perfMode === 'low' ? 1.0 : 1.75;
    this.dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
    this.canvas.width = Math.round(w * this.dpr);
    this.canvas.height = Math.round(h * this.dpr);
    if (this.gl) {
      this.gl.viewport(0, 0, this.canvas.width, this.canvas.height);
      this._ensurePostBuffers(this.canvas.width, this.canvas.height);
    }
  }

  _createColorTarget(w, h, withDepth = false) {
    const gl = this.gl;
    const fbo = gl.createFramebuffer();
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);

    let depth = null;
    if (withDepth) {
      depth = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, w, h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
    }

    const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindRenderbuffer(gl.RENDERBUFFER, null);
    return { fbo, tex, depth, w, h, ok };
  }

  _disposeTarget(t) {
    if (!t || !this.gl) return;
    const gl = this.gl;
    if (t.fbo) gl.deleteFramebuffer(t.fbo);
    if (t.tex) gl.deleteTexture(t.tex);
    if (t.depth) gl.deleteRenderbuffer(t.depth);
  }

  _ensurePostBuffers(w, h) {
    if (!this.gl || w < 2 || h < 2) return;
    if (this.postReady && this.postFboW === w && this.postFboH === h) return;
    this._disposeTarget(this.sceneTarget);
    this._disposeTarget(this.bloomTargetA);
    this._disposeTarget(this.bloomTargetB);

    const bw = Math.max(64, Math.floor(w / 4));
    const bh = Math.max(64, Math.floor(h / 4));
    this.sceneTarget = this._createColorTarget(w, h, true);
    this.bloomTargetA = this._createColorTarget(bw, bh, false);
    this.bloomTargetB = this._createColorTarget(bw, bh, false);
    this.postReady = Boolean(this.sceneTarget.ok && this.bloomTargetA.ok && this.bloomTargetB.ok);
    this.postFboW = w;
    this.postFboH = h;
  }

  _runBloomComposite(biome, feverActive) {
    const gl = this.gl;
    const bw = this.bloomTargetA.w;
    const bh = this.bloomTargetA.h;

    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    gl.disable(gl.BLEND);
    gl.disable(gl.CULL_FACE);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.skyQuadBuf);

    // 1. Extract bright highlights into bloomTargetA
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.bloomTargetA.fbo);
    gl.viewport(0, 0, bw, bh);
    gl.useProgram(this.bloomExtractProg);
    gl.enableVertexAttribArray(this.bloomExtractLoc.aPos);
    gl.vertexAttribPointer(this.bloomExtractLoc.aPos, 2, gl.FLOAT, false, 0, 0);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.sceneTarget.tex);
    gl.uniform1i(this.bloomExtractLoc.uTex, 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.disableVertexAttribArray(this.bloomExtractLoc.aPos);

    // 2. Horizontal Gaussian blur -> bloomTargetB
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.bloomTargetB.fbo);
    gl.useProgram(this.bloomBlurProg);
    gl.enableVertexAttribArray(this.bloomBlurLoc.aPos);
    gl.vertexAttribPointer(this.bloomBlurLoc.aPos, 2, gl.FLOAT, false, 0, 0);
    gl.bindTexture(gl.TEXTURE_2D, this.bloomTargetA.tex);
    gl.uniform1i(this.bloomBlurLoc.uTex, 0);
    gl.uniform2f(this.bloomBlurLoc.uStep, 1.35 / bw, 0.0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    // 3. Vertical Gaussian blur -> bloomTargetA
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.bloomTargetA.fbo);
    gl.bindTexture(gl.TEXTURE_2D, this.bloomTargetB.tex);
    gl.uniform2f(this.bloomBlurLoc.uStep, 0.0, 1.35 / bh);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.disableVertexAttribArray(this.bloomBlurLoc.aPos);

    // 4. Final composite -> screen
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.useProgram(this.postCompositeProg);
    gl.enableVertexAttribArray(this.postCompositeLoc.aPos);
    gl.vertexAttribPointer(this.postCompositeLoc.aPos, 2, gl.FLOAT, false, 0, 0);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.sceneTarget.tex);
    gl.uniform1i(this.postCompositeLoc.uScene, 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.bloomTargetA.tex);
    gl.uniform1i(this.postCompositeLoc.uBloom, 1);
    const baseBloom = biome.id === 'cyber_sanctum' || biome.hasCeiling ? 0.52 : 0.36;
    gl.uniform1f(this.postCompositeLoc.uBloomStrength, feverActive ? baseBloom + 0.16 : baseBloom);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.disableVertexAttribArray(this.postCompositeLoc.aPos);
    gl.activeTexture(gl.TEXTURE0);
    gl.depthMask(true);
    gl.enable(gl.DEPTH_TEST);
  }

  spawnParticles(x, y, z, color, count = 10, spread = 2.5, life = 0.45, size = 14) {
    for (let i = 0; i < count; i += 1) {
      if (this.particles.length >= this.maxParticles) {
        this.particles.shift();
      }
      this.particles.push({
        x: x + (Math.random() - 0.5) * 0.4,
        y: y + (Math.random() - 0.5) * 0.4,
        z: z + (Math.random() - 0.5) * 0.4,
        vx: (Math.random() - 0.5) * spread * 2,
        vy: Math.random() * spread * 1.4 + 0.6,
        vz: (Math.random() - 0.5) * spread * 2,
        color,
        life,
        maxLife: life,
        size
      });
    }
  }

  updateParticles(dt) {
    for (let i = this.particles.length - 1; i >= 0; i -= 1) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.vy -= (p.gravity ?? 9.5) * dt;
    }
  }

  _spawnAmbientMotes(scene, dt) {
    if (this.perfMode === 'low' || this.reducedMotion) return;
    if (this.particles.length >= this.maxParticles - 24) return;
    this._ambientTimer = (this._ambientTimer || 0) + dt;
    const interval = scene.state === 'menu' ? 0.16 : 0.10;
    if (this._ambientTimer < interval) return;
    this._ambientTimer = 0;

    const biomeId = scene.biome?.id || 'jungle_metro';
    const isMenu = scene.state === 'menu';
    const zMin = isMenu ? -12 : -36;
    const zMax = isMenu ? 2.5 : -2;
    const z = zMin + Math.random() * (zMax - zMin);
    const x = (Math.random() - 0.5) * 9.6;
    const y = 0.6 + Math.random() * 5.2;

    let color = [1.0, 0.90, 0.55];
    let vy = 0.35 + Math.random() * 0.45;
    let vz = isMenu ? 0.2 : 7.5 + (scene.speedRatio || 0) * 8.0;
    let size = 3.2 + Math.random() * 2.8;
    let life = 1.4 + Math.random() * 0.9;

    if (biomeId === 'catacomb_tunnel') {
      color = [1.0, 0.48, 0.14];
      vy = 0.85 + Math.random() * 0.9;
      size = 3.6 + Math.random() * 3.0;
    } else if (biomeId === 'sky_viaduct') {
      color = [1.0, 0.78, 0.88];
      vy = 0.2 + Math.random() * 0.4;
      size = 3.0 + Math.random() * 2.6;
    } else if (biomeId === 'cyber_sanctum') {
      color = [
        clamp(this.activeAccentColor[0] * 1.15, 0.2, 1.0),
        clamp(this.activeAccentColor[1] * 1.15, 0.2, 1.0),
        clamp(this.activeAccentColor[2] * 1.15, 0.2, 1.0)
      ];
      vy = 0.9 + Math.random() * 0.8;
      size = 3.4 + Math.random() * 2.8;
    }

    this.particles.push({
      x,
      y,
      z,
      vx: (Math.random() - 0.5) * 0.7,
      vy,
      vz,
      gravity: 0,
      color,
      life,
      maxLife: life,
      size
    });
  }

  _bindMesh(mesh) {
    const gl = this.gl;
    const loc = this.worldLoc;
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.posBuf);
    gl.enableVertexAttribArray(loc.aPosition);
    gl.vertexAttribPointer(loc.aPosition, 3, gl.FLOAT, false, 0, 0);

    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.normBuf);
    gl.enableVertexAttribArray(loc.aNormal);
    gl.vertexAttribPointer(loc.aNormal, 3, gl.FLOAT, false, 0, 0);

    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.uvBuf);
    gl.enableVertexAttribArray(loc.aUv);
    gl.vertexAttribPointer(loc.aUv, 2, gl.FLOAT, false, 0, 0);

    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.idxBuf);
  }

  _drawMeshMatrix(
    mesh,
    tex,
    mat4,
    sx, sy, sz,
    tint,
    emissive = [0, 0, 0],
    uvx = 1,
    uvy = 1,
    alpha = 1,
    specStrength = 0.16,
    specPower = 24.0,
    rimStrength = 0.08
  ) {
    const gl = this.gl;
    const loc = this.worldLoc;
    gl.uniformMatrix4fv(loc.uModel, false, mat4);
    gl.uniform3f(
      loc.uInvScaleSq,
      1 / Math.max(0.0001, sx * sx),
      1 / Math.max(0.0001, sy * sy),
      1 / Math.max(0.0001, sz * sz)
    );
    gl.uniform3fv(loc.uTint, tint);
    gl.uniform3fv(loc.uEmissive, emissive);
    gl.uniform2f(loc.uUvScale, uvx, uvy);
    gl.uniform1f(loc.uAlpha, alpha);
    gl.uniform1f(loc.uSpecStrength, specStrength);
    gl.uniform1f(loc.uSpecPower, specPower);
    gl.uniform1f(loc.uRimStrength, rimStrength);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.uniform1i(loc.uTex, 0);

    if (this.hasDerivatives && this.normalMapByTex && this.normalMapByTex.has(tex)) {
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, this.normalMapByTex.get(tex));
      gl.uniform1i(loc.uNormalTex, 1);
      gl.uniform1f(loc.uNormalStrength, 0.72);
    } else {
      gl.uniform1f(loc.uNormalStrength, 0.0);
    }

    this._bindMesh(mesh);
    gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_SHORT, 0);
  }

  _drawMesh(
    mesh,
    tex,
    tx, ty, tz,
    rx, ry, rz,
    sx, sy, sz,
    tint,
    emissive = [0, 0, 0],
    uvx = 1,
    uvy = 1,
    alpha = 1,
    specStrength = 0.16,
    specPower = 24.0,
    rimStrength = 0.08
  ) {
    composeTRS(this.modelMat, tx, ty, tz, rx, ry, rz, sx, sy, sz);
    this._drawMeshMatrix(
      mesh,
      tex,
      this.modelMat,
      sx, sy, sz,
      tint,
      emissive,
      uvx,
      uvy,
      alpha,
      specStrength,
      specPower,
      rimStrength
    );
  }

  _drawChild(parentMat, mesh, tex, tx, ty, tz, rx, ry, rz, sx, sy, sz, tint, emissive = [0, 0, 0], spec = 0.25, specPow = 28, rim = 0.16) {
    composeTRS(this.subMat, tx, ty, tz, rx, ry, rz, sx, sy, sz);
    multiplyMat4(this.childMat, parentMat, this.subMat);
    this._drawMeshMatrix(mesh, tex, this.childMat, sx, sy, sz, tint, emissive, 1, 1, 1, spec, specPow, rim);
  }

  _drawSegment(parentMat, mesh, tex, x0, y0, z0, x1, y1, z1, r, tint, emissive = [0, 0, 0], pad = 0.04, spec = 0.25, specPow = 28, rim = 0.16) {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const dz = z1 - z0;
    const len = Math.hypot(dx, dy, dz) || 0.001;
    const rz = Math.asin(clamp(-dx / len, -1, 1));
    const rx = Math.atan2(dz, dy);
    this._drawChild(
      parentMat,
      mesh,
      tex,
      (x0 + x1) * 0.5,
      (y0 + y1) * 0.5,
      (z0 + z1) * 0.5,
      rx,
      0,
      rz,
      r,
      len + pad,
      r,
      tint,
      emissive,
      spec,
      specPow,
      rim
    );
  }

  render(scene, dt) {
    this._spawnAmbientMotes(scene, dt);
    this.updateParticles(dt);

    if (!this.isWebGL) {
      this._renderFallback2D(scene);
      return;
    }

    const gl = this.gl;
    const biome = scene.biome;
    const smooth = clamp(dt * 3.5, 0, 1);

    const targetSun = biome.syncWithDfwsAccent ? this.dfwsAccent : biome.sunColor;
    const targetAccent = biome.syncWithDfwsAccent ? this.dfwsAccent : biome.accentColor;

    lerpColor(this.activeSkyZenith, this.activeSkyZenith, biome.skyZenith, smooth);
    lerpColor(this.activeSkyHorizon, this.activeSkyHorizon, biome.skyHorizon, smooth);
    lerpColor(this.activeFogColor, this.activeFogColor, biome.fogColor, smooth);
    lerpColor(this.activeSunColor, this.activeSunColor, targetSun, smooth);
    lerpColor(this.activeStoneColor, this.activeStoneColor, biome.stoneColor, smooth);
    lerpColor(this.activeAccentColor, this.activeAccentColor, targetAccent, smooth);

    const usePost = this.postReady && this.perfMode !== 'low';
    gl.bindFramebuffer(gl.FRAMEBUFFER, usePost ? this.sceneTarget.fbo : null);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.depthMask(true);
    gl.clearColor(this.activeFogColor[0], this.activeFogColor[1], this.activeFogColor[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    const aspect = this.canvas.width / Math.max(1, this.canvas.height);
    const baseFov =
      scene.state === 'menu'
        ? 46
        : 55 + (scene.speedRatio || 0) * 14 + (scene.jetpackTimer > 0 ? 5 : 0) + (scene.fovKick || 0);
    const portraitAdjustedFov =
      aspect < 1.0 ? clamp(baseFov / Math.pow(aspect, 0.36), baseFov, 82) : baseFov;
    const fovRad = ((this.reducedMotion ? 58 : portraitAdjustedFov) * Math.PI) / 180;
    perspective(this.projMat, fovRad, aspect, 0.25, 175);

    const shake = this.reducedMotion ? 0 : scene.cameraShake || 0;
    const sx = (Math.random() - 0.5) * shake;
    const sy = (Math.random() - 0.5) * shake * 0.7;

    let camX = 0;
    let camY = 3.5;
    let camZ = 7.6;

    if (scene.state === 'menu') {
      const sway = Math.sin(scene.time * 0.55) * 0.24;
      if (scene.shopPreview && aspect < 1.0) {
        // Mobile bottom-sheet shop: center hero/board in upper 46% of viewport
        if (scene.shopFocus === 'boards') {
          camX = 1.65 + sway * 0.3;
          camY = 1.45;
          camZ = 5.1;
          lookAt(this.viewMat, camX, camY, camZ, 1.48, 0.22, -0.35);
        } else {
          camX = 0.25 + sway * 0.3;
          camY = 1.65;
          camZ = 5.6;
          lookAt(this.viewMat, camX, camY, camZ, 0.05, 0.28, -0.2);
        }
      } else if (scene.shopPreview && scene.shopFocus === 'boards') {
        camX = 2.65 + sway * 0.4;
        camY = 1.65;
        camZ = 4.3;
        lookAt(this.viewMat, camX, camY, camZ, 2.05, 0.68, -0.35);
      } else if (scene.shopPreview) {
        camX = 2.25 + sway * 0.5;
        camY = 1.85;
        camZ = 4.95;
        lookAt(this.viewMat, camX, camY, camZ, 1.15, 0.85, -0.2);
      } else {
        camX = 0.85 + sway;
        camY = 2.02 + Math.sin(scene.time * 0.9) * 0.05;
        camZ = 5.65;
        lookAt(this.viewMat, camX, camY, camZ, 0.25, 0.92, -0.2);
      }
      this.activeCamZ = camZ;
    } else {
      const yaw = scene.cameraTurnYaw || 0;
      const wardenPull = scene.wardenDist < 4.8 ? (4.8 - scene.wardenDist) * 1.1 : 0;
      const distBack = 7.6 + (scene.jetpackTimer > 0 ? 1.3 : 0) + wardenPull;
      camX = scene.player.x * 0.74 - Math.sin(yaw) * distBack + sx;
      if (!scene.rearBranch && Math.abs(yaw) > 0.05) {
        camX = clamp(camX, -3.6, 3.6);
      }
      const heightT = clamp((scene.player.y - 1.5) / 4.5, 0, 1);
      const camOffsetY = 3.85 - heightT * 1.15;
      const maxCamY = biome.hasCeiling ? 8.8 : 9.1;
      camY = clamp(Math.max(3.35, scene.player.y + camOffsetY), 3.35, maxCamY) + sy;
      camZ = Math.cos(yaw) * distBack;
      this.activeCamZ = camZ;
      const targetX = scene.player.x * 0.62 + Math.sin(yaw) * 12;
      const targetY = Math.max(1.15, scene.player.y + 1.4 - heightT * 0.35);
      const targetZ = -Math.cos(yaw) * 12;
      const roll = this.reducedMotion ? 0 : scene.cameraRoll || 0;
      lookAt(this.viewMat, camX, camY, camZ, targetX, targetY, targetZ, Math.sin(roll), Math.cos(roll), 0);
    }

    // ---- Pass 1: Sky & Horizon ----
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    gl.disable(gl.BLEND);
    gl.useProgram(this.skyProg);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.skyQuadBuf);
    gl.enableVertexAttribArray(this.skyLoc.aPos);
    gl.vertexAttribPointer(this.skyLoc.aPos, 2, gl.FLOAT, false, 0, 0);
    gl.uniform3fv(this.skyLoc.uZenith, this.activeSkyZenith);
    gl.uniform3fv(this.skyLoc.uHorizon, this.activeSkyHorizon);
    gl.uniform3fv(this.skyLoc.uSunColor, this.activeSunColor);
    gl.uniform3fv(this.skyLoc.uFogColor, this.activeFogColor);
    gl.uniform1f(this.skyLoc.uYawRad, (scene.worldHeading * Math.PI) / 180 + (scene.cameraTurnYaw || 0));
    gl.uniform1f(this.skyLoc.uAspect, aspect);
    gl.uniform1f(this.skyLoc.uTime, scene.time);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.disableVertexAttribArray(this.skyLoc.aPos);

    // ---- Pass 2: 3D World ----
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    gl.useProgram(this.worldProg);

    const curveFactor = scene.state === 'menu' ? 0 : clamp(scene.curveFactor ?? 1.0, 0.0, 1.0);
    const curveX = this.reducedMotion ? 0 : Math.sin(scene.time * 0.16 + scene.distance * 0.008) * 1.15 * curveFactor;
    const curveY = this.reducedMotion ? 0 : (Math.cos(scene.time * 0.12) * 0.42 - 0.35) * curveFactor;

    gl.uniformMatrix4fv(this.worldLoc.uView, false, this.viewMat);
    gl.uniformMatrix4fv(this.worldLoc.uProj, false, this.projMat);
    gl.uniform1f(this.worldLoc.uCurveX, curveX);
    gl.uniform1f(this.worldLoc.uCurveY, curveY);
    gl.uniform3fv(this.worldLoc.uFogColor, this.activeFogColor);
    gl.uniform3fv(this.worldLoc.uSkyZenith, this.activeSkyZenith);
    const torchPulse = 1.0 + Math.sin(scene.time * 11.0) * 0.08 + Math.sin(scene.time * 19.3) * 0.04;
    gl.uniform1f(this.worldLoc.uTorchIntensity, (biome.hasCeiling ? 0.62 : 0.16) * torchPulse);
    gl.uniform1f(this.worldLoc.uFogNear, 46.0);
    gl.uniform1f(this.worldLoc.uFogFar, 134.0);
    gl.uniform3f(this.worldLoc.uCameraPos, camX, camY, camZ);
    gl.uniform3fv(this.worldLoc.uRimColor, this.activeSunColor);

    const feverPulse = scene.relicFeverTimer > 0 ? 0.85 + Math.sin(scene.time * 14) * 0.2 : 0;
    const auraCol =
      scene.relicFeverTimer > 0
        ? [0.95 * feverPulse, 0.72 * feverPulse, 0.18 * feverPulse]
        : scene.hoverboardTimer > 0
        ? [0.54, 0.40, 0.15]
        : scene.jetpackTimer > 0
        ? [0.76, 0.40, 0.12]
        : scene.magnetTimer > 0
        ? [0.72, 0.22, 0.34]
        : [0.30, 0.22, 0.11];
    gl.uniform3f(this.worldLoc.uPointPos0, scene.player.x, scene.player.y + 1.4, 0.0);
    gl.uniform3fv(this.worldLoc.uPointCol0, auraCol);

    const nearestExpress = scene.obstacles.find((o) => o.kind === 'express_train' && o.z < 10 && o.z > -50);
    if (nearestExpress) {
      gl.uniform3f(this.worldLoc.uPointPos1, nearestExpress.lane * LANE_WIDTH, 1.4, nearestExpress.z + 6.5);
      gl.uniform3f(this.worldLoc.uPointCol1, 1.4, 1.15, 0.75);
    } else {
      const torchChunk = scene.chunks.find((c) => c.type === 'straight' && c.zCenter < 2 && c.zCenter > -24);
      if (torchChunk) {
        const side = torchChunk.id % 2 === 0 ? 1 : -1;
        gl.uniform3f(this.worldLoc.uPointPos1, side * 3.9, 3.5, torchChunk.zCenter);
        gl.uniform3f(this.worldLoc.uPointCol1, 1.15, 0.62, 0.22);
      } else {
        gl.uniform3f(this.worldLoc.uPointPos1, 0, 3.2, -12);
        gl.uniform3f(this.worldLoc.uPointCol1, 0.45, 0.28, 0.12);
      }
    }

    this._renderWorldChunks(scene);
    this._renderRearBranch(scene);
    this._renderDynamicEntities(scene);
    this._renderPlayerAndWarden(scene);
    this._renderTransparentWorldFX(scene);

    gl.disableVertexAttribArray(this.worldLoc.aPosition);
    gl.disableVertexAttribArray(this.worldLoc.aNormal);
    gl.disableVertexAttribArray(this.worldLoc.aUv);

    // ---- Pass 3: Additive Particles ----
    if (this.particles.length > 0) {
      gl.disable(gl.CULL_FACE);
      gl.depthMask(false);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      gl.useProgram(this.particleProg);

      const count = this.particles.length;
      for (let i = 0; i < count; i += 1) {
        const p = this.particles[i];
        this.particlePosData[i * 3] = p.x;
        this.particlePosData[i * 3 + 1] = p.y;
        this.particlePosData[i * 3 + 2] = p.z;
        this.particleColData[i * 3] = p.color[0];
        this.particleColData[i * 3 + 1] = p.color[1];
        this.particleColData[i * 3 + 2] = p.color[2];
        this.particleSizeData[i] = p.size;
        this.particleAlphaData[i] = clamp(p.life / p.maxLife, 0, 1);
      }

      const ploc = this.particleLoc;
      gl.uniformMatrix4fv(ploc.uView, false, this.viewMat);
      gl.uniformMatrix4fv(ploc.uProj, false, this.projMat);
      gl.uniform1f(ploc.uCurveX, curveX);
      gl.uniform1f(ploc.uCurveY, curveY);
      gl.uniform1f(ploc.uDpr, this.dpr);

      gl.bindBuffer(gl.ARRAY_BUFFER, this.particlePosBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.particlePosData.subarray(0, count * 3));
      gl.enableVertexAttribArray(ploc.aPos);
      gl.vertexAttribPointer(ploc.aPos, 3, gl.FLOAT, false, 0, 0);

      gl.bindBuffer(gl.ARRAY_BUFFER, this.particleColBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.particleColData.subarray(0, count * 3));
      gl.enableVertexAttribArray(ploc.aColor);
      gl.vertexAttribPointer(ploc.aColor, 3, gl.FLOAT, false, 0, 0);

      gl.bindBuffer(gl.ARRAY_BUFFER, this.particleSizeBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.particleSizeData.subarray(0, count));
      gl.enableVertexAttribArray(ploc.aSize);
      gl.vertexAttribPointer(ploc.aSize, 1, gl.FLOAT, false, 0, 0);

      gl.bindBuffer(gl.ARRAY_BUFFER, this.particleAlphaBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.particleAlphaData.subarray(0, count));
      gl.enableVertexAttribArray(ploc.aAlpha);
      gl.vertexAttribPointer(ploc.aAlpha, 1, gl.FLOAT, false, 0, 0);

      gl.drawArrays(gl.POINTS, 0, count);
      gl.disableVertexAttribArray(ploc.aPos);
      gl.disableVertexAttribArray(ploc.aColor);
      gl.disableVertexAttribArray(ploc.aSize);
      gl.disableVertexAttribArray(ploc.aAlpha);
      gl.disable(gl.BLEND);
      gl.depthMask(true);
    }

    if (usePost) {
      this._runBloomComposite(biome, scene.relicFeverTimer > 0);
    }
  }

  _draw3DRails(lx, cz, trackLen, railCol) {
    for (const offset of [-0.66, 0.66]) {
      // Dark iron rail foot + sleek narrow brushed-steel crown
      this._drawMesh(
        this.meshes.box,
        this.textures.solid,
        lx + offset, 0.018, cz,
        0, 0, 0,
        0.13, 0.036, trackLen,
        [0.10, 0.11, 0.14],
        [0, 0, 0],
        1, 1, 1, 0.25, 18, 0.06
      );
      this._drawMesh(
        this.meshes.box,
        this.textures.solid,
        lx + offset, 0.056, cz,
        0, 0, 0,
        0.065, 0.052, trackLen,
        railCol,
        [0.01, 0.01, 0.015],
        1, 1, 1, 1.0, 72, 0.30
      );
    }
  }

  _renderOffTrackScenery(chunk, cz, biome) {
    if (biome.hasCeiling) return;

    // Continuous lateral ground terraces to eliminate empty void beside walls
    if (!biome.hasChasm) {
      const sideGroundTex = biome.id === 'cyber_sanctum' ? this.textures.cyberGrid : this.textures.templeStone;
      const sideGroundCol = biome.id === 'cyber_sanctum' ? [0.16, 0.22, 0.30] : this.activeStoneColor;
      for (const side of [-1, 1]) {
        this._drawMesh(this.meshes.box, sideGroundTex, side * 14.5, -0.55, cz, 0, 0, 0, 18.0, 1.0, 12.0, sideGroundCol, [0, 0, 0], 4, 3, 1, 0.08, 16, 0.05);
      }
    }

    if (chunk.id % 2 !== 0) {
      if (biome.id === 'jungle_metro') {
        // Grounded temple colonnade & stepped pyramid silhouette along terraces
        for (const side of [-1, 1]) {
          this._drawMesh(this.meshes.bevelBox, this.textures.templeStone, side * 15.2, 2.8, cz - 2.0, 0, 0, 0, 4.6, 6.2, 4.6, this.activeStoneColor, [0, 0, 0], 1.2, 1.8);
          this._drawMesh(this.meshes.bevelBox, this.textures.templeStone, side * 15.2, 6.6, cz - 2.0, 0, 0, 0, 3.0, 2.0, 3.0, this.activeStoneColor, [0, 0, 0], 0.9, 0.6);
          this._drawMesh(this.meshes.bevelBox, this.textures.solid, side * 15.2, 7.85, cz - 2.0, 0, 0, 0, 1.8, 0.55, 1.8, [0.92, 0.72, 0.28], [0.14, 0.09, 0.02], 1, 1, 1, 0.65, 36, 0.25);
        }
      } else if (biome.id === 'sky_viaduct') {
        // Distant grounded twilight spires rising from the cloud sea below
        for (const side of [-1, 1]) {
          this._drawMesh(this.meshes.bevelBox, this.textures.templeStone, side * 15.5, -2.5, cz, 0, 0, 0, 2.8, 12.0, 2.8, [0.36, 0.32, 0.48], [0, 0, 0], 0.8, 3.0);
          this._drawMesh(this.meshes.cone, this.textures.solid, side * 15.5, 4.6, cz, 0, 0, 0, 3.2, 2.4, 3.2, [0.24, 0.22, 0.36], [0, 0, 0], 1, 1, 1, 0.5, 32, 0.2);
          this._drawMesh(this.meshes.box, this.textures.solid, side * 14.05, 1.8, cz, 0, 0, 0, 0.14, 1.6, 0.42, [1.0, 0.78, 0.36], [0.95, 0.66, 0.22]);
        }
      }
      return;
    }

    for (const side of [-1, 1]) {
      const sx = side * 8.2;
      if (biome.id === 'jungle_metro') {
        // Tapered curved palm trunk
        const barkCol = [0.32, 0.21, 0.12];
        this._drawMesh(this.meshes.capsule, this.textures.solid, sx, 1.1, cz, 0, 0, side * 0.08, 0.40, 2.5, 0.40, barkCol);
        this._drawMesh(this.meshes.capsule, this.textures.solid, sx - side * 0.24, 3.0, cz, 0, 0, side * 0.22, 0.32, 2.2, 0.32, barkCol);
        this._drawMesh(this.meshes.capsule, this.textures.solid, sx - side * 0.62, 4.7, cz, 0, 0, side * 0.36, 0.24, 1.8, 0.24, barkCol);

        // Stepped ancient temple ruin tower with mossy cornice
        this._drawMesh(this.meshes.bevelBox, this.textures.templeStone, side * 12.8, 2.4, cz - 4, 0, 0, 0, 4.2, 6.8, 4.2, this.activeStoneColor, [0, 0, 0], 1.2, 1.8);
        this._drawMesh(this.meshes.bevelBox, this.textures.solid, side * 12.8, 5.95, cz - 4, 0, 0, 0, 4.5, 0.36, 4.5, [0.16, 0.46, 0.22], [0, 0, 0], 1, 1, 1, 0.12, 14, 0.08);
        this._drawMesh(this.meshes.bevelBox, this.textures.templeStone, side * 12.8, 7.1, cz - 4, 0, 0, 0, 2.6, 2.2, 2.6, this.activeStoneColor, [0, 0, 0], 0.8, 0.7);
      } else if (biome.id === 'sky_viaduct') {
        this._drawMesh(this.meshes.sphere, this.textures.solid, sx * 1.25, -4.8, cz, 0, 0, 0, 6.8, 2.2, 8.0, [0.84, 0.66, 0.80]);
        this._drawMesh(this.meshes.bevelBox, this.textures.templeStone, sx, 1.6, cz, 0, 0, 0, 1.3, 5.6, 1.3, this.activeStoneColor, [0, 0, 0], 0.5, 2.0);
        // Warm glowing twilight viaduct lantern atop outer pier
        this._drawMesh(this.meshes.sphere, this.textures.solid, sx, 4.75, cz, 0, 0, 0, 0.55, 0.55, 0.55, [1.0, 0.84, 0.45], [0.95, 0.68, 0.22]);
      } else if (biome.id === 'cyber_sanctum') {
        if (this.extModels.cyberPillar && this.extTextures.spaceStation) {
          this._drawMesh(
            this.extModels.cyberPillar,
            this.extTextures.spaceStation,
            sx, 0, cz,
            0, side > 0 ? -Math.PI * 0.5 : Math.PI * 0.5, 0,
            2.2, 8.8, 1.9,
            [0.24, 0.30, 0.40],
            [0, 0, 0],
            1, 1, 1, 0.45, 36, 0.24
          );
        } else {
          this._drawMesh(this.meshes.bevelBox, this.textures.cyberGrid, sx, 3.0, cz, 0, 0, 0, 1.8, 8.8, 1.8, [0.16, 0.22, 0.30], [0, 0, 0], 1, 2, 1, 0.45, 36, 0.22);
        }
        // Bright glowing energy core strip on cyber monolith
        this._drawMesh(this.meshes.box, this.textures.solid, sx - side * 0.86, 3.6, cz, 0, 0, 0, 0.14, 6.2, 0.42, this.activeAccentColor, [this.activeAccentColor[0] * 0.95, this.activeAccentColor[1] * 0.95, this.activeAccentColor[2] * 0.95]);
      }
    }
  }

  _renderWorldChunks(scene) {
    const biome = scene.biome;
    const isCyber = biome.id === 'cyber_sanctum';
    const texGround = isCyber ? this.textures.cyberGrid : this.textures.track;
    const texWall = isCyber ? this.textures.cyberGrid : biome.hasCeiling ? this.textures.tunnelStone : this.textures.templeStone;
    const wallCol = isCyber ? [0.68, 0.78, 0.90] : this.activeStoneColor;
    const trackLen = 12;

    for (let idx = 0; idx < scene.chunks.length; idx += 1) {
      const chunk = scene.chunks[idx];
      const cz = chunk.zCenter;
      if (cz < -130 || cz > 34) continue;

      if (chunk.type === 'turn_left' || chunk.type === 'turn_right' || chunk.type === 'turn_fork') {
        this._renderTurnPlaza(chunk, scene, texGround, texWall);
        if (!chunk.turned) break;
        continue;
      }

      for (let lane = 0; lane < 3; lane += 1) {
        const lx = (lane - 1) * LANE_WIDTH;
        const isGap = chunk.gaps && chunk.gaps[lane];
        if (!isGap) {
          this._drawMesh(
            this.meshes.box,
            texGround,
            lx, -0.5, cz,
            0, 0, 0,
            LANE_WIDTH * 0.96, 1.0, trackLen,
            [1, 1, 1],
            biome.id === 'cyber_sanctum' ? [this.activeAccentColor[0] * 0.06, this.activeAccentColor[1] * 0.06, this.activeAccentColor[2] * 0.06] : [0, 0, 0],
            1, 2.2, 1, 0.08, 16, 0.04
          );
          this._draw3DRails(lx, cz, trackLen, biome.railColor);
        } else {
          // Broken rail stubs on gap edges (no floating continuous rails over chasms)
          for (const stubZ of [cz + 5.3, cz - 5.3]) {
            this._drawMesh(this.meshes.box, this.textures.solid, lx - 0.66, 0.04, stubZ, 0, 0, 0, 0.12, 0.09, 1.3, biome.railColor);
            this._drawMesh(this.meshes.box, this.textures.solid, lx + 0.66, 0.04, stubZ, 0, 0, 0, 0.12, 0.09, 1.3, biome.railColor);
          }
        }
      }

      // World-proportional UVs on walls, cornices & pillars (omit side wall strictly on rearBranch intersection chunk)
      const wallH = biome.hasCeiling ? 11.4 : 3.4;
      const wallY = wallH * 0.5 - 0.4;
      const pillarY = biome.hasCeiling ? 4.2 : chunk.id % 2 === 0 ? 3.4 : 2.6;
      const pillarH = biome.hasCeiling ? 8.8 : chunk.id % 2 === 0 ? 7.4 : 5.8;
      for (const side of [-1, 1]) {
        if (scene.rearBranch && scene.rearBranch.side === side && chunk.id === scene.rearBranch.chunkId) continue;
        const wx = side * 4.95;
        this._drawMesh(this.meshes.box, texWall, wx, wallY, cz, 0, 0, 0, 1.45, wallH, trackLen, wallCol, [0, 0, 0], 1.6, biome.hasCeiling ? 2.4 : 0.95, 1, isCyber ? 0.35 : 0.10, isCyber ? 32 : 16, isCyber ? 0.16 : 0.06);
        // Dark stone/metal plinth baseboard grounding walls into the track bed
        this._drawMesh(this.meshes.bevelBox, this.textures.solid, wx - side * 0.62, 0.20, cz, 0, 0, 0, 0.32, 0.44, trackLen, isCyber ? [0.09, 0.12, 0.18] : [0.22, 0.19, 0.17], [0, 0, 0], 1, 1, 1, 0.25, 22, 0.08);
        if (isCyber) {
          // Glowing neon accent strip running continuously along cyber sanctum walls
          this._drawMesh(this.meshes.box, this.textures.solid, wx - side * 0.74, 2.75, cz, 0, 0, 0, 0.06, 0.14, trackLen, this.activeAccentColor, [this.activeAccentColor[0] * 0.9, this.activeAccentColor[1] * 0.9, this.activeAccentColor[2] * 0.9]);
        }
        if (!biome.hasCeiling) {
          const capCol = biome.id === 'jungle_metro' ? [0.20, 0.48, 0.24] : isCyber ? [0.14, 0.19, 0.28] : wallCol;
          this._drawMesh(this.meshes.bevelBox, isCyber ? this.textures.solid : texWall, wx - side * 0.1, wallH - 0.35, cz, 0, 0, 0, 1.78, 0.46, trackLen, biome.id === 'jungle_metro' ? this.activeStoneColor : capCol, [0, 0, 0], 2.2, 0.25, 1, isCyber ? 0.42 : 0.12, isCyber ? 32 : 16, isCyber ? 0.18 : 0.06);
          if (biome.id === 'jungle_metro') {
            this._drawMesh(this.meshes.bevelBox, this.textures.solid, wx - side * 0.12, wallH - 0.08, cz, 0, 0, 0, 1.56, 0.14, trackLen * 0.96, capCol, [0, 0, 0], 1, 1, 1, 0.12, 14, 0.08);
          }
        }
        this._drawMesh(this.meshes.box, texWall, wx, -5.8, cz, 0, 0, 0, 1.6, 10.0, 2.2, wallCol, [0, 0, 0], 0.6, 2.5);
        this._drawMesh(this.meshes.bevelBox, texWall, wx - side * 0.36, pillarY, cz, 0, 0, 0, 1.04, pillarH, 1.28, wallCol, [0, 0, 0], 0.45, 2.2, 1, isCyber ? 0.38 : 0.16, 24, 0.12);
        // Sculpted pillar capital
        if (!biome.hasCeiling) {
          this._drawMesh(this.meshes.bevelBox, this.textures.solid, wx - side * 0.36, pillarY + pillarH * 0.5 + 0.16, cz, 0, 0, 0, 1.26, 0.34, 1.48, isCyber ? [0.14, 0.18, 0.26] : [0.58, 0.48, 0.38], [0, 0, 0], 1, 1, 1, 0.3, 24, 0.14);
        }

        // Sculpted dark wrought-iron bronze torch bracket + brazier bowl + ember glow & flame
        this._drawMesh(this.meshes.bevelBox, this.textures.solid, wx - side * 0.66, 2.96, cz, 0, 0, side * 0.35, 0.36, 0.14, 0.14, [0.16, 0.14, 0.13], [0, 0, 0], 1, 1, 1, 0.7, 36, 0.15);
        this._drawMesh(this.meshes.cylinder, this.textures.solid, wx - side * 0.85, 3.16, cz, 0, 0, 0, 0.44, 0.30, 0.44, [0.20, 0.17, 0.14], [0, 0, 0], 1, 1, 1, 0.75, 40, 0.18);
        this._drawMesh(this.meshes.cylinder, this.textures.solid, wx - side * 0.85, 3.31, cz, 0, 0, 0, 0.34, 0.06, 0.34, [1.0, 0.48, 0.12], [0.85, 0.35, 0.06]);
        const flicker = 0.85 + Math.sin(scene.time * 16 + cz) * 0.18;
        const flameCol = biome.id === 'cyber_sanctum' ? this.activeAccentColor : [1.0, 0.52, 0.12];
        this._drawMesh(this.meshes.cone, this.textures.solid, wx - side * 0.85, 3.56 + flicker * 0.06, cz, 0, 0, 0, 0.34, 0.64 * flicker, 0.34, flameCol, [flameCol[0] * 0.85, flameCol[1] * 0.65, flameCol[2] * 0.35]);
        this._drawMesh(this.meshes.cone, this.textures.solid, wx - side * 0.85, 3.52 + flicker * 0.05, cz, 0, 0, 0, 0.18, 0.42 * flicker, 0.18, [1.0, 0.94, 0.65], [0.95, 0.85, 0.45]);

        // Alternating Subway Graffiti / Transit Map / Neon Relic murals with dark metallic frame
        if (!biome.hasCeiling && chunk.id % 2 === 1) {
          const muralPool = [this.textures.subwayGraffiti, this.textures.subwayMap, this.textures.subwayNeon];
          const muralTex = muralPool[(Math.floor(chunk.id / 2) + (side > 0 ? 1 : 0)) % muralPool.length];
          this._drawMesh(this.meshes.box, this.textures.solid, wx - side * 0.73, 1.65, cz + 6.0, 0, 0, 0, 0.04, 2.42, 4.58, [0.14, 0.16, 0.20]);
          this._drawMesh(this.meshes.box, muralTex, wx - side * 0.75, 1.65, cz + 6.0, 0, 0, 0, 0.04, 2.25, 4.4, [1, 1, 1], [0.02, 0.02, 0.02], 1, 1, 1, 0.25, 24, 0.08);
        }
      }

      this._renderOffTrackScenery(chunk, cz, biome);

      // Continuous lateral catenary cables & steel gantries only on Sky Viaduct (keeps Jungle Metro temple vista clean)
      if (biome.id === 'sky_viaduct') {
        for (const lx of [-LANE_WIDTH, LANE_WIDTH]) {
          this._drawMesh(
            this.meshes.box,
            this.textures.solid,
            lx, 9.4, cz,
            0, 0, 0,
            0.035, 0.035, trackLen,
            [0.24, 0.28, 0.34]
          );
        }
        if (chunk.id % 4 === 1) {
          const gz = cz + 6.0;
          for (const side of [-1, 1]) {
            this._drawMesh(this.meshes.bevelBox, this.textures.solid, side * 4.10, 0.22, gz, 0, 0, 0, 0.42, 0.44, 0.44, [0.14, 0.16, 0.20], [0, 0, 0], 1, 1, 1, 0.5, 28, 0.1);
            this._drawMesh(this.meshes.box, this.textures.solid, side * 4.14, 4.8, gz, 0, 0, 0, 0.22, 9.6, 0.24, [0.22, 0.26, 0.32], [0, 0, 0], 1, 1, 1, 0.6, 32, 0.12);
          }
          this._drawMesh(this.meshes.bevelBox, this.textures.solid, 0, 9.65, gz, 0, 0, 0, 8.55, 0.24, 0.24, [0.24, 0.28, 0.34], [0, 0, 0], 1, 1, 1, 0.6, 32, 0.12);
          for (const lx of [-LANE_WIDTH, LANE_WIDTH]) {
            this._drawMesh(this.meshes.box, this.textures.solid, lx, 9.52, gz, 0, 0, 0, 0.06, 0.26, 0.06, [0.34, 0.38, 0.45]);
          }
          // Signal box mounted directly against left gantry post with steel bracket
          this._drawMesh(this.meshes.box, this.textures.solid, -4.04, 4.35, gz + 0.1, 0, 0, 0, 0.28, 0.12, 0.12, [0.22, 0.26, 0.32]);
          this._drawMesh(this.meshes.bevelBox, this.textures.solid, -3.82, 4.35, gz + 0.1, 0, 0, 0, 0.42, 0.86, 0.32, [0.12, 0.14, 0.18]);
          this._drawMesh(this.meshes.sphere, this.textures.solid, -3.82, 4.55, gz + 0.26, 0, 0, 0, 0.18, 0.18, 0.1, [0.15, 0.95, 0.45], [0.15, 0.95, 0.45]);
          this._drawMesh(this.meshes.sphere, this.textures.solid, -3.82, 4.18, gz + 0.26, 0, 0, 0, 0.18, 0.18, 0.1, [1.0, 0.65, 0.1], [0.4, 0.25, 0.05]);
        }
      }

      // Curved Archways + Golden Keystone (alpha-cutout hanging vines rendered in transparent pass)
      if (biome.hasCeiling) {
        this._drawMesh(this.meshes.arch, this.textures.tunnelStone, 0, 7.2, cz, 0, 0, 0, 11.4, 9.0, trackLen * 0.98, this.activeStoneColor, [0, 0, 0], 2, 1.2);
        // Sculpted dark-stone vaulted structural rib arch every chunk for strong tunnel rhythm
        this._drawMesh(this.meshes.arch, this.textures.solid, 0, 6.95, cz, 0, 0, 0, 10.75, 8.3, 0.72, [0.18, 0.16, 0.20], [0, 0, 0], 1, 1, 1, 0.32, 24, 0.14);
      } else if (chunk.id % 2 === 0) {
        if (biome.id === 'cyber_sanctum') {
          this._drawMesh(this.meshes.arch, this.textures.cyberGrid, 0, 6.8, cz, 0, 0, 0, 11.6, 7.8, 1.1, [0.45, 0.56, 0.70], [0, 0, 0], 2, 0.6, 1, 0.45, 36, 0.25);
          this._drawMesh(this.meshes.arch, this.textures.solid, 0, 6.72, cz, 0, 0, 0, 11.1, 7.4, 0.42, this.activeAccentColor, [this.activeAccentColor[0] * 0.95, this.activeAccentColor[1] * 0.95, this.activeAccentColor[2] * 0.95], 1, 1, 1, 0.9, 48, 0.35);
        } else {
          this._drawMesh(this.meshes.arch, this.textures.templeStone, 0, 6.8, cz, 0, 0, 0, 11.4, 7.6, 1.35, this.activeStoneColor, [0, 0, 0], 2.2, 0.6);
          this._drawMesh(this.meshes.bevelBox, this.textures.templeStone, 0, 10.38, cz, 0, 0, 0, 1.45, 0.85, 1.5, [0.95, 0.76, 0.34], [0.10, 0.06, 0.01], 0.5, 0.4);
        }
      }
    }
  }

  _renderTurnPlaza(chunk, scene, texGround, texWall) {
    const cz = chunk.zCenter;
    const biome = scene.biome;

    this._drawMesh(this.meshes.box, texGround, 0, -0.5, cz, 0, 0, 0, 11.4, 1.0, 12.0, [1, 1, 1], [0, 0, 0], 3, 3);
    for (const lx of [-LANE_WIDTH, 0, LANE_WIDTH]) {
      this._draw3DRails(lx, cz, 12.0, biome.railColor);
    }
    this._drawMesh(this.meshes.box, texWall, 0, -6.0, cz, 0, 0, 0, 11.2, 10.0, 11.8, this.activeStoneColor);
    const plazaWallH = biome.hasCeiling ? 12.6 : 7.8;
    const plazaWallY = biome.hasCeiling ? 5.9 : 3.4;
    this._drawMesh(this.meshes.bevelBox, texWall, 0, plazaWallY, cz - 6.4, 0, 0, 0, 12.6, plazaWallH, 1.6, this.activeStoneColor, [0, 0, 0], 3, 1.5);

    if (biome.hasCeiling) {
      this._drawMesh(this.meshes.box, this.textures.tunnelStone, 0, 11.6, cz, 0, 0, 0, 12.6, 1.2, 12.4, this.activeStoneColor, [0, 0, 0], 2, 2);
    }

    const leftAllowed = chunk.type === 'turn_left' || chunk.type === 'turn_fork';
    const rightAllowed = chunk.type === 'turn_right' || chunk.type === 'turn_fork';

    if (leftAllowed) {
      const col = chunk.leftBiome ? chunk.leftBiome.accentColor : this.activeAccentColor;
      this._drawMesh(this.meshes.plane, this.textures.chevronLeft, -2.5, 3.2, cz - 5.45, Math.PI * 0.5, 0, 0, 3.2, 1, 1.8, col, [col[0] * 0.65, col[1] * 0.65, col[2] * 0.65]);
      this._drawMesh(this.meshes.plane, this.textures.chevronLeft, -2.2, 0.05, cz, 0, 0, 0, 3.4, 1, 3.4, col, [col[0] * 0.5, col[1] * 0.5, col[2] * 0.5]);
      this._renderPerpendicularCorridor(cz, -1, texGround, texWall, biome, chunk.leftBiome);
    }

    if (rightAllowed) {
      const col = chunk.rightBiome ? chunk.rightBiome.accentColor : this.activeAccentColor;
      this._drawMesh(this.meshes.plane, this.textures.chevronRight, 2.5, 3.2, cz - 5.45, Math.PI * 0.5, 0, 0, 3.2, 1, 1.8, col, [col[0] * 0.65, col[1] * 0.65, col[2] * 0.65]);
      this._drawMesh(this.meshes.plane, this.textures.chevronRight, 2.2, 0.05, cz, 0, 0, 0, 3.4, 1, 3.4, col, [col[0] * 0.5, col[1] * 0.5, col[2] * 0.5]);
      this._renderPerpendicularCorridor(cz, 1, texGround, texWall, biome, chunk.rightBiome);
    }

    if (!leftAllowed) {
      this._drawMesh(this.meshes.box, texWall, -4.95, plazaWallY, cz, 0, 0, 0, 1.45, plazaWallH, 12.0, this.activeStoneColor, [0, 0, 0], 2.5, 1.5);
    }
    if (!rightAllowed) {
      this._drawMesh(this.meshes.box, texWall, 4.95, plazaWallY, cz, 0, 0, 0, 1.45, plazaWallH, 12.0, this.activeStoneColor, [0, 0, 0], 2.5, 1.5);
    }
  }

  _renderPerpendicularCorridor(cz, dir, texGround, texWall, biome, targetBiome = null) {
    const bAccent = targetBiome ? targetBiome.accentColor : this.activeAccentColor;
    const bStone = targetBiome ? targetBiome.stoneColor : this.activeStoneColor;
    const tGround = targetBiome
      ? targetBiome.id === 'cyber_sanctum'
        ? this.textures.cyberGrid
        : this.textures.track
      : texGround;
    const tWall = targetBiome
      ? targetBiome.id === 'cyber_sanctum'
        ? this.textures.cyberGrid
        : targetBiome.hasCeiling
        ? this.textures.tunnelStone
        : this.textures.templeStone
      : texWall;
    const tCeil = targetBiome ? targetBiome.hasCeiling : biome.hasCeiling;
    const tRail = targetBiome ? targetBiome.railColor : biome.railColor;

    this._drawMesh(this.meshes.bevelBox, tWall, dir * 5.6, 10.6, cz, 0, 0, 0, 1.5, 1.4, 11.4, bStone, [bAccent[0] * 0.15, bAccent[1] * 0.15, bAccent[2] * 0.15]);
    for (const pzOff of [-5.1, 5.1]) {
      this._drawMesh(this.meshes.bevelBox, tWall, dir * 5.6, 5.0, cz + pzOff, 0, 0, 0, 1.45, 10.8, 1.2, bStone, [0, 0, 0], 0.45, 2.2);
    }

    for (let i = 0; i < 5; i += 1) {
      const segX = dir * (11.7 + i * 12.0);
      this._drawMesh(this.meshes.box, tGround, segX, -0.5, cz, 0, Math.PI * 0.5, 0, 8.4, 1.0, 12.0, [1, 1, 1], [0, 0, 0], 2, 2);
      for (const laneOff of [-LANE_WIDTH, 0, LANE_WIDTH]) {
        for (const rOff of [-0.66, 0.66]) {
          this._drawMesh(this.meshes.box, this.textures.solid, segX, 0.045, cz + laneOff + rOff, 0, 0, 0, 12.0, 0.09, 0.1, tRail, [0.03, 0.03, 0.04], 1, 1, 1, 0.8, 36, 0.18);
        }
      }
      this._drawMesh(this.meshes.box, tWall, segX, -5.8, cz, 0, 0, 0, 12.0, 9.6, 9.8, bStone);
      const corrWallY = tCeil ? 5.3 : 1.6;
      const corrWallH = tCeil ? 11.4 : 3.6;
      for (const side of [-1, 1]) {
        this._drawMesh(this.meshes.box, tWall, segX, corrWallY, cz + side * 4.9, 0, 0, 0, 12.0, corrWallH, 1.4, bStone, [0, 0, 0], 2.5, 1.0);
      }
      if (tCeil) {
        this._drawMesh(this.meshes.box, this.textures.tunnelStone, segX, 11.5, cz, 0, 0, 0, 12.0, 1.2, 11.4, bStone);
      } else if (i % 2 === 0) {
        this._drawMesh(this.meshes.arch, tWall, segX, 6.8, cz, 0, Math.PI * 0.5, 0, 11.4, 7.6, 1.35, bStone, [0, 0, 0], 2.2, 0.6);
        for (const side of [-1, 1]) {
          this._drawMesh(this.meshes.cylinder, this.textures.solid, segX, 3.16, cz + side * 4.1, 0, 0, 0, 0.44, 0.30, 0.44, [0.20, 0.17, 0.14], [0, 0, 0], 1, 1, 1, 0.75, 40, 0.18);
          this._drawMesh(this.meshes.cone, this.textures.solid, segX, 3.52, cz + side * 4.1, 0, 0, 0, 0.32, 0.60, 0.32, [1.0, 0.52, 0.12], [0.85, 0.35, 0.05]);
        }
      }
    }
  }

  _renderRearBranch(scene) {
    if (!scene.rearBranch || scene.rearBranch.timer <= 0) return;
    const biome = scene.biome;
    const texGround = biome.id === 'cyber_sanctum' ? this.textures.cyberGrid : this.textures.track;
    const texWall = biome.hasCeiling ? this.textures.tunnelStone : this.textures.templeStone;
    const matchChunk = scene.chunks.find((c) => c.id === scene.rearBranch.chunkId);
    const branchZ = matchChunk ? matchChunk.zCenter : scene.rearBranch.z;
    this._renderPerpendicularCorridor(branchZ, scene.rearBranch.side, texGround, texWall, biome);
  }

  _getTrainTextures(obs, biome) {
    if (obs.kind === 'express_train') {
      return { side: this.textures.trainSide_crimson, front: this.textures.trainFront_crimson };
    }
    if (biome.id === 'sky_viaduct') {
      return { side: this.textures.trainSide_azure, front: this.textures.trainFront_azure };
    }
    if (biome.id === 'cyber_sanctum') {
      return { side: this.textures.trainSide_emerald, front: this.textures.trainFront_emerald };
    }
    return { side: this.textures.trainSide_amber, front: this.textures.trainFront_amber };
  }

  _renderDynamicEntities(scene) {
    const biome = scene.biome;

    for (const obs of scene.obstacles) {
      if (obs.z < -130 || obs.z > 24) continue;
      const x = obs.lane * LANE_WIDTH;

      if (obs.kind === 'train' || obs.kind === 'express_train') {
        const len = obs.length || 11.2;
        const h = 2.75;
        const w = 2.18;
        const isExp = obs.kind === 'express_train';
        const texSet = this._getTrainTextures(obs, biome);

        // Front & rear bogie axles visible from front on rails
        for (const wzOff of [-len * 0.34, len * 0.38]) {
          this._drawMesh(this.meshes.box, this.textures.solid, x, 0.22, obs.z + wzOff, 0, 0, 0, 1.56, 0.18, 0.65, [0.14, 0.16, 0.2]);
          for (const wxOff of [-0.68, 0.68]) {
            this._drawMesh(this.meshes.cylinder, this.textures.solid, x + wxOff, 0.22, obs.z + wzOff, 0, 0, Math.PI * 0.5, 0.42, 0.16, 0.42, [0.28, 0.32, 0.38], [0, 0, 0], 1, 1, 1, 0.7, 32, 0.15);
          }
        }

        // Chamfered car body with world-bounded Z bevel + sculpted 3D roof & nose trim
        const noseZ = obs.z + len * 0.5;
        this._drawMesh(this.meshes.trainBody, texSet.side, x, 0.25 + h * 0.5, obs.z, 0, 0, 0, w, h, len, [1, 1, 1], [0, 0, 0], Math.max(1, Math.round(len / 5)), 1, 1, 0.52, 42, 0.26);
        // Sculpted dark lower undercarriage skirt
        this._drawMesh(this.meshes.bevelBox, this.textures.solid, x, 0.34, obs.z, 0, 0, 0, w * 1.01, 0.28, len * 0.98, [0.10, 0.12, 0.16], [0, 0, 0], 1, 1, 1, 0.35, 24, 0.10);
        // Rounded roof fairing + central pantograph rail + detailed AC pods
        this._drawMesh(this.meshes.bevelBox, this.textures.trainRoof, x, 3.00, obs.z, 0, 0, 0, w * 0.92, 0.20, len * 0.99, [1, 1, 1], [0, 0, 0], 1, 2, 1, 0.28, 28, 0.12);
        this._drawMesh(this.meshes.box, this.textures.solid, x, 3.12, obs.z, 0, 0, 0, 0.18, 0.06, len * 0.90, [0.22, 0.26, 0.32], [0, 0, 0], 1, 1, 1, 0.65, 36, 0.16);
        for (const acZ of [-len * 0.24, len * 0.24]) {
          this._drawMesh(this.meshes.bevelBox, this.textures.solid, x, 3.16, obs.z + acZ, 0, 0, 0, 1.24, 0.22, 1.85, [0.24, 0.28, 0.34], [0, 0, 0], 1, 1, 1, 0.45, 30, 0.14);
          this._drawMesh(this.meshes.box, this.textures.solid, x, 3.28, obs.z + acZ, 0, 0, 0, 0.92, 0.03, 1.42, [0.10, 0.12, 0.16]);
        }
        // Raised metallic/glowing side accent rails
        const sideRailCol = isExp ? [1.0, 0.28, 0.22] : [0.82, 0.86, 0.92];
        const sideRailEm = isExp ? [0.85, 0.18, 0.12] : [0.06, 0.06, 0.08];
        for (const s of [-w * 0.506, w * 0.506]) {
          this._drawMesh(this.meshes.box, this.textures.solid, x + s, 1.32, obs.z, 0, 0, 0, 0.05, 0.12, len * 0.97, sideRailCol, sideRailEm, 1, 1, 1, 0.85, 48, 0.25);
        }

        // Front panel + 3D sculpted nose details (recessed windshield visor, glowing LED sign, 3D headlight pods, heavy bumper & coupler)
        this._drawMesh(this.meshes.box, texSet.front, x, 0.25 + h * 0.5, noseZ + 0.008, 0, 0, 0, w * 0.96, h * 0.94, 0.04, [1, 1, 1], isExp ? [0.16, 0.08, 0.05] : [0.04, 0.04, 0.05], 1, 1, 1, 0.55, 44, 0.28);
        // 3D overhanging roof brow / sun visor above windshield
        this._drawMesh(this.meshes.bevelBox, this.textures.solid, x, 2.86, noseZ + 0.10, 0.18, 0, 0, w * 0.90, 0.16, 0.24, [0.14, 0.17, 0.22], [0, 0, 0], 1, 1, 1, 0.5, 36, 0.18);
        // 3D glossy tinted windshield pane with dark frame
        this._drawMesh(this.meshes.bevelBox, this.textures.solid, x, 2.02, noseZ + 0.055, -0.06, 0, 0, w * 0.78, 0.84, 0.07, [0.09, 0.16, 0.26], [0.03, 0.06, 0.10], 1, 1, 1, 1.0, 80, 0.42);
        // 3D glowing destination LED bar
        const ledCol = isExp ? [1.0, 0.34, 0.22] : [1.0, 0.84, 0.28];
        this._drawMesh(this.meshes.box, this.textures.solid, x, 2.60, noseZ + 0.055, 0, 0, 0, 1.06, 0.16, 0.06, ledCol, [ledCol[0] * 0.95, ledCol[1] * 0.85, ledCol[2] * 0.45]);
        // Twin 3D protruding chrome headlight housings & glowing lenses
        const lampCol = isExp ? [1.0, 0.88, 0.55] : [1.0, 0.96, 0.82];
        const lampEm = isExp ? [1.15, 0.85, 0.38] : [0.95, 0.88, 0.62];
        for (const hx of [-0.62, 0.62]) {
          this._drawMesh(this.meshes.cylinder, this.textures.solid, x + hx, 1.02, noseZ + 0.05, Math.PI * 0.5, 0, 0, 0.36, 0.11, 0.36, [0.22, 0.26, 0.32], [0, 0, 0], 1, 1, 1, 0.85, 48, 0.25);
          this._drawMesh(this.meshes.sphere, this.textures.solid, x + hx, 1.02, noseZ + 0.095, 0, 0, 0, 0.27, 0.27, 0.12, lampCol, lampEm, 1, 1, 1, 1.0, 64, 0.35);
        }
        // Heavy 3D front bumper & steel coupler
        this._drawMesh(this.meshes.bevelBox, this.textures.solid, x, 0.36, noseZ + 0.12, 0, 0, 0, w * 0.94, 0.28, isExp ? 0.38 : 0.26, isExp ? [0.24, 0.12, 0.14] : [0.14, 0.17, 0.22], [0, 0, 0], 1, 1, 1, 0.5, 32, 0.18);
        this._drawMesh(this.meshes.bevelBox, this.textures.solid, x, 0.24, noseZ + 0.26, 0, 0, 0, 0.44, 0.18, 0.24, [0.28, 0.32, 0.38], [0, 0, 0], 1, 1, 1, 0.7, 36, 0.2);
      } else if (obs.kind === 'ramp') {
        const len = obs.length || 5.0;
        const h = 2.85;
        this._drawMesh(this.meshes.ramp, this.textures.rampMetal, x, h * 0.5, obs.z, 0, 0, 0, 2.14, h, len, [1, 1, 1], [0.08, 0.06, 0.02], 1, 1, 1, 0.4, 28, 0.18);
        const slopeAngle = Math.atan2(h, len);
        const railLen = Math.hypot(len, h);
        for (const rSide of [-1.03, 1.03]) {
          this._drawMesh(this.meshes.bevelBox, this.textures.solid, x + rSide, h * 0.5 + 0.18, obs.z, slopeAngle, 0, 0, 0.1, 0.16, railLen, [0.95, 0.7, 0.15]);
        }
      } else if (obs.kind === 'barrier_low') {
        for (const postSide of [-0.96, 0.96]) {
          this._drawMesh(this.meshes.bevelBox, this.textures.solid, x + postSide, 0.07, obs.z, 0, 0, 0, 0.32, 0.14, 0.36, [0.14, 0.16, 0.2]);
          this._drawMesh(this.meshes.bevelBox, this.textures.solid, x + postSide, 0.55, obs.z, 0, 0, 0, 0.15, 0.96, 0.18, [0.22, 0.25, 0.3]);
          this._drawMesh(this.meshes.sphere, this.textures.solid, x + postSide, 1.05, obs.z, 0, 0, 0, 0.16, 0.16, 0.16, [0.98, 0.68, 0.15], [0.5, 0.28, 0.04]);
        }
        this._drawMesh(this.meshes.bevelBox, this.textures.barrier, x, 0.72, obs.z, 0, 0, 0, 2.18, 0.70, 0.34, [1, 1, 1], [0.08, 0.05, 0.01], 1, 1, 1, 0.4, 30, 0.16);
      } else if (obs.kind === 'barrier_high') {
        for (const postSide of [-0.95, 0.95]) {
          this._drawMesh(this.meshes.bevelBox, this.textures.solid, x + postSide, 0.08, obs.z, 0, 0, 0, 0.36, 0.16, 0.36, [0.14, 0.16, 0.2]);
          this._drawMesh(this.meshes.cylinder, this.textures.templeStone, x + postSide, 1.45, obs.z, 0, 0, 0, 0.22, 2.75, 0.22, this.activeStoneColor, [0, 0, 0], 1, 1.4, 1, 0.2, 24, 0.1);
        }
        this._drawMesh(this.meshes.bevelBox, this.textures.barrier, x, 2.1, obs.z, 0, 0, 0, 2.25, 1.25, 0.45, [1, 1, 1], [0.1, 0.06, 0.02], 1, 1, 1, 0.4, 30, 0.16);
      } else if (obs.kind === 'totem') {
        this._drawMesh(this.meshes.bevelBox, this.textures.templeStone, x, 0.28, obs.z, 0, 0, 0, 1.65, 0.56, 1.65, this.activeStoneColor, [0, 0, 0], 0.6, 0.3);
        this._drawMesh(this.meshes.cylinder, this.textures.templeStone, x, 1.8, obs.z, 0, 0, 0, 1.18, 2.7, 1.18, this.activeStoneColor, [0, 0, 0], 1, 1.2);
        this._drawMesh(this.meshes.bevelBox, this.textures.solid, x, 3.18, obs.z, 0, 0, 0, 1.38, 0.24, 1.38, this.activeAccentColor, [this.activeAccentColor[0] * 0.2, this.activeAccentColor[1] * 0.2, this.activeAccentColor[2] * 0.2]);
        const topMesh = this.extModels.jewel || this.meshes.octahedron;
        const topTex = this.extModels.jewel && this.extTextures.platformer ? this.extTextures.platformer : this.textures.solid;
        this._drawMesh(topMesh, topTex, x, 3.72, obs.z, 0, scene.time * 2.4, 0, 0.9, 1.0, 0.9, this.activeAccentColor, [this.activeAccentColor[0] * 0.22, this.activeAccentColor[1] * 0.22, this.activeAccentColor[2] * 0.22], 1, 1, 1, 0.45, 28, 0.28);
      }
    }

    for (const item of scene.collectibles) {
      if (item.collected || item.z < -125 || item.z > 20) continue;
      const bob = Math.sin(scene.time * 4.5 + item.z * 0.4) * 0.12;
      const rot = scene.time * 3.4 + item.z * 0.25;

      if (item.kind === 'coin') {
        const gleam = 0.85 + Math.sin(scene.time * 6.5 + item.z * 0.55) * 0.25;
        if (this.extModels.coinGold && this.extTextures.platformer) {
          this._drawMesh(this.extModels.coinGold, this.extTextures.platformer, item.x, item.y + bob, item.z, 0, rot, 0, 0.62, 0.62, 0.62, [1.10, 0.99, 0.74], [0.26 * gleam, 0.17 * gleam, 0.03], 1, 1, 1, 1.0, 56, 0.36);
        } else {
          this._drawMesh(this.meshes.torus, this.textures.solid, item.x, item.y + bob, item.z, Math.PI * 0.5, rot, 0, 0.5, 0.5, 0.5, [1.0, 0.84, 0.18], [0.32 * gleam, 0.20 * gleam, 0.03], 1, 1, 1, 1.0, 56, 0.36);
          this._drawMesh(this.meshes.cylinder, this.textures.coinFace, item.x, item.y + bob, item.z, Math.PI * 0.5, rot, 0, 0.38, 0.09, 0.38, [1, 1, 1], [0.25 * gleam, 0.16 * gleam, 0.02], 1, 1, 1, 0.95, 52, 0.28);
        }
      } else if (item.kind === 'gem') {
        const gleam = 0.85 + Math.sin(scene.time * 7.2 + item.z * 0.6) * 0.25;
        if (this.extModels.jewel && this.extTextures.platformer) {
          this._drawMesh(this.extModels.jewel, this.extTextures.platformer, item.x, item.y + bob, item.z, 0.18, rot * 1.3, 0, 0.88, 1.05, 0.88, [0.45, 0.98, 1.0], [0.22 * gleam, 0.64 * gleam, 0.80 * gleam], 1, 1, 1, 1.0, 64, 0.52);
        } else {
          this._drawMesh(this.meshes.octahedron, this.textures.solid, item.x, item.y + bob, item.z, 0.25, rot * 1.3, 0, 0.72, 0.98, 0.72, [0.24, 0.94, 0.98], [0.22 * gleam, 0.70 * gleam, 0.84 * gleam], 1, 1, 1, 1.0, 64, 0.52);
        }
      } else if (item.kind === 'magnet') {
        // U-shaped horseshoe magnet
        const py = item.y + bob + 0.2;
        composeTRS(this.deckMat, item.x, py, item.z, 0, rot, 0, 1, 1, 1);
        for (const s of [-0.24, 0.24]) {
          this._drawChild(this.deckMat, this.meshes.capsule, this.textures.solid, s, -0.04, 0, 0, 0, 0, 0.18, 0.56, 0.18, [0.96, 0.22, 0.3], [0.35, 0.05, 0.08]);
          this._drawChild(this.deckMat, this.meshes.cylinder, this.textures.solid, s, -0.26, 0, 0, 0, 0, 0.19, 0.14, 0.19, [0.95, 0.95, 0.98], [0.3, 0.3, 0.3]);
        }
        this._drawChild(this.deckMat, this.meshes.arch, this.textures.solid, 0, 0.18, 0, 0, 0, 0, 0.66, 0.52, 0.18, [0.96, 0.22, 0.3], [0.35, 0.05, 0.08]);
      } else if (item.kind === 'jetpack') {
        // Twin thruster pack + glowing exhaust cones
        const py = item.y + bob + 0.2;
        composeTRS(this.deckMat, item.x, py, item.z, 0.15, rot, 0, 1, 1, 1);
        for (const s of [-0.18, 0.18]) {
          this._drawChild(this.deckMat, this.meshes.cylinder, this.textures.solid, s, 0.06, 0, 0, 0, 0, 0.22, 0.58, 0.22, [0.98, 0.56, 0.12], [0.35, 0.16, 0.02]);
          this._drawChild(this.deckMat, this.meshes.cone, this.textures.solid, s, -0.32, 0, Math.PI, 0, 0, 0.20, 0.26, 0.20, [1.0, 0.88, 0.32], [0.8, 0.5, 0.1]);
        }
        this._drawChild(this.deckMat, this.meshes.bevelBox, this.textures.solid, 0, 0.08, 0, 0, 0, 0, 0.42, 0.22, 0.18, [0.22, 0.26, 0.34]);
      } else if (item.kind === 'sneakers') {
        // Winged emerald kinetic sneaker
        const py = item.y + bob + 0.18;
        composeTRS(this.deckMat, item.x, py, item.z, 0, rot, 0.12, 1, 1, 1);
        this._drawChild(this.deckMat, this.meshes.bevelBox, this.textures.solid, 0, 0.02, 0, 0, 0, 0, 0.36, 0.26, 0.64, [0.18, 0.92, 0.46], [0.08, 0.4, 0.18]);
        this._drawChild(this.deckMat, this.meshes.bevelBox, this.textures.solid, 0, -0.13, 0, 0, 0, 0, 0.40, 0.11, 0.70, [0.96, 0.96, 0.98]);
        for (const s of [-0.24, 0.24]) {
          this._drawChild(this.deckMat, this.meshes.bevelBox, this.textures.solid, s, 0.14, 0.12, -0.45, 0, s * -0.8, 0.06, 0.28, 0.36, [0.95, 0.98, 0.72], [0.4, 0.5, 0.2]);
        }
      } else {
        // Multiplier Prism: double interlocked octahedra + halo
        const py = item.y + bob + 0.2;
        this._drawMesh(this.meshes.octahedron, this.textures.solid, item.x, py, item.z, 0.3, rot * 1.5, 0, 0.68, 0.88, 0.68, [0.72, 0.38, 0.98], [0.35, 0.14, 0.55], 1, 1, 1, 0.9, 52, 0.35);
        this._drawMesh(this.meshes.torus, this.textures.solid, item.x, py, item.z, 0.7, rot * 2.0, 0.4, 1.1, 1.1, 1.1, [0.98, 0.82, 0.24], [0.4, 0.3, 0.06]);
      }
    }
  }

  _renderHoverboardModel(board, bx, by, bz, rx, ry, rz, scaleLen = 1.95) {
    const bCol = board.bonuses?.syncWithDfwsAccent ? this.dfwsAccent : board.primaryColor;
    const gCol = board.bonuses?.syncWithDfwsAccent ? this.dfwsAccent : board.glowColor;
    const emDeck = [gCol[0] * 0.10, gCol[1] * 0.10, gCol[2] * 0.10];
    const emRail = [gCol[0] * 0.65, gCol[1] * 0.65, gCol[2] * 0.65];

    const deckMat = this.deckMat;
    composeTRS(deckMat, bx, by, bz, rx, ry, rz, 1, 1, 1);

    // Main grip-tape deck + seamless upturned nose & tail kick-tails (Kenney skateboard or bevelBox) + glowing edge rails
    if (this.extModels.skateboard && this.extTextures.miniSkate) {
      const sbTint = [bCol[0] * 0.75 + 0.25, bCol[1] * 0.75 + 0.25, bCol[2] * 0.75 + 0.25];
      this._drawChild(deckMat, this.extModels.skateboard, this.extTextures.miniSkate, 0, -0.05, 0, 0, 0, 0, 0.76, 0.24, scaleLen * 0.96, sbTint, emDeck, 0.85, 48, 0.35);
    } else {
      this._drawChild(deckMat, this.meshes.bevelBox, this.textures.hoverDeck, 0, 0, 0, 0, 0, 0, 0.70, 0.085, scaleLen * 0.72, [0.92, 0.92, 0.95], emDeck, 0.85, 48, 0.35);
      this._drawChild(deckMat, this.meshes.bevelBox, this.textures.hoverDeck, 0, 0.025, -scaleLen * 0.44, 0.24, 0, 0, 0.62, 0.075, scaleLen * 0.19, [0.92, 0.92, 0.95], emDeck, 0.85, 48, 0.35);
      this._drawChild(deckMat, this.meshes.bevelBox, this.textures.hoverDeck, 0, 0.025, scaleLen * 0.44, -0.24, 0, 0, 0.62, 0.075, scaleLen * 0.19, [0.92, 0.92, 0.95], emDeck, 0.85, 48, 0.35);
    }
    for (const s of [-0.355, 0.355]) {
      this._drawChild(deckMat, this.meshes.box, this.textures.solid, s, 0.0, 0, 0, 0, 0, 0.035, 0.05, scaleLen * 0.68, gCol, emRail);
    }

    // Twin glowing underside repulsor thrusters
    for (const tz of [-scaleLen * 0.25, scaleLen * 0.25]) {
      this._drawChild(deckMat, this.meshes.cylinder, this.textures.solid, 0, -0.06, tz, 0, 0, 0, 0.34, 0.06, 0.34, gCol, emRail);
    }

    if (board.id === 'solar_aegis') {
      this._drawChild(deckMat, this.meshes.bevelBox, this.textures.solid, 0, 0.04, 0, 0, 0, 0, 1.18, 0.07, 0.52, bCol, emRail);
    } else if (board.id === 'phantom_blade') {
      this._drawChild(deckMat, this.meshes.capsule, this.textures.solid, 0, -0.04, 0, Math.PI * 0.5, 0, 0, 0.14, scaleLen * 0.92, 0.14, gCol, emRail);
    } else if (board.id === 'dfws_core') {
      this._drawChild(deckMat, this.meshes.torus, this.textures.solid, 0, 0.04, 0, 0, 0, 0, 1.15, 0.36, 1.15, gCol, emRail);
    }
  }

  _renderRunnerFaceAndHeadgear(headMat, runner, time = 0) {
    if (runner.id === 'aegis09') {
      // Full faceted titanium/gold mecha helm (zero bare skin face)
      this._drawChild(headMat, this.meshes.taperedTorso, this.textures.solid, 0, 0.01, 0, 0, 0, 0, 0.40, 0.42, 0.42, runner.bodyColor, [0, 0, 0], 0.75, 48, 0.32);
      this._drawChild(headMat, this.meshes.bevelBox, this.textures.solid, 0, 0.03, -0.21, 0, 0, 0, 0.30, 0.075, 0.04, runner.visorColor, [runner.visorColor[0] * 0.9, runner.visorColor[1] * 0.9, runner.visorColor[2] * 0.9]);
      this._drawChild(headMat, this.meshes.bevelBox, this.textures.solid, 0, 0.24, 0.02, 0, 0, 0, 0.10, 0.10, 0.38, runner.trimColor);
      this._drawChild(headMat, this.meshes.capsule, this.textures.solid, 0.18, 0.26, 0.02, 0, 0, 0, 0.04, 0.24, 0.04, runner.visorColor, [runner.visorColor[0] * 0.6, runner.visorColor[1] * 0.6, runner.visorColor[2] * 0.6]);
      return;
    }

    // Expressive athletic face: sclera, colored iris, pupil, specular catchlight, brows & subtle smile
    // Goggles/visors are ALWAYS perched on forehead/cap brim so eyes remain 100% unobstructed!
    const irisCol = runner.id === 'nyx' ? [0.78, 0.28, 0.88] : runner.id === 'tarek' ? [0.22, 0.62, 0.38] : [0.18, 0.56, 0.84];
    for (const side of [-1, 1]) {
      this._drawChild(headMat, this.meshes.sphere, this.textures.solid, side * 0.070, 0.014, -0.174, 0, 0, 0, 0.056, 0.056, 0.026, [0.96, 0.97, 0.99]);
      this._drawChild(headMat, this.meshes.sphere, this.textures.solid, side * 0.070, 0.014, -0.184, 0, 0, 0, 0.038, 0.044, 0.018, irisCol);
      this._drawChild(headMat, this.meshes.sphere, this.textures.solid, side * 0.070, 0.014, -0.190, 0, 0, 0, 0.020, 0.024, 0.012, [0.06, 0.07, 0.10]);
      this._drawChild(headMat, this.meshes.sphere, this.textures.solid, side * 0.070 + 0.010, 0.022, -0.194, 0, 0, 0, 0.012, 0.012, 0.008, [1, 1, 1], [0.7, 0.7, 0.7]);
      this._drawChild(headMat, this.meshes.box, this.textures.solid, side * 0.070, 0.054, -0.175, 0, 0, side * -0.12, 0.072, 0.015, 0.022, [0.16, 0.12, 0.10]);
    }
    this._drawChild(headMat, this.meshes.sphere, this.textures.solid, 0, -0.028, -0.185, 0, 0, 0, 0.030, 0.028, 0.032, [0.84, 0.65, 0.55]);
    this._drawChild(headMat, this.meshes.capsule, this.textures.solid, 0, -0.080, -0.176, 0, 0, Math.PI * 0.5, 0.016, 0.056, 0.016, [0.58, 0.30, 0.25]);
    this._drawChild(headMat, this.meshes.capsule, this.textures.solid, -0.034, -0.074, -0.172, 0, 0, 1.15, 0.014, 0.032, 0.014, [0.58, 0.30, 0.25]);
    this._drawChild(headMat, this.meshes.capsule, this.textures.solid, 0.034, -0.074, -0.172, 0, 0, -1.15, 0.014, 0.032, 0.014, [0.58, 0.30, 0.25]);

    if (runner.id === 'nyx') {
      // Forehead-perched magenta cyber visor + cyber hood + holo-ears + swept-left ponytail visible in 3/4 view
      this._drawChild(headMat, this.meshes.bevelBox, this.textures.solid, 0, 0.105, -0.19, -0.22, 0, 0, 0.29, 0.044, 0.036, runner.visorColor, [runner.visorColor[0] * 0.5, runner.visorColor[1] * 0.5, runner.visorColor[2] * 0.5], 0.9, 56, 0.3);
      this._drawChild(headMat, this.meshes.sphere, this.textures.solid, 0, 0.075, 0.02, 0, 0, 0, 0.42, 0.35, 0.44, runner.bodyColor);
      for (const s of [-0.16, 0.16]) {
        this._drawChild(headMat, this.meshes.cone, this.textures.solid, s, 0.22, 0.02, 0, 0, s * -0.45, 0.09, 0.22, 0.10, runner.visorColor, [runner.visorColor[0] * 0.55, runner.visorColor[1] * 0.55, runner.visorColor[2] * 0.55]);
      }
      const ponySway = Math.sin(time * 9) * 0.10;
      this._drawChild(headMat, this.meshes.capsule, this.textures.solid, -0.14, 0.02, 0.22, -0.48 + ponySway, 0, -0.28, 0.11, 0.26, 0.11, runner.visorColor, [runner.visorColor[0] * 0.35, runner.visorColor[1] * 0.35, runner.visorColor[2] * 0.35]);
      this._drawChild(headMat, this.meshes.cone, this.textures.solid, -0.20, -0.14, 0.34, -1.85 + ponySway * 1.4, 0, -0.22, 0.09, 0.24, 0.09, runner.bodyColor);
    } else if (runner.id === 'tarek') {
      // Adventurer wide-brim hat + forehead-resting brass goggles + dark hair tufts
      this._drawChild(headMat, this.meshes.bevelBox, this.textures.solid, 0, 0.11, -0.18, -0.22, 0, 0, 0.28, 0.040, 0.036, runner.visorColor, [runner.visorColor[0] * 0.4, runner.visorColor[1] * 0.4, runner.visorColor[2] * 0.4]);
      this._drawChild(headMat, this.meshes.sphere, this.textures.solid, 0, 0.04, 0.06, 0, 0, 0, 0.38, 0.34, 0.38, [0.16, 0.12, 0.10]);
      this._drawChild(headMat, this.meshes.cylinder, this.textures.solid, 0, 0.12, 0, 0, 0, 0, 0.64, 0.048, 0.64, [0.46, 0.3, 0.16]);
      this._drawChild(headMat, this.meshes.sphere, this.textures.solid, 0, 0.18, 0, 0, 0, 0, 0.38, 0.24, 0.38, [0.54, 0.36, 0.2]);
      for (const s of [-0.078, 0.078]) {
        this._drawChild(headMat, this.meshes.torus, this.textures.solid, s, 0.11, -0.18, Math.PI * 0.5, 0, 0, 0.10, 0.10, 0.06, [0.9, 0.68, 0.2]);
      }
    } else {
      // Kael: dark hair tufts + fitted curved street cap + forehead-perched cyan goggles + sleek headphones
      this._drawChild(headMat, this.meshes.bevelBox, this.textures.solid, 0, 0.115, -0.195, -0.25, 0, 0, 0.28, 0.042, 0.036, runner.visorColor, [runner.visorColor[0] * 0.45, runner.visorColor[1] * 0.45, runner.visorColor[2] * 0.45], 0.9, 56, 0.3);
      for (const s of [-0.12, 0.12]) {
        this._drawChild(headMat, this.meshes.sphere, this.textures.solid, s, 0.05, 0.11, 0, 0, 0, 0.14, 0.16, 0.14, [0.16, 0.13, 0.11]);
      }
      this._drawChild(headMat, this.meshes.sphere, this.textures.solid, 0, 0.10, 0.01, 0, 0, 0, 0.41, 0.28, 0.42, runner.bodyColor);
      this._drawChild(headMat, this.meshes.bevelBox, this.textures.solid, 0, 0.095, -0.195, 0.1, 0, 0, 0.32, 0.042, 0.16, runner.trimColor);
      this._drawChild(headMat, this.meshes.arch, this.textures.solid, 0, 0.02, 0.01, 0, 0, 0, 0.42, 0.42, 0.06, runner.trimColor);
      for (const s of [-0.195, 0.195]) {
        this._drawChild(headMat, this.meshes.cylinder, this.textures.solid, s, 0.0, 0.01, 0, 0, Math.PI * 0.5, 0.11, 0.055, 0.11, runner.visorColor, [runner.visorColor[0] * 0.35, runner.visorColor[1] * 0.35, runner.visorColor[2] * 0.35]);
      }
    }
  }

  _renderPlayerAndWarden(scene) {
    const p = scene.player;
    const runner = scene.previewRunner || scene.runner;
    const board = scene.previewBoard || scene.board;
    const isRolling = p.rollTimer > 0;
    const isJetpack = scene.jetpackTimer > 0;
    const isBoard = scene.hoverboardTimer > 0;
    const isMenu = scene.state === 'menu';

    const skipBlink = p.invulnTimer > 0 && Math.floor(scene.time * 18) % 2 === 0;
    if (!skipBlink) {
      const px = p.x;
      const py = p.y;
      const pz = 0;
      const leanZ = clamp(-p.vx * 0.032, -0.35, 0.35);
      const stride = p.grounded && !isRolling && !isBoard && !isJetpack && !isMenu ? Math.sin(scene.runAnim) : 0;
      const bobY = isMenu
        ? Math.sin(scene.time * 2.8) * 0.035
        : p.grounded && !isRolling && !isBoard
        ? Math.abs(Math.sin(scene.runAnim)) * 0.075
        : 0;

      // Hoverboard showcase in Menu / Hoverboard tab (centered cleanly in open ballast gap)
      if (isMenu && (!scene.shopPreview || scene.shopFocus === 'boards')) {
        const bx = px + 1.38;
        const by = 0.64 + Math.sin(scene.time * 2.4) * 0.05;
        const bz = -0.35;
        this._renderHoverboardModel(board, bx, by, bz, 0.18, scene.time * 0.75, -0.14, 1.38);
      } else if (isBoard) {
        const boardYaw = clamp(-p.vx * 0.04, -0.24, 0.24);
        this._renderHoverboardModel(board, px, py + 0.18 + Math.sin(scene.time * 12) * 0.035, pz, 0, boardYaw, leanZ, 1.95);
      }

      const charEntry = this.charModels ? this.charModels[runner.id] : null;
      if (charEntry && this.extTextures[charEntry.texKey]) {
        const model = charEntry.model;
        const isCrashing = scene.state === 'crashing' || scene.state === 'gameover';
        let animName = 'sprint';
        let animTime = scene.runAnim * 0.14;
        let loopAnim = true;

        if (isMenu) {
          animName = model.hasAnimation('idle') ? 'idle' : 'sprint';
          animTime = scene.time;
        } else if (isCrashing) {
          animName = model.hasAnimation('die') ? 'die' : 'crouch';
          animTime = 0.35;
          loopAnim = false;
        } else if (isRolling) {
          animName = model.hasAnimation('crouch') ? 'crouch' : 'sprint';
          animTime = scene.time * 1.4;
        } else if (isBoard) {
          if (!p.grounded && model.hasAnimation('skate-air')) {
            animName = 'skate-air';
          } else if (model.hasAnimation('skate')) {
            animName = 'skate';
          } else {
            animName = p.grounded ? 'idle' : 'jump';
          }
          animTime = scene.time * 1.25;
        } else if (isJetpack) {
          animName = model.hasAnimation('fall') ? 'fall' : 'jump';
          animTime = scene.time * 1.1;
        } else if (!p.grounded) {
          animName = p.vy >= 0 ? 'jump' : (model.hasAnimation('fall') ? 'fall' : 'jump');
          animTime = scene.time * 1.2;
        }

        if (!model.hasAnimation(animName)) {
          animName = model.hasAnimation('sprint') ? 'sprint' : 'idle';
        }
        model.updatePose(this.gl, animName, animTime, loopAnim);

        const charHeight = 1.66;
        const baseScale = charHeight * model.unitScale;
        const squash = scene.player.landSquash || 0;
        const sY = baseScale * (1 - squash * 0.14);
        const sXZ = baseScale * (1 + squash * 0.10);
        const surfYaw = isBoard ? (model.hasAnimation('skate') ? 0.35 : 0.95) : 0;
        const rootYaw = (isMenu ? 0.22 : Math.PI) + surfYaw;
        const pitchX = isCrashing ? 0.32 : isJetpack ? 0.42 : 0;
        const rollZ = isMenu ? 0 : -leanZ;
        const boardLift = isBoard ? 0.22 + Math.sin(scene.time * 12) * 0.035 : 0;
        const modelY = py + boardLift + charHeight * model.groundOffset;

        composeTRS(this.rootMat, px, modelY, pz, pitchX, rootYaw, rollZ, sXZ, sY, sXZ);
        this._drawMeshMatrix(
          model.mesh,
          this.extTextures[charEntry.texKey],
          this.rootMat,
          1, 1, 1,
          [1, 1, 1],
          isCrashing ? [0.18, 0.05, 0.05] : [0.02, 0.02, 0.03],
          1, 1, 1,
          0.24, 24, 0.32
        );

        if (isJetpack) {
          const jpY = modelY + charHeight * 0.56;
          composeTRS(this.subMat, px, jpY, pz + 0.26, 0.32, Math.PI, rollZ, 1, 1, 1);
          this._drawChild(this.subMat, this.meshes.bevelBox, this.textures.solid, 0, 0, 0, 0, 0, 0, 0.36, 0.44, 0.18, [0.95, 0.48, 0.12]);
          const flameLen = 0.62 + Math.sin(scene.time * 28) * 0.15;
          for (const side of [-0.14, 0.14]) {
            this._drawChild(this.subMat, this.meshes.cone, this.textures.solid, side, -0.36, 0.12, Math.PI, 0, 0, 0.2, flameLen, 0.2, [1.0, 0.58, 0.12], [1.0, 0.48, 0.08]);
            this._drawChild(this.subMat, this.meshes.cone, this.textures.solid, side, -0.30, 0.12, Math.PI, 0, 0, 0.11, flameLen * 0.6, 0.11, [1, 1, 0.85], [1, 0.95, 0.6]);
          }
        }
        if (scene.sneakersTimer > 0) {
          this._drawMesh(this.meshes.torus, this.textures.solid, px, py + 0.12, pz, 0, scene.time * 6, 0, 0.55, 0.35, 0.55, [0.18, 0.95, 0.48], [0.12, 0.55, 0.24]);
        }
        if (scene.magnetTimer > 0) {
          const mx = px + Math.cos(scene.time * 4) * 0.65;
          const my = modelY + 1.05 + Math.sin(scene.time * 5) * 0.1;
          this._drawMesh(this.meshes.torus, this.textures.solid, mx, my, pz, 0, scene.time * 4, 0, 0.42, 0.42, 0.42, [0.98, 0.24, 0.34], [0.5, 0.1, 0.15]);
        }
        if (scene.multiplierTimer > 0) {
          this._drawMesh(this.meshes.torus, this.textures.solid, px, py + 0.2, pz, 0.25, scene.time * 5, 0.2, 1.35, 1.35, 1.35, [0.75, 0.42, 1.0], [0.45, 0.2, 0.65]);
        }
      } else if (isRolling) {
        // Deterministic Tucked Roll starting cleanly at phase 0 + fitted sneakers
        const rollAngle = -(0.68 - p.rollTimer) * 14;
        composeTRS(this.rootMat, px, py + 0.56, pz, rollAngle, 0, leanZ, 1, 1, 1);

        this._drawChild(this.rootMat, this.meshes.taperedTorso, this.textures.runnerJacket, 0, 0, 0, 0, 0, 0, 0.52, 0.58, 0.34, runner.bodyColor, [0, 0, 0], 0.45, 32, 0.22);

        const headMat = this.headMat;
        composeTRS(this.subMat, 0, 0.42, -0.1, 0.45, 0, 0, 1, 1, 1);
        multiplyMat4(headMat, this.rootMat, this.subMat);
        if (runner.id !== 'aegis09') {
          this._drawChild(headMat, this.meshes.sphere, this.textures.solid, 0, 0, 0, 0, 0, 0, 0.37, 0.40, 0.37, [0.92, 0.78, 0.68]);
        }
        this._renderRunnerFaceAndHeadgear(headMat, runner, scene.time);

        const isSuperSneakers = scene.sneakersTimer > 0;
        const rollShoeCol = isSuperSneakers ? [0.18, 0.92, 0.46] : runner.bodyColor;
        const rollShoeScale = isSuperSneakers ? 1.25 : 1.0;
        for (const side of [-1, 1]) {
          this._drawChild(this.rootMat, this.meshes.capsule, this.textures.runnerJacket, side * 0.32, 0.05, -0.12, 0.8, 0, 0, 0.15, 0.42, 0.15, runner.bodyColor);
          this._drawChild(this.rootMat, this.meshes.capsule, this.textures.runnerPants, side * 0.17, -0.24, -0.15, -0.9, 0, 0, 0.18, 0.46, 0.18, runner.trimColor);
          this._drawChild(this.rootMat, this.meshes.bevelBox, this.textures.solid, side * 0.17, -0.42, -0.26, -0.6, 0, 0, 0.18 * rollShoeScale, 0.115 * rollShoeScale, 0.30 * rollShoeScale, rollShoeCol, isSuperSneakers ? [0.1, 0.45, 0.2] : [0, 0, 0]);
          this._drawChild(this.rootMat, this.meshes.bevelBox, this.textures.solid, side * 0.17, -0.48, -0.26, -0.6, 0, 0, 0.19 * rollShoeScale, 0.05 * rollShoeScale, 0.315 * rollShoeScale, [0.96, 0.96, 0.98]);
        }
      } else {
        // Hierarchical Upright / Surf / Jump / Jetpack Rig + Landing Squash & Stretch
        const faceYaw = isMenu ? Math.PI + 0.22 : 0;
        const surfYaw = isBoard ? 1.15 : 0;
        const rootYaw = faceYaw + surfYaw;
        const isAir = !p.grounded && !isBoard && !isJetpack && !isMenu;
        const isCrashing = scene.state === 'crashing';
        const pitchX = isCrashing ? -0.35 : isJetpack ? -0.45 : isBoard ? -0.04 : isMenu ? 0.0 : isAir ? (p.vy > 0 ? -0.14 : 0.12) : 0.08;
        const squash = scene.player.landSquash || 0;
        const sY = 1 - squash * 0.14;
        const sXZ = 1 + squash * 0.10;
        const rootY = py + (isBoard ? 1.21 : 0.99) + bobY - squash * 0.07;

        composeTRS(this.rootMat, px, rootY, pz, pitchX, rootYaw, leanZ, sXZ, sY, sXZ);

        // Athletic V-Tapered Runner Silhouette Upper Torso
        const isNyx = runner.id === 'nyx';
        const isTarek = runner.id === 'tarek';
        const isAegis = runner.id === 'aegis09';
        this._drawChild(this.rootMat, this.meshes.taperedTorso, this.textures.runnerJacket, 0, 0.06, 0, 0, 0, 0, isAegis ? 0.50 : isNyx ? 0.38 : 0.44, 0.62, 0.30, runner.bodyColor, [0, 0, 0], isAegis ? 0.58 : 0.26, 30, 0.22);
        this._drawChild(this.rootMat, this.meshes.bevelBox, this.textures.solid, 0, 0.04, -0.165, 0, 0, 0, 0.065, 0.48, 0.03, runner.visorColor, [runner.visorColor[0] * 0.25, runner.visorColor[1] * 0.25, runner.visorColor[2] * 0.25]);
        this._drawChild(this.rootMat, this.meshes.torus, this.textures.solid, 0, 0.36, 0.01, 0.12, 0, 0, 0.28, 0.13, 0.26, runner.trimColor);
        this._drawChild(this.rootMat, this.meshes.bevelBox, this.textures.solid, 0, -0.28, 0, 0, 0, 0, isNyx ? 0.36 : 0.43, 0.10, 0.29, runner.trimColor);
        this._drawChild(this.rootMat, this.meshes.bevelBox, this.textures.solid, 0, -0.28, -0.15, 0, 0, 0, 0.12, 0.08, 0.04, isNyx ? runner.visorColor : [0.98, 0.78, 0.2]);

        if (isTarek) {
          // Cross-body explorer leather bandolier & side hip relic satchel
          this._drawChild(this.rootMat, this.meshes.box, this.textures.solid, 0, 0.05, -0.165, 0, 0, 0.65, 0.06, 0.56, 0.03, [0.48, 0.3, 0.16]);
          this._drawChild(this.rootMat, this.meshes.bevelBox, this.textures.solid, 0.24, -0.26, 0.06, 0, 0, 0, 0.12, 0.20, 0.22, [0.46, 0.28, 0.15]);
        } else if (isAegis) {
          // Glowing mecha chest core, angled shoulder vents & dorsal spinal power cells
          this._drawChild(this.rootMat, this.meshes.octahedron, this.textures.solid, 0, 0.14, -0.17, 0, 0, 0, 0.14, 0.18, 0.06, runner.visorColor, [runner.visorColor[0] * 0.65, runner.visorColor[1] * 0.65, runner.visorColor[2] * 0.65]);
          for (const s of [-0.32, 0.32]) {
            this._drawChild(this.rootMat, this.meshes.bevelBox, this.textures.solid, s, 0.32, 0.02, 0, 0, s * -0.35, 0.17, 0.11, 0.22, runner.trimColor);
          }
          this._drawChild(this.rootMat, this.meshes.bevelBox, this.textures.solid, 0, 0.10, 0.20, 0, 0, 0, 0.18, 0.40, 0.10, runner.visorColor, [runner.visorColor[0] * 0.45, runner.visorColor[1] * 0.45, runner.visorColor[2] * 0.45]);
        } else if (isNyx) {
          // Curved asymmetric cyber-hem / sash around waist (no rigid flat hip planks)
          this._drawChild(this.rootMat, this.meshes.taperedCape, this.textures.solid, 0, -0.36, 0.18, 0.18, 0, 0.12, 0.34, 0.34, 0.03, runner.visorColor, [runner.visorColor[0] * 0.25, runner.visorColor[1] * 0.25, runner.visorColor[2] * 0.25]);
        } else {
          for (const s of [-0.15, 0.15]) {
            this._drawChild(this.rootMat, this.meshes.box, this.textures.solid, s, 0.12, -0.16, 0, 0, 0, 0.05, 0.40, 0.03, runner.trimColor);
          }
        }

        // Neck under collar
        if (!isAegis) {
          this._drawChild(this.rootMat, this.meshes.cylinder, this.textures.solid, 0, 0.42, 0, 0, 0, 0, 0.17, 0.18, 0.17, [0.92, 0.78, 0.68]);
        } else {
          this._drawChild(this.rootMat, this.meshes.cylinder, this.textures.solid, 0, 0.42, 0, 0, 0, 0, 0.18, 0.18, 0.18, [0.16, 0.19, 0.24]);
        }

        // Velocity-aligned 3-segment wind scarf (always trails backward along +Z even during 65° surf)
        if (!isAegis && !isNyx) {
          const scarfMat = this.headMat;
          composeTRS(this.subMat, 0, 0.36, 0.08, 0, -surfYaw, 0, 1, 1, 1);
          multiplyMat4(scarfMat, this.rootMat, this.subMat);
          const scarfSway = Math.sin(scene.time * 12) * 0.08 - p.vx * 0.06;
          this._drawChild(scarfMat, this.meshes.bevelBox, this.textures.solid, scarfSway * 0.15, -0.02, 0.20, -0.32, 0, 0, 0.17, 0.045, 0.24, runner.visorColor, [runner.visorColor[0] * 0.22, runner.visorColor[1] * 0.22, runner.visorColor[2] * 0.22]);
          this._drawChild(scarfMat, this.meshes.bevelBox, this.textures.solid, scarfSway * 0.35, -0.09, 0.40, -0.58 + Math.sin(scene.time * 14) * 0.12, 0, 0, 0.14, 0.040, 0.22, runner.visorColor, [runner.visorColor[0] * 0.18, runner.visorColor[1] * 0.18, runner.visorColor[2] * 0.18]);
          this._drawChild(scarfMat, this.meshes.bevelBox, this.textures.solid, scarfSway * 0.55, -0.17, 0.58, -0.78 + Math.cos(scene.time * 14) * 0.14, 0, 0, 0.11, 0.035, 0.18, runner.visorColor, [runner.visorColor[0] * 0.15, runner.visorColor[1] * 0.15, runner.visorColor[2] * 0.15]);
        }

        // Sleek Urban Backpack / Twin-Nozzle Jetpack
        if (!isNyx && !isAegis) {
          this._drawChild(this.rootMat, this.meshes.bevelBox, this.textures.solid, 0, 0.04, 0.21, 0, 0, 0, 0.36, 0.44, 0.18, isJetpack ? [0.95, 0.48, 0.12] : runner.trimColor);
          this._drawChild(this.rootMat, this.meshes.bevelBox, this.textures.solid, 0, -0.06, 0.31, 0, 0, 0, 0.24, 0.18, 0.05, runner.bodyColor);
        }
        if (isJetpack) {
          const flameLen = 0.62 + Math.sin(scene.time * 28) * 0.15;
          for (const side of [-0.14, 0.14]) {
            this._drawChild(this.rootMat, this.meshes.cone, this.textures.solid, side, -0.36, 0.34, Math.PI, 0, 0, 0.2, flameLen, 0.2, [1.0, 0.58, 0.12], [1.0, 0.48, 0.08]);
            this._drawChild(this.rootMat, this.meshes.cone, this.textures.solid, side, -0.3, 0.34, Math.PI, 0, 0, 0.11, flameLen * 0.6, 0.11, [1, 1, 0.85], [1, 0.95, 0.6]);
          }
        }

        // Athletic Head Child Frame (looks forward down the track during Hoverboard surf!)
        const headMat = this.headMat;
        const headTurn = isBoard ? -1.05 : isMenu ? Math.sin(scene.time * 1.3) * 0.09 : 0;
        composeTRS(this.subMat, 0, 0.58, 0, -pitchX * 0.6, headTurn, 0, 1, 1, 1);
        multiplyMat4(headMat, this.rootMat, this.subMat);

        if (!isAegis) {
          this._drawChild(headMat, this.meshes.sphere, this.textures.solid, 0, 0, 0, 0, 0, 0, 0.37, 0.40, 0.37, [0.92, 0.78, 0.68]);
        }
        this._renderRunnerFaceAndHeadgear(headMat, runner, scene.time);

        // Smooth 2-Segment Arms + Sculpted Gloved Hands
        for (const side of [-1, 1]) {
          const swing = isCrashing
            ? -1.15
            : isMenu
            ? (side > 0 ? -0.18 : 0.14)
            : isBoard
            ? side * 0.72
            : isAir
            ? (p.vy > 0 ? -0.95 + side * 0.25 : 0.45 * side)
            : stride * side * 0.85;
          const elbowBend = isMenu
            ? (side > 0 ? -0.82 : -0.45)
            : isBoard
            ? -0.35
            : isAir
            ? -0.65
            : -0.65 - Math.max(0, swing) * 0.45;
          const shX = side * (isNyx ? 0.20 : 0.23);
          const shY = 0.24;
          const upperLen = 0.27;
          const foreLen = 0.24;

          const elbX = shX + side * (isMenu ? (side > 0 ? 0.14 : 0.06) : 0.02);
          const elbY = shY - Math.cos(swing) * upperLen;
          const elbZ = Math.sin(swing) * upperLen;
          const foreAng = swing + elbowBend;
          const handX = shX + side * (isMenu ? (side > 0 ? 0.04 : 0.08) : 0.02);
          const handY = elbY - Math.cos(foreAng) * foreLen;
          const handZ = elbZ + Math.sin(foreAng) * foreLen;

          const foreCol = isAegis ? runner.bodyColor : isTarek ? [0.46, 0.30, 0.16] : [0.92, 0.78, 0.68];
          this._drawChild(this.rootMat, this.meshes.sphere, this.textures.runnerJacket, shX, shY, 0, 0, 0, 0, 0.145, 0.145, 0.145, runner.bodyColor);
          this._drawSegment(this.rootMat, this.meshes.capsule, this.textures.runnerJacket, shX, shY, 0, elbX, elbY, elbZ, 0.135, runner.bodyColor, [0, 0, 0], 0.04);
          this._drawChild(this.rootMat, this.meshes.sphere, this.textures.solid, elbX, elbY, elbZ, 0, 0, 0, 0.115, 0.115, 0.115, foreCol);
          this._drawSegment(this.rootMat, this.meshes.capsule, this.textures.solid, elbX, elbY, elbZ, handX, handY, handZ, 0.115, foreCol, [0, 0, 0], 0.04);
          // Sculpted gloved hand + thumb stub
          this._drawChild(this.rootMat, this.meshes.bevelBox, this.textures.solid, handX, handY, handZ, -foreAng, 0, 0, 0.085, 0.105, 0.065, runner.trimColor);
          this._drawChild(this.rootMat, this.meshes.capsule, this.textures.solid, handX - side * 0.04, handY + 0.02, handZ - 0.03, -foreAng, 0, side * 0.45, 0.036, 0.055, 0.036, runner.trimColor);
        }

        // 2-Segment Articulated Legs + Joint Caps + Fitted Modern Sneakers
        const isSuperSneakers = scene.sneakersTimer > 0;
        const shoeColor = isSuperSneakers ? [0.18, 0.92, 0.46] : runner.bodyColor;
        const shoeScale = isSuperSneakers ? 1.25 : 1.0;

        for (const side of [-1, 1]) {
          const thighAng = isMenu
            ? (side < 0 ? 0.18 : -0.12)
            : isBoard
            ? -0.32
            : isAir
            ? (p.vy > 0 ? (side < 0 ? -0.92 : 0.42) : side * 0.34)
            : -stride * side * 0.85;
          const kneeBend = isMenu
            ? (side < 0 ? 0.08 : 0.22)
            : isBoard
            ? 0.64
            : isAir
            ? (p.vy > 0 ? (side < 0 ? 1.25 : 0.55) : 0.42)
            : Math.max(0.08, -thighAng * 0.75 + 0.25);
          const shinAng = thighAng + kneeBend;

          const hipX = side * (isBoard ? 0.18 : 0.15);
          const ankleX = side * (isBoard ? 0.26 : 0.15);
          const hipY = -0.32;
          const thighLen = 0.30;
          const shinLen = 0.30;

          const kneeY = hipY - Math.cos(thighAng) * thighLen;
          const kneeZ = Math.sin(thighAng) * thighLen;
          const ankleY = kneeY - Math.cos(shinAng) * shinLen;
          const ankleZ = kneeZ + Math.sin(shinAng) * shinLen;

          const legW = isNyx ? 0.175 : 0.195;
          const shinW = isNyx ? 0.15 : 0.165;
          this._drawSegment(this.rootMat, this.meshes.capsule, this.textures.runnerPants, hipX, hipY, 0, ankleX, kneeY, kneeZ, legW, runner.trimColor, [0, 0, 0], 0.04);
          this._drawChild(this.rootMat, this.meshes.sphere, this.textures.runnerPants, ankleX, kneeY, kneeZ, 0, 0, 0, 0.155, 0.155, 0.155, runner.trimColor);
          this._drawSegment(this.rootMat, this.meshes.capsule, this.textures.runnerPants, ankleX, kneeY, kneeZ, ankleX, ankleY, ankleZ, shinW, runner.trimColor, [0, 0, 0], 0.04);
          if (isNyx) {
            this._drawChild(this.rootMat, this.meshes.cylinder, this.textures.solid, ankleX, (kneeY + ankleY) * 0.5 - 0.06, (kneeZ + ankleZ) * 0.5, 0, 0, 0, 0.165, 0.06, 0.165, runner.visorColor, [runner.visorColor[0] * 0.35, runner.visorColor[1] * 0.35, runner.visorColor[2] * 0.35]);
          }
          const footPitch = isBoard ? 0 : -shinAng * 0.18;
          this._drawChild(this.rootMat, this.meshes.bevelBox, this.textures.solid, ankleX, ankleY + 0.015, ankleZ - 0.04, footPitch, 0, 0, 0.18 * shoeScale, 0.115 * shoeScale, 0.30 * shoeScale, shoeColor, isSuperSneakers ? [0.1, 0.45, 0.2] : [0, 0, 0]);
          this._drawChild(this.rootMat, this.meshes.bevelBox, this.textures.solid, ankleX, ankleY - 0.05, ankleZ - 0.045, footPitch, 0, 0, 0.19 * shoeScale, 0.05 * shoeScale, 0.315 * shoeScale, [0.96, 0.96, 0.98]);
          this._drawChild(this.rootMat, this.meshes.bevelBox, this.textures.solid, ankleX, ankleY - 0.082, ankleZ - 0.045, footPitch, 0, 0, 0.188 * shoeScale, 0.024 * shoeScale, 0.31 * shoeScale, [0.14, 0.16, 0.20]);
          this._drawChild(this.rootMat, this.meshes.sphere, this.textures.solid, ankleX, ankleY - 0.005, ankleZ - 0.165, footPitch, 0, 0, 0.165 * shoeScale, 0.08 * shoeScale, 0.11 * shoeScale, [0.96, 0.96, 0.98]);
        }

        if (scene.magnetTimer > 0) {
          const mx = px + Math.cos(scene.time * 4) * 0.65;
          const my = rootY + 0.95 + Math.sin(scene.time * 5) * 0.1;
          this._drawMesh(this.meshes.torus, this.textures.solid, mx, my, pz, 0, scene.time * 4, 0, 0.42, 0.42, 0.42, [0.98, 0.24, 0.34], [0.5, 0.1, 0.15]);
        }
        if (scene.multiplierTimer > 0) {
          this._drawMesh(this.meshes.torus, this.textures.solid, px, rootY + 0.15, pz, 0.25, scene.time * 5, 0.2, 1.35, 1.35, 1.35, [0.75, 0.42, 1.0], [0.45, 0.2, 0.65]);
        }
      }
    }

    // Complete Armored Sentinel Warden (grounded, V-tapered, flowing war mantle + visible Relic Staff)
    const maxWardenZ = Math.min(5.4, (this.activeCamZ || 7.6) - 2.4);
    if (!isMenu && scene.wardenDist < maxWardenZ) {
      const wz = scene.wardenDist;
      const wx = scene.wardenX ?? (p.x * 0.68 + (p.x >= 0 ? -1.15 : 1.15));
      const wy = scene.wardenY ?? 0;
      const wStride = Math.sin(scene.runAnim * 0.95);
      const isCatching = scene.state === 'crashing' || scene.state === 'revive' || scene.state === 'gameover';

      const wardenEntry = this.charModels ? this.charModels.warden : null;
      if (wardenEntry && this.extTextures[wardenEntry.texKey]) {
        const wModel = wardenEntry.model;
        const wAnim = isCatching && wModel.hasAnimation('attack-melee-right')
          ? 'attack-melee-right'
          : (wModel.hasAnimation('sprint') ? 'sprint' : 'idle');
        const wTime = isCatching ? 0.28 : scene.runAnim * 0.16;
        wModel.updatePose(this.gl, wAnim, wTime, !isCatching);

        const wHeight = 2.15;
        const wScale = wHeight * wModel.unitScale;
        const wBaseY = wy + wHeight * wModel.groundOffset;
        composeTRS(this.rootMat, wx, wBaseY, wz, isCatching ? 0.22 : 0.08, Math.PI, 0, wScale, wScale, wScale);
        this._drawMeshMatrix(
          wModel.mesh,
          this.extTextures[wardenEntry.texKey],
          this.rootMat,
          1, 1, 1,
          [1, 1, 1],
          [0.04, 0.02, 0.02],
          1, 1, 1,
          0.25, 24, 0.35
        );
      } else {
        composeTRS(this.rootMat, wx, wy + 1.04, wz, isCatching ? 0.32 : 0.16, 0, 0, 0.84, 0.84, 0.84);

        // V-Tapered Obsidian Armor Torso + Back Spine Crest + Dorsal Crimson Core + Flowing War Mantle
        this._drawChild(this.rootMat, this.meshes.taperedTorso, this.textures.armorDark, 0, 0.04, 0, 0, 0, 0, 0.94, 0.86, 0.48, [1, 1, 1], [0.06, 0.02, 0.01], 0.45, 36, 0.25);
        this._drawChild(this.rootMat, this.meshes.bevelBox, this.textures.solid, 0, 0.10, 0.24, 0, 0, 0, 0.14, 0.56, 0.10, [0.88, 0.62, 0.16]);
        this._drawChild(this.rootMat, this.meshes.octahedron, this.textures.solid, 0, 0.16, 0.30, 0, 0, 0, 0.18, 0.24, 0.10, [1.0, 0.24, 0.12], [0.9, 0.2, 0.08]);
        this._drawChild(this.rootMat, this.meshes.bevelBox, this.textures.solid, 0, -0.40, 0, 0, 0, 0, 0.66, 0.14, 0.40, [0.88, 0.62, 0.16]);

        const mantleSway = Math.sin(scene.runAnim * 0.95) * 0.10;
        for (const [mx, mr, mp] of [[-0.22, 0.15, 0.04], [0, 0, 0], [0.22, -0.15, -0.04]]) {
          this._drawChild(this.rootMat, this.meshes.taperedCape, this.textures.armorDark, mx, -0.10, 0.30, 0.24 + mantleSway + mp, 0, mr, 0.34, 0.96, 0.04, [1, 1, 1], [0.06, 0.02, 0.01]);
        }

        // Armored Neck + Rounded Sentinel Helm + Curved Crest & Bronze Horns
        this._drawChild(this.rootMat, this.meshes.cylinder, this.textures.armorDark, 0, 0.54, 0, 0, 0, 0, 0.32, 0.20, 0.32, [1, 1, 1]);
        const wHead = this.wardenHeadMat;
        composeTRS(this.subMat, 0, 0.78, -0.04, 0, 0, 0, 1, 1, 1);
        multiplyMat4(wHead, this.rootMat, this.subMat);
        this._drawChild(wHead, this.meshes.sphere, this.textures.armorDark, 0, 0, 0, 0, 0, 0, 0.48, 0.50, 0.50, [1, 1, 1], [0.05, 0.02, 0.01]);
        this._drawChild(wHead, this.meshes.bevelBox, this.textures.solid, 0, 0.26, 0.02, 0, 0, 0, 0.12, 0.18, 0.48, [0.88, 0.62, 0.16]);
        this._drawChild(wHead, this.meshes.bevelBox, this.textures.solid, 0, 0.02, -0.24, 0, 0, 0, 0.32, 0.08, 0.05, [1.0, 0.2, 0.1], [0.95, 0.2, 0.1]);
        for (const side of [-1, 1]) {
          this._drawChild(wHead, this.meshes.cone, this.textures.solid, side * 0.26, 0.20, 0, 0, 0, side * -0.52, 0.13, 0.38, 0.13, [0.88, 0.62, 0.16]);
        }

        // Contoured Rounded Pauldrons, Articulated 2-Segment Arms + Gauntlets & Held Relic Staff
        let rHandX = 0.60;
        let rHandY = 0.05;
        let rHandZ = -0.20;
        for (const side of [-1, 1]) {
          const aSwing = isCatching ? -1.1 : wStride * side * 0.65;
          const shX = side * 0.54;
          const shY = 0.38;
          const elbX = shX + side * 0.06;
          const elbY = shY - Math.cos(aSwing) * 0.34;
          const elbZ = Math.sin(aSwing) * 0.34;
          const fAng = aSwing - 0.55;
          const hx = elbX;
          const hy = elbY - Math.cos(fAng) * 0.32;
          const hz = elbZ + Math.sin(fAng) * 0.32;
          if (side === 1) {
            rHandX = hx;
            rHandY = hy;
            rHandZ = hz;
          }
          this._drawChild(this.rootMat, this.meshes.sphere, this.textures.armorDark, shX, shY, 0, 0, 0, 0, 0.36, 0.28, 0.38, [1, 1, 1]);
          this._drawSegment(this.rootMat, this.meshes.capsule, this.textures.armorDark, shX, shY, 0, elbX, elbY, elbZ, 0.24, [1, 1, 1]);
          this._drawChild(this.rootMat, this.meshes.sphere, this.textures.armorDark, elbX, elbY, elbZ, 0, 0, 0, 0.21, 0.21, 0.21, [1, 1, 1]);
          this._drawSegment(this.rootMat, this.meshes.capsule, this.textures.armorDark, elbX, elbY, elbZ, hx, hy, hz, 0.21, [1, 1, 1]);
          this._drawChild(this.rootMat, this.meshes.bevelBox, this.textures.solid, hx, hy, hz, 0, 0, 0, 0.18, 0.20, 0.16, [0.88, 0.62, 0.16]);
        }
        // Relic Staff gripped strictly inside animated right gauntlet
        const sButtX = rHandX - 0.08;
        const sButtY = rHandY - 0.72;
        const sButtZ = rHandZ + 0.16;
        const sTipX = rHandX + 0.14;
        const sTipY = rHandY + 1.00;
        const sTipZ = rHandZ - 0.30;
        this._drawSegment(this.rootMat, this.meshes.cylinder, this.textures.solid, sButtX, sButtY, sButtZ, sTipX, sTipY, sTipZ, 0.09, [0.88, 0.62, 0.16], [0.12, 0.06, 0.01], 0.02);
        this._drawChild(this.rootMat, this.meshes.torus, this.textures.solid, sTipX, sTipY, sTipZ, 0, 0, 0, 0.20, 0.12, 0.20, [0.88, 0.62, 0.16]);
        this._drawChild(this.rootMat, this.meshes.octahedron, this.textures.solid, sTipX, sTipY + 0.16, sTipZ, 0, scene.time * 4, 0, 0.26, 0.34, 0.26, [1.0, 0.28, 0.12], [0.95, 0.24, 0.1]);

        // Articulated Rim-Lit Armored Greaves, Bronze Knee Guards & Heavy Boots
        for (const side of [-1, 1]) {
          const lSwing = isCatching ? 0 : -wStride * side * 0.75;
          this._drawChild(this.rootMat, this.meshes.capsule, this.textures.armorDark, side * 0.24, -0.68, -lSwing * 0.18, lSwing, 0, 0, 0.28, 0.76, 0.28, [0.42, 0.38, 0.44], [0, 0, 0], 0.65, 36, 0.45);
          this._drawChild(this.rootMat, this.meshes.bevelBox, this.textures.solid, side * 0.24, -0.68, -lSwing * 0.18 - 0.14, lSwing, 0, 0, 0.18, 0.16, 0.08, [0.88, 0.62, 0.16]);
          this._drawChild(this.rootMat, this.meshes.bevelBox, this.textures.solid, side * 0.24, -1.04, -lSwing * 0.22 - 0.07, 0, 0, 0, 0.30, 0.22, 0.44, [0.36, 0.34, 0.40], [0, 0, 0], 0.65, 36, 0.45);
          this._drawChild(this.rootMat, this.meshes.bevelBox, this.textures.solid, side * 0.24, -1.04, -lSwing * 0.22 + 0.15, 0, 0, 0, 0.26, 0.14, 0.06, [0.88, 0.62, 0.16]);
        }
      }
    }
  }

  _isOverGap(chunks, x, z) {
    const laneIdx = clamp(Math.round(x / LANE_WIDTH) + 1, 0, 2);
    for (let i = 0; i < chunks.length; i += 1) {
      const c = chunks[i];
      if (c.type === 'straight' && Math.abs(z - c.zCenter) <= 5.8 && c.gaps && c.gaps[laneIdx]) {
        return true;
      }
    }
    return false;
  }

  _renderTransparentWorldFX(scene) {
    const gl = this.gl;
    gl.depthMask(false);
    gl.enable(gl.BLEND);
    gl.disable(gl.CULL_FACE);

    // 1. Soft Shadows raised cleanly above rail tops (y = 0.098 on flat track)
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    const p = scene.player;
    if (p.groundY > -50) {
      const shadowY = p.groundY < 0.05 ? 0.098 : p.groundY + 0.03;
      const shadowScale = clamp(1.35 - p.y * 0.07, 0.55, 1.35);
      this._drawMesh(
        this.meshes.plane,
        this.textures.shadowRadial,
        p.x, shadowY, 0,
        -(p.groundSlopePitch || 0), 0, 0,
        shadowScale, 1, shadowScale,
        [1, 1, 1], [0, 0, 0], 1, 1, 0.95, 0, 1, 0
      );
    }

    const maxWardenZ = Math.min(5.4, (this.activeCamZ || 7.6) - 2.4);
    if (scene.state !== 'menu' && scene.wardenDist < maxWardenZ) {
      const wx = scene.wardenX ?? (p.x * 0.68 + (p.x >= 0 ? -1.15 : 1.15));
      const wy = scene.wardenY ?? 0;
      if (wy >= 0.05 || !this._isOverGap(scene.chunks, wx, scene.wardenDist)) {
        const wShadowY = wy < 0.05 ? 0.098 : wy + 0.03;
        this._drawMesh(this.meshes.plane, this.textures.shadowRadial, wx, wShadowY, scene.wardenDist, 0, 0, 0, 1.5, 1, 1.5, [1, 1, 1], [0, 0, 0], 1, 1, 0.90, 0, 1, 0);
      }
    }

    // Stop transparent foliage & torch halos at first un-turned turn plaza
    let turnCutZ = -999;
    for (let i = 0; i < scene.chunks.length; i += 1) {
      const c = scene.chunks[i];
      if ((c.type === 'turn_left' || c.type === 'turn_right' || c.type === 'turn_fork') && !c.turned) {
        turnCutZ = Math.max(turnCutZ, c.zCenter - 6.0);
      }
    }

    // Sorted Alpha-Blended Jungle Foliage (reuses pre-allocated buffer)
    const sortedChunks = this.sortedChunkBuf;
    sortedChunks.length = 0;
    for (let i = 0; i < scene.chunks.length; i += 1) {
      const c = scene.chunks[i];
      if (c.zCenter >= Math.max(-130, turnCutZ) && c.zCenter <= 34) sortedChunks.push(c);
    }
    sortedChunks.sort((a, b) => a.zCenter - b.zCenter);
    const biome = scene.biome;
    if (!biome.hasCeiling && biome.id === 'jungle_metro') {
      for (const chunk of sortedChunks) {
        const cz = chunk.zCenter;
        if (chunk.id % 2 === 0 && chunk.type !== 'turn_left' && chunk.type !== 'turn_right' && chunk.type !== 'turn_fork') {
          for (const side of [-1, 1]) {
            const sx = side * 8.4 - side * 0.78;
            this._drawMesh(this.meshes.palmFrond, this.textures.palmAlpha, sx, 5.45, cz, 0, chunk.id * 0.7, 0, 4.4, 3.2, 4.4, [0.78, 0.92, 0.74], [0, 0, 0], 1, 1, 1, 0.16, 18, 0.15);
            this._drawMesh(this.meshes.palmFrond, this.textures.palmAlpha, sx, 5.65, cz, 0, chunk.id * 0.7 + 0.42, 0, 3.6, 2.6, 3.6, [0.88, 0.98, 0.76], [0, 0, 0], 1, 1, 1, 0.16, 18, 0.15);
          }
          const vineSway = Math.sin(scene.time * 1.8 + cz * 0.2) * 0.04;
          this._drawMesh(this.meshes.vineCurtain, this.textures.vineAlpha, -1.75, 9.55, cz, 0, 0, 0.22 + vineSway, 1.25, 1.35 + (chunk.id % 2) * 0.35, 1.0, [1, 1, 1], [0, 0, 0], 1, 1, 1, 0.1, 12, 0.08);
          if (chunk.id % 4 === 0) {
            this._drawMesh(this.meshes.vineCurtain, this.textures.vineAlpha, 1.75, 9.55, cz, 0, 0, -0.22 - vineSway, 1.25, 1.25, 1.0, [1, 1, 1], [0, 0, 0], 1, 1, 1, 0.1, 12, 0.08);
          }
        }
      }
    }

    for (const obs of scene.obstacles) {
      if (obs.z < -90 || obs.z > 20) continue;
      if (obs.kind === 'train' || obs.kind === 'express_train') {
        const len = obs.length || 11.2;
        this._drawMesh(this.meshes.plane, this.textures.shadowRect, obs.lane * LANE_WIDTH, 0.096, obs.z, 0, 0, 0, 2.7, 1, len * 1.06, [1, 1, 1], [0, 0, 0], 1, 1, 0.92, 0, 1, 0);
      } else if (obs.kind === 'barrier_low' || obs.kind === 'barrier_high') {
        this._drawMesh(this.meshes.plane, this.textures.shadowRect, obs.lane * LANE_WIDTH, 0.096, obs.z, 0, 0, 0, 2.4, 1, 1.2, [1, 1, 1], [0, 0, 0], 1, 1, 0.85, 0, 1, 0);
      } else if (obs.kind === 'totem') {
        this._drawMesh(this.meshes.plane, this.textures.shadowRadial, obs.lane * LANE_WIDTH, 0.096, obs.z, 0, 0, 0, 1.95, 1, 1.95, [1, 1, 1], [0, 0, 0], 1, 1, 0.88, 0, 1, 0);
      } else if (obs.kind === 'ramp') {
        const len = obs.length || 5.0;
        this._drawMesh(this.meshes.plane, this.textures.shadowRect, obs.lane * LANE_WIDTH, 0.096, obs.z, 0, 0, 0, 2.45, 1, len, [1, 1, 1], [0, 0, 0], 1, 1, 0.85, 0, 1, 0);
      }
    }

    // Overhead archway shadow bands on open-sky tracks for crisp speed perception
    if (!biome.hasCeiling) {
      for (const chunk of sortedChunks) {
        const cz = chunk.zCenter;
        if (chunk.id % 2 === 0 && chunk.type === 'straight' && (!chunk.gaps || (!chunk.gaps[0] && !chunk.gaps[1] && !chunk.gaps[2]))) {
          this._drawMesh(this.meshes.plane, this.textures.shadowRect, 0, 0.094, cz, 0, 0, 0, 9.6, 1, 1.8, [1, 1, 1], [0, 0, 0], 1, 1, 0.44, 0, 1, 0);
        }
      }
    }

    // Collectible ground shadows (skip high jetpack coins & gap lanes)
    for (const item of scene.collectibles) {
      if (item.collected || item.z < -70 || item.z > 16 || item.y >= 3.5) continue;
      if (this._isOverGap(scene.chunks, item.x, item.z)) continue;
      this._drawMesh(this.meshes.plane, this.textures.shadowRadial, item.x, 0.095, item.z, 0, 0, 0, 0.68, 1, 0.68, [1, 1, 1], [0, 0, 0], 1, 1, 0.68, 0, 1, 0);
    }

    // 2. Soft Conical Headlight Beams, Torch Halos, Holo Pedestal Ring & 3D Shockwaves
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    if (scene.state === 'menu' && (!scene.shopPreview || scene.shopFocus !== 'boards')) {
      const heroPulse = 0.88 + Math.sin(scene.time * 2.4) * 0.12;
      this._drawMesh(
        this.meshes.plane,
        this.textures.torchGlow,
        p.x, 0.105, 0,
        0, 0, 0,
        2.6 * heroPulse, 1, 2.6 * heroPulse,
        this.activeSunColor,
        [this.activeSunColor[0] * 0.28, this.activeSunColor[1] * 0.24, this.activeSunColor[2] * 0.12],
        1, 1, 0.32, 0, 1, 0
      );
    }
    if (scene.state === 'menu' && (!scene.shopPreview || scene.shopFocus === 'boards')) {
      const board = scene.previewBoard || scene.board;
      const gCol = board.bonuses?.syncWithDfwsAccent ? this.dfwsAccent : board.glowColor;
      const bx = p.x + 1.38;
      const bz = -0.35;
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      this._drawMesh(this.meshes.plane, this.textures.shadowRadial, bx, 0.096, bz, 0, 0, 0, 0.85, 1, 0.85, [1, 1, 1], [0, 0, 0], 1, 1, 0.72, 0, 1, 0);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      this._drawMesh(this.meshes.torus, this.textures.solid, bx, 0.13, bz, 0, scene.time * 1.2, 0, 0.42, 0.04, 0.42, gCol, [gCol[0] * 0.45, gCol[1] * 0.45, gCol[2] * 0.45], 1, 1, 0.42, 0, 1, 0);
    }
    for (const chunk of scene.chunks) {
      const cz = chunk.zCenter;
      if (cz < Math.max(-72, turnCutZ) || cz > 24 || chunk.type === 'turn_left' || chunk.type === 'turn_right' || chunk.type === 'turn_fork') continue;
      const flicker = 0.9 + Math.sin(scene.time * 16 + cz) * 0.15;
      for (const side of [-1, 1]) {
        const tx = side * 4.95 - side * 0.85;
        this._drawMesh(this.meshes.plane, this.textures.torchGlow, tx, 3.65, cz, Math.PI * 0.5, 0, 0, 2.2 * flicker, 1, 2.2 * flicker, [1, 1, 1], [0.25, 0.14, 0.02], 1, 1, 0.55, 0, 1, 0);
      }
    }
    for (const obs of scene.obstacles) {
      if (obs.kind !== 'express_train' || obs.z < -110 || obs.z > 16) continue;
      const x = obs.lane * LANE_WIDTH;
      const len = obs.length || 11.2;
      const noseZ = obs.z + len * 0.5;
      this._drawMesh(
        this.meshes.plane,
        this.textures.headlightBeam,
        x, 0.11, noseZ + 4.4,
        0, 0, 0,
        3.2, 1, 8.6,
        [1.0, 0.9, 0.68],
        [0.45, 0.36, 0.16],
        1, 1, 0.82, 0, 1, 0
      );
      // Twin additive headlight lens flares on the express train front nose
      const flarePulse = 0.92 + Math.sin(scene.time * 22 + obs.z) * 0.08;
      for (const hx of [-0.60, 0.60]) {
        this._drawMesh(
          this.meshes.plane,
          this.textures.torchGlow,
          x + hx, 1.02, noseZ + 0.09,
          Math.PI * 0.5, 0, 0,
          1.35 * flarePulse, 1, 1.35 * flarePulse,
          [1.0, 0.95, 0.80],
          [0.55, 0.45, 0.22],
          1, 1, 0.72, 0, 1, 0
        );
      }
    }

    if (scene.shockwaves) {
      for (const sw of scene.shockwaves) {
        const t = 1 - sw.life / sw.maxLife;
        const scale = 1.5 + t * 24;
        this._drawMesh(this.meshes.torus, this.textures.solid, sw.x, sw.y, sw.z, 0, 0, 0, scale, 0.4, scale, this.activeAccentColor, [this.activeAccentColor[0] * 0.9, this.activeAccentColor[1] * 0.9, this.activeAccentColor[2] * 0.9], 1, 1, clamp(1 - t, 0, 1) * 0.75, 0, 1, 0);
      }
    }

    gl.disable(gl.BLEND);
    gl.depthMask(true);
    gl.enable(gl.CULL_FACE);
  }

  _renderFallback2D(scene) {
    const ctx = this.fallback2d;
    if (!ctx) return;
    const w = this.canvas.width;
    const h = this.canvas.height;
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#141b2d');
    grad.addColorStop(0.5, '#7c4a26');
    grad.addColorStop(1, '#181412');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    const vx = w * 0.5;
    const vy = h * 0.44;
    ctx.strokeStyle = 'rgba(255,192,0,0.45)';
    ctx.lineWidth = 3;
    for (const offset of [-0.42, -0.14, 0.14, 0.42]) {
      ctx.beginPath();
      ctx.moveTo(vx + offset * w * 0.08, vy);
      ctx.lineTo(vx + offset * w * 1.15, h);
      ctx.stroke();
    }

    const px = vx + (scene.player.x / LANE_WIDTH) * w * 0.18;
    const py = h * 0.82 - scene.player.y * 22;
    ctx.fillStyle = '#fbbf24';
    ctx.beginPath();
    ctx.arc(px, py, 20, 0, Math.PI * 2);
    ctx.fill();
  }
}
