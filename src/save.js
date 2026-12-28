const KEY = 'santaride_save_v1';

const defaults = () => ({
  version: 3,
  seenTutorial: false,
  seenStoryIntro: false,
  skipAllStory: false,
  coins: 0,
  xp: 0,
  unlockedLevel: 1,
  stars: {},
  bestScore: {},
  settings: {
    masterVolume: 0.8, musicVolume: 0.6, sfxVolume: 0.9, muted: false,
    graphics: '', showFps: false, touchControls: 'auto', controlSize: 'normal',
    steeringSensitivity: 1, cameraDistance: 1,
    assist: false, reduceMotion: false, bigText: false, colorBlind: false, snowfall: true,
  },
});

function load() {
  try {
    const p = JSON.parse(localStorage.getItem(KEY) || '{}');
    const d = defaults();
    return { ...d, ...p, settings: { ...d.settings, ...p.settings }, stars: { ...p.stars }, bestScore: { ...p.bestScore } };
  } catch {
    return defaults();
  }
}

export const save = load();
export const persist = () => {
  try { localStorage.setItem(KEY, JSON.stringify(save)); } catch { /* storage blocked */ }
};
export const resetSave = () => {
  Object.assign(save, defaults());
  persist();
};
