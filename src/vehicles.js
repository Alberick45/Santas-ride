import * as THREE from 'three';
import { model, paintMat, glowMat, signBoard, contactShadow } from './kit.js';
import { makeHumanoid } from './characters.js';
import { clamp, damp } from './util.js';

function wheel(radius, width, hub = 0xcfd6dc) {
  const g = new THREE.Group();
  g.add(model((b) => {
    b.torus(radius - 0.14, 0.15, 0x18181a, [0, 0, 0], { r: [0, Math.PI / 2, 0], s: [1, 1, width / 0.3] });
    b.cyl(radius * 0.52, radius * 0.52, width * 0.7, hub, [0, 0, 0], { r: [0, 0, Math.PI / 2] }, 16);
    for (let i = 0; i < 6; i++) b.box(width * 0.78, radius * 1.25, 0.05, 0x8b939a, [0, 0, 0], { r: [(i / 6) * Math.PI, 0, 0] });
    b.cyl(0.09, 0.09, width + 0.08, 0x333333, [0, 0, 0], { r: [0, 0, Math.PI / 2] });
  }));
  return g;
}

/** The aboboyaa: a motor tricycle with a cargo tray. Faces +Z. */
export function makeAboboyaa({ paint = 0xc8281e, coat } = {}) {
  const root = new THREE.Group();
  const chassis = new THREE.Group(); // leans and pitches over the wheels
  root.add(chassis);
  const P = { mat: paintMat };

  chassis.add(model((b) => {
    b.round(0.85, 0.34, 1.9, 0.14, paint, [0, 0.95, 0.35], P);
    b.round(0.62, 0.46, 0.8, 0.2, paint, [0, 1.25, 0.72], P); // fuel tank
    b.cyl(0.1, 0.1, 0.06, 0xd8dde0, [0, 1.5, 0.82], P);
    b.round(0.6, 0.2, 0.95, 0.09, 0x1c1b1b, [0, 1.3, -0.02]); // saddle
    b.box(0.5, 0.45, 0.6, 0x3a3d40, [0, 0.66, 0.62], P); // engine
    for (let i = 0; i < 5; i++) b.box(0.62, 0.03, 0.55, 0x9aa0a6, [0, 0.5 + i * 0.09, 0.62], P);
    for (const s of [-1, 1]) {
      b.box(0.42, 0.07, 0.75, 0x3b3b3e, [s * 0.5, 0.72, 0.85]); // footboards
      b.cyl(0.05, 0.05, 1.7, 0x222326, [s * 0.34, 0.78, -0.6], { r: [Math.PI / 2, 0, 0] });
    }
    b.cyl(0.11, 0.13, 1.5, 0xc9cfd4, [-0.52, 0.55, -0.15], { r: [Math.PI / 2 - 0.06, 0, 0], ...P });
    // cargo tray
    b.box(1.95, 0.1, 2.0, 0x8a5a34, [0, 0.98, -1.55]);
    for (let i = -3; i <= 3; i++) b.box(0.03, 0.012, 1.95, 0x5f3c20, [i * 0.27, 1.036, -1.55]);
    for (const s of [-1, 1]) {
      b.box(0.09, 0.5, 2.05, paint, [s * 1.0, 1.24, -1.55], P);
      b.box(0.13, 0.07, 2.1, 0xf2c84b, [s * 1.0, 1.52, -1.55], P);
      b.round(0.4, 0.13, 0.95, 0.05, paint, [s * 1.13, 1.05, -1.6], P); // mudguard
      b.box(0.22, 0.14, 0.05, 0xff2a1a, [s * 0.75, 1.15, -2.62], { mat: glowMat });
    }
    b.box(2.05, 0.5, 0.09, paint, [0, 1.24, -2.58], P);
    b.box(2.05, 0.75, 0.09, paint, [0, 1.36, -0.52], P);
    b.box(0.72, 0.3, 0.04, 0xf7d33a, [0, 1.14, -2.64]);
    b.box(0.5, 0.06, 0.02, 0x222222, [0, 1.14, -2.67]);
  }));

  // handlebar, fork and front wheel steer together
  const steerGroup = new THREE.Group();
  steerGroup.position.set(0, 0, 1.45);
  root.add(steerGroup);
  steerGroup.add(model((b) => {
    for (const s of [-1, 1]) {
      b.cyl(0.055, 0.055, 1.35, 0xc9cfd4, [s * 0.2, 1.17, 0.12], { r: [-0.3, 0, 0], ...P });
      b.cyl(0.035, 0.035, 0.6, 0x55585d, [s * 0.34, 1.86, -0.18], { r: [0, 0, Math.PI / 2 - s * 0.14], ...P });
      b.cyl(0.062, 0.062, 0.24, 0x151515, [s * 0.66, 1.92, -0.2], { r: [0, 0, Math.PI / 2 - s * 0.14] });
      b.cyl(0.018, 0.018, 0.34, 0x55585d, [s * 0.55, 2.07, -0.16], { r: [0, 0, -s * 0.35] });
      b.round(0.2, 0.13, 0.06, 0.03, 0xc9cfd4, [s * 0.63, 2.24, -0.16], P);
    }
    b.round(0.46, 0.4, 0.34, 0.14, paint, [0, 1.62, 0.02], P);
    b.cyl(0.14, 0.14, 0.05, 0xfff4bd, [0, 1.63, 0.2], { r: [Math.PI / 2, 0, 0], mat: glowMat }, 16);
    b.torus(0.66, 0.085, paint, [0, 0.58, 0.28], { r: [-0.15, Math.PI / 2, 0], s: [1, 1, 2], ...P }, Math.PI * 0.8);
  }));
  const frontWheel = wheel(0.55, 0.26);
  frontWheel.position.set(0, 0.55, 0.3);
  steerGroup.add(frontWheel);

  const rear = [-1, 1].map((s) => {
    const w = wheel(0.55, 0.34);
    w.position.set(s * 1.14, 0.55, -1.6);
    root.add(w);
    return w;
  });

  const rider = makeHumanoid({ santa: true, skin: 0x8a5436, ...coat, grounded: false });
  rider.root.position.set(0, 0.46, 0.05);
  chassis.add(rider.root);

  // presents riding in the tray
  const cargo = new THREE.Group();
  cargo.position.set(0, 1.04, -1.65);
  chassis.add(cargo);
  const sack = model((b) => {
    b.ball(0.5, 0x9a6a3a, [-0.45, 0.4, -0.4], { s: [1, 0.95, 1] }, 14);
    b.cone(0.18, 0.3, 0x9a6a3a, [-0.45, 0.98, -0.4]);
    b.torus(0.13, 0.035, 0xc92a22, [-0.45, 0.86, -0.4], { r: [Math.PI / 2, 0, 0] });
  });
  chassis.add(sack);
  sack.position.copy(cargo.position);

  // headlight beam for night driving
  const lamp = new THREE.SpotLight(0xfff0c0, 0, 40, 0.55, 0.6, 1.2);
  lamp.position.set(0, 1.65, 1.8);
  lamp.target.position.set(0, 0, 11);
  const fill = new THREE.PointLight(0xffd9a8, 0, 12, 1.6);
  fill.position.set(0, 4.5, -3);
  root.add(lamp, lamp.target, fill, contactShadow(3.2, 5.4));

  let lean = 0, pitch = 0, steerVis = 0, bounce = 0, bounceVel = 0, spin = 0;

  return {
    root,
    rider,
    cargo,
    setCargo(mesh) {
      cargo.clear();
      if (mesh) cargo.add(mesh);
    },
    setNight(g) { lamp.intensity = g * 120; fill.intensity = g * 22; },
    jolt(v) { bounceVel += v; },
    update(dt, { speed = 0, steer = 0, accel = 0, riding = true } = {}) {
      spin += (speed * dt) / 0.55;
      for (const w of [frontWheel, ...rear]) w.rotation.x = spin;
      steerVis += (steer - steerVis) * damp(10, dt);
      steerGroup.rotation.y = steerVis * 0.45;
      lean += (clamp(steer * speed * 0.009, -0.13, 0.13) - lean) * damp(6, dt);
      pitch += (clamp(-accel * 0.0035, -0.07, 0.08) - pitch) * damp(7, dt);
      // damped spring gives bumps and engine shake
      bounceVel += (-bounce * 140 - bounceVel * 9) * dt;
      bounce = clamp(bounce + bounceVel * dt, -0.18, 0.25);
      chassis.rotation.z = lean;
      chassis.rotation.x = pitch;
      chassis.position.y = bounce + Math.sin(performance.now() * 0.045) * 0.006;
      rider.root.visible = riding;
      rider.animate(dt, 'ride', speed, { steer: steerVis, accel });
    },
  };
}

