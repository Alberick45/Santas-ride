import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';
import { TOD } from './config.js';
import { isTouch } from './input.js';

const canvas = document.getElementById('game');
export const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;

export const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xe6d6b4, 60, 210);
export const camera = new THREE.PerspectiveCamera(58, 1, 0.3, 600);

const skyUniforms = {
  top: { value: new THREE.Color() },
  low: { value: new THREE.Color() },
  sunColor: { value: new THREE.Color() },
  sunDir: { value: new THREE.Vector3(0, 1, 0) },
  night: { value: 0 },
  time: { value: 0 },
};
const sky = new THREE.Mesh(
  new THREE.SphereGeometry(400, 32, 20),
  new THREE.ShaderMaterial({
    uniforms: skyUniforms,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    vertexShader: `varying vec3 vDir;
      void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform vec3 top, low, sunColor, sunDir; uniform float night, time; varying vec3 vDir;
      float hash(vec3 p){ return fract(sin(dot(p, vec3(12.9898,78.233,37.719))) * 43758.5453); }
      float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        float a = hash(vec3(i, 1.0)), b = hash(vec3(i + vec2(1.0, 0.0), 1.0)), c = hash(vec3(i + vec2(0.0, 1.0), 1.0)), e = hash(vec3(i + 1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, e, f.x), f.y); }
      void main(){
        vec3 d = normalize(vDir);
        vec3 col = mix(low, top, pow(clamp(d.y, 0.0, 1.0), 0.55));
        float s = max(dot(d, normalize(sunDir)), 0.0);
        col += sunColor * (pow(s, 900.0) * 3.0 + pow(s, 12.0) * 0.28);
        col = mix(col, sunColor, pow(s, 3.0) * 0.35 * (1.0 - clamp(d.y * 2.0, 0.0, 1.0)));
        vec2 q = d.xz / (max(d.y, 0.0) + 0.16) * 1.7 + vec2(time * 0.012, time * 0.004);
        float c = n2(q) * 0.52 + n2(q * 2.1) * 0.27 + n2(q * 4.3) * 0.14 + n2(q * 8.7) * 0.07;
        float cover = smoothstep(0.5, 0.78, c) * smoothstep(0.02, 0.2, d.y);
        vec3 cloud = mix(low, vec3(1.0), 0.55) + sunColor * (0.12 + pow(s, 5.0) * 0.5);
        cloud *= mix(1.0, 0.16, night) * (1.05 - 0.25 * smoothstep(0.65, 0.95, c));
        vec3 cell = floor(d * 190.0);
        col += vec3(step(0.9972, hash(cell)) * night * smoothstep(0.05, 0.3, d.y));
        col = mix(col, cloud, cover * 0.85);
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }),
);
sky.frustumCulled = false;
scene.add(sky);

export const hemi = new THREE.HemisphereLight(0xdfeaff, 0x8a5a3c, 1);
export const sun = new THREE.DirectionalLight(0xffe6bd, 2.5);
sun.castShadow = true;
Object.assign(sun.shadow.camera, { left: -38, right: 38, top: 38, bottom: -38, near: 1, far: 220 });
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.05;
scene.add(hemi, sun, sun.target);

// no multisampled target: it is ruinously slow on integrated GPUs, FXAA is not
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(512, 512), 0.4, 0.5, 0.92);
composer.addPass(bloom);
composer.addPass(new OutputPass());
const fxaa = new ShaderPass(FXAAShader);
composer.addPass(fxaa);

let useBloom = true;
const pmrem = new THREE.PMREMGenerator(renderer);
let envTarget = null;
const sunOffset = new THREE.Vector3();

export function setTimeOfDay(name) {
  const t = TOD[name] || TOD.morning;
  skyUniforms.top.value.setHex(t.top);
  skyUniforms.low.value.setHex(t.low);
  skyUniforms.sunColor.value.setHex(t.sun);
  skyUniforms.sunDir.value.set(...t.dir).normalize();
  skyUniforms.night.value = t.glow > 0.7 ? 1 : 0;
  scene.fog.color.setHex(t.fog);
  sun.color.setHex(t.sun);
  sun.intensity = t.si;
  hemi.intensity = t.hi;
  hemi.color.setHex(t.top).lerp(new THREE.Color(0xffffff), 0.6);
  sunOffset.set(...t.dir).normalize().multiplyScalar(90);
  bloom.strength = 0.18 + t.glow * 0.45;
  bloom.threshold = 0.95 - t.glow * 0.2;
  renderer.toneMappingExposure = 1.0 + t.glow * 0.12;

  // reflections come from the current sky
  const envScene = new THREE.Scene();
  envScene.add(sky.clone());
  envTarget?.dispose();
  envTarget = pmrem.fromScene(envScene, 0.02, 1, 500);
  scene.environment = envTarget.texture;
  return t;
}

export function followSun(p) {
  // snap to shadow texels to stop edges crawling
  const step = 76 / sun.shadow.mapSize.x * 4;
  const x = Math.round(p.x / step) * step, z = Math.round(p.z / step) * step;
  sun.target.position.set(x, 0, z);
  sun.position.set(x, 0, z).add(sunOffset);
}

/** First-run default, so weak GPUs don't start on the heaviest preset. */
export function suggestedQuality() {
  const gl = renderer.getContext();
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  const gpu = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : '';
  if (/SwiftShader|llvmpipe|Basic Render/i.test(gpu)) return 'low';
  return isTouch || /Intel(?!.*Arc)|Mali|Adreno|PowerVR/i.test(gpu) ? 'medium' : 'high';
}

const PRESETS = {
  low: { dpr: 1, shadow: 0, bloom: false, fog: [45, 140] },
  medium: { dpr: 1.25, shadow: 1024, bloom: false, fog: [55, 180] },
  high: { dpr: isTouch ? 1.5 : 1.75, shadow: isTouch ? 1024 : 1536, bloom: true, fog: [65, 230] },
};

export function setQuality(level) {
  const q = PRESETS[level] || PRESETS.high;
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, q.dpr));
  useBloom = q.bloom;
  sun.castShadow = q.shadow > 0;
  if (q.shadow && sun.shadow.mapSize.x !== q.shadow) {
    sun.shadow.mapSize.set(q.shadow, q.shadow);
    sun.shadow.map?.dispose();
    sun.shadow.map = null;
  }
  [scene.fog.near, scene.fog.far] = q.fog;
  resize();
}

export function setHaze(amount) {
  scene.fog.near = 65 - amount * 55;
  scene.fog.far = 230 - amount * 165;
}

export function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h);
  composer.setPixelRatio(renderer.getPixelRatio());
  composer.setSize(w, h);
  fxaa.uniforms.resolution.value.set(1 / (w * renderer.getPixelRatio()), 1 / (h * renderer.getPixelRatio()));
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
addEventListener('orientationchange', () => setTimeout(resize, 120));

export function render() {
  sky.position.copy(camera.position);
  skyUniforms.time.value = performance.now() / 1000;
  if (useBloom) composer.render();
  else renderer.render(scene, camera);
}
