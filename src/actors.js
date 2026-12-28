// Everything that lives or moves in town: traffic, people, animals, hazards, pickups.
import * as THREE from 'three';
import { scene } from './gfx.js';
import { model, disposeTree, sprite, glowMat, paintMat } from './kit.js';
import { makeHumanoid, makeQuadruped, makeChicken } from './characters.js';
import { makeCar } from './vehicles.js';
import { fx } from './fx.js';
import { sound } from './audio.js';
import { clamp, damp, angleDelta } from './util.js';

const rectPath = (x0, z0, x1, z1) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
// Lane centre lines. Order gives right-hand traffic.
const LANES = [
  rectPath(-39.5, -39.5, 39.5, 39.5),
  rectPath(-44.5, -44.5, 44.5, 44.5).reverse(),
  [[-3, -60], [-3, 60], [3, 60], [3, -60]],
  [[-60, 3], [60, 3], [60, -3], [-60, -3]],
];
const PATHS = [
  rectPath(-35.2, -35.2, -8, -8), rectPath(8, -35.2, 35.2, -8), rectPath(-35.2, 8, -8, 35.2), rectPath(8, 8, 35.2, 35.2),
  rectPath(-35.2, -35.2, 35.2, -8), rectPath(-35.2, 8, 35.2, 35.2),
];

function pathPoint(path, s) {
  const lens = path.map((p, i) => Math.hypot(path[(i + 1) % path.length][0] - p[0], path[(i + 1) % path.length][1] - p[1]));
  const total = lens.reduce((a, b) => a + b, 0);
  s = ((s % total) + total) % total;
  let i = 0;
  while (s > lens[i]) s -= lens[i++];
  const a = path[i], b = path[(i + 1) % path.length], t = s / lens[i];
  return { x: a[0] + (b[0] - a[0]) * t, z: a[1] + (b[1] - a[1]) * t, dir: Math.atan2(b[0] - a[0], b[1] - a[1]) };
}

const ice = new THREE.Color(0xa9c8e8);

