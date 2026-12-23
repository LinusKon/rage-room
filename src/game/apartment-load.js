import {progressText} from '../christmas/loading.js';
export function loadingStep(text) {
  const step = document.querySelector('#game[data-recovering] #graphics-progress') ??
    document.querySelector('#start .room-step');
  if (step) step.textContent=progressText(step.lang,text);
}

// Recovery disables Resume, so it must be able to run behind the pause menu.
function blocked(pause) {
  return document.hidden || (pause?.state === 'paused' && !pause.recovering);
}

function onChange(pause, fn) {
  const off = pause?.listen(fn);
  document.addEventListener('visibilitychange', fn);
  return () => {
    off?.();
    document.removeEventListener('visibilitychange', fn);
  };
}

// One budget across geometry, downloads, decoders and graphics. Yield to the
// event loop, not just the next microtask. Paused work needs no polling.
export function createStartup(pause) {
  const controller = new AbortController();
  const { signal } = controller;
  let start = performance.now();
  async function checkpoint(local, delay = 0) {
    for (;;) {
      signal.throwIfAborted();
      local?.throwIfAborted();
      const suspended = blocked(pause);
      if (!suspended && !delay && performance.now() - start < 6) return;
      // Avoid the nested timer clamp when yielding a busy construction pass.
      if (!suspended && !delay && globalThis.scheduler?.yield) {
        await globalThis.scheduler.yield();
        start = performance.now();
        continue;
      }
      await new Promise((resolve) => {
        const off = suspended ? onChange(pause, wake) : null;
        const timer = suspended ? null : setTimeout(wake, delay);
        signal.addEventListener('abort', wake);
        local?.addEventListener('abort', wake);
        function wake() {
          off?.();
          clearTimeout(timer);
          signal.removeEventListener('abort', wake);
          local?.removeEventListener('abort', wake);
          resolve();
        }
      });
      delay = 0;
      start = performance.now();
    }
  }
  return { signal, pause, abort: () => controller.abort(), checkpoint };
}

// Count inactivity, not elapsed download time. A slow connection making
// progress or a suspended tab must not lose a nearly complete room.
export function idleTimer(ms, expire, startup) {
  const pause = startup?.pause;
  let timer, last;
  function touch() {
    last = performance.now();
  }
  function check() {
    const left = ms - (performance.now() - last);
    if (left > 0) timer = setTimeout(check, left);
    else expire();
  }
  function resume() {
    clearTimeout(timer);
    touch();
    if (!blocked(pause)) timer = setTimeout(check, ms);
  }
  const off = onChange(pause, resume);
  resume();
  return {
    touch,
    stop() {
      clearTimeout(timer);
      off();
    },
  };
}

// Module imports and driver callbacks have no native cancellation deadline.
export async function readyWithin(pending, startup) {
  const signal = startup?.signal;
  let timer, cancel, result;
  const limit = new Promise((_, reject) => {
    cancel = () => reject(signal.reason);
    if (signal?.aborted) return cancel();
    signal?.addEventListener('abort', cancel);
    timer = idleTimer(120_000, () => reject(new Error('Room start timed out')), startup);
  });
  try {
    result = await Promise.race([pending, limit]);
  } finally {
    timer?.stop();
    signal?.removeEventListener('abort', cancel);
  }
  if (startup) await startup.checkpoint();
  return result;
}

// Retry just the stalled or interrupted static GET once, including a body
// that stops arriving after successful headers. Never replay a game action.
export async function roomAsset(url, consume, batch, startup) {
  for (let attempt = 0; ; attempt++) {
    if (startup) await startup.checkpoint(batch);
    startup?.signal.throwIfAborted();
    batch?.throwIfAborted();
    const controller = new AbortController();
    const sources = [controller.signal];
    if (batch) sources.push(batch);
    if (startup) sources.push(startup.signal);
    const signal = sources.length === 1 ? controller.signal : AbortSignal.any(sources);
    const timer = idleTimer(15_000, () => controller.abort(), startup);
    try {
      const response = await fetch(url, { signal, cache: attempt ? 'reload' : 'default' });
      if (!response.ok) {
        if (attempt || ![408, 502, 503, 504].includes(response.status))
          throw new Error(`Apartment asset: HTTP ${response.status}`);
        await response.body?.cancel();
      } else {
        timer.touch();
        if (startup) await startup.checkpoint(signal);
        signal.throwIfAborted();
        const body = response.body.pipeThrough(new TransformStream({
          transform(chunk, output) {
            // Backpressure also stops a mesh decompressor already in flight.
            if (startup && blocked(startup.pause)) {
              return startup.checkpoint(signal).then(() => output.enqueue(chunk));
            }
            timer.touch();
            output.enqueue(chunk);
          },
        }));
        const value = await consume(new Response(body, { headers: response.headers }));
        if (startup && blocked(startup.pause)) await startup.checkpoint(signal);
        signal.throwIfAborted();
        return value;
      }
    } catch (error) {
      startup?.signal.throwIfAborted();
      batch?.throwIfAborted();
      if (attempt || (!controller.signal.aborted && !(error instanceof TypeError))) throw error;
    } finally {
      timer.stop();
    }
    loadingStep('Reconnecting…');
  }
}
