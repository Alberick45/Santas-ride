import { save } from './save.js';
import { LEVELS, ROADS, WORLD } from './config.js';
import { wantsTouchUI } from './input.js';

const $ = (id) => document.getElementById(id);
const el = (tag, className, text) => {
  const n = document.createElement(tag);
  if (className) n.className = className;
  if (text !== undefined) n.textContent = text;
  return n;
};
export { $ };

export function show(screen) {
  for (const s of document.querySelectorAll('.overlay')) s.hidden = s.id !== screen;
  if (screen) $(screen).querySelector('button:not([disabled])')?.focus({ preventScroll: true });
}

export function playing(on) {
  for (const id of ['hud', 'quest', 'minimapWrap']) $(id).hidden = !on;
  $('touchControls').hidden = !(on && wantsTouchUI());
  if (!on) { $('arrow').hidden = true; $('message').classList.remove('show'); $('skipHint').hidden = true; }
}

let msgTimer;
export function message(text, ms = 1700) {
  const m = $('message');
  m.textContent = text;
  m.classList.add('show');
  clearTimeout(msgTimer);
  msgTimer = setTimeout(() => m.classList.remove('show'), ms);
}

export function banner(text) {
  const b = $('banner');
  b.textContent = text;
  b.classList.remove('pop');
  void b.offsetWidth; // restart the animation
  b.classList.add('pop');
}

export function popup(text, x, y, bad) {
  const p = el('div', 'popup' + (bad ? ' bad' : ''), text);
  p.style.left = `${x}px`;
  p.style.top = `${y}px`;
  $('appRoot').append(p);
  setTimeout(() => p.remove(), 1200);
}

const cache = {};
function text(id, value) {
  if (cache[id] !== value) { cache[id] = value; $(id).textContent = value; }
}

export function hud(s) {
  text('hudLevel', s.level);
  text('hudTime', s.time);
  text('hudScore', s.score);
  text('hudCombo', 'x' + s.combo);
  text('hudDelivered', s.delivered);
  text('hudCoins', save.coins);
  text('hudCarrying', s.carrying);
  text('hudSpeed', s.speed);
  $('hudTime').classList.toggle('bad', s.low);
  $('comboBar').style.transform = `scaleX(${s.comboLeft})`;
}

export function quest(title, hint) {
  text('questText', title);
  text('questHint', hint);
}

export function refreshMenu() {
  text('menuProgress', `🍬 ${save.coins}   ⭐ ${Object.values(save.stars).reduce((a, b) => a + b, 0)}/21   XP ${save.xp}`);
  $('playStoryBtn').textContent = save.unlockedLevel > 1 ? `Continue — Level ${save.unlockedLevel}` : 'Play Story';
}

export function levelGrid(onPick) {
  const grid = $('levelGrid');
  grid.replaceChildren();
  for (let i = 1; i < LEVELS.length; i++) {
    const unlocked = i <= save.unlockedLevel;
    const stars = save.stars[i] || 0;
    const b = el('button', 'level-card');
    b.disabled = !unlocked;
    b.append(el('b', '', unlocked ? `${i}` : '🔒'), el('span', '', LEVELS[i].name), el('i', '', '★'.repeat(stars) + '☆'.repeat(3 - stars)));
    b.onclick = () => onPick(i);
    grid.append(b);
  }
}

export function results({ title, subtitle, stars = null, rows = [], tip = '', buttons }) {
  $('endTitle').textContent = title;
  $('endSubtitle').textContent = subtitle;
  const s = $('endStars');
  s.replaceChildren();
  if (stars !== null) for (let i = 0; i < 3; i++) {
    const star = el('span', i < stars ? 'on' : '', '★');
    star.style.animationDelay = `${0.25 + i * 0.3}s`;
    s.append(star);
  }
  $('endStats').replaceChildren(...rows.map(([label, value]) => {
    const row = el('div', 'statline');
    row.append(el('span', '', label), el('b', '', String(value)));
    return row;
  }));
  $('endTip').textContent = tip;
  $('nextLevelBtn').hidden = !buttons.next;
  if (buttons.next) { $('nextLevelBtn').textContent = buttons.next.label; $('nextLevelBtn').onclick = buttons.next.run; }
  $('restartBtn').hidden = !buttons.retry;
  if (buttons.retry) $('restartBtn').onclick = buttons.retry;
  show('endOverlay');
}

export function playerList(room, myId) {
  const box = $('mpPlayers');
  box.replaceChildren();
  if (!room) return;
  box.append(el('div', 'room-code', `Room ${room.code} · ${room.players.length}/${room.maxPlayers}`));
  // names come from other players: textContent only
  for (const p of room.players) {
    box.append(el('div', '', `${p.id === room.hostId ? '👑 ' : ''}${p.name}${p.id === myId ? ' (you)' : ''}${p.ready ? ' ✅' : ''}${p.connected ? '' : ' (left)'}`));
  }
}

// ---- minimap ----
const map = $('minimap').getContext('2d');
let base = null;
const S = 200, k = S / (WORLD * 2);
const mx = (v) => (v + WORLD) * k;

export function minimap(player, houses, gifts, remotes, colliders, time) {
  if (!base) {
    base = document.createElement('canvas');
    base.width = base.height = S;
    const c = base.getContext('2d');
    c.fillStyle = '#c98e5f';
    c.fillRect(0, 0, S, S);
    c.fillStyle = 'rgba(70,45,28,0.45)';
    for (const b of colliders) c.fillRect(mx(b.x - b.hw), mx(b.z - b.hd), b.hw * 2 * k, b.hd * 2 * k);
    c.fillStyle = '#57595e';
    for (const r of ROADS) c.fillRect(mx(r.x - r.w / 2), mx(r.z - r.d / 2), r.w * k, r.d * k);
  }
  map.drawImage(base, 0, 0);
  const dot = (p, r, fill) => {
    map.fillStyle = fill;
    map.beginPath();
    map.arc(mx(p.x), mx(p.z), r, 0, 7);
    map.fill();
  };
  for (const h of houses) {
    const target = player.carrying?.house === h;
    if (target) dot(h.anchor, 10 + Math.sin(time * 6) * 2, 'rgba(255,220,60,0.55)');
    dot(h.anchor, target ? 6 : 4, h.delivered ? '#58e07a' : target ? '#ffb300' : '#4aa3ff');
  }
  for (const g of gifts) if (g.active) { map.fillStyle = '#ff3b30'; map.fillRect(mx(g.pos.x) - 3.5, mx(g.pos.z) - 3.5, 7, 7); }
  for (const r of remotes) dot(r, 4, '#b06cff');
  map.save();
  map.translate(mx(player.pos.x), mx(player.pos.z));
  map.rotate(Math.PI - player.dir);
  map.fillStyle = '#fff';
  map.strokeStyle = '#1d140c';
  map.lineWidth = 2;
  map.beginPath();
  map.moveTo(0, -8);
  map.lineTo(6, 6);
  map.lineTo(-6, 6);
  map.closePath();
  map.stroke();
  map.fill();
  map.restore();
}
