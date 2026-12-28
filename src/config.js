const params = new URLSearchParams(location.search);
const isLocal = ['localhost', '127.0.0.1'].includes(location.hostname);

export const SERVER_URL = (
  params.get('server') || window.SANTARIDE_SERVER_URL ||
  (isLocal ? 'http://localhost:3001' : 'https://santas-ride.onrender.com')
).replace(/\/$/, '');

export const WORLD = 66; // playable half-size

/** Roads are axis aligned. Right-hand traffic, as in Ghana. */
export const ROADS = [
  { x: 0, z: 0, w: 12, d: 136 },
  { x: 0, z: 0, w: 136, d: 12 },
  { x: -42, z: 0, w: 10, d: 94 },
  { x: 42, z: 0, w: 10, d: 94 },
  { x: 0, z: -42, w: 94, d: 10 },
  { x: 0, z: 42, w: 94, d: 10 },
];

export const HOUSES = [
  { name: 'Ama', wish: 'Jollof Pot', icon: '🍲', color: 0xd9772b, x: -57, z: -20, rot: Math.PI / 2, wall: 0xe9c983, roof: 0x9c4a35 },
  { name: 'Kojo', wish: 'Football', icon: '⚽', color: 0xf2f2f2, x: -22, z: 57, rot: Math.PI, wall: 0xe99a66, roof: 0x3f6f8c },
  { name: 'Yaw', wish: 'Story Book', icon: '📘', color: 0x3f7fe0, x: 20, z: 57, rot: Math.PI, wall: 0xcfe09a, roof: 0x7b3b32 },
  { name: 'Esi', wish: 'Doll', icon: '🪆', color: 0xe86aa8, x: 57, z: 20, rot: -Math.PI / 2, wall: 0xf0c0d2, roof: 0x57616b },
  { name: 'Kofi', wish: 'Toy Car', icon: '🚗', color: 0xf2c84b, x: 57, z: -22, rot: -Math.PI / 2, wall: 0xbfd9ee, roof: 0x8a5a32 },
  { name: 'Afia', wish: 'Kente Dress', icon: '👗', color: 0x8e4fc9, x: -20, z: -57, rot: 0, wall: 0xf3dcae, roof: 0x2f6b4a },
  { name: 'Efua', wish: 'Sneakers', icon: '👟', color: 0x46b861, x: -23, z: -23, rot: 0, wall: 0xf4e3cc, roof: 0x9c3f36 },
  { name: 'Kwesi', wish: 'Drum', icon: '🥁', color: 0xb8552f, x: 23, z: 23, rot: Math.PI, wall: 0xc9e3d6, roof: 0x6e4a8c },
];

/** tod = time of day. Later levels add traffic, hazards and weather. */
export const LEVELS = [
  null,
  { name: 'Osu Warm-up', gifts: 3, time: 120, traffic: 2, dogs: 0, potholes: 0, sand: 0, haze: 0, catcher: false, tod: 'dawn' },
  { name: 'Makola Madness', gifts: 4, time: 125, traffic: 5, dogs: 0, potholes: 5, sand: 0, haze: 0, catcher: true, tod: 'morning' },
  { name: 'Tarkwa Rush', gifts: 5, time: 135, traffic: 6, dogs: 3, potholes: 7, sand: 0, haze: 0, catcher: true, tod: 'noon' },
  { name: 'Market Sands', gifts: 5, time: 130, traffic: 7, dogs: 3, potholes: 8, sand: 4, haze: 0, catcher: true, tod: 'afternoon' },
  { name: 'Trotro Traffic', gifts: 6, time: 140, traffic: 10, dogs: 4, potholes: 9, sand: 4, haze: 0, catcher: true, tod: 'sunset' },
  { name: 'Harmattan Hustle', gifts: 7, time: 150, traffic: 8, dogs: 5, potholes: 10, sand: 5, haze: 6, catcher: true, tod: 'dusk' },
  { name: 'Christmas Eve Rush', gifts: 8, time: 165, traffic: 10, dogs: 5, potholes: 11, sand: 5, haze: 3, catcher: true, tod: 'night' },
];

export const FREE_RIDE = { name: 'Free Ride', gifts: 0, time: 0, traffic: 6, dogs: 3, potholes: 4, sand: 2, haze: 0, catcher: false, tod: 'sunset' };
export const TUTORIAL = { name: 'Tutorial', gifts: 1, time: 0, traffic: 0, dogs: 0, potholes: 0, sand: 0, haze: 0, catcher: false, tod: 'morning' };

/** sky top, sky horizon, sun colour, sun intensity, hemi intensity, sun direction, night glow 0..1 */
export const TOD = {
  dawn: { top: 0x4a6fb5, low: 0xffb98a, sun: 0xffc191, si: 2.0, hi: 0.9, dir: [0.8, 0.35, 0.4], glow: 0.45, fog: 0xe8b79b },
  morning: { top: 0x4f95d9, low: 0xf6dfb5, sun: 0xffe6bd, si: 2.7, hi: 1.0, dir: [0.6, 0.75, 0.3], glow: 0.05, fog: 0xe6d6b4 },
  noon: { top: 0x3d8ad6, low: 0xcfe6f2, sun: 0xfff4dd, si: 3.0, hi: 1.05, dir: [0.2, 1, 0.25], glow: 0, fog: 0xd4e2e4 },
  afternoon: { top: 0x4a86c9, low: 0xf5d9a0, sun: 0xffdc9c, si: 2.7, hi: 0.95, dir: [-0.55, 0.7, 0.35], glow: 0.05, fog: 0xe3cc9e },
  sunset: { top: 0x45508f, low: 0xff9a5c, sun: 0xff9d55, si: 2.3, hi: 0.8, dir: [-0.85, 0.32, 0.3], glow: 0.55, fog: 0xd99475 },
  dusk: { top: 0x252a55, low: 0xc7755f, sun: 0xd98b72, si: 1.1, hi: 0.75, dir: [-0.8, 0.3, -0.3], glow: 0.8, fog: 0x9b7466 },
  night: { top: 0x050a1f, low: 0x25325c, sun: 0x8fa8e8, si: 1.0, hi: 0.85, dir: [0.35, 0.8, -0.4], glow: 1, fog: 0x1c2544 },
};

export const STORY = {
  intro: { chapter: 'Prologue', speaker: 'Santa', portrait: '🎅🏾', title: 'Harmattan Trouble', text: "Eii! Harmattan wind don scatter the Christmas gifts across Accra. The sleigh can't land for the busy streets.", next: 'Next' },
  mechanic: { chapter: 'Prologue', speaker: 'Auntie Ama (Mechanic)', portrait: '👩🏾‍🔧', title: 'Borrow the Aboboyaa', text: 'Take my aboboyaa, Santa. If you move smart and brake early, we go save Bronya for everybody.', next: 'Start' },
  level2: { chapter: 'Level 2', speaker: 'Kojo', portrait: '👦🏾', title: 'Text From Kojo', text: 'Santa please! The gifts dey mix up. And watch that man with the sack — he dey grab presents!', next: 'Go' },
  level4: { chapter: 'Level 4', speaker: 'Auntie Ama', portrait: '👩🏾‍🔧', title: 'Market Rush', text: 'Sand don cover some of the road. Your tyres go slide, so slow down before turns.', next: 'Go' },
  level7: { chapter: 'Finale', speaker: 'Santa', portrait: '🎅🏾', title: 'Christmas Eve', text: 'One last run. Deliver the gifts and make the whole town light up!', next: 'Deliver' },
};
