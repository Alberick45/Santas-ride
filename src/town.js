// The neighbourhood. Static scenery is merged; doors, lights and foliage stay live.
import * as THREE from 'three';
import { Builder, glowMat, solidMat, signBoard, sprite } from './kit.js';
import { makeMaterials } from './textures.js';
import { HOUSES, ROADS } from './config.js';
import { makeRng } from './util.js';

const windTime = { value: 0 };

function makeFoliageMat() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide });
  m.userData.shared = true;
  m.onBeforeCompile = (shader) => {
    shader.uniforms.windTime = windTime;
    shader.vertexShader = 'uniform float windTime;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
       float sway = max(0.0, position.y - 2.0) * 0.035;
       transformed.x += sin(windTime * 1.6 + position.x * 0.35 + position.z * 0.2) * sway;
       transformed.z += cos(windTime * 1.2 + position.z * 0.4) * sway * 0.7;`,
    );
  };
  return m;
}

/** A drooping, serrated palm frond. */
function frondGeometry(len) {
  const seg = 9;
  const pos = [];
  const pt = (i, side) => {
    const t = i / seg;
    const width = Math.sin(Math.PI * Math.min(1, t * 0.9 + 0.08)) * 0.6 * (i % 2 ? 1 : 0.62);
    return [side * width, Math.sin(t * Math.PI * 0.75) * len * 0.22 - t * t * len * 0.38 - (side ? 0.12 : 0), t * len];
  };
  for (let i = 0; i < seg; i++) for (const side of [-1, 1]) {
    pos.push(...pt(i, 0), ...pt(i + 1, 0), ...pt(i, side), ...pt(i + 1, 0), ...pt(i + 1, side), ...pt(i, side));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
  g.computeVertexNormals();
  return g;
}

export function buildTown(scene) {
  const rng = makeRng(77);
  const mats = makeMaterials();
  const foliage = makeFoliageMat();
  const windowMat = new THREE.MeshStandardMaterial({ color: 0x2c4a66, emissive: 0xffc66b, emissiveIntensity: 0, roughness: 0.15, metalness: 0.5, vertexColors: true });
  windowMat.userData.shared = true;
  const twinkle = [0, 1, 2].map(() => {
    const m = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
    m.userData.shared = true;
    return m;
  });

  const root = new THREE.Group();
  const b = new Builder({ ao: true });
  const colliders = []; // {x,z,hw,hd}
  const houses = [];
  const lamps = [];
  const collide = (x, z, hw, hd) => colliders.push({ x, z, hw, hd });
  const BULBS = [0xff4a3d, 0x45ff7a, 0xffd84a, 0x4ad2ff, 0xff7ad9];
  let bulbN = 0;
  const bulb = (p, size = 0.09) => {
    bulbN++;
    b.ball(size, BULBS[bulbN % BULBS.length], p, { mat: twinkle[bulbN % 3] }, 6);
  };
  /** Sagging cable with optional fairy lights. */
  const cable = (from, to, sag, lights) => {
    const n = 12;
    let prev = null;
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const p = new THREE.Vector3().fromArray(from).lerp(new THREE.Vector3().fromArray(to), t);
      p.y -= Math.sin(t * Math.PI) * sag;
      if (prev) {
        const mid = prev.clone().add(p).multiplyScalar(0.5);
        const d = p.clone().sub(prev);
        const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize());
        const e = new THREE.Euler().setFromQuaternion(q);
        b.cyl(0.018, 0.018, d.length(), 0x222222, mid.toArray(), { r: [e.x, e.y, e.z] }, 3);
      }
      if (lights && i > 0 && i < n) bulb([p.x, p.y - 0.14, p.z], 0.11);
      prev = p;
    }
  };

  // ---- ground and roads ----
  b.box(240, 1, 240, 0xffffff, [0, -0.5, 0], { mat: mats.earth, tile: 16 });
  ROADS.forEach((r, i) => {
    const y = 0.012 + (i % 2) * 0.004;
    b.box(r.w, 0.02, r.d, 0xffffff, [r.x, y, r.z], { mat: mats.asphalt, tile: 12 });
  });
  const onRoad = (x, z, pad = 0, skip) => ROADS.some((r, i) => i !== skip && Math.abs(x - r.x) < r.w / 2 + pad && Math.abs(z - r.z) < r.d / 2 + pad);
  ROADS.forEach((r, i) => {
    const vertical = r.d > r.w;
    const length = vertical ? r.d : r.w;
    const half = (vertical ? r.w : r.d) / 2;
    const place = (along, across) => (vertical ? [r.x + across, r.z + along] : [r.x + along, r.z + across]);
    const piece = (w, h, len, hex, along, across, y, o) => {
      const [x, z] = place(along, across);
      b.box(vertical ? w : len, h, vertical ? len : w, hex, [x, y, z], o);
    };
    for (let a = -length / 2 + 1; a < length / 2; a += 2) {
      // centre dashes and edge lines stop at junctions
      const [cx, cz] = place(a, 0);
      if (!onRoad(cx, cz, 1, i)) {
        if (((a + length / 2 - 1) / 2) % 2 === 0) piece(0.22, 0.012, 2.2, 0xf4c430, a, 0, 0.033);
        for (const s of [-1, 1]) piece(0.16, 0.012, 2, 0xe8e4d8, a, s * (half - 0.5), 0.033);
      }
      // pavement, kerb and open gutter
      for (const s of [-1, 1]) {
        const [sx, sz] = place(a, s * (half + 1.7));
        if (onRoad(sx, sz, 1.4, i)) continue;
        piece(2.2, 0.1, 2, 0xffffff, a, s * (half + 1.85), 0.05, { mat: mats.paving, tile: 4 });
        piece(0.3, 0.16, 1.96, ((a + length / 2 - 1) / 2) % 2 ? 0xf0ede4 : 0x2b2b2b, a, s * (half + 0.15), 0.08);
        piece(0.45, 0.02, 2, 0x3a302a, a, s * (half + 0.52), 0.02);
      }
    }
  });
  // zebra crossings at the centre junction
  for (const s of [-1, 1]) for (let k = -5; k <= 5; k += 1.6) {
    b.box(0.8, 0.012, 2.6, 0xeeeae0, [k, 0.036, s * 9]);
    b.box(2.6, 0.012, 0.8, 0xeeeae0, [s * 9, 0.036, k]);
  }

  // ---- roofs ----
  const gableRoof = (w, d, y, rise, hex) => {
    const slope = Math.hypot(d / 2 + 0.5, rise);
    const ang = Math.atan2(rise, d / 2 + 0.5);
    for (const s of [-1, 1]) b.box(w + 0.9, 0.12, slope, hex, [0, y + rise / 2, s * (d / 4 + 0.25)], { r: [s * ang, 0, 0], mat: mats.metal, tile: 5 });
    b.cyl(0.13, 0.13, w + 0.95, 0x55504a, [0, y + rise + 0.05, 0], { r: [0, 0, Math.PI / 2] }, 6);
    const tri = new THREE.Shape([new THREE.Vector2(-d / 2, 0), new THREE.Vector2(d / 2, 0), new THREE.Vector2(0, rise)]);
    for (const s of [-1, 1]) {
      const g = new THREE.ExtrudeGeometry(tri, { depth: 0.2, bevelEnabled: false });
      g.translate(0, 0, -0.1);
      b.add(g, 0xe8ddc8, [s * (w / 2 - 0.1), y, 0], { r: [0, Math.PI / 2, 0], mat: mats.plaster, tile: 4 });
    }
  };
  const windowAt = (x, y, z, w = 1.3, h = 1.2) => {
    b.box(w + 0.24, h + 0.24, 0.1, 0xf4f1ea, [x, y, z]);
    b.box(w, h, 0.12, 0xffffff, [x, y, z + 0.02], { mat: windowMat });
    // burglar-proof bars
    for (let k = -1; k <= 1; k++) b.box(0.05, h, 0.04, 0x2d2d2d, [x + k * (w / 4), y, z + 0.11]);
    b.box(w, 0.05, 0.04, 0x2d2d2d, [x, y, z + 0.11]);
    b.box(w + 0.4, 0.1, 0.24, 0xd8d2c4, [x, y - h / 2 - 0.17, z + 0.06]);
  };

  // ---- delivery houses ----
  for (const def of HOUSES) {
    const w = 8, d = 6.4, h = 3.5;
    const rot = def.rot;
    const world = (lx, ly, lz) => new THREE.Vector3(lx, ly, lz).applyAxisAngle(new THREE.Vector3(0, 1, 0), rot).add(new THREE.Vector3(def.x, 0, def.z));
    b.at(def.x, def.z, rot, () => {
      b.box(w + 0.3, 0.3, d + 0.3, 0x8d8478, [0, 0.15, 0]);
      // walls around a real doorway
      const wall = (ww, hh, dd, p) => b.box(ww, hh, dd, def.wall, p, { mat: mats.plaster, tile: 4 });
      wall(w, h, d - 1.2, [0, h / 2, -0.6]);
      for (const s of [-1, 1]) wall(w / 2 - 0.8, h, 1.2, [s * (w / 4 + 0.4), h / 2, d / 2 - 0.6]);
      wall(1.6, h - 2.4, 1.2, [0, 2.4 + (h - 2.4) / 2, d / 2 - 0.6]);
      b.box(1.6, 2.4, 0.05, 0x6b4a2c, [0, 1.2, d / 2 - 1.17]); // warm hallway
      b.box(0.5, 0.8, 0.04, 0xffd27a, [0.45, 1.6, d / 2 - 1.12], { mat: glowMat });
      b.box(w + 0.05, 0.5, d + 0.05, 0x8a5a48, [0, 0.45, 0]); // painted skirting
      gableRoof(w, d, h, 1.9, def.roof);
      for (const s of [-1, 1]) windowAt(s * 2.45, 1.95, d / 2 + 0.03);
      for (const s of [-1, 1]) b.at(s * (w / 2 + 0.02), -0.6, s * Math.PI / 2, () => windowAt(0, 1.95, 0, 1.2, 1.1));
      // porch
      b.box(4.6, 0.16, 1.8, 0xb9b0a0, [0, 0.08, d / 2 + 0.9]);
      b.box(4.8, 0.1, 2.2, def.roof, [0, 3.05, d / 2 + 0.95], { r: [0.14, 0, 0], mat: mats.metal, tile: 5 });
      for (const s of [-1, 1]) b.cyl(0.09, 0.11, 2.9, 0xf4f1ea, [s * 2.15, 1.5, d / 2 + 1.75]);
      // chimney (Santa insists)
      b.box(0.8, 1.5, 0.8, 0x9a5240, [2.3, h + 1.6, -0.9]);
      b.box(1.0, 0.18, 1.0, 0x5d3024, [2.3, h + 2.42, -0.9]);
      // wreath, pot plants, water tank, satellite dish
      b.torus(0.32, 0.1, 0x2f7d3c, [1.35, 2.2, d / 2 + 0.08]);
      b.ball(0.09, 0xe0352b, [1.35, 1.88, d / 2 + 0.14]);
      for (const s of [-1, 1]) {
        b.cyl(0.26, 0.2, 0.45, 0xb0603a, [s * 3.2, 0.22, d / 2 + 0.55]);
        b.ball(0.38, 0x3c8f45, [s * 3.2, 0.72, d / 2 + 0.55], { mat: foliage }, 7);
      }
      for (const [px, pz] of [[-5, -1.6], [-5, -2.8], [-6.2, -1.6], [-6.2, -2.8]]) b.box(0.14, 2.4, 0.14, 0x555555, [px, 1.2, pz]);
      b.cyl(0.95, 0.95, 1.5, 0x222428, [-5.6, 3.15, -2.2], undefined, 14);
      b.cyl(0.55, 0.15, 0.2, 0xd8dde2, [-2.6, h + 1.4, 1.7], { r: [0.9, 0, 0] }, 14);
      // compound wall with an open gate
      const wallHex = 0xd9c7a2;
      b.box(0.3, 1.4, 8.6, wallHex, [-7.4, 0.7, 0.8], { mat: mats.plaster, tile: 4 });
      b.box(0.3, 1.4, 8.6, wallHex, [6.2, 0.7, 0.8], { mat: mats.plaster, tile: 4 });
      for (const s of [[-7.4, -2.6], [2.6, 6.2]]) {
        const cx = (s[0] + s[1]) / 2, ww = s[1] - s[0];
        b.box(ww, 1.2, 0.3, wallHex, [cx, 0.6, 5.1], { mat: mats.plaster, tile: 4 });
        b.box(ww, 0.14, 0.42, def.roof, [cx, 1.27, 5.1]);
      }
      for (const s of [-2.6, 2.6]) {
        b.box(0.5, 1.9, 0.5, wallHex, [s, 0.95, 5.1]);
        bulb([s, 2.05, 5.1], 0.18);
      }
      // Christmas lights under the eaves
      for (let x = -w / 2; x <= w / 2; x += 0.55) bulb([x, h - 0.04 - Math.abs(Math.sin(x * 2.2)) * 0.16, d / 2 + 0.12]);
    });

    // colliders: body plus compound walls (gate stays open)
    const rectAt = (lx, lz, lw, ld) => {
      const c = world(lx, 0, lz);
      const turned = Math.abs(Math.sin(rot)) > 0.5;
      collide(c.x, c.z, (turned ? ld : lw) / 2, (turned ? lw : ld) / 2);
    };
    rectAt(0, 0, w + 0.2, d + 0.2);
    rectAt(-7.4, 0.8, 0.3, 8.6);
    rectAt(6.2, 0.8, 0.3, 8.6);
    rectAt(-5, 5.1, 4.8, 0.3);
    rectAt(4.4, 5.1, 3.6, 0.3);

    // live door on a hinge
    const door = new THREE.Group();
    const leaf = new Builder()
      .box(1.5, 2.35, 0.1, 0x7a4526, [0.75, 1.175, 0])
      .box(1.1, 0.8, 0.14, 0x8d5430, [0.75, 1.7, 0])
      .box(1.1, 0.8, 0.14, 0x8d5430, [0.75, 0.65, 0])
      .ball(0.07, 0xf2c84b, [1.3, 1.15, 0.12])
      .build();
    door.add(leaf);
    door.position.copy(world(-0.75, 0.05, d / 2 - 0.02));
    door.rotation.y = rot;
    root.add(door);

    const nameSign = signBoard(`${def.name.toUpperCase()}'S HOME`, 2.6, 0.55);
    nameSign.position.copy(world(0, 2.75, d / 2 + 0.16));
    nameSign.rotation.y = rot;
    root.add(nameSign);
    const wishSign = sprite(`${def.icon} ${def.wish}`, 1.25, { sub: `${def.name}'s wish`, bg: '#f2fbff', fg: '#17476e', border: '#2f7fc0', subFg: '#2f7fc0' });
    wishSign.position.copy(world(0, 7.6, 0));
    root.add(wishSign);

    houses.push({
      ...def,
      pos: new THREE.Vector3(def.x, 0, def.z),
      anchor: world(0, 0, 8.4),
      doorStep: world(0, 0, d / 2 + 1.0),
      doorIn: world(0, 0, d / 2 - 0.5),
      chimney: world(2.3, h + 2.6, -0.9),
      facing: rot,
      door,
      wishSign,
      delivered: false,
    });
  }

  // ---- shops and landmarks ----
  const shop = (x, z, rot, { w = 8, d = 6, h = 4, wall, trim, sign, awning = true, roofRise = 0 }) => {
    b.at(x, z, rot, () => {
      b.box(w, h, d, wall, [0, h / 2, 0], { mat: mats.plaster, tile: 4 });
      b.box(w + 0.04, 0.6, d + 0.04, trim, [0, 0.3, 0]);
      if (roofRise) gableRoof(w, d, h, roofRise, trim);
      else {
        b.box(w + 0.3, 0.25, d + 0.3, 0x8a847a, [0, h + 0.12, 0]);
        for (const s of [-1, 1]) {
          b.box(w + 0.3, 0.45, 0.18, trim, [0, h + 0.4, s * (d / 2 + 0.06)]);
          b.box(0.18, 0.45, d + 0.3, trim, [s * (w / 2 + 0.06), h + 0.4, 0]);
        }
      }
      b.box(1.7, 2.4, 0.12, 0x24404f, [0, 1.2, d / 2 + 0.02], { mat: windowMat });
      for (const s of [-1, 1]) if (w >= 7) windowAt(s * w * 0.31, 1.7, d / 2 + 0.02, 1.4, 1.1);
      if (awning) for (let k = 0; k < 10; k++) b.box((w - 0.6) / 10, 0.08, 1.5, k % 2 ? 0xf6f1e4 : trim, [-(w - 0.6) / 2 + (k + 0.5) * (w - 0.6) / 10, 2.75, d / 2 + 0.72], { r: [0.28, 0, 0] });
      for (let px = -w / 2; px <= w / 2; px += 0.7) bulb([px, h - 0.12, d / 2 + 0.14]);
      b.cyl(0.3, 0.3, 0.7, 0xd33b2f, [-w / 2 + 0.6, 0.35, d / 2 + 0.6]);
      b.box(0.7, 0.55, 0.55, 0x2d6fb0, [w / 2 - 0.7, 0.28, d / 2 + 0.6]);
    });
    const s = signBoard(sign, Math.min(w - 0.6, 6.4), 0.85, { bg: '#fffaf0', fg: '#3a2012' });
    s.position.set(0, h - 0.65, d / 2 + 0.14).applyAxisAngle(new THREE.Vector3(0, 1, 0), rot).add(new THREE.Vector3(x, 0, z));
    s.rotation.y = rot;
    root.add(s);
    const turned = Math.abs(Math.sin(rot)) > 0.5;
    collide(x, z, (turned ? d : w) / 2, (turned ? w : d) / 2);
  };

  shop(17, -17, 0, { w: 7, d: 5, h: 3.6, wall: 0xf7d24c, trim: 0x2f8a4c, sign: 'MOBILE MONEY' });
  shop(29, -16, 0, { w: 7, d: 6, h: 4.4, wall: 0xf4e1bd, trim: 0xc4452f, sign: 'CHOP BAR' });
  shop(16, -30, Math.PI / 2, { w: 8, d: 6, h: 4.2, wall: 0xcfe6f5, trim: 0x1e6fbf, sign: 'ABENA MINI MART' });
  shop(-16, 17, Math.PI, { w: 7, d: 5, h: 3.8, wall: 0xf5d2e4, trim: 0xb04a7a, sign: 'SISTA AFIA SALON' });
  shop(-29, 17, Math.PI, { w: 7, d: 5.5, h: 4, wall: 0xdde6d0, trim: 0x333a40, sign: 'KING CUTS' });
  shop(-17, 30, -Math.PI / 2, { w: 8, d: 6, h: 4.2, wall: 0xf2efe6, trim: 0x1f8a4c, sign: 'LIFECARE PHARMACY' });
  shop(-57, -55, 0, { w: 12, d: 8, h: 7, wall: 0xf5f3ee, trim: 0xd33b2f, sign: 'ST. GRACE HOSPITAL', awning: false });
  shop(56, -55, 0, { w: 13, d: 8, h: 5, wall: 0xf0d79c, trim: 0x2f6fb3, sign: 'ACCRA COMMUNITY SCHOOL', awning: false, roofRise: 1.8 });
  shop(57, 55, Math.PI, { w: 12, d: 8, h: 7.5, wall: 0xefe0c4, trim: 0x8a5a2a, sign: 'HARMATTAN HOTEL' });
  shop(-57, 24, Math.PI / 2, { w: 9, d: 7, h: 4.6, wall: 0xdfd2b8, trim: 0x6a4a2a, sign: 'COMMUNITY LIBRARY', roofRise: 1.6 });

  // church
  b.at(-58, 55, Math.PI / 2 + 0.5, () => {
    b.box(8, 4.6, 10, 0xf6ead2, [0, 2.3, 0], { mat: mats.plaster, tile: 4 });
    b.at(0, 0, Math.PI / 2, () => gableRoof(10, 8, 4.6, 2.6, 0x8a3a2e));
    b.box(2.8, 8.5, 2.8, 0xf1e2c4, [0, 4.25, 5.4], { mat: mats.plaster, tile: 4 });
    b.cone(2.3, 3.6, 0x9c3a2c, [0, 10.3, 5.4], { r: [0, Math.PI / 4, 0] }, 4);
    b.box(0.2, 1.4, 0.2, 0xffd76a, [0, 12.6, 5.4], { mat: glowMat });
    b.box(0.85, 0.2, 0.2, 0xffd76a, [0, 12.85, 5.4], { mat: glowMat });
    b.box(1.6, 2.6, 0.15, 0x6a3f24, [0, 1.3, 6.83]);
    b.torus(0.8, 0.14, 0xe9dcc0, [0, 2.6, 6.85], undefined, Math.PI);
    b.cyl(0.8, 0.8, 0.1, 0xffffff, [0, 6, 6.82], { r: [Math.PI / 2, 0, 0], mat: windowMat }, 20);
    for (let z = -3.5; z <= 3.5; z += 2.3) for (const s of [-1, 1]) b.box(0.12, 2, 0.9, 0xffffff, [s * 4.03, 2.4, z], { mat: windowMat });
    for (let x = -4; x <= 4; x += 0.6) bulb([x, 4.5, 5.1], 0.12);
  });
  collide(-58, 55, 6, 6);

  // market canopies with produce
  const market = (x, z) => {
    for (let k = 0; k < 7; k++) b.box(0.86, 0.1, 4.4, [0xd9412b, 0xf2d24b, 0x1f8a4c][k % 3], [x - 2.6 + k * 0.86, 3.05 + (k % 2) * 0.05, z], { r: [0, 0, 0.05] });
    for (const sx of [-2.9, 2.9]) for (const sz of [-2, 2]) b.cyl(0.09, 0.11, 3, 0x6f4a2e, [x + sx, 1.5, z + sz]);
    b.box(5.4, 0.18, 2.6, 0x8a5a3a, [x, 0.95, z]);
    for (let k = 0; k < 6; k++) {
      const hex = rng.pick([0xe8622a, 0xf0c040, 0xcc2f24, 0x52a83c, 0x7a3f8c]);
      const bx = x - 2.2 + k * 0.88;
      for (const zz of [-0.65, 0.65]) {
        b.cyl(0.4, 0.3, 0.22, 0xb98a55, [bx, 1.15, z + zz]);
        for (let f = 0; f < 6; f++) b.ball(0.13, hex, [bx + Math.cos(f) * 0.18, 1.32 + (f % 2) * 0.1, z + zz + Math.sin(f) * 0.18], undefined, 6);
      }
    }
    collide(x, z, 3, 2.2);
  };
  market(-28, -13.5);
  market(30, 12.5);
  market(-57, 2.5 - 14);

  // trotro shelter
  b.at(56, 2 - 12, -Math.PI / 2, () => {
    for (const sx of [-2.4, 2.4]) for (const sz of [-1, 1]) b.box(0.18, 2.7, 0.18, 0x5a4632, [sx, 1.35, sz]);
    b.box(5.6, 0.16, 2.8, 0x1f8a4c, [0, 2.75, 0], { r: [0.07, 0, 0], mat: mats.metal, tile: 5 });
    b.box(4.4, 0.16, 0.7, 0xb07a4a, [0, 0.65, -0.6]);
  });
  collide(56, -10, 1.3, 2.7);
  const stopSign = signBoard('TROTRO STOP', 3, 0.7, { bg: '#fff3bf', fg: '#1f5f35' });
  stopSign.position.set(54.4, 3.25, -10);
  stopSign.rotation.y = -Math.PI / 2;
  root.add(stopSign);

  // roadside stalls
  for (const [x, z, rot, name, hex] of [[10.5, -12, -Math.PI / 2, 'FRUIT', 0xf25f5c], [-10.5, -34, Math.PI / 2, 'PLANTAIN', 0x3f9f52], [33, 33, Math.PI, 'BANKU', 0xffb703], [-33, 31, Math.PI / 2, 'PHONE CARDS', 0x2f7fd0]]) {
    b.at(x, z, rot, () => {
      b.box(2.8, 0.14, 1.5, 0x8a5a3a, [0, 0.95, 0]);
      for (const sx of [-1.3, 1.3]) for (const sz of [-0.65, 0.65]) b.box(0.1, 0.95, 0.1, 0x6a4328, [sx, 0.47, sz]);
      for (const sx of [-1.35, 1.35]) b.cyl(0.05, 0.05, 2.5, 0x8d8d8d, [sx, 1.25, -0.6]);
      b.cone(2, 0.7, hex, [0, 2.75, 0], { r: [0, Math.PI / 4, 0], s: [1, 1, 0.75] }, 4);
      for (let k = 0; k < 9; k++) b.ball(0.16, rng.pick([0xe8c02a, 0xe8622a, 0x67a83c]), [-1 + (k % 5) * 0.5, 1.18, k < 5 ? 0.2 : -0.25], undefined, 7);
    });
    const s = signBoard(name, 1.9, 0.45);
    s.position.set(0, 0.62, 0.78).applyAxisAngle(new THREE.Vector3(0, 1, 0), rot).add(new THREE.Vector3(x, 0, z));
    s.rotation.y = rot;
    root.add(s);
    const turned = Math.abs(Math.sin(rot)) > 0.5;
    collide(x, z, turned ? 0.8 : 1.4, turned ? 1.4 : 0.8);
  }

  // background houses fill the horizon
  for (let i = -5; i <= 5; i++) for (const side of [0, 1, 2, 3]) {
    const along = i * 15 + rng.range(-2, 2), out = 80 + rng.range(0, 7);
    if (Math.abs(along) < 10) continue;
    const [x, z] = [[along, -out], [along, out], [-out, along], [out, along]][side];
    b.at(x, z, [0, Math.PI, Math.PI / 2, -Math.PI / 2][side], () => {
      const w = rng.range(6, 10), h = rng.range(3, 6);
      b.box(w, h, 6, rng.pick([0xe9c983, 0xd9a27a, 0xcfe0e8, 0xf0ddc0, 0xc8d8a8]), [0, h / 2, 0], { mat: mats.plaster, tile: 4 });
      gableRoof(w, 6, h, 1.6, rng.pick([0x9c4a35, 0x57616b, 0x3f6f8c, 0x2f6b4a]));
      for (const s of [-1, 1]) b.box(1.1, 1, 0.1, 0xffffff, [s * w * 0.25, h * 0.55, 3.03], { mat: windowMat });
    });
  }

  // ---- vegetation ----
  const palm = (x, z) => {
    const h = rng.range(5.5, 7.5), lean = rng.range(-1, 1);
    let top = [x, 0, z];
    for (let i = 0; i < 6; i++) {
      const t = (i + 0.5) / 6;
      top = [x + lean * t * t, h * t, z];
      b.cyl(0.2 - i * 0.012, 0.25 - i * 0.012, h / 6 + 0.06, i % 2 ? 0x8a6440 : 0x7a5636, top, { r: [0, 0, -lean * t * 0.25] }, 8);
    }
    const crown = [x + lean, h, z];
    for (let i = 0; i < 9; i++) b.add(frondGeometry(rng.range(2.8, 3.6)), i % 2 ? 0x3f9d44 : 0x2f8238, crown, { r: [0, (i / 9) * Math.PI * 2, 0], mat: foliage });
    for (let i = 0; i < 3; i++) b.ball(0.24, 0x8a6a2a, [crown[0] + Math.cos(i * 2.1) * 0.3, h - 0.2, z + Math.sin(i * 2.1) * 0.3], undefined, 7);
    collide(x, z, 0.4, 0.4);
  };
  const tree = (x, z, s = 1) => {
    b.cyl(0.25 * s, 0.45 * s, 2.6 * s, 0x6f4a30, [x, 1.3 * s, z]);
    for (let i = 0; i < 9; i++) {
      const g = new THREE.IcosahedronGeometry(rng.range(0.85, 1.35) * s, 1);
      b.add(g, rng.pick([0x2f7d35, 0x3a9440, 0x26682c, 0x4aa24a]), [x + rng.range(-1.3, 1.3) * s, 3.1 * s + rng.range(-0.4, 1.3) * s, z + rng.range(-1.3, 1.3) * s], { mat: foliage });
    }
    collide(x, z, 0.5 * s, 0.5 * s);
  };
  for (const p of [[-64, -34], [-63, 10], [-64, 40], [64, -40], [63, 5], [64, 36], [-36, -64], [10, -63], [36, -63], [-40, 64], [2 + 8, 64], [38, 63], [-12, -14], [12, 30], [-33, -33], [33, -33]]) palm(...p);
  for (const p of [[-64, -6], [62, -6 - 4], [-9 - 2, -64], [-6 - 4, 63], [30, -30], [-30, 30], [13, 13], [-13, -30], [-64, -44]]) if (p[0] !== 62) tree(p[0], p[1], rng.range(0.9, 1.2));
  for (let i = 0; i < 520; i++) {
    const x = rng.range(-90, 90), z = rng.range(-90, 90);
    if (onRoad(x, z, 3.5)) continue;
    for (let k = 0; k < 4; k++) b.cone(0.07, rng.range(0.25, 0.55), rng.pick([0x6f8f3a, 0x8aa247, 0xa89a4a]), [x + rng.range(-0.3, 0.3), 0.18, z + rng.range(-0.3, 0.3)], { r: [rng.range(-0.3, 0.3), 0, rng.range(-0.3, 0.3)], mat: foliage }, 4);
  }

  // ---- street furniture ----
  const poolTex = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d');
    const grad = g.createRadialGradient(64, 64, 4, 64, 64, 64);
    grad.addColorStop(0, 'rgba(255,210,130,1)');
    grad.addColorStop(1, 'rgba(255,190,100,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(c);
  })();
  const poolMat = new THREE.MeshBasicMaterial({ map: poolTex, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
  const poolGeo = new THREE.PlaneGeometry(11, 11).rotateX(-Math.PI / 2);
  const beamTex = (() => {
    const c = document.createElement('canvas');
    c.width = 4;
    c.height = 64;
    const g = c.getContext('2d');
    const grad = g.createLinearGradient(0, 0, 0, 64);
    grad.addColorStop(0, 'rgba(255,214,140,1)');
    grad.addColorStop(1, 'rgba(255,200,110,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 4, 64);
    return new THREE.CanvasTexture(c);
  })();
  const beamMat = new THREE.MeshBasicMaterial({ map: beamTex, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
  beamMat.visible = false;
  const beamGeo = new THREE.ConeGeometry(2.6, 5.7, 20, 1, true).translate(0, -2.85, 0);
  const streetLamp = (x, z, dx, dz) => {
    b.cyl(0.11, 0.16, 6, 0x555d63, [x, 3, z]);
    b.box(Math.abs(dx) * 1.6 + 0.12, 0.12, Math.abs(dz) * 1.6 + 0.12, 0x555d63, [x + dx * 0.8, 5.95, z + dz * 0.8]);
    b.ball(0.24, 0xffe2a0, [x + dx * 1.55, 5.78, z + dz * 1.55], { mat: glowMat });
    const pool = new THREE.Mesh(poolGeo, poolMat);
    pool.position.set(x + dx * 1.8, 0.09, z + dz * 1.8);
    root.add(pool);
    lamps.push(pool);
    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.position.set(x + dx * 1.55, 5.75, z + dz * 1.55);
    root.add(beam);
    collide(x, z, 0.2, 0.2);
  };
  for (const v of [-54, -22, 22, 54]) {
    streetLamp(8.3, v, -1, 0);
    streetLamp(v, -8.3, 0, 1);
  }
  for (const [x, z] of [[-49, -30], [-49, 30], [49, -30], [49, 30]]) streetLamp(x, z, -Math.sign(x), 0);
  for (const [x, z] of [[-30, -49], [30, -49], [-30, 49], [30, 49]]) streetLamp(x, z, 0, -Math.sign(z));
  // power lines
  for (let z = -60; z <= 60; z += 20) {
    if (Math.abs(z) < 10 || Math.abs(Math.abs(z) - 42) < 7) continue;
    b.cyl(0.14, 0.19, 7.5, 0x6b4a32, [-9, 3.75, z]);
    b.box(1.6, 0.12, 0.12, 0x6b4a32, [-9, 7.2, z]);
    collide(-9, z, 0.2, 0.2);
  }
  for (const dx of [-0.6, 0.6]) {
    cable([-9 + dx, 7.3, -60], [-9 + dx, 7.3, -20], 0.6, false);
    cable([-9 + dx, 7.3, -20], [-9 + dx, 7.3, 20], 0.6, false);
    cable([-9 + dx, 7.3, 20], [-9 + dx, 7.3, 60], 0.6, false);
  }
  // festive lights strung across the roads
  for (const v of [-32, -18, 18, 32]) {
    cable([-7, 8.6, v], [7, 8.6, v], 0.8, true);
    for (const s of [-7, 7]) b.cyl(0.08, 0.1, 8.7, 0x7a5a3a, [s, 4.35, v]), collide(s, v, 0.15, 0.15);
    cable([v, 8.6, -7], [v, 8.6, 7], 0.8, true);
    for (const s of [-7, 7]) b.cyl(0.08, 0.1, 8.7, 0x7a5a3a, [v, 4.35, s]), collide(v, s, 0.15, 0.15);
  }
  // giant Christmas tree landmark
  const tx = 13, tz = -10 - 0.5;
  b.cyl(0.4, 0.5, 1.2, 0x6f4a30, [tx, 0.6, tz]);
  for (let i = 0; i < 5; i++) {
    const rad = 2.6 - i * 0.45, y = 2 + i * 1.15;
    b.cone(rad, 1.9, i % 2 ? 0x1f6b34 : 0x27803f, [tx, y, tz], { mat: foliage }, 14);
    for (let k = 0; k < 12 - i * 2; k++) {
      const a = (k / (12 - i * 2)) * Math.PI * 2 + i;
      bulb([tx + Math.cos(a) * rad * 0.86, y - 0.62, tz + Math.sin(a) * rad * 0.86], 0.13);
    }
  }
  b.add(new THREE.OctahedronGeometry(0.55), 0xffe066, [tx, 8.1, tz], { mat: glowMat });
  collide(tx, tz, 1.6, 1.6);

  root.add(b.build({ chunk: 48 }));
  scene.add(root);

  let glow = 0;
  return {
    root,
    colliders,
    houses,
    onRoad,
    setGlow(g) {
      glow = g;
      windowMat.emissiveIntensity = g * 1.1;
      poolMat.opacity = g * 0.55;
      beamMat.opacity = g * 0.2;
      beamMat.visible = g > 0.3;
    },
    update(time) {
      windTime.value = time;
      for (let i = 0; i < 3; i++) {
        const v = 0.55 + 0.45 * Math.sin(time * 3 + i * 2.1);
        twinkle[i].color.setScalar(glow > 0.3 ? 0.7 + v * 1.1 : 0.55 + v * 0.45);
      }
    },
    solidMat,
    windowMat,
    roadMat: mats.asphalt,
  };
}
