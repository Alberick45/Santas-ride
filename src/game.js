// Game rules, driving physics, delivery scenes, camera.
import * as THREE from 'three';
import { scene, camera, setTimeOfDay, followSun, setHaze, setQuality, render } from './gfx.js';
import { LEVELS, FREE_RIDE, TUTORIAL, STORY, WORLD } from './config.js';
import { save, persist } from './save.js';
import { model, disposeTree, sprite, glowMat } from './kit.js';
import { buildTown } from './town.js';
import { makeActors } from './actors.js';
import { makeHumanoid } from './characters.js';
import { makeAboboyaa, makeGiftBox } from './vehicles.js';
import { fx, skid, tracks, weather } from './fx.js';
import { makeSnow } from './snow.js';
import { sound, startMusic, stopMusic, startEngine, stopEngine, updateEngine } from './audio.js';
import { readInput, consume, clearInput } from './input.js';
import { net } from './net.js';
import * as ui from './ui.js';
import { clamp, damp, angleDelta, makeRng } from './util.js';

export const town = buildTown(scene);
const actors = makeActors(town);
const snow = makeSnow(scene, town);
let rutStep = 0;
const trike = makeAboboyaa();
scene.add(trike.root);
const walker = makeHumanoid({ santa: true, skin: 0x8a5436 });
walker.root.visible = false;
scene.add(walker.root);

// residents who open their doors
const residents = town.houses.map((h, i) => {
  const r = makeHumanoid({ shirt: [0x2f78c4, 0xe0672f, 0x2e9a63, 0xb8407a][i % 4], dress: i % 2 === 0, skin: 0x6f4329, scale: 0.9 });
  r.root.visible = false;
  r.root.rotation.y = h.facing;
  scene.add(r.root);
  return r;
});

// navigation chevron floating over the trike
const chevron = model((b) => {
  const shape = new THREE.Shape([[0, 1.1], [0.75, 0.15], [0.3, 0.15], [0.3, -0.6], [-0.3, -0.6], [-0.3, 0.15], [-0.75, 0.15]].map(([x, y]) => new THREE.Vector2(x, y)));
  const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.18, bevelEnabled: false });
  geo.rotateX(Math.PI / 2);
  b.add(geo, 0xffd23a, [0, 0, 0], { mat: glowMat });
}, { cast: false, receive: false });
chevron.visible = false;
chevron.scale.setScalar(0.8);
scene.add(chevron);

// drop zone marker at the target door
const marker = new THREE.Group();
const ringMat = new THREE.MeshBasicMaterial({ color: 0x57ff8a, transparent: true, opacity: 0.85, depthWrite: false, toneMapped: false });
const ring = new THREE.Mesh(new THREE.RingGeometry(2.2, 2.6, 40).rotateX(-Math.PI / 2), ringMat);
const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 1.1, 16, 20, 1, true), new THREE.MeshBasicMaterial({ color: 0x57ff8a, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide }));
beam.position.y = 8;
ring.position.y = 0.14;
marker.add(ring, beam);
marker.visible = false;
scene.add(marker);

const player = { pos: new THREE.Vector3(3, 0, 14), vel: new THREE.Vector3(), dir: Math.PI, speed: 0, radius: 1.35, carrying: null, steer: 0, accel: 0, boost: 0, invuln: 0 };

export const state = {
  mode: 'menu', // menu | story | countdown | playing | cutscene | paused | done
  kind: 'level', // level | tutorial | free
  level: 1,
  timeLeft: 0,
  score: 0,
  combo: 1,
  comboTime: 0,
  delivered: 0,
  total: 0,
  clock: 0,
};
let cfg = LEVELS[1];
let gifts = [];
let tosses = [];
let cut = null;
let countdown = 0;
let tutorial = { step: 0, ridden: 0, fast: false };
let shake = 0;
let camDir = Math.PI;
let versus = null;
let seed = null;
let pausedMode = 'playing';
let fireworkTimer = 0;
const remotes = new Map();
const tmp = new THREE.Vector3();

// ---------------- setup ----------------
function clearRun() {
  gifts.forEach((g) => disposeTree(g.obj));
  gifts = [];
  tosses.forEach((t) => disposeTree(t.mesh));
  tosses = [];
  trike.setCargo(null);
  player.carrying = null;
  cut = null;
  walker.root.visible = false;
  for (const h of town.houses) {
    h.delivered = false;
    h.wanted = false;
    h.wishSign.visible = false;
    h.door.rotation.y = h.facing;
    if (h.placed) { disposeTree(h.placed); h.placed = null; }
  }
  residents.forEach((r) => { r.root.visible = false; });
  skid.clear();
  tracks.clear();
  snow.reset();
}

function addGift(house, x, z) {
  const obj = new THREE.Group();
  const box = makeGiftBox(house.color, 1.25);
  const tag = sprite(`${house.icon} ${house.name}`, 0.85, { sub: house.wish, bg: '#fffdf2', fg: '#a8231a', border: '#a8231a', subFg: '#4a3522' });
  tag.position.y = 2.5;
  const halo = new THREE.Mesh(new THREE.RingGeometry(1.15, 1.4, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xfff1a8, transparent: true, opacity: 0.8, depthWrite: false, toneMapped: false }));
  halo.position.y = 0.13;
  obj.add(box, tag, halo);
  obj.position.set(x, 0, z);
  scene.add(obj);
  gifts.push({ house, obj, box, pos: obj.position, active: true, cool: 0 });
}

function placeGifts(rng) {
  const houses = rng.shuffle(town.houses).slice(0, cfg.gifts);
  const spots = rng.shuffle([[-14, -9.5], [14, -9.5], [-20, 9.5], [20, 9.5], [-9.5, -20], [9.5, 20], [-9.5, 20], [9.5, -24], [-36, 8], [36, -10], [-9.5, -36], [9.5, 36], [-22, 36.5], [24, -36.5], [-48.5, 6.5], [48.5, -30], [-6.5 - 3, 50], [30, 48.5]])
    .filter(([x, z]) => actors.freeSpot(x, z, 1.4));
  // level 1 keeps the presents near the start
  if (state.level === 1) spots.sort((a, b) => Math.hypot(...a) - Math.hypot(...b));
  houses.forEach((h, i) => {
    h.wanted = true;
    h.wishSign.visible = true;
    addGift(h, ...spots[i % spots.length]);
  });
}