/** Trotro minibus or taxi for traffic. */
export function makeCar(kind, hex) {
  const root = new THREE.Group();
  const trotro = kind === 'trotro';
  const len = trotro ? 5.6 : 4.2, wid = trotro ? 2.3 : 2.0;
  const P = { mat: paintMat };
  const body = model((b) => {
    b.round(wid, 0.85, len, 0.28, hex, [0, 0.95, 0], P);
    const cabLen = trotro ? len * 0.86 : len * 0.52;
    const cabH = trotro ? 1.15 : 0.7;
    const cabZ = trotro ? -0.25 : -0.25;
    b.round(wid - 0.12, cabH, cabLen, 0.3, trotro ? 0xf4efe2 : hex, [0, 1.3 + cabH / 2, cabZ], P);
    b.box(wid - 0.06, cabH * 0.52, cabLen - 0.45, 0x1d3142, [0, 1.36 + cabH / 2, cabZ], P);
    b.box(wid - 0.4, cabH * 0.55, cabLen + 0.02, 0x1d3142, [0, 1.36 + cabH / 2, cabZ], P);
    if (trotro) {
      for (let z = -1.6; z <= 1.4; z += 1) b.box(wid - 0.04, cabH * 0.55, 0.14, hex, [0, 1.36 + cabH / 2, z], P);
      b.box(1.7, 0.06, 2.8, 0x333333, [0, 2.56, -0.4]); // roof rack with load
      b.round(0.8, 0.45, 0.9, 0.12, 0x8a5a34, [-0.3, 2.82, -1]);
      b.round(0.7, 0.35, 0.8, 0.12, 0x2f78c4, [0.4, 2.77, 0.2]);
    } else {
      // Accra taxis have painted front and rear wings
      for (const s of [-1, 1]) for (const z of [-1, 1]) b.box(0.06, 0.5, 0.95, 0xf2b92a, [s * (wid / 2), 1.02, z * 1.35], P);
      b.box(0.6, 0.22, 0.3, 0xfdfdf5, [0, 2.12, cabZ]);
    }
    b.box(wid * 0.9, 0.18, 0.15, 0x2a2a2a, [0, 0.68, len / 2]);
    b.box(wid * 0.9, 0.18, 0.15, 0x2a2a2a, [0, 0.68, -len / 2]);
    for (const s of [-1, 1]) {
      b.box(0.34, 0.18, 0.06, 0xfff2b0, [s * wid * 0.32, 1.05, len / 2 + 0.01], { mat: glowMat });
      b.box(0.28, 0.18, 0.06, 0xd9261a, [s * wid * 0.34, 1.05, -len / 2 - 0.01], { mat: glowMat });
    }
  });
  root.add(body, contactShadow(wid * 1.6, len * 1.35));
  if (trotro) {
    const slogans = ['GOD IS GOOD', 'SEA NEVER DRY', 'STILL NYAME', 'NO HURRY IN LIFE'];
    const s = signBoard(slogans[Math.floor(Math.random() * slogans.length)], 2.0, 0.36, { bg: '#1f5f35', fg: '#fff6c9', border: '#f2d24b' });
    s.position.set(0, 1.0, -len / 2 - 0.1);
    s.rotation.y = Math.PI;
    root.add(s);
  }
  const wheels = [];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const w = wheel(0.46, 0.3, 0xaab0b6);
    w.position.set(sx * (wid / 2 - 0.05), 0.46, sz * (len / 2 - 0.9));
    root.add(w);
    wheels.push(w);
  }
  let spin = 0;
  return {
    root,
    body,
    radius: trotro ? 2.2 : 1.8,
    halfLen: len / 2,
    update(dt, speed) {
      spin += (speed * dt) / 0.46;
      for (const w of wheels) w.rotation.x = spin;
      body.position.y = Math.sin(performance.now() * 0.02) * 0.012 * Math.min(1, speed / 3);
    },
  };
}

export function makeGiftBox(hex, size = 1) {
  return model((b) => {
    const s = size;
    b.round(0.95 * s, 0.7 * s, 0.95 * s, 0.06, hex, [0, 0.35 * s, 0], { mat: paintMat });
    b.round(1.03 * s, 0.2 * s, 1.03 * s, 0.05, hex, [0, 0.74 * s, 0], { mat: paintMat });
    const ribbon = hex === 0xf2c84b ? 0xc92a22 : 0xffe9a8;
    b.box(1.06 * s, 0.86 * s, 0.14 * s, ribbon, [0, 0.43 * s, 0], { mat: paintMat });
    b.box(0.14 * s, 0.86 * s, 1.06 * s, ribbon, [0, 0.43 * s, 0], { mat: paintMat });
    for (const d of [-1, 1]) b.torus(0.15 * s, 0.05 * s, ribbon, [d * 0.14 * s, 0.93 * s, 0], { r: [0, 0, d * 0.6], mat: paintMat });
  });
}
