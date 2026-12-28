import { LEVELS } from './config.js';
import { save, persist, resetSave } from './save.js';
import { unlockAudio, applyVolumes } from './audio.js';
import { press, consume } from './input.js';
import { setQuality, suggestedQuality } from './gfx.js';
import { weather } from './fx.js';
import { net } from './net.js';
import * as ui from './ui.js';
import * as game from './game.js';

const { $ } = ui;
const on = (id, fn) => $(id).addEventListener('click', fn);

function applySettings() {
  const s = save.settings;
  applyVolumes();
  setQuality(s.graphics);
  weather.set(s.snowfall);
  document.body.classList.toggle('bigText', s.bigText);
  document.body.dataset.controls = s.controlSize;
  $('fps').hidden = !s.showFps;
  if (!$('touchControls').hidden || !$('hud').hidden) ui.playing(true);
}

// every [data-setting] control maps straight onto save.settings
for (const input of document.querySelectorAll('[data-setting]')) {
  const key = input.dataset.setting;
  input.addEventListener('input', () => {
    save.settings[key] = input.type === 'checkbox' ? input.checked : input.type === 'range' ? Number(input.value) : input.value;
    persist();
    applySettings();
  });
}
function syncSettings() {
  for (const input of document.querySelectorAll('[data-setting]')) {
    const v = save.settings[input.dataset.setting];
    if (input.type === 'checkbox') input.checked = !!v;
    else input.value = v;
  }
}

addEventListener('pointerdown', unlockAudio);
addEventListener('keydown', unlockAudio);

on('playStoryBtn', () => {
  unlockAudio();
  const go = () => (save.seenTutorial ? game.startLevel(save.unlockedLevel) : game.startTutorial());
  if (save.seenStoryIntro) return go();
  save.seenStoryIntro = true;
  persist();
  game.story(['intro', 'mechanic'], go);
});
on('freeRideBtn', () => game.startFreeRide());
on('levelSelectBtn', () => { ui.levelGrid((i) => game.startLevel(i)); ui.show('levelsOverlay'); });
on('howToBtn', () => ui.show('howToOverlay'));
on('tutorialBtn', () => game.startTutorial());
let settingsReturn = 'menuOverlay';
on('settingsBtn', () => { settingsReturn = 'menuOverlay'; syncSettings(); ui.show('settingsOverlay'); });
on('pauseSettingsBtn', () => { settingsReturn = 'pauseOverlay'; syncSettings(); ui.show('settingsOverlay'); });
on('settingsBackBtn', () => ui.show(settingsReturn));
on('resetProgressBtn', () => {
  if (!confirm('Reset progress, coins, stars and settings on this device?')) return;
  resetSave();
  syncSettings();
  applySettings();
  ui.refreshMenu();
});
on('friendsBtn', () => ui.show('friendsOverlay'));
on('localVersusBtn', () => game.startVersus());
for (const b of document.querySelectorAll('[data-menu]')) b.addEventListener('click', game.toMenu);

on('storyNextBtn', () => game.storyNext(false));
on('storySkipBtn', () => game.storyNext(true));
on('storySkipAllBtn', () => game.storyNext(true, true));
on('tutorialPlayBtn', () => game.startLevel(1));
on('pauseBtn', () => press('pause'));
on('resumeBtn', () => game.togglePause(false));
on('restartLevelBtn', () => game.restart());

document.addEventListener('visibilitychange', () => { if (document.hidden) game.togglePause(true); });

for (let i = 1; i < LEVELS.length; i++) $('mpLevel').add(new Option(`${i}. ${LEVELS[i].name}`, i));
net.init();

if (!save.settings.graphics) save.settings.graphics = suggestedQuality();

applySettings();
game.toMenu();

let last = performance.now();
function loop(now) {
  const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
  last = now;
  if (consume('mute')) { save.settings.muted = !save.settings.muted; persist(); applyVolumes(); ui.message(save.settings.muted ? 'Sound off' : 'Sound on', 900); }
  game.frame(dt);
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
$('loading').remove();
