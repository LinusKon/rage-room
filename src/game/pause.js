// Escape can arrive as both a key press and loss of fullscreen or pointer lock.
// Count these as a single request to pause, not an immediate resume.
const ECHO = 450;
const fine = matchMedia('(pointer: fine)');
let refused = false;

const fullscreenElement = () => document.fullscreenElement ?? document.webkitFullscreenElement ?? null;

// Call on a user gesture. Without fullscreen support the game still fills the viewport.
export function enterFullscreen() {
  const root = document.documentElement;
  if (refused || fullscreenElement()) return;
  try {
    if (root.requestFullscreen)
      root.requestFullscreen({ navigationUI: 'hide' }).catch(() => {
        refused = true;
      });
    else root.webkitRequestFullscreen?.();
  } catch {
    refused = true;
  }
}

export function lockPointer(canvas) {
  if (!fine.matches || !canvas.requestPointerLock || document.pointerLockElement === canvas) return;
  try {
    canvas.requestPointerLock()?.catch?.(() => {});
  } catch {
    /* The next click in the room will try again. */
  }
}

export function createPause(game) {
  const q = (s) => game.querySelector(s);
  const dialog = q('#pause-menu'),
    canvas = q('canvas'),
    title = q('#pause-title'),
    message = q('#pause-msg');
  const listeners = new Set();
  let loaded = false,
    failed = false,
    paused = false,
    since = 0;
  let locked = document.pointerLockElement === canvas,
    full = Boolean(fullscreenElement());
  const current = () => (failed ? 'failed' : paused ? 'paused' : loaded ? 'running' : 'loading');
  let shown = current();
  game.dataset.state = shown;

  function emit() {
    const next = current();
    if (next === shown) return;
    shown = game.dataset.state = next;
    for (const fn of listeners) fn(next);
  }
  function open() {
    if (document.pointerLockElement) document.exitPointerLock();
    if (!dialog.open) dialog.showModal();
    q(failed ? '#menu' : '#resume').focus({ preventScroll: true });
  }
  function pause() {
    if (paused || failed) return;
    paused = true;
    since = performance.now();
    open();
    emit();
  }
  // A click or key press can restore fullscreen and pointer lock without a second gesture.
  function resume(gesture) {
    if (!paused || failed) return;
    paused = false;
    dialog.close();
    if (gesture) {
      enterFullscreen();
      lockPointer(canvas);
    }
    canvas.focus({ preventScroll: true });
    emit();
  }
  const echo = () => performance.now() - since < ECHO;

  addEventListener(
    'keydown',
    (e) => {
      if (e.key !== 'Escape' || game.querySelector('.choosing-tool')) return;
      // Do not dismiss a new menu on a repeated Escape.
      if (paused) {
        if (e.repeat || echo() || failed) e.preventDefault();
        return;
      }
      e.preventDefault();
      pause();
    },
    true,
  );
  dialog.addEventListener('cancel', (e) => {
    e.preventDefault();
    if (!echo()) resume(false);
  });
  // Some browsers close a modal after repeated Escape without a cancellable event.
  dialog.addEventListener('close', () => {
    if (!paused) return;
    if (failed || echo()) open();
    else resume(false);
  });
  document.addEventListener('pointerlockchange', () => {
    const now = document.pointerLockElement === canvas;
    if (locked && !now) pause();
    if (now && paused) document.exitPointerLock();
    locked = now;
  });
  for (const type of ['fullscreenchange', 'webkitfullscreenchange'])
    document.addEventListener(type, () => {
      const now = Boolean(fullscreenElement());
      // The Esc that only left fullscreen during the pause must not also resume the game.
      if (full && !now) {
        if (paused) since = performance.now();
        else pause();
      }
      full = now;
    });
  addEventListener('blur', () => {
    if (loaded) pause();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) pause();
  });
  q('#pause').onclick = pause;
  q('#resume').onclick = () => resume(true);

  return {
    get state() {
      return current();
    },
    listen(fn) {
      listeners.add(fn);
    },
    pause,
    resume,
    start() {
      loaded = true;
      game.dataset.loaded = '';
      if (!paused) canvas.focus({ preventScroll: true });
      emit();
    },
    fail(text) {
      if (failed) return;
      failed = paused = true;
      since = performance.now();
      title.textContent = 'Room unavailable';
      message.textContent = text;
      message.hidden = false;
      open();
      emit();
    },
  };
}
