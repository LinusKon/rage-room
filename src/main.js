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

const foyer = createFoyer(lobby);
document.querySelector('#quick-play').onclick = async (event) => {
  if (lobby.inert || document.hidden) return;
  // Probe the actual game canvas before any room fetches or input capture.
  // Three reuses this context and sizes it to the full buffer when ready.
  if (!graphicsContext(canvas, { alpha: true, powerPreference: 'high-performance' })) {
    unavailable.showModal();
    return;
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
    await foyer(event, audio, loading);
    await startup.checkpoint();
    const { launch } = await readyWithin(import('./game/session.js'), startup);
    await launch(audio, pause, startup);
    await startup.checkpoint();
    pause.start();
  } catch (error) {
    if (startup.signal.aborted) return;
    startup.abort();
    console.error('Could not load the apartment', error);
    loading.textContent = '';
    pause.fail('Could not load Rage Room. Check your connection and that your browser supports WebGL 2.');
  }
};
