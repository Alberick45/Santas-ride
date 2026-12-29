// Jointed, procedurally animated people and animals. All face +Z.
import * as THREE from 'three';
import { model, contactShadow } from './kit.js';
import { damp } from './util.js';

function joint(parent, x, y, z, build) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  parent.add(g);
  if (build) g.add(model(build));
  return g;
}

export function makeHumanoid({ shirt = 0x2f78c4, pants = 0x2f3440, skin = 0x7a4a2e, hair = 0x17110d, santa = false, dress = false, hat = null, sack = false, scale = 1, grounded = true } = {}) {
  const root = new THREE.Group();
  if (grounded) root.add(contactShadow(1.1, 1.1));
  root.scale.setScalar(scale);
  const top = santa ? 0xc92a22 : shirt;
  const legs = santa ? 0xb5231c : pants;

  const hips = joint(root, 0, 0.94, 0, (b) => b.round(0.5, 0.26, 0.34, 0.1, legs, [0, 0, 0]));
  const spine = joint(hips, 0, 0.08, 0, (b) => {
    b.capsule(0.27, 0.28, top, [0, 0.32, 0], { s: [1.08, 1, santa ? 0.98 : 0.78] });
    if (dress) b.cone(0.45, 0.75, top, [0, -0.15, 0], undefined, 12);
    if (santa) {
      b.ball(0.27, top, [0, 0.2, 0.08], { s: [1.1, 1, 1] });
      b.cyl(0.33, 0.33, 0.12, 0x1d140e, [0, 0.08, 0.02], undefined, 16);
      b.box(0.15, 0.13, 0.06, 0xf2c84b, [0, 0.08, 0.34]);
      b.box(0.09, 0.56, 0.04, 0xfaf7f0, [0, 0.38, 0.3], { r: [0.04, 0, 0] });
      b.torus(0.31, 0.06, 0xfaf7f0, [0, -0.05, 0], { r: [Math.PI / 2, 0, 0] });
    }
  });

  const head = joint(spine, 0, 0.74, 0, (b) => {
    b.cyl(0.08, 0.09, 0.14, skin, [0, -0.02, 0]);
    b.ball(0.23, skin, [0, 0.2, 0], { s: [1, 1.08, 1] }, 16);
    b.ball(0.045, skin, [0, 0.17, 0.23], undefined, 8);
    for (const s of [-1, 1]) {
      b.ball(0.033, 0xffffff, [s * 0.085, 0.24, 0.2], undefined, 8);
      b.ball(0.019, 0x1a100a, [s * 0.085, 0.24, 0.228], undefined, 6);
      b.box(0.09, 0.022, 0.03, santa ? 0xffffff : hair, [s * 0.088, 0.31, 0.205], { r: [0, 0, -s * 0.12] });
      b.ball(0.05, skin, [s * 0.23, 0.2, 0], { s: [0.6, 1, 0.8] }, 8);
    }
    b.torus(0.06, 0.014, 0x7a2a22, [0, 0.11, 0.21], { r: [0, 0, Math.PI] }, Math.PI);
    if (santa) {
      // full white beard and moustache
      for (const [x, y, z, r] of [[0, 0.02, 0.17, 0.13], [-0.12, 0.07, 0.14, 0.1], [0.12, 0.07, 0.14, 0.1], [0, -0.11, 0.17, 0.11], [-0.19, 0.15, 0.06, 0.07], [0.19, 0.15, 0.06, 0.07]]) b.ball(r, 0xf8f5ef, [x, y, z]);
      for (const s of [-1, 1]) b.capsule(0.033, 0.11, 0xffffff, [s * 0.07, 0.125, 0.235], { r: [0, 0, s * 1.2] });
      b.torus(0.2, 0.055, 0xfaf7f0, [0, 0.37, -0.01], { r: [Math.PI / 2, 0, 0] });
    } else if (dress) {
      b.ball(0.245, hair, [0, 0.25, -0.04]);
      b.ball(0.13, hair, [0, 0.46, -0.08]);
      b.torus(0.21, 0.035, 0xf2c84b, [0, 0.34, -0.02], { r: [Math.PI / 2 - 0.2, 0, 0] });
    } else if (hat !== null) {
      b.ball(0.245, hat, [0, 0.29, -0.02], { s: [1, 0.72, 1] });
      b.box(0.24, 0.04, 0.2, hat, [0, 0.33, 0.22]);
    } else {
      b.ball(0.238, hair, [0, 0.25, -0.03]);
    }
  });

  // Santa's hat hangs from its own joint so the tip can swing
  let hatTip = null;
  if (santa) {
    const hatBase = joint(head, 0, 0.4, -0.01, (b) => b.cyl(0.11, 0.21, 0.24, 0xc92a22, [0, 0.1, 0], undefined, 14));
    hatTip = joint(hatBase, 0, 0.2, 0, (b) => {
      b.cone(0.11, 0.36, 0xc92a22, [0, 0.15, 0]);
      b.ball(0.085, 0xffffff, [0, 0.34, 0]);
    });
    hatTip.rotation.x = -1.3;
  }

  const arm = (s) => {
    const upper = joint(spine, s * 0.36, 0.55, 0, (b) => b.capsule(0.09, 0.24, top, [0, -0.17, 0]));
    const lower = joint(upper, 0, -0.36, 0, (b) => {
      b.capsule(0.075, 0.22, santa ? top : skin, [0, -0.15, 0]);
      if (santa) b.torus(0.075, 0.035, 0xfaf7f0, [0, -0.28, 0], { r: [Math.PI / 2, 0, 0] });
      b.ball(0.085, santa ? 0x221710 : skin, [0, -0.36, 0]);
    });
    return { upper, lower, hand: joint(lower, 0, -0.4, 0.04) };
  };
  const leg = (s) => {
    const upper = joint(hips, s * 0.15, -0.04, 0, (b) => b.capsule(0.11, 0.24, legs, [0, -0.21, 0]));
    const lower = joint(upper, 0, -0.45, 0, (b) => {
      b.capsule(0.09, 0.24, dress ? skin : legs, [0, -0.18, 0]);
      if (santa) b.cyl(0.11, 0.12, 0.24, 0x1d140e, [0, -0.3, 0]);
      b.round(0.2, 0.13, 0.33, 0.05, santa ? 0x1d140e : 0x3a2a20, [0, -0.41, 0.07]);
    });
    return { upper, lower };
  };
  const armL = arm(1), armR = arm(-1), legL = leg(1), legR = leg(-1);
  if (sack) {
    spine.add(model((b) => {
      b.ball(0.36, 0x8a6a3c, [0.05, 0.32, -0.45], { s: [1, 1.15, 0.9] });
      b.cone(0.13, 0.22, 0x8a6a3c, [0.05, 0.75, -0.42]);
    }));
  }

  let phase = Math.random() * 6, time = Math.random() * 10;
  let hipY = 0.94;

  /** mode: idle | walk | run | carry | wave | cheer | ride */
  function animate(dt, mode = 'idle', speed = 0, extra = {}) {
    time += dt;
    const k = damp(14, dt);
    const set = (o, x, y = 0, z = 0) => {
      o.rotation.x += (x - o.rotation.x) * k;
      o.rotation.y += (y - o.rotation.y) * k;
      o.rotation.z += (z - o.rotation.z) * k;
    };
    const breathe = Math.sin(time * 2) * 0.02;
    let pose = { hy: 0.94, spine: [breathe, 0, 0], head: [0, Math.sin(time * 0.6) * 0.25, 0], al: [0, 0, 0.12], ar: [0, 0, -0.12], fl: -0.15, fr: -0.15, ll: 0, lr: 0, sl: 0.02, sr: 0.02 };

    if (mode === 'walk' || mode === 'run' || mode === 'carry') {
      const run = mode === 'run';
      phase += dt * Math.max(speed, 1) * (run ? 2.1 : 2.6);
      const s = Math.sin(phase), c = Math.cos(phase);
      const amp = run ? 0.95 : 0.55;
      pose = {
        hy: 0.94 + Math.abs(c) * (run ? 0.1 : 0.05) - 0.03,
        spine: [run ? 0.28 : 0.06, s * 0.1, 0], head: [run ? -0.15 : 0, -s * 0.08, 0],
        al: [s * amp, 0, 0.1], ar: [-s * amp, 0, -0.1], fl: run ? -1.3 : -0.35, fr: run ? -1.3 : -0.35,
        ll: -s * amp, lr: s * amp,
        sl: Math.max(0, c) * (run ? 1.5 : 0.9), sr: Math.max(0, -c) * (run ? 1.5 : 0.9),
      };
      if (mode === 'carry') Object.assign(pose, { al: [-0.85, 0, 0.05], ar: [-0.85, 0, -0.05], fl: -0.7, fr: -0.7, spine: [-0.04, 0, 0] });
    } else if (mode === 'wave') {
      pose.ar = [-0.2, 0, -2.5];
      pose.fr = -0.4;
      armR.lower.rotation.z = Math.sin(time * 9) * 0.6;
    } else if (mode === 'cheer') {
      const j = Math.abs(Math.sin(time * 7));
      pose = { ...pose, hy: 0.94 + j * 0.22, al: [-0.2, 0, 2.6], ar: [-0.2, 0, -2.6], fl: -0.3, fr: -0.3, ll: -j * 0.25, lr: -j * 0.25, sl: j * 0.6, sr: j * 0.6, head: [-0.2, 0, 0] };
    } else if (mode === 'ride') {
      const steer = extra.steer || 0;
      pose = {
        hy: 0.94 + Math.sin(time * 22) * 0.004 * (1 + Math.abs(speed) * 0.1),
        spine: [0.16 + Math.abs(speed) * 0.006 - (extra.accel || 0) * 0.004, steer * 0.12, steer * 0.08],
        head: [-0.12, steer * 0.45, 0],
        al: [-1.1 + steer * 0.22, 0, 0.1], ar: [-1.1 - steer * 0.22, 0, -0.1], fl: -0.22, fr: -0.22,
        ll: -1.4, lr: -1.4, sl: 1.3, sr: 1.3,
      };
    }

    hipY += (pose.hy - hipY) * damp(20, dt);
    hips.position.y = hipY;
    set(spine, ...pose.spine);
    set(head, ...pose.head);
    set(armL.upper, ...pose.al);
    set(armR.upper, ...pose.ar);
    set(armL.lower, pose.fl);
    if (mode !== 'wave') set(armR.lower, pose.fr);
    else armR.lower.rotation.x += (pose.fr - armR.lower.rotation.x) * k;
    set(legL.upper, pose.ll);
    set(legR.upper, pose.lr);
    set(legL.lower, pose.sl);
    set(legR.lower, pose.sr);
    if (hatTip) {
      hatTip.rotation.x = -1.3 - Math.min(0.5, Math.abs(speed) * 0.02) + Math.sin(time * 11) * Math.min(0.2, Math.abs(speed) * 0.012);
      hatTip.rotation.z = (extra.steer || 0) * 0.4 + Math.sin(time * 1.7) * 0.06;
    }
  }

  return { root, hips, spine, head, handR: armR.hand, handL: armL.hand, animate };
}

