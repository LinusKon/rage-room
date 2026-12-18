export function loadingStep(text) {
  const step = document.querySelector('#start .room-step');
  if (step) step.textContent = text;
}

// Count inactivity, not elapsed download time. A slow connection making
// progress or a suspended tab must not lose a nearly complete room.
export function idleTimer(ms, expire) {
  let timer, last;
  function touch() {
    last = performance.now();
  }
  function check() {
    const left = ms - (performance.now() - last);
    if (left > 0) timer = setTimeout(check, left);
    else expire();
  }
  function visibility() {
    clearTimeout(timer);
    touch();
    if (!document.hidden) timer = setTimeout(check, ms);
  }
  document.addEventListener('visibilitychange', visibility);
  visibility();
  return {
    touch,
    stop() {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', visibility);
    },
  };
}

// Module imports and driver callbacks have no native cancellation deadline.
export async function readyWithin(pending) {
  let timer;
  const limit = new Promise((_, reject) => {
    timer = idleTimer(120_000, () => reject(new Error('Room start timed out')));
  });
  try {
    return await Promise.race([pending, limit]);
  } finally {
    timer.stop();
  }
}

// Retry just the stalled or interrupted static GET once, including a body
// that stops arriving after successful headers. Never replay a game action.
export async function roomAsset(url, consume, batch) {
  for (let attempt = 0; ; attempt++) {
    batch?.throwIfAborted();
    const controller = new AbortController();
    const signal = batch ? AbortSignal.any([batch, controller.signal]) : controller.signal;
    const timer = idleTimer(15_000, () => controller.abort());
    try {
      const response = await fetch(url, { signal, cache: attempt ? 'reload' : 'default' });
      if (!response.ok) {
        if (attempt || ![408, 502, 503, 504].includes(response.status))
          throw new Error(`Apartment asset: HTTP ${response.status}`);
        await response.body?.cancel();
      } else {
        timer.touch();
        const body = response.body.pipeThrough(new TransformStream({
          transform(chunk, output) {
            timer.touch();
            output.enqueue(chunk);
          },
        }));
        return await consume(new Response(body, { headers: response.headers }));
      }
    } catch (error) {
      if (batch?.aborted || attempt || (!controller.signal.aborted && !(error instanceof TypeError))) throw error;
    } finally {
      timer.stop();
    }
    loadingStep('Reconnecting…');
  }
}