function begin(kind, level = state.level) {
  clearInput();
  clearRun();
  state.kind = kind;
  state.level = kind === 'level' ? level : 0;
  cfg = kind === 'level' ? LEVELS[level] : kind === 'free' ? FREE_RIDE : TUTORIAL;
  const rng = makeRng(seed ?? undefined);
  const t = setTimeOfDay(cfg.tod);
  setQuality(save.settings.graphics);
  town.setGlow(t.glow);
  trike.setNight(t.glow);
  fx.setNight(t.glow);
  weather.set(save.settings.snowfall);
  actors.spawn(cfg, rng);

  Object.assign(player, { speed: 0, steer: 0, accel: 0, boost: 0, invuln: 2, dir: Math.PI });
  player.pos.set(3, 0, 16);
  player.vel.set(0, 0, 0);
  camDir = player.dir;
  camera.position.set(player.pos.x, 7, player.pos.z + 12);

  Object.assign(state, { score: 0, combo: 1, comboTime: 0, delivered: 0, total: cfg.gifts, timeLeft: cfg.time + (save.settings.assist && cfg.time ? 30 : 0) });
  if (kind === 'level') placeGifts(rng);
  if (kind === 'tutorial') {
    const h = town.houses.find((x) => x.name === 'Efua');
    h.wanted = true;
    h.wishSign.visible = true;
    addGift(h, -16, -9.5);
    tutorial = { step: 0, ridden: 0, fast: false };
  }

  ui.show(null);
  ui.playing(true);
  startEngine();
  startMusic();
  if (kind === 'level') {
    state.mode = 'countdown';
    countdown = 3.999;
    ui.message(`Level ${level}: ${cfg.name}`, 2500);
  } else {
    state.mode = 'playing';
    ui.message(kind === 'free' ? 'Free ride: no timer. Press R to reset.' : 'Hold W / ↑ to ride forward', 3000);
  }
}

export function startLevel(n, { keepSeed = false } = {}) {
  if (!keepSeed) seed = null;
  begin('level', clamp(n, 1, LEVELS.length - 1));
}
export function startFreeRide() { seed = null; versus = null; begin('free'); }
export function startTutorial() { seed = null; versus = null; begin('tutorial'); }
export function startVersus() {
  versus = { round: 1, scores: [], seed: (Math.random() * 1e9) >>> 0 };
  seed = versus.seed; // both players get the same layout
  ui.message('Player 1: get ready!');
  startLevel(1, { keepSeed: true });
}

export function toMenu() {
  versus = null;
  seed = null;
  net.leave();
  remotes.forEach((r) => disposeTree(r.trike.root));
  remotes.clear();
  clearRun();
  stopEngine();
  stopMusic();
  state.mode = 'menu';
  const t = setTimeOfDay('sunset');
  town.setGlow(t.glow);
  trike.setNight(t.glow);
  fx.setNight(t.glow);
  setHaze(0);
  setQuality(save.settings.graphics);
  actors.spawn({ ...FREE_RIDE, potholes: 4, sand: 0 }, makeRng(7));
  player.pos.set(3, 0, 16);
  player.dir = Math.PI;
  player.speed = 0;
  ui.playing(false);
  ui.refreshMenu();
  ui.show('menuOverlay');
}

// ---------------- story ----------------
let storyQueue = [], storyDone = null;
export function story(ids, done) {
  if (save.skipAllStory || !ids.length) return done();
  storyQueue = ids.map((id) => STORY[id]);
  storyDone = done;
  state.mode = 'story';
  stopEngine();
  ui.playing(false);
  storyCard();
}
function storyCard() {
  const c = storyQueue[0];
  for (const [id, v] of [['storyChapter', c.chapter], ['storyTitle', c.title], ['storySpeaker', c.speaker], ['storyPortrait', c.portrait], ['storyText', c.text], ['storyNextBtn', c.next]]) ui.$(id).textContent = v;
  ui.show('storyOverlay');
}
export function storyNext(skip, all) {
  if (all) { save.skipAllStory = true; persist(); }
  storyQueue.shift();
  if (skip) storyQueue = [];
  if (storyQueue.length) return storyCard();
  const done = storyDone;
  storyDone = null;
  done?.();
}

// ---------------- pause ----------------
export function togglePause(force) {
  const active = ['playing', 'countdown', 'cutscene'].includes(state.mode);
  if (state.mode === 'paused' && force !== true) {
    state.mode = pausedMode;
    ui.show(null);
    startMusic();
    startEngine();
  } else if (active && force !== false) {
    pausedMode = state.mode;
    // an online race keeps running behind the menu
    state.mode = 'paused';
    stopMusic();
    stopEngine();
    clearInput();
    ui.show('pauseOverlay');
  }
}
export function restart() {
  if (net.racing) return togglePause(false);
  if (state.kind === 'free') startFreeRide();
  else if (state.kind === 'tutorial') startTutorial();
  else startLevel(state.level, { keepSeed: !!versus });
}

// ---------------- rules ----------------
function popupAt(text, pos, bad) {
  tmp.copy(pos).setY(3).project(camera);
  if (tmp.z < 1) ui.popup(text, (tmp.x * 0.5 + 0.5) * innerWidth, (-tmp.y * 0.5 + 0.5) * innerHeight, bad);
}

function penalty(seconds, points) {
  if (state.kind === 'level') state.timeLeft = Math.max(0, state.timeLeft - seconds);
  state.score = Math.max(0, state.score - points);
  state.combo = 1;
  state.comboTime = 0;
  if (seconds && state.kind === 'level') popupAt(`-${seconds}s`, player.pos, true);
}

