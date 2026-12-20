// Escape, loss of pointer lock and leaving fullscreen all pause. Only an
// explicit action in the menu can resume or capture the mouse again.
const fine = matchMedia('(pointer: fine)');
const root = document.documentElement;
const request = root.requestFullscreen ?? root.webkitRequestFullscreen;
const exit = document.exitFullscreen ?? document.webkitExitFullscreen;
const supported = (document.fullscreenEnabled ?? document.webkitFullscreenEnabled) && request && exit;
if (supported) for (const el of document.querySelectorAll('[data-fullscreen]')) el.hidden = false;

const fullscreenElement = () => document.fullscreenElement ?? document.webkitFullscreenElement ?? null;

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
    message = q('#pause-msg'),
    fullscreen = q('#pause-fullscreen');
  const listeners = new Set();
  let loaded = false,
    failed = false,
    recovering = false,
    paused = false;
  let locked = document.pointerLockElement === canvas,
    full = Boolean(fullscreenElement());
  const current = () => (failed ? 'failed' : paused ? 'paused' : loaded ? 'running' : 'loading');
  let shown = current();
  game.dataset.state = shown;

  function labelFullscreen() {
    fullscreen.textContent = full ? 'Exit fullscreen' : 'Enter fullscreen';
  }
  async function toggleFullscreen() {
    try {
      // Two F presses can finish before the browser delivers either change event.
      if (fullscreenElement()) {
        full = true;
        await exit.call(document);
      } else await request.call(root);
      syncFullscreen();
    } catch {
      if (paused && !failed) {
        message.textContent = 'Fullscreen is unavailable in this window.';
        message.hidden = false;
      }
    }
  }
  labelFullscreen();
  if (supported) fullscreen.onclick = toggleFullscreen;

  function emit(recoveryChanged = false) {
    const next = current();
    if (next === shown && !recoveryChanged) return;
    shown = game.dataset.state = next;
    for (const fn of listeners) fn(next);
  }
  function open() {
    if (document.pointerLockElement) document.exitPointerLock();
    if (!dialog.open) dialog.showModal();
    q(failed || recovering ? '#menu' : '#resume').focus();
  }
  function pause() {
    if (paused || failed) return;
    paused = true;
    title.textContent = loaded ? 'Paused' : 'Loading paused';
    open();
    emit();
  }
  // Only a direct gesture can restore pointer lock.
  function resume(gesture) {
    if (!paused || failed || recovering || document.hidden) return;
    paused = false;
    message.hidden = true;
    dialog.close();
    if (loaded && gesture) lockPointer(canvas);
    canvas.focus({ preventScroll: true });
    emit();
  }

  addEventListener(
    'keydown',
    (e) => {
      if (e.code === 'KeyF') {
        if (
          !supported ||
          !loaded ||
          paused ||
          e.repeat ||
          e.ctrlKey ||
          e.metaKey ||
          e.altKey ||
          e.shiftKey ||
          e.defaultPrevented ||
          e.isComposing ||
          game.querySelector('.choosing-tool')
        )
          return;
        e.preventDefault();
        toggleFullscreen();
        return;
      }
      if (e.key !== 'Escape') return;
      e.preventDefault();
      pause();
    },
    true,
  );
  dialog.addEventListener('cancel', (e) => e.preventDefault());
  // Some browsers close a modal after repeated Escape without a cancellable event.
  dialog.addEventListener('close', () => {
    if (paused && !dialog.open) open();
  });
  document.addEventListener('pointerlockchange', () => {
    const now = document.pointerLockElement === canvas;
    if (locked && !now) pause();
    if (now && paused) document.exitPointerLock();
    locked = now;
  });
  function syncFullscreen() {
    const now = Boolean(fullscreenElement());
    if (full === now) return;
    if (!now) pause();
    full = now;
    labelFullscreen();
    if (!failed && !recovering) message.hidden = true;
  }
  for (const type of ['fullscreenchange', 'webkitfullscreenchange'])
    document.addEventListener(type, syncFullscreen);
  addEventListener('blur', pause);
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
      return () => listeners.delete(fn);
    },
    pause,
    resume,
    get recovering() {
      return recovering;
    },
    recover(active) {
      if (failed || recovering === active) return;
      recovering = active;
      for (const button of dialog.querySelectorAll('#resume, #undo, #clear, #pause-fullscreen'))
        button.inert = active;
      message.hidden = !active;
      if (active) {
        message.textContent = 'Restoring graphics…';
        if (!paused) return pause();
        q('#menu').focus();
      } else q('#resume').focus();
      emit(true);
    },
    start() {
      loaded = true;
      game.dataset.loaded = '';
      if (!paused) canvas.focus({ preventScroll: true });
      emit();
    },
    fail(text) {
      if (failed) return;
      failed = paused = true;
      title.textContent = 'Room unavailable';
      message.textContent = text;
      message.hidden = false;
      open();
      emit();
    },
  };
}