export function makeQuadruped({ body = 0xb07a4a, dark = 0x6f4a2c, goat = false } = {}) {
  const root = new THREE.Group();
  root.add(contactShadow(0.9, 1.5));
  const trunk = joint(root, 0, 0.66, 0, (b) => {
    b.capsule(goat ? 0.28 : 0.23, 0.55, body, [0, 0, 0], { r: [Math.PI / 2, 0, 0] });
    if (goat) b.ball(0.2, 0xf0e8da, [0.1, 0.1, -0.15], { s: [1.1, 0.8, 1.4] });
  });
  const head = joint(trunk, 0, 0.22, 0.48, (b) => {
    b.ball(0.19, body, [0, 0.1, 0.08]);
    b.round(0.17, 0.15, 0.24, 0.05, dark, [0, 0.05, 0.26]);
    b.ball(0.035, 0x111111, [0, 0.09, 0.38]);
    for (const s of [-1, 1]) {
      b.ball(0.028, 0x111111, [s * 0.09, 0.17, 0.22]);
      b.cone(0.07, 0.2, dark, [s * 0.14, 0.26, 0.04], { r: [0, 0, -s * (goat ? 1.3 : 0.4)] });
      if (goat) b.cone(0.035, 0.24, 0xe6dcc2, [s * 0.07, 0.33, 0], { r: [-0.6, 0, -s * 0.2] });
    }
  });
  const tail = joint(trunk, 0, 0.12, -0.5, (b) => b.capsule(0.045, 0.32, dark, [0, 0.16, -0.08], { r: [-0.5, 0, 0] }));
  const legs = [[0.16, 0.34], [-0.16, 0.34], [0.16, -0.34], [-0.16, -0.34]].map(([x, z]) => joint(root, x, 0.62, z, (b) => {
    b.capsule(0.065, 0.42, body, [0, -0.27, 0]);
    b.ball(0.085, dark, [0, -0.57, 0.03], { s: [1, 0.7, 1.3] });
  }));
  let phase = 0, time = Math.random() * 9;
  function animate(dt, speed) {
    time += dt;
    phase += dt * speed * 3;
    const amp = Math.min(0.8, speed * 0.18);
    legs.forEach((l, i) => { l.rotation.x = Math.sin(phase + (i === 0 || i === 3 ? 0 : Math.PI)) * amp; });
    trunk.position.y = 0.66 + Math.abs(Math.sin(phase)) * amp * 0.1;
    head.rotation.x = speed < 0.2 ? 0.35 + Math.sin(time * 1.3) * 0.35 : Math.sin(phase * 2) * 0.08;
    tail.rotation.z = Math.sin(time * (goat ? 4 : 10)) * 0.5;
  }
  return { root, animate };
}

