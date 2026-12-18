import { createAudio } from './game/audio.js';
import { createFoyer } from './game/foyer.js';
import { readyWithin } from './game/apartment-load.js';
import { createPause, lockPointer } from './game/pause.js';

const lobby = document.querySelector('#lobby');
const game = document.querySelector('#game');
const help = document.querySelector('#help');
const sound = document.querySelector('#sound');
const loading = document.querySelector('#start');
const canvas = game.querySelector('canvas');

if (location.hash) history.replaceState(history.state, '', location.pathname + location.search);
document.querySelector('#how-to').onclick = () => help.showModal();
help.querySelector('.close').onclick = () => help.close();
help.addEventListener('click', (event) => {
  if (event.target !== help) return;
  const { left, right, top, bottom } = help.getBoundingClientRect();
  const { clientX: x, clientY: y } = event;
  if (x < left || x > right || y < top || y > bottom) help.close();
});

const foyer = createFoyer(lobby);
document.querySelector('#quick-play').onclick = async (event) => {
  if (lobby.inert) return;
  // Browser permissions are tied to this click. Ask before the first await.
  const audio = createAudio(sound);
  audio.unlock();
  game.hidden = false;
  document.body.classList.replace('in-lobby', 'in-game');
  document.querySelector('#world-name').textContent = document.title;
  const enabled = sound.getAttribute('aria-pressed') === 'true';
  history.replaceState({ sound: enabled }, '', location.href);
  history.pushState({ playing: true, sound: enabled }, '', location.href);
  window.scrollTo(0, 0);

  const pause = createPause(game);
  pause.listen((state) => audio.setPaused(state !== 'running'));
  canvas.focus({ preventScroll: true });
  lockPointer(canvas);
  function backToMenu() {
    audio.setPaused(true);
    history.replaceState({ sound: sound.getAttribute('aria-pressed') === 'true' }, '', location.href);
    location.reload();
  }
  document.querySelector('#menu').onclick = backToMenu;
  addEventListener('popstate', backToMenu);

  try {
    await foyer(event, audio, loading);
    const { launch } = await readyWithin(import('./game/session.js'));
    await launch(audio, pause);
    pause.start();
    if (document.hidden) pause.pause();
  } catch (error) {
    console.error('Could not load the apartment', error);
    loading.textContent = '';
    pause.fail('Could not load Rage Room. Check your connection and that your browser supports WebGL 2.');
  }
};