const events = {
  hit(type, force) {
    if (type === 'pothole') {
      player.speed *= 0.62;
      player.vel.multiplyScalar(0.62);
      trike.jolt(2.6);
      shake = Math.max(shake, 0.3);
      sound.crash(0.5);
      fx.dust(player.pos, 6);
      ui.message('Pothole! Easy oo…', 900);
      return;
    }
    if (player.invuln > 0) return;
    player.invuln = 1.6;
    shake = Math.max(shake, 0.55);
    if (type === 'car') { sound.crash(1); trike.jolt(2); fx.burst(tmp.copy(player.pos).setY(1.2), 0xffc060, 16, 5); penalty(3, 20); ui.message('Watch the traffic!'); }
    if (type === 'person') { sound.horn(); penalty(2, 15); ui.message('“Ei! Santa, slow down!”'); }
    if (type === 'dog') { player.speed *= 0.4; penalty(2, 10); ui.message('🐕 Stray dog!'); }
    if (type === 'grabber' && player.carrying) {
      player.speed *= 0.3;
      penalty(4, 25);
      sound.wrong();
      ui.message('The Gift Grabber knocked it loose! Grab it back!', 2200);
      dropCarried();
    }
  },
  pickup(type, item) {
    const at = tmp.set(item.x, 1.2, item.z);
    if (type === 'coin') {
      save.coins += 1;
      save.xp += 5;
      state.score += 10;
      sound.coin();
      fx.burst(at, 0xffd34a, 10, 3);
      persist();
    } else if (type === 'jollof') {
      player.boost = 6;
      state.score += 20;
      sound.power();
      fx.burst(at, 0xff9a2a, 30, 5);
      ui.message('🍛 Jollof boost!');
    } else {
      if (state.kind === 'level') state.timeLeft += 8;
      state.score += 15;
      sound.power();
      fx.burst(at, 0xff5f90, 30, 5);
      popupAt('+8s', player.pos);
      ui.message('🥤 Cold sobolo!');
    }
  },
};

function takeGift(g) {
  g.active = false;
  g.obj.visible = false;
  player.carrying = g;
  trike.setCargo(makeGiftBox(g.house.color, 0.95));
  trike.jolt(1);
  sound.pickup();
  fx.burst(tmp.copy(g.pos).setY(1), 0xfff1a8, 24, 4);
  ui.message(`${g.house.name}'s ${g.house.wish} is on board!`);
  if (state.kind === 'tutorial') { tutorial.step = 3; ui.message('Now deliver it — follow the arrow to the house.', 3000); }
}

function dropCarried() {
  const g = player.carrying;
  if (!g) return;
  player.carrying = null;
  trike.setCargo(null);
  // land the present just behind, on a clear spot
  let x = player.pos.x, z = player.pos.z;
  for (let d = 4; d < 14; d += 1) {
    const nx = clamp(player.pos.x - Math.sin(player.dir) * d, -WORLD, WORLD), nz = clamp(player.pos.z - Math.cos(player.dir) * d, -WORLD, WORLD);
    if (actors.freeSpot(nx, nz, 1.2)) { x = nx; z = nz; break; }
  }
  g.pos.set(x, 0, z);
  g.obj.visible = true;
  g.active = true;
  g.cool = 1.5;
}

/** Common scoring for both delivery styles. */
function credit(house, bonus, label) {
  state.delivered++;
  state.combo = state.comboTime > 0 ? Math.min(5, state.combo + 1) : 1;
  state.comboTime = 30;
  const gained = 100 * state.combo + bonus;
  state.score += gained;
  if (state.kind === 'level') state.timeLeft += 8;
  popupAt(`+${gained}${state.kind === 'level' ? '  +8s' : ''}`, house.doorStep);
  if (label) ui.message(`${label}${state.combo > 1 ? `  Combo x${state.combo}!` : ''}`, 2000);
  net.sendDeliver(house);
}

function checkFinished() {
  if (state.kind === 'level' && state.delivered > 0 && town.houses.every((h) => !h.wanted || h.delivered) && !tosses.length && !cut) finish(true);
}

/** Drive-by throw down the chimney: harder to aim, pays more, keeps you moving. */
function toss() {
  const g = player.carrying;
  if (!g) return;
  const h = g.house;
  const d = Math.hypot(h.chimney.x - player.pos.x, h.chimney.z - player.pos.z);
  if (d > 19) return ui.message('Too far to throw — get closer to the house.', 1200);
  if (d < 6) return ui.message('Too close to lob it up there.', 1200);
  player.carrying = null;
  trike.setCargo(null);
  h.delivered = true;
  const mesh = makeGiftBox(h.color, 0.8);
  scene.add(mesh);
  tosses.push({ mesh, house: h, from: new THREE.Vector3(player.pos.x, 2, player.pos.z), t: 0, dur: 0.8 + d * 0.025, bonus: Math.round(40 + d * 4 + Math.abs(player.speed) * 3) });
  sound.toss();
}

function updateTosses(dt) {
  for (let i = tosses.length - 1; i >= 0; i--) {
    const t = tosses[i];
    t.t += dt;
    const p = Math.min(1, t.t / t.dur);
    t.mesh.position.lerpVectors(t.from, t.house.chimney, p);
    t.mesh.position.y += Math.sin(p * Math.PI) * 6;
    t.mesh.rotation.x += dt * 7;
    t.mesh.rotation.y += dt * 5;
    t.mesh.scale.setScalar(p > 0.85 ? Math.max(0.2, (1 - p) / 0.15) : 1);
    fx.sparkle(t.mesh.position);
    if (p >= 1) {
      disposeTree(t.mesh);
      tosses.splice(i, 1);
      fx.confetti(t.house.chimney, 50);
      fx.dust(t.house.chimney, 4, 0x555048);
      sound.deliver();
      cheer(t.house);
      credit(t.house, t.bonus, '🎯 Chimney drop!');
      checkFinished();
    }
  }
}

function cheer(house) {
  const i = town.houses.indexOf(house);
  const r = residents[i];
  r.root.position.copy(house.doorStep);
  r.root.visible = true;
  house.cheering = 6;
}

