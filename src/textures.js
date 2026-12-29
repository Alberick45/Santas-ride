// Procedural PBR textures (colour + normal map) drawn at load time.
import * as THREE from 'three';
import { makeRng } from './util.js';

const rng = makeRng(2024);

function canvas(size) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  return [c, c.getContext('2d', { willReadFrequently: true })];
}

/** Soft blobs that wrap around the edges, so the texture tiles seamlessly. */
function blotches(ctx, size, n, rMin, rMax, style) {
  for (let i = 0; i < n; i++) {
    const x = rng() * size, y = rng() * size, r = rng.range(rMin, rMax);
    ctx.fillStyle = style();
    for (const ox of [-size, 0, size]) for (const oy of [-size, 0, size]) {
      ctx.beginPath();
      ctx.arc(x + ox, y + oy, r, 0, 7);
      ctx.fill();
    }
  }
}

function normalFrom(src, size, strength) {
  const data = src.getContext('2d').getImageData(0, 0, size, size).data;
  const [c, ctx] = canvas(size);
  const out = ctx.createImageData(size, size);
  const h = (x, y) => data[(((y + size) % size) * size + ((x + size) % size)) * 4] / 255;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const dx = (h(x - 1, y) - h(x + 1, y)) * strength;
    const dy = (h(x, y + 1) - h(x, y - 1)) * strength;
    const l = Math.hypot(dx, dy, 1);
    const i = (y * size + x) * 4;
    out.data[i] = (dx / l) * 127 + 128;
    out.data[i + 1] = (dy / l) * 127 + 128;
    out.data[i + 2] = (1 / l) * 127 + 128;
    out.data[i + 3] = 255;
  }
  ctx.putImageData(out, 0, 0);
  return c;
}

function material(colorCanvas, size, { bump = 2, rough = 0.95, tint = true, metal = 0 } = {}) {
  const map = new THREE.CanvasTexture(colorCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const normalMap = new THREE.CanvasTexture(normalFrom(colorCanvas, size, bump));
  for (const t of [map, normalMap]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; }
  const m = new THREE.MeshStandardMaterial({ map, normalMap, roughness: rough, metalness: metal, vertexColors: tint });
  m.userData.shared = true;
  return m;
}

function vary(m, amount) {
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = 'varying vec2 vGv;\n' + shader.vertexShader.replace(
      '#include <worldpos_vertex>',
      '#include <worldpos_vertex>\n vGv = (modelMatrix * vec4(transformed, 1.0)).xz;',
    );
    shader.fragmentShader = `varying vec2 vGv;
      float gvHash(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
      float gvNoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(gvHash(i), gvHash(i + vec2(1.0, 0.0)), f.x), mix(gvHash(i + vec2(0.0, 1.0)), gvHash(i + 1.0), f.x), f.y); }
    ` + shader.fragmentShader.replace(
      '#include <map_fragment>',
      `#include <map_fragment>
       diffuseColor.rgb *= 1.0 + (gvNoise(vGv * 0.09) * 0.65 + gvNoise(vGv * 0.31) * 0.35 - 0.5) * ${amount.toFixed(2)};`,
    );
  };
  m.customProgramCacheKey = () => `vary-${amount}`;
}

function speckle(ctx, size, base, n, spread, grain = 2) {
  ctx.fillStyle = `rgb(${base})`;
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < n; i++) {
    const v = rng.range(-spread, spread);
    ctx.fillStyle = `rgb(${base.map((b) => b + v)})`;
    ctx.fillRect(rng() * size, rng() * size, grain, grain);
  }
}

export function makeMaterials() {
  const S = 512;
  const out = {};
  {
    const [c, ctx] = canvas(S);
    speckle(ctx, S, [70, 72, 76], 16000, 26);
    blotches(ctx, S, 30, 12, 60, () => `rgba(${rng() > 0.5 ? '30,30,32' : '120,112,100'},0.09)`);
    ctx.strokeStyle = 'rgba(25,25,25,0.45)';
    for (let i = 0; i < 9; i++) {
      let x = rng() * S, y = rng() * S;
      ctx.lineWidth = rng.range(1, 2.5);
      ctx.beginPath(); ctx.moveTo(x, y);
      for (let k = 0; k < 6; k++) { x += rng.range(-28, 28); y += rng.range(8, 30); ctx.lineTo(x, y); }
      ctx.stroke();
    }
    out.asphalt = material(c, S, { bump: 1.6, rough: 0.92 });
  }
  { // red laterite earth
    const [c, ctx] = canvas(S);
    speckle(ctx, S, [172, 104, 64], 14000, 30, 3);
    blotches(ctx, S, 70, 8, 70, () => `rgba(${rng() > 0.5 ? '120,66,38' : '205,150,95'},0.13)`);
    blotches(ctx, S, 260, 1, 3.5, () => 'rgba(96,70,52,0.7)');
    blotches(ctx, S, 40, 3, 11, () => 'rgba(96,122,54,0.28)');
    out.earth = material(c, S, { bump: 2.4 });
  }
  { // pavement blocks
    const [c, ctx] = canvas(S);
    speckle(ctx, S, [186, 176, 160], 8000, 18);
    ctx.fillStyle = 'rgba(80,70,60,0.55)';
    for (let y = 0; y < S; y += 64) {
      ctx.fillRect(0, y, S, 4);
      for (let x = (y / 64) % 2 ? 64 : 0; x < S; x += 128) ctx.fillRect(x, y, 4, 64);
    }
    out.paving = material(c, S, { bump: 3 });
  }
  { // painted plaster, tinted per building by vertex colour
    const [c, ctx] = canvas(S);
    speckle(ctx, S, [238, 236, 232], 10000, 14);
    blotches(ctx, S, 25, 20, 80, () => 'rgba(150,120,90,0.05)');
    out.plaster = material(c, S, { bump: 1.2 });
  }
  { // corrugated roofing sheet
    const [c, ctx] = canvas(S);
    for (let x = 0; x < S; x++) {
      const v = 190 + Math.sin((x / S) * Math.PI * 2 * 24) * 55;
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      ctx.fillRect(x, 0, 1, S);
    }
    blotches(ctx, S, 40, 6, 40, () => 'rgba(130,70,30,0.12)');
    out.metal = material(c, S, { bump: 4, rough: 0.55, metal: 0.3 });
  }
  vary(out.earth, 0.6);
  vary(out.asphalt, 0.35);
  vary(out.paving, 0.3);
  return out;
}
