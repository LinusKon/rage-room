import { createAudio } from './game/audio.js';
import { createFoyer } from './game/foyer.js';
import { createStartup, readyWithin } from './game/apartment-load.js';
import { graphicsContext } from './game/graphics.js';
import { createPause } from './game/pause.js';

const lobby = document.querySelector('#lobby');
const game = document.querySelector('#game');
const help = document.querySelector('#help');
const unavailable = document.querySelector('#graphics-error');
const sound = document.querySelector('#sound');
const loading = document.querySelector('#start');
const canvas = game.querySelector('canvas');

if (location.hash) history.replaceState(history.state, '', location.pathname + location.search);
document.querySelector('#how-to').onclick = () => help.showModal();
help.querySelector('.close').onclick = () => help.close();
unavailable.querySelector('.close').onclick = () => unavailable.close();
help.addEventListener('click', (event) => {
  if (event.target !== help) return;
  const { left, right, top, bottom } = help.getBoundingClientRect();
  const { clientX: x, clientY: y } = event;
  if (x < left || x > right || y < top || y > bottom) help.close();
});

const acceleration = 'In Chrome, turn on “Use graphics acceleration when available” in Settings → System and relaunch Chrome.';
const problems = {
  wasm: 'WebAssembly is unavailable. Allow WebAssembly for this site or try a browser that supports it.',
  webgl: `Your browser couldn’t start WebGL 2. ${acceleration}`,
  software: `Your browser offered software rendering. To avoid overloading your CPU, the game needs a GPU. ${acceleration}`,
  unverified: `Your browser reported a performance issue and couldn’t confirm GPU acceleration. ${acceleration}`,
  reset: 'The graphics device was reset. Close other 3D tabs and try again.',
  modules: 'Couldn’t open the game files. Check your connection, then exit and reload the page.',
  assets: 'Couldn’t load the room files. Check your connection, then exit and try again.',
  room: 'Couldn’t set up the apartment. Exit and reload the page.',
  physics: 'Couldn’t start the physics simulation. Exit and reload the page.',
  graphics: 'Couldn’t prepare the graphics. Exit to the menu and try again.',
};

const foyer = createFoyer(lobby);
document.querySelector('#quick-play').onclick = async (event) => {
  if (lobby.inert || document.hidden) return;
  // The animated menu already has a checked WebGL 2 context. A static menu
  // gets a fresh probe on each Play. Never park a second context during load.
  if (!foyer.hasGraphics) {
    const probe = document.createElement('canvas');
    probe.width = probe.height = 1;
    const { gl, error } = graphicsContext(probe);
    if (error) {
      unavailable.querySelector('#graphics-message').textContent = problems[error];
      unavailable.showModal();
      return;
    }
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
  const pause = createPause(game);
  const startup = createStartup(pause);
  const audio = createAudio(sound, startup);
  audio.unlock();
  game.hidden = false;
  document.body.classList.replace('in-lobby', 'in-game');
  document.querySelector('#world-name').textContent = document.title;
  window.scrollTo(0, 0);
  canvas.focus({ preventScroll: true });
  pause.listen((state) => {
    audio.setPaused(state === 'paused' || state === 'failed');
    for (const animation of loading.getAnimations({ subtree: true })) {
      if (state === 'loading') animation.play();
      else animation.pause();
    }
  });

  const soundOn = () => sound.getAttribute('aria-pressed') === 'true';
  if (!history.state?.playing) {
    history.replaceState({ sound: soundOn() }, '');
    history.pushState({ playing: true, sound: soundOn() }, '');
  }
  function stop() {
    startup.abort();
    pause.pause();
    audio.setPaused(true);
  }
  document.querySelector('#menu').onclick = (event) => {
    event.currentTarget.disabled = true;
    stop();
    history.back();
  };
  addEventListener('popstate', () => {
    stop();
    history.replaceState({ sound: soundOn() }, '');
    location.reload();
  }, { once: true });
  addEventListener('pagehide', (event) => {
    if (event.persisted) pause.pause();
    else startup.abort();
  });

  try {
    await foyer.enter(event, audio, loading, startup);
    await startup.checkpoint();
    startup.stage = 'modules';
    const { launch } = await readyWithin(import('./game/session.js'), startup);
    await launch(audio, pause, startup);
    await startup.checkpoint();
    pause.start();
    startup.loadMeter.complete();
  } catch (error) {
    if (startup.signal.aborted) return;
    startup.abort();
    console.error('Could not load the apartment', error);
    loading.textContent = '';
    const stage = error instanceof WebAssembly.CompileError ? 'wasm' : startup.stage;
    pause.fail(problems[stage] ?? problems.room);
  }
};