export function makeActors(town) {
  let traffic = [], people = [], dogs = [], chickens = [], potholes = [], sand = [], haze = [], pickups = [], coins = [];
  let grabber = null;
  const items = []; // every scene object, for cleanup

  const keep = (obj) => { scene.add(obj); items.push(obj); return obj; };

  function clear() {
    items.splice(0).forEach(disposeTree);
    traffic = []; people = []; dogs = []; chickens = []; potholes = []; sand = []; haze = []; pickups = []; coins = [];
    grabber = null;
  }

  function freeSpot(x, z, r = 1.2) {
    return !town.colliders.some((c) => Math.abs(x - c.x) < c.hw + r && Math.abs(z - c.z) < c.hd + r);
  }

  function spawn(level, rng) {
    clear();
    const colours = [0xf2b92a, 0x2f7fd0, 0xc4452f, 0x2e8b57, 0xe9e4d6, 0x7a4fb0];
    for (let i = 0; i < level.traffic; i++) {
      const lane = LANES[i % LANES.length];
      const car = makeCar(i % 3 === 0 ? 'trotro' : 'taxi', i % 3 === 0 ? rng.pick(colours) : rng.pick([0x2f7fd0, 0xc4452f, 0xe9e4d6, 0x2e8b57]));
      keep(car.root);
      let s = rng.range(0, 400);
      // never start on top of the player
      for (let k = 0; k < 20; k++) { const p = pathPoint(lane, s); if (Math.hypot(p.x, p.z - 14) > 22) break; s += 23; }
      const p = pathPoint(lane, s);
      car.root.position.set(p.x, 0, p.z);
      car.root.rotation.y = p.dir;
      traffic.push({ car, lane, s, speed: 0, cruise: rng.range(6, 9.5), dir: p.dir, honk: 0 });
    }

    const shirts = [0x2f78c4, 0xe0672f, 0x2e9a63, 0xb8407a, 0xf2c14a, 0x6a52b8, 0xd9d4c8];
    for (let i = 0; i < 12; i++) {
      const dress = i % 2 === 0;
      const h = makeHumanoid({ shirt: rng.pick(shirts), pants: rng.pick([0x2f3440, 0x5a4632, 0x31516e]), skin: rng.pick([0x6a3f26, 0x7d4c30, 0x55321f, 0x8f5c3c]), dress, hat: !dress && i % 3 === 0 ? rng.pick(shirts) : null, scale: rng.range(0.82, 1.05) });
      if (dress && i % 4 === 0) {
        // head-load: a basin of goods
        h.head.add(model((b) => {
          b.cyl(0.42, 0.28, 0.2, 0xb8c0c6, [0, 0.62, 0], { mat: paintMat }, 16);
          for (let k = 0; k < 7; k++) b.ball(0.13, k % 2 ? 0xe8a22a : 0x6fae3c, [Math.cos(k) * 0.22, 0.75 + (k % 3) * 0.05, Math.sin(k) * 0.22]);
        }));
      }
      keep(h.root);
      people.push({ h, path: PATHS[i % PATHS.length], s: rng.range(0, 200), speed: rng.range(1.1, 1.9), sign: i % 3 === 0 ? -1 : 1, dodge: new THREE.Vector3(), wave: 0, scared: 0 });
    }

    const dogSpots = [[-22, 8], [28, -8], [8, 24], [-8, -26], [49, 10], [-30, -49], [12, 49]];
    for (let i = 0; i < level.dogs; i++) {
      const d = makeQuadruped({ body: rng.pick([0xb07a4a, 0x8a5a34, 0xd2b48a]) });
      keep(d.root);
      const [x, z] = dogSpots[i % dogSpots.length];
      d.root.position.set(x, 0, z);
      dogs.push({ d, home: new THREE.Vector3(x, 0, z), t: rng.range(0, 6), axis: Math.abs(x) < 9 ? 'x' : 'z', cool: 0 });
    }
    // goats potter about the market; chickens scatter
    for (const [x, z] of [[-30, -9.5], [26, 9.8], [-50, 14]]) {
      const d = makeQuadruped({ body: 0xe8dcc6, dark: 0x5a4632, goat: true });
      keep(d.root);
      d.root.position.set(x, 0, z);
      d.root.rotation.y = rng.range(0, 6);
      chickens.push({ c: d, home: new THREE.Vector3(x, 0, z), v: 0, t: rng.range(0, 5), goat: true });
    }
    for (const [x, z] of [[-14, -12], [-15.5, -13], [12, 14], [13, 15.5], [-48, 34], [34, 50], [-12, 48]]) {
      const c = makeChicken(rng.pick([0xd9822b, 0xf2ead8, 0x7a3b20]));
      keep(c.root);
      c.root.position.set(x, 0, z);
      chickens.push({ c, home: new THREE.Vector3(x, 0, z), v: 0, t: rng.range(0, 5) });
    }

    const holeSpots = rng.shuffle([[-24, -2.5], [27, 2.5], [-2.5, -27], [2.5, 29], [-41, 18], [43, -18], [-18, -41], [20, 43], [2.5, -52], [-52, 2.5], [-40, -30], [30, 40]]);
    for (const [x, z] of holeSpots.slice(0, level.potholes)) {
      const r = rng.range(0.9, 1.35);
      const m = model((b) => {
        b.cyl(r, r, 0.02, 0x6a4a36, [0, 0.036, 0], { s: [1, 1, 0.8] }, 18);
        b.cyl(r * 0.72, r * 0.72, 0.02, 0x2a1d15, [0.1, 0.044, 0], { s: [1, 1, 0.75] }, 14);
        for (let i = 0; i < 11; i++) {
          const a = i * 0.6;
          b.add(new THREE.DodecahedronGeometry(0.1 + (i % 3) * 0.04), 0x55504a, [Math.cos(a) * r * 1.05, 0.08, Math.sin(a) * r * 0.85]);
        }
      }, { cast: false });
      m.position.set(x, 0, z);
      keep(m);
      potholes.push({ x, z, r, cool: 0 });
    }

    const sandSpots = rng.shuffle([[-16, 0], [18, 0], [0, 20], [0, -20], [-42, -22], [42, 24], [22, -42], [-24, 42]]);
    for (const [x, z] of sandSpots.slice(0, level.sand)) {
      const m = new THREE.Mesh(new THREE.CircleGeometry(1, 28).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xd9a066, roughness: 1, transparent: true, opacity: 0.82, depthWrite: false }));
      m.scale.set(rng.range(3, 4.2), 1, rng.range(2.6, 3.6));
      m.position.set(x, 0.05, z);
      m.receiveShadow = true;
      keep(m);
      sand.push({ mesh: m, x, z, rx: m.scale.x, rz: m.scale.z });
    }

    for (let i = 0; i < level.haze; i++) {
      haze.push({ x: rng.range(-45, 45), z: rng.range(-45, 45), vx: rng.range(-2, 2), vz: rng.range(-1.5, 1.5), r: 9, t: 0 });
    }

    if (level.gifts >= 0) {
      for (const [type, x, z] of [['jollof', 10, 9.5], ['sobolo', -10, -9.5], ['jollof', -36, -20], ['sobolo', 36, 26], ['jollof', 4, 49.5]]) {
        const g = model((b) => {
          b.torus(1.1, 0.06, type === 'jollof' ? 0xffa028 : 0xff4f86, [0, 0.12, 0], { r: [Math.PI / 2, 0, 0], mat: glowMat });
          if (type === 'jollof') {
            b.cyl(0.62, 0.45, 0.5, 0x2f3236, [0, 0.85, 0], { mat: paintMat }, 18);
            b.ball(0.58, 0xe05a1c, [0, 1.08, 0], { s: [1, 0.4, 1] }, 16);
            for (let i = 0; i < 10; i++) b.ball(0.07, i % 2 ? 0x2f8a3a : 0xc0251c, [Math.cos(i * 1.9) * 0.34, 1.28, Math.sin(i * 1.9) * 0.34]);
          } else {
            b.cyl(0.34, 0.27, 1.0, 0x9c1440, [0, 1.0, 0], { mat: paintMat }, 16);
            b.cyl(0.37, 0.37, 0.1, 0xf2f2f2, [0, 1.55, 0], undefined, 16);
            b.cyl(0.035, 0.035, 0.6, 0x2ecc71, [0.12, 1.85, 0], { r: [0, 0, -0.3] });
          }
        });
        const tag = sprite(type === 'jollof' ? '🍛 JOLLOF' : '🥤 SOBOLO', 0.7, { sub: type === 'jollof' ? 'Speed boost' : '+8 seconds', bg: '#fff3d6', fg: '#8a2e1f', border: '#c4452f', subFg: '#1f7a45' });
        tag.position.y = 2.6;
        g.add(tag);
        g.position.set(x, 0, z);
        keep(g);
        pickups.push({ type, obj: g, x, z, cool: 0 });
      }

      const coinSpots = [[-30, 0], [-26, 0], [-22, 0], [30, 0], [26, 0], [0, -34], [0, -30], [0, 34], [0, 30], [-42, 8], [-42, 12], [42, -8], [42, -12], [10, 42], [14, 42], [-10, -42], [-14, -42], [60, 0], [-60, 0], [0, 58], [0, -58], [-42, 42], [42, -42]];
      const coinGeo = model((b) => {
        b.cyl(0.5, 0.5, 0.1, 0xffc93a, [0, 0, 0], { r: [Math.PI / 2, 0, 0], mat: paintMat }, 20);
        b.torus(0.36, 0.05, 0xffe9a0, [0, 0, 0.06], { mat: paintMat });
        b.add(new THREE.OctahedronGeometry(0.2), 0xfff2b8, [0, 0, 0.08], { s: [1, 1, 0.3], mat: paintMat });
      });
      for (const [x, z] of coinSpots) {
        const m = coinGeo.clone();
        m.position.set(x, 1.1, z);
        keep(m);
        coins.push({ m, x, z, active: true });
      }
    }

    if (level.catcher) {
      const h = makeHumanoid({ shirt: 0x2f4a34, pants: 0x222226, hat: 0x30202a, sack: true, scale: 1.1 });
      keep(h.root);
      const tag = sprite('GIFT GRABBER', 0.55, { bg: '#ffe2d0', fg: '#8a1f14', border: '#8a1f14' });
      tag.position.y = 2.6;
      h.root.add(tag);
      h.root.position.set(20, 0, -20);
      grabber = { h, pos: h.root.position, stun: 3, dir: 0 };
    }
  }

  /**
   * p: player state {pos, vel, speed, radius}. events: callbacks into game rules.
   * Returns surface info for the vehicle physics.
   */
  function update(dt, time, p, events) {
    const px = p.pos.x, pz = p.pos.z;

    for (const t of traffic) {
      const ahead = pathPoint(t.lane, t.s + 7);
      const fx_ = Math.sin(t.dir), fz = Math.cos(t.dir);
      // brake for the player or for another car ahead
      let blocked = false;
      const sees = (x, z, range) => {
        const dx = x - t.car.root.position.x, dz = z - t.car.root.position.z;
        const along = dx * fx_ + dz * fz;
        return along > 0 && along < range && Math.abs(dx * fz - dz * fx_) < 2.4;
      };
      if (sees(px, pz, 9)) {
        blocked = true;
        t.honk -= dt;
        if (t.honk <= 0) { sound.carHorn(); t.honk = 2.5; }
      }
      for (const o of traffic) if (o !== t && sees(o.car.root.position.x, o.car.root.position.z, 8)) blocked = true;
      // two cars blocking each other: one creeps through
      t.stuck = blocked && t.speed < 0.3 ? (t.stuck || 0) + dt : 0;
      const turning = Math.abs(angleDelta(t.dir, ahead.dir)) > 0.4;
      const want = blocked && t.stuck < 4 ? 0 : turning ? t.cruise * 0.5 : t.cruise;
      t.speed += (want - t.speed) * damp(want < t.speed ? 6 : 1.2, dt);
      t.s += t.speed * dt;
      const q = pathPoint(t.lane, t.s);
      t.dir += angleDelta(t.dir, q.dir) * damp(7, dt);
      t.car.root.position.set(q.x, 0, q.z);
      t.car.root.rotation.y = t.dir;
      t.car.update(dt, t.speed);
      t.car.root.visible = Math.hypot(q.x - px, q.z - pz) < 85 || px > 500;

      // two-circle collision along the car's length
      for (const off of [-t.car.halfLen * 0.5, t.car.halfLen * 0.5]) {
        const cx = q.x + Math.sin(t.dir) * off, cz = q.z + Math.cos(t.dir) * off;
        const dx = p.pos.x - cx, dz = p.pos.z - cz, d = Math.hypot(dx, dz), min = p.radius + 1.15;
        if (d < min && d > 0.001) {
          p.pos.x += (dx / d) * (min - d);
          p.pos.z += (dz / d) * (min - d);
          const impact = Math.abs(p.speed) + t.speed;
          p.vel.x += (dx / d) * 4;
          p.vel.z += (dz / d) * 4;
          p.speed *= 0.4;
          t.speed *= 0.3;
          if (impact > 5) events.hit('car', impact);
        }
      }
    }

    for (const n of people) {
      const q = pathPoint(n.path, n.s);
      const pos = n.h.root.position;
      const x = q.x + n.dodge.x, z = q.z + n.dodge.z;
      const dx = x - px, dz = z - pz, d = Math.hypot(dx, dz);
      const near = d < 6 && Math.abs(p.speed) > 6;
      if (d < 2.4 && d > 0.01) {
        // jump clear; nobody gets run over
        n.dodge.x += (dx / d) * (2.5 - d);
        n.dodge.z += (dz / d) * (2.5 - d);
        if (n.scared <= 0 && Math.abs(p.speed) > 5) events.hit('person', Math.abs(p.speed));
        n.scared = 1.6;
      }
      n.scared -= dt;
      n.wave -= dt;
      if (n.wave < -8 && d < 9 && !near) n.wave = 2;
      n.dodge.multiplyScalar(1 - damp(0.7, dt));
      const waving = n.wave > 0 && n.scared <= 0;
      let face = n.sign > 0 ? q.dir : q.dir + Math.PI;
      if (waving || n.scared > 0) face = Math.atan2(px - x, pz - z);
      else n.s += n.speed * n.sign * dt;
      pos.set(x, 0.1, z);
      n.h.root.rotation.y += angleDelta(n.h.root.rotation.y, face) * damp(8, dt);
      n.h.root.visible = d < 60 || px > 500;
      n.h.animate(dt, n.scared > 0 ? 'cheer' : waving ? 'wave' : 'walk', n.speed);
    }

    for (const g of dogs) {
      g.cool -= dt;
      const pos = g.d.root.position;
      const dx = px - pos.x, dz = pz - pos.z, d = Math.hypot(dx, dz);
      let tx, tz, speed;
      if (d < 11 && g.cool <= 0 && pos.distanceTo(g.home) < 16) { tx = px; tz = pz; speed = 7.5; }
      else {
        g.t += dt * 0.35;
        tx = g.home.x + (g.axis === 'x' ? Math.sin(g.t) * 8 : 0);
        tz = g.home.z + (g.axis === 'z' ? Math.sin(g.t) * 8 : 0);
        speed = 3;
      }
      const mx = tx - pos.x, mz = tz - pos.z, m = Math.hypot(mx, mz);
      const step = Math.min(m, speed * dt);
      if (m > 0.05) {
        pos.x += (mx / m) * step;
        pos.z += (mz / m) * step;
        g.d.root.rotation.y += angleDelta(g.d.root.rotation.y, Math.atan2(mx, mz)) * damp(10, dt);
      }
      g.d.animate(dt, step / Math.max(dt, 1e-4));
      if (d < 1.9 && g.cool <= 0) { g.cool = 5; sound.bark(); events.hit('dog', 6); }
    }

    for (const c of chickens) {
      const pos = c.c.root.position;
      const dx = pos.x - px, dz = pos.z - pz, d = Math.hypot(dx, dz);
      c.t -= dt;
      if (d < 4.5 && Math.abs(p.speed) > 2) {
        if (c.v < 2 && !c.goat) sound.cluck();
        c.c.root.rotation.y = Math.atan2(dx, dz);
        c.v = c.goat ? 5 : 7;
      } else if (c.t <= 0) {
        c.t = 1.5 + Math.random() * 4;
        c.v = Math.random() < 0.5 ? 0 : 0.8;
        const back = pos.distanceTo(c.home) > 3;
        c.c.root.rotation.y = back ? Math.atan2(c.home.x - pos.x, c.home.z - pos.z) : Math.random() * 6.28;
      }
      pos.x += Math.sin(c.c.root.rotation.y) * c.v * dt;
      pos.z += Math.cos(c.c.root.rotation.y) * c.v * dt;
      c.v *= 1 - damp(0.6, dt);
      c.c.animate(dt, c.v);
    }

    for (const h of potholes) {
      h.cool -= dt;
      if (h.cool <= 0 && Math.hypot(px - h.x, pz - h.z) < h.r + 0.5 && Math.abs(p.speed) > 4) {
        h.cool = 1.2;
        events.hit('pothole', Math.abs(p.speed));
      }
    }

    for (const m of pickups) {
      if (m.cool > 0) { m.cool -= dt; m.obj.visible = m.cool <= 0; continue; }
      m.obj.position.y = Math.sin(time * 3 + m.x) * 0.1;
      if (m.type === 'jollof' && Math.random() < dt * 7) fx.steam({ x: m.x, y: 1.4, z: m.z });
      if (Math.hypot(px - m.x, pz - m.z) < 2.3) {
        m.cool = 18;
        m.obj.visible = false;
        events.pickup(m.type, m);
      }
    }
    for (const c of coins) {
      if (!c.active) continue;
      c.m.rotation.y = time * 3 + c.x;
      c.m.position.y = 1.1 + Math.sin(time * 4 + c.z) * 0.12;
      if (Math.hypot(px - c.x, pz - c.z) < 2) {
        c.active = false;
        c.m.visible = false;
        events.pickup('coin', c);
      }
    }

    if (grabber) {
      const pos = grabber.pos;
      grabber.stun -= dt;
      const dx = px - pos.x, dz = pz - pos.z, d = Math.hypot(dx, dz);
      let speed = 0;
      if (grabber.stun <= 0) {
        const chase = p.carrying && d < 30;
        const tx = chase ? px : Math.sin(time * 0.17) * 30, tz = chase ? pz : Math.cos(time * 0.23) * 30;
        const mx = tx - pos.x, mz = tz - pos.z, m = Math.hypot(mx, mz) || 1;
        speed = chase ? 7 : 2.5;
        pos.x += (mx / m) * speed * dt;
        pos.z += (mz / m) * speed * dt;
        // slide around buildings
        for (const c of town.colliders) {
          const ox = c.hw + 0.6 - Math.abs(pos.x - c.x), oz = c.hd + 0.6 - Math.abs(pos.z - c.z);
          if (ox > 0 && oz > 0) {
            if (ox < oz) pos.x += Math.sign(pos.x - c.x || 1) * ox;
            else pos.z += Math.sign(pos.z - c.z || 1) * oz;
          }
        }
        grabber.dir += angleDelta(grabber.dir, Math.atan2(mx, mz)) * damp(8, dt);
        if (d < 1.9 && p.carrying) { grabber.stun = 4; events.hit('grabber', 8); }
      }
      grabber.h.root.rotation.y = grabber.dir;
      grabber.h.animate(dt, speed > 4 ? 'run' : speed > 0 ? 'walk' : 'cheer', speed);
    }

    let onSand = false;
    for (const s of sand) if (((px - s.x) / s.rx) ** 2 + ((pz - s.z) / s.rz) ** 2 < 1) onSand = true;
    let hazeAmount = 0;
    for (const h of haze) {
      h.x += h.vx * dt;
      h.z += h.vz * dt;
      if (Math.abs(h.x) > 55) h.vx *= -1;
      if (Math.abs(h.z) > 55) h.vz *= -1;
      h.t -= dt;
      if (h.t <= 0) {
        h.t = 0.12;
        fx.dust({ x: h.x + (Math.random() - 0.5) * h.r, z: h.z + (Math.random() - 0.5) * h.r }, 1, 0xd9b98a);
      }
      hazeAmount = Math.max(hazeAmount, clamp(1.4 - Math.hypot(px - h.x, pz - h.z) / h.r, 0, 1));
    }
    return { onSand, haze: hazeAmount };
  }

  /** Sand patches freeze into ice as the snow settles. */
  function frost(amount) {
    for (const s of sand) s.mesh.material.color.setHex(0xd9a066).lerp(ice, amount);
  }

  return {
    frost,
    spawn,
    clear,
    update,
    freeSpot,
    get traffic() { return traffic; },
    get potholes() { return potholes; },
    get grabber() { return grabber; },
    get dogs() { return dogs; },
    get pickups() { return pickups; },
  };
}
