// Particles (smoke, dust, sparkles, fireworks), skid marks and weather.
import * as THREE from 'three';
import { scene, renderer } from './gfx.js';

function makePool(count, additive) {
  const geo = new THREE.BufferGeometry();
  const attr = (n, size) => {
    const a = new THREE.BufferAttribute(new Float32Array(n * size), size);
    a.setUsage(THREE.DynamicDrawUsage);
    return a;
  };
  geo.setAttribute('position', attr(count, 3));
  geo.setAttribute('color', attr(count, 3));
  geo.setAttribute('size', attr(count, 1));
  geo.setAttribute('alpha', attr(count, 1));
  const uniforms = { scale: { value: 600 }, light: { value: 1 } };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    vertexShader: `attribute float size; attribute float alpha; attribute vec3 color; uniform float scale;
      varying float vA; varying vec3 vC;
      void main(){ vA = alpha; vC = color; vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = min(size * scale / max(1.0, -mv.z), 160.0); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform float light; varying float vA; varying vec3 vC;
      void main(){ float d = length(gl_PointCoord - 0.5) * 2.0; if(d > 1.0) discard;
        gl_FragColor = vec4(vC * light, vA * smoothstep(1.0, 0.0, d)); }`,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  scene.add(points);
  const list = Array.from({ length: count }, () => ({ life: 0 }));
  let next = 0;
  const color = new THREE.Color();
  return {
    uniforms,
    emit(p, v, { hex = 0xffffff, size = 0.4, life = 1, grow = 0, gravity = 0, alpha = 1, drag = 0.6 } = {}) {
      const i = next;
      next = (next + 1) % count;
      Object.assign(list[i], { x: p.x, y: p.y, z: p.z, vx: v.x, vy: v.y, vz: v.z, size, life, max: life, grow, gravity, alpha, drag });
      color.setHex(hex).toArray(geo.attributes.color.array, i * 3);
      geo.attributes.color.needsUpdate = true;
    },
    update(dt) {
      uniforms.scale.value = renderer.domElement.height * 0.9;
      const { position, size, alpha } = geo.attributes;
      for (let i = 0; i < count; i++) {
        const q = list[i];
        if (q.life <= 0) { alpha.array[i] = 0; size.array[i] = 0; continue; }
        q.life -= dt;
        const k = Math.max(0, 1 - q.drag * dt);
        q.vx *= k; q.vz *= k; q.vy = q.vy * k - q.gravity * dt;
        q.x += q.vx * dt; q.y = Math.max(0.05, q.y + q.vy * dt); q.z += q.vz * dt;
        position.array.set([q.x, q.y, q.z], i * 3);
        const t = Math.max(0, q.life / q.max);
        size.array[i] = q.size + q.grow * (1 - t);
        alpha.array[i] = q.alpha * Math.min(1, t * 2);
      }
      position.needsUpdate = size.needsUpdate = alpha.needsUpdate = true;
    },
  };
}

const smoke = makePool(500, false);
const spark = makePool(1400, true);
const R = (a) => (Math.random() - 0.5) * a;

export const fx = {
  setNight(g) { smoke.uniforms.light.value = 1 - g * 0.55; },
  exhaust(p, dir) {
    smoke.emit(p, { x: -Math.sin(dir) * 1.5 + R(0.6), y: 0.7, z: -Math.cos(dir) * 1.5 + R(0.6) }, { hex: 0x9a9690, size: 0.22, grow: 0.9, life: 0.9, alpha: 0.35 });
  },
  dust(p, amount = 1, hex = 0xc98e62) {
    for (let i = 0; i < amount; i++) smoke.emit({ x: p.x + R(0.6), y: 0.25, z: p.z + R(0.6) }, { x: R(2), y: 0.6 + Math.random(), z: R(2) }, { hex, size: 0.5, grow: 1.8, life: 1, alpha: 0.45 });
  },
  steam(p) {
    smoke.emit({ x: p.x + R(0.3), y: p.y, z: p.z + R(0.3) }, { x: R(0.3), y: 1.1, z: R(0.3) }, { hex: 0xffffff, size: 0.25, grow: 0.8, life: 1.3, alpha: 0.4, drag: 0.2 });
  },
  burst(p, hex, n = 24, power = 4) {
    for (let i = 0; i < n; i++) spark.emit(p, { x: R(power), y: Math.random() * power * 0.9 + 1, z: R(power) }, { hex, size: 0.28, life: 0.5 + Math.random() * 0.7, gravity: 6 });
  },
  confetti(p, n = 60) {
    const cols = [0xff4a3d, 0x45ff7a, 0xffd84a, 0x4ad2ff, 0xff7ad9];
    for (let i = 0; i < n; i++) smoke.emit({ x: p.x, y: p.y, z: p.z }, { x: R(6), y: 3 + Math.random() * 5, z: R(6) }, { hex: cols[i % 5], size: 0.2, life: 1.6, gravity: 6, drag: 1.2 });
  },
  firework(p, hex) {
    for (let i = 0; i < 110; i++) {
      const a = Math.random() * Math.PI * 2, u = Math.random() * 2 - 1, s = Math.sqrt(1 - u * u), v = 9 + Math.random() * 3;
      spark.emit(p, { x: Math.cos(a) * s * v, y: u * v, z: Math.sin(a) * s * v }, { hex, size: 0.9, life: 1.2 + Math.random() * 0.6, gravity: 3, drag: 1.4 });
    }
  },
  sparkle(p, hex = 0xffe9a0) {
    spark.emit({ x: p.x + R(1.4), y: p.y + Math.random() * 1.4, z: p.z + R(1.4) }, { x: 0, y: 0.8, z: 0 }, { hex, size: 0.22, life: 0.7 });
  },
  update(dt) { smoke.update(dt); spark.update(dt); weather.update(dt); },
};