export function makeChicken(hex = 0xd9822b) {
  const root = new THREE.Group();
  const body = joint(root, 0, 0.32, 0, (b) => {
    b.ball(0.2, hex, [0, 0, 0], { s: [0.9, 0.9, 1.15] });
    b.cone(0.11, 0.28, 0x2c3b2a, [0, 0.1, -0.24], { r: [-0.9, 0, 0] });
  });
  const head = joint(body, 0, 0.15, 0.17, (b) => {
    b.ball(0.09, hex, [0, 0.08, 0.03]);
    b.cone(0.03, 0.09, 0xf2b12a, [0, 0.07, 0.14], { r: [Math.PI / 2, 0, 0] });
    b.box(0.03, 0.06, 0.09, 0xd62b22, [0, 0.18, 0.03]);
  });
  root.add(model((b) => { for (const s of [-1, 1]) b.cyl(0.015, 0.015, 0.2, 0xf2a02a, [s * 0.07, 0.1, 0]); }));
  let time = Math.random() * 9;
  function animate(dt, speed) {
    time += dt * (speed > 1 ? 4 : 1);
    head.rotation.x = speed > 1 ? -0.2 : Math.max(0, Math.sin(time * 5)) * 0.9;
    body.position.y = 0.32 + (speed > 1 ? Math.abs(Math.sin(time * 6)) * 0.3 : 0);
  }
  return { root, animate };
}
