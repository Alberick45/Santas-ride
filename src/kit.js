// Geometry kit: many small shapes are merged into very few meshes, so the town
// can be detailed without costing hundreds of draw calls.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const color = new THREE.Color();
const euler = new THREE.Euler();
const quat = new THREE.Quaternion();
const pos = new THREE.Vector3();
const one = new THREE.Vector3(1, 1, 1);
const matrix = new THREE.Matrix4();

export const solidMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0.04 });
export const paintMat = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.2, clearcoat: 0.6, clearcoatRoughness: 0.12, envMapIntensity: 0.6 });
export const glowMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });

function prepare(geo, hex, p, r, s) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  if (g !== geo) geo.dispose();
  euler.set(r?.[0] || 0, r?.[1] || 0, r?.[2] || 0);
  quat.setFromEuler(euler);
  pos.set(...p);
  matrix.compose(pos, quat, s ? new THREE.Vector3(...s) : one);
  g.applyMatrix4(matrix);
  color.setHex(hex);
  const n = g.attributes.position.count;
  const c = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) color.toArray(c, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return g;
}

/** Cheap baked ambient occlusion: tall things darken towards the ground. */
function groundShade(g) {
  g.computeBoundingBox();
  const { min, max } = g.boundingBox;
  if (max.y - min.y < 0.5 || min.y > 0.8 || min.y < -0.2) return;
  const p = g.attributes.position, c = g.attributes.color;
  for (let i = 0; i < p.count; i++) {
    const k = 0.58 + 0.42 * THREE.MathUtils.smoothstep(p.getY(i), 0, 2.2);
    c.setXYZ(i, c.getX(i) * k, c.getY(i) * k, c.getZ(i) * k);
  }
}

/** World-space UVs so tiled textures keep the same scale on every surface. */
function worldUV(g, tile) {
  const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    if (ay >= ax && ay >= az) uv.setXY(i, p.getX(i) / tile, p.getZ(i) / tile);
    else if (ax >= az) uv.setXY(i, p.getZ(i) / tile, p.getY(i) / tile);
    else uv.setXY(i, p.getX(i) / tile, p.getY(i) / tile);
  }
}

export class Builder {
  constructor({ ao = false } = {}) {
    this.ao = ao; // only for world-space scenery, where y = 0 is the ground
    this.buckets = new Map(); // material -> geometry[]
    this.stack = [];
  }

  /** Build everything inside fn relative to a position and Y rotation. */
  at(x, z, rotY, fn) {
    this.stack.push(new THREE.Matrix4().compose(
      new THREE.Vector3(x, 0, z),
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rotY || 0),
      one,
    ));
    fn();
    this.stack.pop();
    return this;
  }

  add(geo, hex, p = [0, 0, 0], { r, s, mat = solidMat, tile = 0 } = {}) {
    const g = prepare(geo, hex, p, r, s);
    for (let i = this.stack.length - 1; i >= 0; i--) g.applyMatrix4(this.stack[i]);
    if (this.ao && mat !== glowMat) groundShade(g);
    if (tile) worldUV(g, tile);
    if (!this.buckets.has(mat)) this.buckets.set(mat, []);
    this.buckets.get(mat).push(g);
    return this;
  }

  box(w, h, d, hex, p, o) { return this.add(new THREE.BoxGeometry(w, h, d), hex, p, o); }
  round(w, h, d, radius, hex, p, o) { return this.add(new RoundedBoxGeometry(w, h, d, 2, radius), hex, p, o); }
  cyl(rt, rb, h, hex, p, o, seg = 10) { return this.add(new THREE.CylinderGeometry(rt, rb, h, seg), hex, p, o); }
  cone(rad, h, hex, p, o, seg = 10) { return this.add(new THREE.ConeGeometry(rad, h, seg), hex, p, o); }
  ball(rad, hex, p, o, seg = 10) { return this.add(new THREE.SphereGeometry(rad, seg, Math.max(5, seg - 2)), hex, p, o); }
  capsule(rad, len, hex, p, o) { return this.add(new THREE.CapsuleGeometry(rad, len, 3, 10), hex, p, o); }
  torus(rad, tube, hex, p, o, arc = Math.PI * 2) { return this.add(new THREE.TorusGeometry(rad, tube, 6, 18, arc), hex, p, o); }

  build({ cast = true, receive = true, chunk = 0 } = {}) {
    const group = new THREE.Group();
    const split = (list) => {
      if (!chunk) return [list];
      const cells = new Map();
      for (const g of list) {
        g.computeBoundingBox();
        const b = g.boundingBox;
        const key = `${Math.floor((b.min.x + b.max.x) / 2 / chunk)},${Math.floor((b.min.z + b.max.z) / 2 / chunk)}`;
        if (!cells.has(key)) cells.set(key, []);
        cells.get(key).push(g);
      }
      return [...cells.values()];
    };
    for (const [mat, all] of this.buckets) for (const list of split(all)) {
      const merged = mergeGeometries(list, false);
      list.forEach((g) => g.dispose());
      const mesh = new THREE.Mesh(merged, mat);
      mesh.castShadow = cast && mat !== glowMat;
      mesh.receiveShadow = receive;
      group.add(mesh);
    }
    this.buckets.clear();
    return group;
  }
}