/** Santa gets down, walks to the door, hands over the present and returns. */
function startCutscene(house) {
  const g = player.carrying;
  player.carrying = null;
  trike.setCargo(null);
  house.delivered = true;
  player.speed = 0;
  player.vel.set(0, 0, 0);
  const start = new THREE.Vector3(player.pos.x + Math.cos(player.dir) * 1.8, 0, player.pos.z - Math.sin(player.dir) * 1.8);
  const gift = makeGiftBox(g.house.color, 0.6);
  walker.root.add(gift);
  gift.position.set(0, 1.0, 0.55);
  walker.root.position.copy(start);
  walker.root.visible = true;
  const path = [start, house.anchor.clone(), house.doorStep.clone()];
  cut = { house, gift, path, leg: 0, phase: 'walk', t: 0, step: 0 };
  state.mode = 'cutscene';
  ui.$('skipHint').hidden = false;
}

function walkTo(target, dt, mode) {
  const p = walker.root.position;
  const dx = target.x - p.x, dz = target.z - p.z, d = Math.hypot(dx, dz);
  const speed = 6.5;
  if (d > 0.05) {
    const s = Math.min(d, speed * dt);
    p.x += (dx / d) * s;
    p.z += (dz / d) * s;
    walker.root.rotation.y += angleDelta(walker.root.rotation.y, Math.atan2(dx, dz)) * damp(14, dt);
  }
  walker.animate(dt, mode, 3.6);
  cut.step -= dt;
  if (cut.step <= 0) { sound.footstep(); cut.step = 0.24; }
  return d <= 0.25;
}

function endCutscene() {
  const { house, gift } = cut;
  disposeTree(gift);
  walker.root.visible = false;
  cut = null;
  ui.$('skipHint').hidden = true;
  state.mode = 'playing';
  cheer(house);
  credit(house, 0, `${house.name} says “Medaase, Santa!”`);
  if (state.kind === 'tutorial') return finishTutorial();
  checkFinished();
}

function updateCutscene(dt) {
  if (consume('skip')) return endCutscene();
  const { house, gift } = cut;
  const res = residents[town.houses.indexOf(house)];
  cut.t += dt;
  if (cut.phase === 'walk') {
    if (walkTo(cut.path[cut.leg + 1], dt, 'carry') && ++cut.leg >= cut.path.length - 1) {
      cut.phase = 'give';
      cut.t = 0;
      sound.door();
      res.root.position.copy(house.doorIn);
      res.root.visible = true;
    }
  } else if (cut.phase === 'give') {
    house.door.rotation.y = house.facing - Math.min(1, cut.t * 3) * 1.8;
    res.root.position.lerpVectors(house.doorIn, house.doorStep, Math.min(1, cut.t * 1.6) * 0.45);
    walker.root.rotation.y += angleDelta(walker.root.rotation.y, house.facing + Math.PI) * damp(12, dt);
    walker.animate(dt, cut.t < 0.7 ? 'carry' : 'wave');
    res.animate(dt, cut.t < 0.7 ? 'idle' : 'cheer');
    if (cut.t >= 0.7 && gift.parent === walker.root) {
      res.root.add(gift);
      gift.position.set(0, 0.95, 0.45);
      sound.deliver();
      fx.confetti(tmp.copy(house.doorStep).setY(2.5));
    }
    if (cut.t > 1.7) { cut.phase = 'back'; cut.leg = cut.path.length - 1; }
  } else {
    res.animate(dt, 'wave');
    if (walkTo(cut.path[cut.leg - 1], dt, 'walk') && --cut.leg <= 0) endCutscene();
  }
}

function finishTutorial() {
  save.seenTutorial = true;
  persist();
  state.mode = 'done';
  stopEngine();
  stopMusic();
  ui.playing(false);
  ui.show('tutorialOverlay');
}

function finish(win) {
  state.mode = 'done';
  stopEngine();
  stopMusic();
  ui.playing(false);
  clearInput();
  const bonus = win ? Math.floor(Math.max(0, state.timeLeft)) * 5 : 0;
  const total = state.score + bonus;
  const pct = state.delivered / Math.max(1, state.total);
  const stars = !win ? 0 : state.timeLeft > cfg.time * 0.3 ? 3 : state.timeLeft > cfg.time * 0.12 ? 2 : 1;
  const rows = [['Deliveries', `${state.delivered}/${state.total}`], ['Score', state.score], ...(bonus ? [['Time bonus', `+${bonus}`]] : []), ['Total', total]];
  if (win) { sound.deliver(); fireworkTimer = 6; } else sound.wrong();

  if (versus) {
    versus.scores.push({ total, pct });
    if (versus.round === 1) {
      versus.round = 2;
      return ui.results({ title: 'Player 1 done!', subtitle: 'Pass to Player 2 — same level, same layout.', rows, buttons: { next: { label: 'Start Player 2', run: () => { seed = versus.seed; startLevel(1, { keepSeed: true }); } } } });
    }
    const [a, b] = versus.scores;
    versus = null;
    seed = null;
    return ui.results({ title: a.total === b.total ? "It's a tie!" : `Player ${a.total > b.total ? 1 : 2} wins!`, subtitle: 'Pass-the-keyboard result', rows: [['Player 1', a.total], ['Player 2', b.total]], buttons: {} });
  }

  if (net.racing) {
    net.finish();
    return ui.results({ title: win ? 'Run finished!' : 'Time up!', subtitle: 'Waiting for the other riders…', rows, buttons: {} });
  }

  const level = state.level;
  const last = level >= LEVELS.length - 1;
  if (win) {
    save.stars[level] = Math.max(save.stars[level] || 0, stars);
    save.bestScore[level] = Math.max(save.bestScore[level] || 0, total);
    save.unlockedLevel = Math.max(save.unlockedLevel, Math.min(LEVELS.length - 1, level + 1));
    save.coins += 30 + stars * 10;
    save.xp += 50 + state.delivered * 20;
    persist();
  }
  const next = () => {
    const id = `level${level + 1}`;
    story(STORY[id] ? [id] : [], () => startLevel(level + 1));
  };
  ui.results({
    title: win ? (last ? 'Christmas Saved!' : 'Level Complete!') : 'Time Up!',
    subtitle: win ? (last ? 'Accra dey feel the Bronya spirit!' : 'Nice delivery run!') : 'The neighbourhood still needs a few gifts…',
    stars: win ? stars : null,
    rows: [...rows, ['Best', save.bestScore[level] || total]],
    tip: win ? (stars < 3 ? 'For 3 stars, finish with more time left — try chimney throws.' : 'Perfect run!') : 'Press F to throw gifts into chimneys without stopping.',
    buttons: { next: win && !last ? { label: 'Next Level', run: next } : null, retry: () => startLevel(level) },
  });
}

