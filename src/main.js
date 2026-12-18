import { initDFWSBridge } from './dfws-bridge.js';
import { SaveStore } from './storage.js';
import { AudioEngine } from './audio.js';
import { HapticsEngine } from './haptics.js';
import { Renderer3D } from './renderer3d.js';
import { GameEngine } from './game-engine.js';
import { GameUI } from './ui.js';

async function bootstrap() {
  const response = await fetch('./data/game-data.json');
  const gameData = await response.json();

  const store = new SaveStore(gameData);
  const audio = new AudioEngine();
  audio.setPrefs(store.state.prefs);

  const haptics = new HapticsEngine();
  haptics.setEnabled(store.state.prefs.hapticsEnabled);

  const canvas = document.getElementById('game-canvas');
  const renderer = new Renderer3D(canvas);

  const dfws = await initDFWSBridge({
    onThemeSync: (themeInfo) => renderer.setThemeInfo(themeInfo)
  });

  let ui = null;
  const engine = new GameEngine({
    gameData,
    store,
    audio,
    haptics,
    renderer,
    onStateChange: (nextState) => ui?.syncState(nextState),
    onEvent: (ev) => ui?.handleEngineEvent(ev)
  });

  ui = new GameUI({
    gameData,
    store,
    engine,
    audio,
    haptics,
    dfws
  });

  // Opt-in debug handle for local QA (?debug=1). Never exposed in normal play.
  if (new URLSearchParams(window.location.search).has('debug')) {
    window.__dfw = { engine, store, renderer, audio, ui };
  }

  window.addEventListener('resize', () => renderer.resize());

  let lastTime = performance.now();
  function frame(now) {
    const dt = (now - lastTime) / 1000;
    lastTime = now;
    engine.update(dt);
    if (engine.state !== 'menu' && engine.state !== 'paused' && engine.state !== 'gameover') {
      ui.updateHud(engine.getHudSnapshot());
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  // Register Service Worker on web (skip inside Capacitor native container)
  if ('serviceWorker' in navigator && !window.Capacitor?.isNativePlatform?.()) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
}

bootstrap();