/** Shorthand for a one-off merged model. */
export function model(fn, opts) {
  const b = new Builder();
  fn(b);
  return b.build(opts);
}

let blobMat = null;
/** Soft dark patch that grounds a moving object, with or without shadow maps. */
export function contactShadow(width, depth) {
  if (!blobMat) {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d');
    const grad = g.createRadialGradient(32, 32, 6, 32, 32, 32);
    grad.addColorStop(0, 'rgba(0,0,0,0.5)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
    blobMat = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
    blobMat.userData.shared = true;
  }
  const m = new THREE.Mesh(new THREE.PlaneGeometry(width, depth).rotateX(-Math.PI / 2), blobMat);
  m.position.y = 0.12;
  return m;
}

export function disposeTree(obj) {
  obj?.traverse((n) => {
    n.geometry?.dispose();
    const mats = n.material ? [].concat(n.material) : [];
    for (const m of mats) {
      if (m === solidMat || m === paintMat || m === glowMat || m.userData.shared) continue;
      m.map?.dispose();
      m.dispose();
    }
  });
  obj?.removeFromParent();
}

const fontStack = '"Baloo 2", system-ui, sans-serif';

/** Canvas-drawn sign, used for both flat boards and floating sprites. */
export function labelTexture(text, { sub, bg = '#fff8e6', fg = '#2b1d12', border = '#5a3b1e', subFg = '#7a2d1d', width } = {}) {
  const c = document.createElement('canvas');
  const ctx = c.getContext('2d');
  ctx.font = `800 42px ${fontStack}`;
  let w = ctx.measureText(text).width;
  if (sub) { ctx.font = `700 28px ${fontStack}`; w = Math.max(w, ctx.measureText(sub).width); }
  c.width = width || Math.ceil(w + 48);
  c.height = sub ? 112 : 76;
  ctx.fillStyle = border;
  ctx.beginPath(); ctx.roundRect(0, 0, c.width, c.height, 22); ctx.fill();
  ctx.fillStyle = bg;
  ctx.beginPath(); ctx.roundRect(5, 5, c.width - 10, c.height - 10, 18); ctx.fill();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = fg;
  ctx.font = `800 42px ${fontStack}`;
  ctx.fillText(text, c.width / 2, sub ? 40 : 40, c.width - 30);
  if (sub) {
    ctx.fillStyle = subFg;
    ctx.font = `700 28px ${fontStack}`;
    ctx.fillText(sub, c.width / 2, 82, c.width - 30);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return { tex, aspect: c.width / c.height };
}

export function sprite(text, height, opts) {
  const { tex, aspect } = labelTexture(text, opts);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
  s.scale.set(height * aspect, height, 1);
  return s;
}

export function signBoard(text, w, h, opts) {
  const { tex } = labelTexture(text, { width: Math.round((w / h) * 76), ...opts });
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.18, transparent: true }));
}