// ---------------- driving ----------------
function drive(dt, input, surface) {
  const boost = player.boost > 0;
  const max = boost ? 23 : 16.5;
  const before = player.speed;
  let v = player.speed;
  const { throttle, handbrake } = input;
  if (throttle > 0) v += (v < 0 ? 30 : (boost ? 17 : 11.5) * (1 - 0.55 * clamp(v / max, 0, 1))) * throttle * dt;
  else if (throttle < 0) v += (v > 0.5 ? 26 : 8) * throttle * dt;
  else v -= Math.sign(v) * Math.min(Math.abs(v), 4.5 * dt);
  if (handbrake) v -= Math.sign(v) * Math.min(Math.abs(v), 15 * dt);
  if (surface.onSand) v -= v * 0.5 * dt;
  if (v > max) v -= (v - max) * damp(2, dt);
  v = Math.max(-6, v);
  player.speed = v;
  player.accel += ((v - before) / Math.max(dt, 1e-4) - player.accel) * damp(8, dt);

  player.steer += (input.steer - player.steer) * damp(9, dt);
  const sens = save.settings.steeringSensitivity;
  const turn = 2.35 * sens * clamp(Math.abs(v) / 5, 0, 1) * (1 - 0.3 * clamp(Math.abs(v) / max, 0, 1)) * (handbrake ? 1.45 : 1);
  player.dir += player.steer * turn * Math.sign(v) * dt;

  // settled snow loosens the back end a little
  const grip = surface.onSand ? 2.2 : handbrake ? 2.8 - snow.amount : 11 - snow.amount * 5;
  const fx_ = Math.sin(player.dir), fz = Math.cos(player.dir);
  player.vel.x += (fx_ * v - player.vel.x) * damp(grip, dt);
  player.vel.z += (fz * v - player.vel.z) * damp(grip, dt);
  player.pos.addScaledVector(player.vel, dt);

  // walls: slide along, bounce a little on hard hits
  player.pos.x = clamp(player.pos.x, -WORLD, WORLD);
  player.pos.z = clamp(player.pos.z, -WORLD, WORLD);
  for (const c of town.colliders) {
    const nx = clamp(player.pos.x, c.x - c.hw, c.x + c.hw), nz = clamp(player.pos.z, c.z - c.hd, c.z + c.hd);
    let dx = player.pos.x - nx, dz = player.pos.z - nz, d = Math.hypot(dx, dz);
    if (d >= player.radius) continue;
    if (d < 1e-4) {
      const ox = c.hw - Math.abs(player.pos.x - c.x), oz = c.hd - Math.abs(player.pos.z - c.z);
      if (ox < oz) { dx = Math.sign(player.pos.x - c.x || 1); dz = 0; } else { dx = 0; dz = Math.sign(player.pos.z - c.z || 1); }
      d = 1;
      player.pos.x += dx * (ox < oz ? ox + player.radius : 0);
      player.pos.z += dz * (ox < oz ? 0 : oz + player.radius);
    } else {
      dx /= d; dz /= d;
      player.pos.x += dx * (player.radius - Math.hypot(player.pos.x - nx, player.pos.z - nz));
      player.pos.z += dz * (player.radius - Math.hypot(player.pos.x - nx, player.pos.z - nz));
    }
    const into = player.vel.x * dx + player.vel.z * dz;
    if (into < 0) {
      player.vel.x -= dx * into * 1.25;
      player.vel.z -= dz * into * 1.25;
      if (-into > 6) { sound.crash(Math.min(1, -into / 14)); shake = Math.max(shake, 0.35); trike.jolt(1.6); fx.dust(player.pos, 5); }
      player.speed = (player.vel.x * fx_ + player.vel.z * fz) * 0.92;
    }
  }

  // ruts and spray in settled snow
  rutStep += Math.abs(v) * dt;
  if (snow.amount > 0.2 && rutStep > 0.55) {
    rutStep = 0;
    const sx = Math.sin(player.dir), sz = Math.cos(player.dir);
    for (const s of [-1.14, 1.14]) tracks.add(player.pos.x - sx * 1.6 + sz * s, player.pos.z - sz * 1.6 - sx * s, player.dir);
    tracks.add(player.pos.x + sx * 1.75, player.pos.z + sz * 1.75, player.dir);
  }
  if (snow.amount > 0.2 && Math.abs(v) > 6 && Math.random() < snow.amount * 0.7) {
    fx.dust({ x: player.pos.x - Math.sin(player.dir) * 2.1, z: player.pos.z - Math.cos(player.dir) * 2.1 }, 1, 0xf2f6ff);
  }

  // effects
  const lateral = Math.abs(player.vel.x * fz - player.vel.z * fx_);
  const skidding = lateral > 3 || (handbrake && Math.abs(v) > 7);
  if (skidding) for (const s of [-1.14, 1.14]) {
    const x = player.pos.x - fx_ * 1.6 + fz * s, z = player.pos.z - fz * 1.6 - fx_ * s;
    skid.add(x, z, player.dir);
    if (Math.random() < 0.35) fx.dust({ x, z }, 1, 0xbbb4a8);
  }
  if (snow.amount < 0.4 && Math.abs(v) > 5 && (surface.onSand || !town.onRoad(player.pos.x, player.pos.z)) && Math.random() < 0.6) {
    fx.dust({ x: player.pos.x - fx_ * 2.2, z: player.pos.z - fz * 2.2 }, 1);
  }
  if (Math.random() < (throttle > 0 ? 0.55 : 0.12)) fx.exhaust({ x: player.pos.x - fx_ * 1.0 + fz * -0.55, y: 0.55, z: player.pos.z - fz * 1.0 + fx_ * 0.55 }, player.dir);
  if (boost) fx.sparkle(tmp.copy(player.pos).setY(0.4), 0xff9a2a);
  updateEngine(v, throttle, skidding);

  if (state.kind === 'tutorial') {
    if (tutorial.step === 0) {
      tutorial.ridden += Math.abs(v) * dt;
      if (tutorial.ridden > 30) { tutorial.step = 1; ui.message('Great! Get some speed, then brake hard (S or Space).', 3200); }
    } else if (tutorial.step === 1) {
      if (Math.abs(v) > 7) tutorial.fast = true;
      if (tutorial.fast && Math.abs(v) < 0.5) { tutorial.step = 2; ui.message('Nice brake! Follow the arrow to the gift.', 2800); }
    }
  }
}