// ---- skid marks ----
const MARKS = 500;
const marks = new THREE.InstancedMesh(
  new THREE.PlaneGeometry(0.3, 0.75).rotateX(-Math.PI / 2),
  new THREE.MeshBasicMaterial({ color: 0x14100d, transparent: true, opacity: 0.38, depthWrite: false }),
  MARKS,
);
marks.frustumCulled = false;
marks.count = 0;
scene.add(marks);
let markNext = 0;
const dummy = new THREE.Object3D();

export const skid = {
  add(x, z, dir) {
    dummy.position.set(x, 0.045, z);
    dummy.rotation.y = dir;
    dummy.updateMatrix();
    marks.setMatrixAt(markNext, dummy.matrix);
    markNext = (markNext + 1) % MARKS;
    marks.count = Math.min(MARKS, marks.count + 1);
    marks.instanceMatrix.needsUpdate = true;
  },
  clear() { marks.count = 0; markNext = 0; },
};

// ---- weather: harmattan dust motes, or Christmas snow ----
// wheel ruts pressed into settled snow
const RUTS = 2400;
const ruts = new THREE.InstancedMesh(
  new THREE.PlaneGeometry(0.34, 0.57).rotateX(-Math.PI / 2),
  new THREE.MeshBasicMaterial({ color: 0x4d5a70, transparent: true, opacity: 0.4, depthWrite: false }),
  RUTS,
);
ruts.frustumCulled = false;
ruts.count = 0;
scene.add(ruts);
let rutNext = 0;

export const tracks = {
  add(x, z, dir) {
    dummy.position.set(x, 0.07, z);
    dummy.rotation.y = dir;
    dummy.updateMatrix();
    ruts.setMatrixAt(rutNext, dummy.matrix);
    rutNext = (rutNext + 1) % RUTS;
    ruts.count = Math.min(RUTS, ruts.count + 1);
    ruts.instanceMatrix.needsUpdate = true;
  },
  clear() { ruts.count = 0; rutNext = 0; },
};

export const weather = (() => {
  const N = 900, AREA = 60;
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) pos.set([R(AREA), Math.random() * 18, R(AREA)], i * 3);
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  // round, soft-edged flakes instead of square points
  const dot = document.createElement('canvas');
  dot.width = dot.height = 32;
  const g = dot.getContext('2d');
  const grad = g.createRadialGradient(16, 16, 3, 16, 16, 16);
  grad.addColorStop(0, '#fff');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 32, 32);
  const mat = new THREE.PointsMaterial({ map: new THREE.CanvasTexture(dot), size: 0.07, transparent: true, opacity: 0.5, depthWrite: false, color: 0xf2d2a0 });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  scene.add(points);
  let snow = false, time = 0, depth = 0;
  const centre = new THREE.Vector3();
  return {
    /** 0..1: flakes get bigger and thicker as the snow builds. */
    intensity(v) {
      depth = v;
      if (snow) { mat.size = 0.13 + v * 0.1; geo.setDrawRange(0, Math.round(N * (0.4 + v * 0.6))); }
      else geo.setDrawRange(0, N);
    },
    set(isSnow) {
      snow = isSnow;
      mat.color.setHex(snow ? 0xffffff : 0xf2d2a0);
      mat.size = snow ? 0.17 : 0.07;
      mat.opacity = snow ? 0.9 : 0.45;
    },
    follow(p) { centre.copy(p); },
    update(dt) {
      time += dt;
      const fall = snow ? 1.6 + depth : 0.12, wind = snow ? 0.4 + depth * 0.8 : 2.4;
      for (let i = 0; i < N; i++) {
        const k = i * 3;
        pos[k] += (wind + Math.sin(time + i) * 0.5) * dt;
        pos[k + 1] -= (fall + (i % 5) * 0.06) * dt;
        pos[k + 2] += Math.cos(time * 0.8 + i) * 0.4 * dt;
        if (pos[k + 1] < 0) pos[k + 1] += 18;
        // wrap around the player
        for (const [axis, c] of [[0, centre.x], [2, centre.z]]) {
          const d = pos[k + axis] - c;
          if (d > AREA / 2) pos[k + axis] -= AREA;
          else if (d < -AREA / 2) pos[k + axis] += AREA;
        }
      }
      geo.attributes.position.needsUpdate = true;
    },
  };
})();
