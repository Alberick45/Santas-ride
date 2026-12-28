import { save } from './save.js';
import { clamp } from './util.js';

const down = new Set();
const actions = new Set();
const joy = { id: null, ox: 0, oy: 0, x: 0, y: 0 };
let brakeTouch = false;
let padPrev = [];

export const isTouch = matchMedia('(pointer: coarse)').matches;

export const wantsTouchUI = () => {
  const m = save.settings.touchControls;
  return m === 'on' || (m !== 'off' && isTouch);
};

/** Returns true once per press. */
export const consume = (name) => actions.delete(name);
export const clearInput = () => { down.clear(); actions.clear(); brakeTouch = false; releaseJoy(); };
export const press = (name) => actions.add(name);

const KEY_ACTIONS = { escape: 'pause', p: 'pause', h: 'horn', f: 'toss', e: 'toss', m: 'mute', r: 'reset', ' ': 'skip', enter: 'skip' };

addEventListener('keydown', (ev) => {
  if (ev.target.matches?.('input, select, textarea')) return;
  const k = ev.key.toLowerCase();
  if (k === ' ' || k.startsWith('arrow')) ev.preventDefault();
  down.add(k);
  if (!ev.repeat && KEY_ACTIONS[k]) actions.add(KEY_ACTIONS[k]);
});
addEventListener('keyup', (ev) => down.delete(ev.key.toLowerCase()));
addEventListener('blur', clearInput);

const zone = document.getElementById('joystickZone');
const knob = document.getElementById('joyKnob');
const RADIUS = 56;

function releaseJoy() {
  joy.id = null; joy.x = joy.y = 0;
  if (knob) knob.style.transform = '';
  if (zone) zone.classList.remove('live');
}

zone?.addEventListener('pointerdown', (ev) => {
  ev.preventDefault();
  joy.id = ev.pointerId;
  const r = zone.getBoundingClientRect();
  joy.ox = r.left + r.width / 2; joy.oy = r.top + r.height / 2;
  zone.setPointerCapture(ev.pointerId);
  zone.classList.add('live');
  moveJoy(ev);
});
function moveJoy(ev) {
  if (ev.pointerId !== joy.id) return;
  let dx = ev.clientX - joy.ox, dy = ev.clientY - joy.oy;
  const d = Math.hypot(dx, dy);
  if (d > RADIUS) { dx *= RADIUS / d; dy *= RADIUS / d; }
  knob.style.transform = `translate(${dx}px, ${dy}px)`;
  joy.x = dx / RADIUS; joy.y = dy / RADIUS;
}
zone?.addEventListener('pointermove', moveJoy);
['pointerup', 'pointercancel', 'lostpointercapture'].forEach((t) => zone?.addEventListener(t, releaseJoy));

function holdButton(id, onDown, onUp = () => {}) {
  const el = document.getElementById(id);
  el?.addEventListener('pointerdown', (ev) => { ev.preventDefault(); el.setPointerCapture(ev.pointerId); el.classList.add('active'); onDown(); });
  ['pointerup', 'pointercancel', 'lostpointercapture'].forEach((t) => el?.addEventListener(t, () => { el.classList.remove('active'); onUp(); }));
}
holdButton('btnBrake', () => { brakeTouch = true; actions.add('skip'); }, () => { brakeTouch = false; });
holdButton('btnHorn', () => actions.add('horn'));
holdButton('btnToss', () => actions.add('toss'));

const dead = (v) => (Math.abs(v) < 0.15 ? 0 : v);

/** steer: +1 is left. throttle: +1 forward, -1 reverse/brake. */
export function readInput() {
  const has = (...k) => k.some((x) => down.has(x));
  let steer = (has('a', 'arrowleft') ? 1 : 0) - (has('d', 'arrowright') ? 1 : 0);
  let throttle = (has('w', 'arrowup') ? 1 : 0) - (has('s', 'arrowdown') ? 1 : 0);
  let handbrake = has(' ') || brakeTouch;

  if (joy.id !== null) {
    steer -= dead(joy.x);
    throttle -= dead(joy.y);
  }

  const pad = navigator.getGamepads?.()[0];
  if (pad) {
    const b = pad.buttons.map((x) => x.pressed);
    steer -= dead(pad.axes[0] || 0);
    throttle += (pad.buttons[7]?.value || 0) - (pad.buttons[6]?.value || 0);
    handbrake ||= !!b[1];
    const edge = (i, name) => { if (b[i] && !padPrev[i]) actions.add(name); };
    edge(0, 'skip'); edge(2, 'toss'); edge(3, 'horn'); edge(9, 'pause');
    padPrev = b;
  }
  return { steer: clamp(steer, -1, 1), throttle: clamp(throttle, -1, 1), handbrake };
}