function playStep(dt) {
  const input = readInput();
  const surface = actors.update(dt, state.clock, player, events);
  setHaze(surface.haze);
  drive(dt, input, surface);
  player.boost -= dt;
  player.invuln -= dt;

  if (consume('horn')) {
    sound.horn();
    actors.traffic.forEach((t) => { if (t.car.root.position.distanceTo(player.pos) < 14) t.speed = Math.max(t.speed, 7); });
    const g = actors.grabber;
    if (g && g.pos.distanceTo(player.pos) < 9) { g.stun = 1.5; popupAt('!', g.pos); }
  }
  if (consume('toss')) toss();
  if (consume('reset') && state.kind === 'free') { player.pos.set(3, 0, 16); player.dir = Math.PI; player.speed = 0; player.vel.set(0, 0, 0); }

  for (const g of gifts) {
    g.cool -= dt;
    if (!g.active || player.carrying || g.cool > 0 || (state.kind === 'tutorial' && tutorial.step < 2)) continue;
    if (player.pos.distanceTo(g.pos) < (save.settings.assist ? 3.6 : 2.6)) takeGift(g);
  }

  if (player.carrying) {
    const h = player.carrying.house;
    if (player.pos.distanceTo(h.anchor) < (save.settings.assist ? 4.5 : 3.4)) {
      if (Math.abs(player.speed) < 9) return startCutscene(h);
      if (!h.slowTip) { h.slowTip = true; ui.message('Slow down to deliver!', 1000); setTimeout(() => { h.slowTip = false; }, 1500); }
    }
    // stopping at the wrong house costs time
    for (const other of town.houses) {
      if (other === h || !other.wanted || other.delivered || player.pos.distanceTo(other.anchor) > 3 || Math.abs(player.speed) > 2 || other.warned > state.clock) continue;
      other.warned = state.clock + 6;
      sound.wrong();
      penalty(4, 25);
      ui.message(`Wrong house! That gift is for ${h.name}.`, 2000);
    }
  }

  if (state.comboTime > 0) { state.comboTime -= dt; if (state.comboTime <= 0) state.combo = 1; }
  if (state.kind === 'level') {
    const before = state.timeLeft;
    state.timeLeft -= dt;
    if (state.timeLeft <= 10 && Math.ceil(state.timeLeft) < Math.ceil(before)) sound.tick();
    if (state.timeLeft <= 0) { state.timeLeft = 0; finish(state.delivered >= state.total); }
  }
}

// ---------------- camera and frame ----------------
function inside(x, z) {
  return town.colliders.some((c) => c.hw > 1 && Math.abs(x - c.x) < c.hw + 0.5 && Math.abs(z - c.z) < c.hd + 0.5);
}

const look = new THREE.Vector3();
const lookGoal = new THREE.Vector3();
const goal = new THREE.Vector3();
function updateCamera(dt) {
  let rate = 6;
  if (state.mode === 'menu' || state.mode === 'story') {
    const a = state.clock * 0.05;
    goal.set(Math.sin(a) * 34, 15, Math.cos(a) * 34);
    lookGoal.set(0, 2, 0);
    rate = 1.5;
  } else if (cut) {
    const h = cut.house;
    const fwd = tmp.set(Math.sin(h.facing), 0, Math.cos(h.facing));
    goal.copy(h.doorStep).addScaledVector(fwd, 8.5);
    goal.x += fwd.z * 4.5;
    goal.z -= fwd.x * 4.5;
    goal.y = 4.2;
    lookGoal.copy(walker.root.position).lerp(h.doorStep, 0.55).setY(1.4);
    rate = 3;
  } else {
    camDir += angleDelta(camDir, player.dir + (player.speed < -1 ? 0 : player.steer * 0.12)) * damp(4.5, dt);
    const scale = save.settings.cameraDistance * (camera.aspect < 0.8 ? 1.35 : 1);
    const back = (10.5 + Math.abs(player.speed) * 0.12) * scale;
    let height = 5.6 * scale;
    // rise over buildings instead of clipping into them
    for (let t = 0.35; t <= 1; t += 0.13) {
      if (inside(player.pos.x - Math.sin(camDir) * back * t, player.pos.z - Math.cos(camDir) * back * t)) { height = 12 * scale; break; }
    }
    goal.set(player.pos.x - Math.sin(camDir) * back, height, player.pos.z - Math.cos(camDir) * back);
    lookGoal.set(player.pos.x + Math.sin(camDir) * 5, 1.9, player.pos.z + Math.cos(camDir) * 5);
    rate = 8;
  }
  camera.position.lerp(goal, damp(rate, dt));
  look.lerp(lookGoal, damp(rate * 1.6, dt));
  camera.lookAt(look);

  const calm = save.settings.reduceMotion;
  if (shake > 0.01 && !calm) {
    camera.position.x += (Math.random() - 0.5) * shake * 0.5;
    camera.position.y += (Math.random() - 0.5) * shake * 0.4;
  }
  shake *= Math.exp(-7 * dt);
  const fov = 58 + (calm ? 0 : clamp(Math.abs(player.speed) - 8, 0, 14) * 0.9);
  if (Math.abs(camera.fov - fov) > 0.05) {
    camera.fov += (fov - camera.fov) * damp(4, dt);
    camera.updateProjectionMatrix();
  }
}

function navTarget() {
  if (player.carrying) return { pos: player.carrying.house.anchor, label: player.carrying.house.name, house: true };
  if (state.kind === 'tutorial' && tutorial.step < 2) return null;
  let best = null;
  for (const g of gifts) if (g.active && (!best || g.pos.distanceToSquared(player.pos) < best.pos.distanceToSquared(player.pos))) best = g;
  return best ? { pos: best.pos, label: 'gift' } : null;
}

function updateGuides() {
  const live = state.mode === 'playing' || state.mode === 'countdown';
  const t = live ? navTarget() : null;
  chevron.visible = !!t;
  marker.visible = !!(t && t.house);
  ui.$('arrow').hidden = !t;
  if (t) {
    const d = Math.hypot(t.pos.x - player.pos.x, t.pos.z - player.pos.z);
    chevron.position.set(player.pos.x + Math.sin(camDir) * 2.5, 4.3 + Math.sin(state.clock * 5) * 0.15, player.pos.z + Math.cos(camDir) * 2.5);
    chevron.rotation.y = Math.atan2(t.pos.x - player.pos.x, t.pos.z - player.pos.z);
    chevron.visible = d > 6;
    ui.$('arrow').textContent = `${Math.round(d)} m → ${t.label}`;
    if (t.house) {
      marker.position.copy(t.pos);
      const color = save.settings.colorBlind ? 0x3aa0ff : 0x57ff8a;
      ringMat.color.setHex(color);
      beam.material.color.setHex(color);
      ring.scale.setScalar(1 + Math.sin(state.clock * 5) * 0.08);
    }
  }
  const near = player.carrying && state.mode === 'playing' && (() => {
    const c = player.carrying.house.chimney;
    const d = Math.hypot(c.x - player.pos.x, c.z - player.pos.z);
    return d >= 6 && d <= 19;
  })();
  ui.$('tossHint').hidden = !near;
  ui.$('btnToss').classList.toggle('ready', !!near);
}

function updateQuest() {
  const c = player.carrying;
  if (state.kind === 'tutorial') {
    const steps = [
      ['Step 1: Ride', `W / ↑ to move, A / D to steer. (${Math.min(30, Math.floor(tutorial.ridden))}/30 m)`],
      ['Step 2: Brake', 'Get up to speed, then hold S or Space until you stop.'],
      ['Step 3: Pick up', 'Follow the arrow and ride into the gift.'],
      ['Step 4: Deliver', 'Ride to the green ring and slow down.'],
    ];
    ui.quest(...steps[Math.min(3, tutorial.step)]);
  } else if (state.kind === 'free') ui.quest('Free ride', 'No timer. Cruise the town, grab coins. R resets.');
  else if (c) ui.quest(`${c.house.icon} Take the ${c.house.wish} to ${c.house.name}`, 'Stop at the green ring, or press F nearby to throw it down the chimney.');
  else ui.quest('Pick up a gift', `${state.total - state.delivered} left. Follow the arrow.`);
}

function updateOnlineRacers(dt) {
  for (const r of remotes.values()) {
    const before = tmp.copy(r.trike.root.position);
    r.trike.root.position.lerp(r.target, damp(9, dt));
    const speed = before.distanceTo(r.trike.root.position) / Math.max(dt, 1e-4);
    r.trike.root.rotation.y += angleDelta(r.trike.root.rotation.y, r.dir) * damp(10, dt);
    r.trike.update(dt, { speed });
  }
}

let fpsFrames = 0, fpsTime = 0, slowFor = 0;
function watchPerformance(dt) {
  fpsFrames++;
  fpsTime += dt;
  if (fpsTime < 1) return;
  const fps = fpsFrames / fpsTime;
  ui.$('fps').textContent = `${Math.round(fps)} FPS`;
  slowFor = fps < 35 ? slowFor + 1 : 0;
  fpsFrames = fpsTime = 0;
  if (slowFor >= 4 && state.mode === 'playing' && save.settings.graphics !== 'low') {
    save.settings.graphics = save.settings.graphics === 'high' ? 'medium' : 'low';
    setQuality(save.settings.graphics);
    persist();
    slowFor = 0;
    ui.message('Graphics lowered for smoother play', 2200);
  }
}

export function update(dt) {
  if (state.mode === 'paused' && !net.racing) return;
  state.clock += dt;

  if (consume('pause') && !['menu', 'story', 'done'].includes(state.mode)) togglePause();

  switch (state.mode) {
    case 'countdown': {
      const before = Math.ceil(countdown);
      countdown -= dt;
      const now = Math.ceil(countdown);
      if (now < before) {
        if (now > 0) { ui.banner(String(now)); sound.beep(); }
        else { ui.banner('GO!'); sound.go(); state.mode = 'playing'; clearInput(); }
      }
      actors.update(dt, state.clock, player, events);
      break;
    }
    case 'playing': playStep(dt); break;
    case 'cutscene': updateCutscene(dt); break;
    case 'paused': if (net.racing) { state.timeLeft -= dt; if (state.timeLeft <= 0) { ui.show(null); finish(false); } } break;
    case 'menu':
    case 'story':
      actors.update(dt, state.clock, { pos: new THREE.Vector3(999, 0, 999), vel: new THREE.Vector3(), speed: 0, radius: 0 }, events);
      break;
    default: break;
  }

  updateTosses(dt);
  if (snow.update(dt, save.settings.snowfall, state.mode === 'playing' ? player : null)) {
    sound.crash(0.4);
    trike.jolt(1.5);
    state.score += 25;
    popupAt('+25', player.pos);
    ui.message('⛄ Snowman down!', 1200);
  }
  weather.intensity(snow.amount);
  actors.frost(snow.amount);
  if (state.mode === 'playing' || state.mode === 'countdown') checkFinished();

  trike.root.position.copy(player.pos);
  trike.root.rotation.y = player.dir;
  trike.update(dt, { speed: player.speed, steer: player.steer, accel: player.accel, riding: !cut });

  town.houses.forEach((h, i) => {
    const r = residents[i];
    if (h.cheering > 0 && cut?.house !== h) {
      h.cheering -= dt;
      r.animate(dt, h.cheering > 3 ? 'cheer' : 'wave');
      if (h.cheering <= 0) { r.root.visible = false; }
      h.door.rotation.y = h.facing - clamp(h.cheering, 0, 1) * 1.8;
    }
    h.wishSign.visible = h.wanted && !h.delivered;
  });

  for (const g of gifts) {
    if (!g.active) continue;
    g.box.position.y = 0.25 + Math.sin(state.clock * 2.5 + g.pos.x) * 0.18;
    g.box.rotation.y += dt;
    if (Math.random() < dt * 4) fx.sparkle(tmp.copy(g.pos).setY(0.3));
  }

  // fireworks after a win, and all night on Christmas Eve
  fireworkTimer -= dt;
  const eve = state.level === LEVELS.length - 1 && state.mode !== 'menu';
  if ((fireworkTimer > 0 && state.mode === 'done' && Math.random() < dt * 3) || (eve && Math.random() < dt * 0.25)) {
    const a = camDir + (Math.random() - 0.5) * 1.6, d = 40 + Math.random() * 25;
    fx.firework({ x: player.pos.x + Math.sin(a) * d, y: 16 + Math.random() * 10, z: player.pos.z + Math.cos(a) * d }, [0xff5a4a, 0x5aff8a, 0xffd84a, 0x6ac8ff, 0xff7ad9][Math.floor(Math.random() * 5)]);
    sound.firework();
  }

  updateOnlineRacers(dt);
  net.sendState(player, state.score);
  town.update(state.clock);
  weather.follow(player.pos);
  fx.update(dt);
  updateCamera(dt);
  followSun(cut ? walker.root.position : player.pos);
  updateGuides();

  if (!['menu', 'story', 'done'].includes(state.mode)) {
    updateQuest();
    ui.hud({
      level: state.kind === 'level' ? state.level : '–',
      time: state.kind === 'level' ? Math.ceil(state.timeLeft) : '∞',
      low: state.kind === 'level' && state.timeLeft <= 15,
      score: state.score,
      combo: state.combo,
      comboLeft: clamp(state.comboTime / 30, 0, 1),
      delivered: `${state.delivered}/${state.total}`,
      carrying: player.carrying ? `${player.carrying.house.icon} ${player.carrying.house.name}` : '—',
      speed: Math.round(Math.abs(player.speed) * 3.6),
    });
    ui.minimap(player, town.houses, gifts, [...remotes.values()].map((r) => r.trike.root.position), town.colliders, state.clock);
  }
}

export function frame(dt) {
  update(dt);
  watchPerformance(dt);
  render();
}

// ---------------- online hooks ----------------
net.handlers = {
  start(room) {
    versus = null;
    seed = room.seed >>> 0;
    remotes.forEach((r) => disposeTree(r.trike.root));
    remotes.clear();
    startLevel(room.level || 1, { keepSeed: true });
    ui.message(`Race on! Room ${room.code}`, 2200);
  },
  state(st) {
    let r = remotes.get(st.id);
    if (!r) {
      const t = makeAboboyaa({ paint: [0x2f7fd0, 0x7a4fb0, 0x2e8b57, 0xe0a020, 0x333a44][remotes.size % 5] });
      const tag = sprite(String(st.name || 'Friend').slice(0, 18), 0.7, { bg: '#eef7ff', fg: '#17476e', border: '#2f7fc0' });
      tag.position.y = 3.7;
      t.root.add(tag);
      t.root.position.set(st.x || 0, 0, st.z || 0);
      scene.add(t.root);
      r = { trike: t, target: new THREE.Vector3(), dir: 0 };
      remotes.set(st.id, r);
    }
    r.target.set(st.x || 0, 0, st.z || 0);
    r.dir = st.dir || 0;
  },
  deliver({ playerId, houseId }) {
    if (playerId === net.playerId) return;
    const h = town.houses.find((x) => x.name === houseId);
    if (!h || h.delivered) return;
    h.delivered = true;
    if (player.carrying?.house === h) { player.carrying = null; trike.setCargo(null); }
    const g = gifts.find((x) => x.house === h);
    if (g) { g.active = false; g.obj.visible = false; }
    ui.message(`A rival reached ${houseId} first!`, 1600);
  },
  reject({ houseId }) {
    state.score = Math.max(0, state.score - 100);
    state.delivered = Math.max(0, state.delivered - 1);
    ui.message(`${houseId} was already served by a rival.`);
  },
  roster(room) {
    if (!room) return;
    for (const [id, r] of remotes) if (!room.players.some((p) => p.id === id && p.connected)) { disposeTree(r.trike.root); remotes.delete(id); }
  },
  results(room) {
    const players = [...room.players].sort((a, b) => b.score - a.score || b.deliveries - a.deliveries);
    state.mode = 'done';
    stopEngine();
    stopMusic();
    ui.playing(false);
    const win = players[0]?.id === net.playerId;
    if (win) { sound.deliver(); fireworkTimer = 6; }
    ui.results({
      title: win ? 'You Win!' : `${players[0]?.name || 'Nobody'} wins!`,
      subtitle: 'Online race results',
      rows: players.map((p, i) => [`#${i + 1} ${p.name}`, `${p.score} · ${p.deliveries} gifts`]),
      tip: 'Start another race from Play With Friends.',
      buttons: {},
    });
  },
};

// ---------------- debug / test hooks ----------------
window.render_game_to_text = () => JSON.stringify({
  mode: state.mode, kind: state.kind, level: state.level,
  timeLeft: +state.timeLeft.toFixed(1), score: state.score, delivered: state.delivered, total: state.total,
  player: { x: +player.pos.x.toFixed(1), z: +player.pos.z.toFixed(1), dir: +player.dir.toFixed(2), speed: +player.speed.toFixed(1) },
  carrying: player.carrying?.house.name ?? null,
  gifts: gifts.filter((g) => g.active).map((g) => ({ name: g.house.name, x: g.pos.x, z: g.pos.z })),
  houses: town.houses.filter((h) => h.wanted).map((h) => ({ name: h.name, delivered: h.delivered, x: +h.anchor.x.toFixed(1), z: +h.anchor.z.toFixed(1) })),
});
window.advanceTime = (ms) => {
  for (let i = 0; i < Math.round(ms / (1000 / 60)); i++) update(1 / 60);
  render();
};
window.debugTeleport = (x, z, dir = player.dir) => {
  player.pos.set(x, 0, z);
  player.dir = camDir = dir;
  player.speed = 0;
  player.vel.set(0, 0, 0);
};
