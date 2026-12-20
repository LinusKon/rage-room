import test from 'node:test';
import assert from 'node:assert/strict';
import { setImmediate as flush } from 'node:timers/promises';
import { getEventListeners } from 'node:events';
import { createStartup, readyWithin, roomAsset } from '../src/game/apartment-load.js';
import { apartmentImages, linkPrograms, watchGraphics } from '../src/game/apartment-images.js';
import { readPackedGeometry } from '../src/game/packed-geometry.js';

function clock(t) {
  const page = new EventTarget();
  page.querySelector = () => null;
  globalThis.document = page;
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'] });
  t.mock.method(performance, 'now', () => Date.now());
  t.after(() => {
    delete globalThis.document;
    assert.equal(getEventListeners(page, 'visibilitychange').length, 0);
  });
  return (ms, hidden) => {
    if (hidden !== undefined) {
      page.hidden = hidden;
      page.dispatchEvent(new Event('visibilitychange'));
    }
    t.mock.timers.tick(ms);
  };
}

const text = (response) => response.text();

function launchClock(t) {
  const advance = clock(t);
  const listeners = new Set();
  const pause = {
    state: 'loading',
    recovering: false,
    listen(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    set(state) {
      this.state = state;
      for (const fn of listeners) fn(state);
    },
    recover(active) {
      this.recovering = active;
      this.set('paused');
    },
    fail: assert.fail,
  };
  t.after(() => assert.equal(listeners.size, 0));
  return { advance, pause, startup: createStartup(pause) };
}

test('a stalled import gets a real deadline on resume; exit also interrupts unresolved imports', async (t) => {
  const { advance, pause, startup } = launchClock(t);
  const pending = new Promise(() => {});
  const stalled = readyWithin(pending, startup);
  pause.set('paused');
  advance(240_000);
  await flush();
  pause.set('loading');
  advance(120_001);
  await assert.rejects(stalled, /timed out/);

  pause.set('paused');
  const waiting = readyWithin(pending, startup);
  const loaded = readyWithin(Promise.resolve('module'), startup);
  await flush();
  startup.abort();
  await assert.rejects(waiting, { name: 'AbortError' });
  await assert.rejects(loaded, { name: 'AbortError' });
});

test('an interrupted GET retries only when both visible and resumed', async (t) => {
  const { advance, pause, startup } = launchClock(t);
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (_, { cache }) => {
    requests.push(cache);
    if (cache === 'reload') return new Response('finished');
    pause.set('paused');
    throw new TypeError('connection interrupted');
  });
  const result = roomAsset('boards', text, null, startup);
  await flush();
  assert.deepEqual(requests, ['default']);
  advance(180_000, true);
  pause.set('loading');
  await flush();
  assert.deepEqual(requests, ['default']);
  advance(0, false);
  assert.equal(await result, 'finished');
  assert.deepEqual(requests, ['default', 'reload']);
});

test('pause preserves an open response; exit cancels it and queued work without retry', async (t) => {
  const { advance, pause, startup } = launchClock(t);
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (_, { signal }) => {
    requests.push(signal);
    return new Response(new ReadableStream({
      start(controller) {
        signal.addEventListener('abort', () => controller.error(signal.reason));
      },
    }));
  });
  const active = roomAsset('wall', text, null, startup);
  await flush();
  pause.set('paused');
  const queued = roomAsset('floor', text, null, startup);
  advance(180_000);
  await flush();
  assert.equal(requests.length, 1);
  assert.equal(requests[0].aborted, false);
  startup.abort();
  await Promise.all([
    assert.rejects(active, { name: 'AbortError' }),
    assert.rejects(queued, { name: 'AbortError' }),
  ]);
  assert.equal(requests[0].aborted, true);
  assert.equal(requests.length, 1);
});

test('a pause mid-stream withholds further mesh bytes without a second download', async (t) => {
  const { advance, pause, startup } = launchClock(t);
  let bytes;
  const transfer = t.mock.method(globalThis, 'fetch', async () => new Response(new ReadableStream({
    start(controller) { bytes = controller; },
  })));
  const values = [];
  const pending = roomAsset('mesh', async (response) => {
    for await (const part of response.body) values.push(...part);
  }, null, startup);
  await flush();
  bytes.enqueue(Uint8Array.of(1));
  await flush();
  pause.set('paused');
  bytes.enqueue(Uint8Array.of(2));
  bytes.close();
  advance(180_000);
  await flush();
  assert.deepEqual(values, [1]);
  pause.set('loading');
  await pending;
  assert.deepEqual(values, [1, 2]);
  assert.equal(transfer.mock.callCount(), 1);
});

test('a pause arriving during a time-slice yield prevents the next request', async (t) => {
  const { advance, pause, startup } = launchClock(t);
  const transfer = t.mock.method(globalThis, 'fetch', async () => new Response('complete'));
  advance(20);
  const request = roomAsset('tile', text, null, startup);
  await flush();
  assert.equal(transfer.mock.callCount(), 0);
  pause.set('paused');
  advance(100);
  await flush();
  assert.equal(transfer.mock.callCount(), 0);
  pause.set('loading');
  assert.equal(await request, 'complete');
});

test('a mesh arriving during pause stays packed and its batch can be cancelled independently', async (t) => {
  const { pause, startup } = launchClock(t);
  const batch = new AbortController();
  const piece = { file: 'wall', vertices: 1, indices: 0, offset: 0 };
  const result = readPackedGeometry([piece], () => {
    pause.set('paused');
    return new ArrayBuffer(32);
  }, null, startup, batch.signal);
  await flush();
  batch.abort();
  await assert.rejects(result, { name: 'AbortError' });
  assert.equal(piece.geometry, undefined);
  assert.equal(startup.signal.aborted, false);
});

test('graphics recovery runs through pause, but waits for visibility even on a second loss', async (t) => {
  const { advance, pause, startup } = launchClock(t);
  const canvas = new EventTarget();
  const renderer = {
    domElement: canvas, getContext: () => ({ isContextLost: () => false }),
    properties: { dispose() {} },
  };
  const draws = [];
  pause.set('paused');
  const launch = watchGraphics(renderer, pause, (_, restoring) => draws.push(restoring), () => {}, startup);
  advance(180_000);
  await flush();
  assert.deepEqual(draws, []);
  advance(0, true);
  for (let i = 0; i < 2; i++) {
    canvas.dispatchEvent(new Event('webglcontextlost'));
    canvas.dispatchEvent(new Event('webglcontextrestored'));
    advance(180_000);
    await flush();
  }
  assert.deepEqual(draws, []);
  assert.ok(pause.recovering);
  advance(0, false);
  await launch;
  assert.deepEqual(draws, [false]);
  assert.equal(pause.recovering, false);
  assert.equal(pause.state, 'paused');
  startup.abort();
  assert.equal(getEventListeners(canvas, 'webglcontextrestored').length, 0);
});

test('exit interrupts an outstanding shader poll without touching earlier batches', async (t) => {
  const { startup } = launchClock(t);
  let polls = 0;
  const programs = [
    { isReady: assert.fail },
    { isReady() { polls++; return false; } },
  ];
  const compiling = linkPrograms({ info: { programs } }, new AbortController().signal, assert.fail, startup, 1);
  await flush();
  assert.equal(polls, 1);
  startup.abort();
  await assert.rejects(compiling, { name: 'AbortError' });
});

test('in-flight bitmap decodes wait for resume before uploading or requesting more', async (t) => {
  const { advance, pause, startup } = launchClock(t);
  const textures = new Map(Array.from({ length: 8 }, (_, i) => [i, 'srgb']));
  const images = apartmentImages(textures, (n) => n);
  await images.fetch(async (n) => n);
  const gate = Promise.withResolvers();
  let decoded = 0, closed = 0;
  globalThis.createImageBitmap = async (id) => {
    decoded++;
    await gate.promise;
    return { id, close() { closed++; } };
  };
  t.after(() => { delete globalThis.createImageBitmap; });
  const uploaded = new Set();
  const renderer = { initTexture(map) { uploaded.add(map.image.id); } };
  const result = images.upload(renderer, new AbortController().signal, () => {}, startup);
  await flush();
  const inFlight = decoded;
  assert.ok(inFlight > 0 && inFlight < textures.size);
  pause.set('paused');
  gate.resolve();
  advance(180_000);
  await flush();
  assert.equal(decoded, inFlight);
  assert.equal(uploaded.size, 0);
  pause.set('loading');
  await result;
  assert.deepEqual(uploaded, new Set(textures.keys()));
  assert.equal(closed, textures.size);
});

test('an interrupted colour upload releases its bitmap; retry fills every row before sampling', async (t) => {
  const { startup } = launchClock(t);
  const maps = new Map([[1, 'srgb'], [2, 'srgb']]);
  const images = apartmentImages(maps, (id) => id);
  await images.fetch(async (id) => id);
  const open = new Set(), rows = new Map();
  globalThis.createImageBitmap = async (id) => {
    const bitmap = { width: 2048, height: 1025, id, close: () => open.delete(bitmap) };
    open.add(bitmap);
    return bitmap;
  };
  t.after(() => { delete globalThis.createImageBitmap; });
  let bound, skip = 0, interrupt = true;
  const pass = new AbortController();
  const gl = {
    UNPACK_SKIP_ROWS: 3315,
    pixelStorei(key, value) { if (key === this.UNPACK_SKIP_ROWS) skip = value; },
    texSubImage2D(target, level, x, y, width, count, format, type, bitmap) {
      assert.ok(open.has(bitmap));
      assert.equal(bound, maps.get(bitmap.id));
      assert.equal(width, bitmap.width);
      assert.equal(y, skip);
      const visits = rows.get(bound);
      assert.ok(y + count <= visits.length);
      for (let j = y; j < y + count; j++) visits[j]++;
    },
    generateMipmap() {
      const visits = rows.get(bound);
      assert.ok(visits.every((n) => n === 1));
      visits.ready = true;
    },
    fenceSync: () => ({}),
    flush() {},
    clientWaitSync() {
      assert.equal(skip, 0);
      assert.equal(bound, undefined);
      if (interrupt) pass.abort();
      return 1;
    },
    isContextLost: () => false,
    deleteSync() {},
  };
  const renderer = {
    getContext: () => gl,
    capabilities: { maxTextureSize: 4096 },
    properties: { get: (map) => ({ __webglTexture: map }) },
    state: {
      bindTexture(target, handle) { bound = handle; },
      unbindTexture() { bound = undefined; },
    },
    initTexture(map) { rows.set(map, new Uint8Array(map.image.height)); },
  };
  await assert.rejects(images.upload(renderer, pass.signal, () => {}, startup), { name: 'AbortError' });
  await flush();
  assert.equal(open.size, 0);
  assert.ok([...rows.values()].some((v) => v[0] && !v.at(-1) && !v.ready));
  interrupt = false;
  await images.upload(renderer, new AbortController().signal, () => {}, startup);
  assert.equal(open.size, 0);
  for (const map of maps.values()) assert.ok(rows.get(map).ready && map.image === null);
});

test('interleaved normal uploads preserve both images and their authored blue channels', async (t) => {
  const { startup } = launchClock(t);
  const textures = new Map([[1, ''], [2, '']]);
  globalThis.createImageBitmap = async (id) => ({ id, width: 1, height: 1, close() {} });
  globalThis.VideoFrame = class {
    constructor(bitmap) {
      this.id = bitmap.id;
      this.format = 'BGRX';
    }
    async copyTo(bytes) {
      bytes.set([30 + this.id, 20 + this.id, 10 + this.id, 255]);
    }
    close() {}
  };
  t.after(() => {
    delete globalThis.createImageBitmap;
    delete globalThis.VideoFrame;
  });
  const images = apartmentImages(textures, (n) => n, new Set(textures.keys()));
  await images.fetch(async (n) => n);
  const planes = [];
  const renderer = { initTexture(map) { planes.push([...map.image.data]); } };
  await images.upload(renderer, new AbortController().signal, () => {}, startup);
  assert.deepEqual(planes.sort(), [[11, 21], [12, 22], [31], [32]]);
});

test('a slow body keeps its bytes across a long tab switch and continued progress', async (t) => {
  const advance = clock(t);
  let body;
  const transfer = t.mock.method(globalThis, 'fetch', async (_, { signal }) => new Response(new ReadableStream({
    start(controller) {
      body = controller;
      signal.addEventListener('abort', () => controller.error(signal.reason));
    },
  })));
  const result = roomAsset('room', text);
  await flush();
  advance(14_000);
  advance(180_000, true);
  advance(14_000, false);
  for (const byte of [65, 66, 67]) {
    body.enqueue(Uint8Array.of(byte));
    await flush();
    advance(14_000);
  }
  body.close();
  assert.equal(await result, 'ABC');
  assert.equal(transfer.mock.callCount(), 1);
});

test('a body stalled after headers is discarded and only that asset is fetched again', async (t) => {
  const advance = clock(t);
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (url, { signal, cache }) => {
    requests.push([url, cache]);
    if (requests.length > 1) return new Response('complete');
    return new Response(new ReadableStream({
      start(controller) {
        controller.enqueue(Uint8Array.of(65));
        signal.addEventListener('abort', () => controller.error(signal.reason));
      },
    }));
  });
  const result = roomAsset('wood', text);
  await flush();
  advance(15_001);
  assert.equal(await result, 'complete');
  assert.deepEqual(requests, [['wood', 'default'], ['wood', 'reload']]);
});

test('permanent failures do not retry or leave queued downloads running', async (t) => {
  clock(t);
  const batch = new AbortController();
  const transfer = t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 404 }));
  await assert.rejects(roomAsset('missing', text, batch.signal), /404/);
  batch.abort();
  await assert.rejects(roomAsset('queued', text, batch.signal), { name: 'AbortError' });
  assert.equal(transfer.mock.callCount(), 1);
});

test('a blocked module import eventually returns control, excluding time in the background', async (t) => {
  const advance = clock(t);
  const pending = readyWithin(new Promise(() => {}));
  advance(180_000, true);
  await flush();
  advance(120_001, false);
  await assert.rejects(pending, /timed out/);
});

test('only the newest graphics context can complete a launch or unlock play', async (t) => {
  const advance = clock(t);
  const canvas = new EventTarget(), draws = [];
  const handles = new Map(), buffers = new Set();
  const renderer = {
    domElement: canvas, getContext: () => ({ isContextLost: () => false }),
    properties: { dispose: () => handles.clear() },
  };
  let locked, failure;
  const pause = { recover(active) { locked = active; }, fail(message) { failure = message; } };
  const start = watchGraphics(renderer, pause, (signal, restoring) => {
    const draw = Promise.withResolvers();
    handles.set('paint', draw);
    buffers.add(draw);
    draws.push({ ...draw, signal, restoring });
    return draw.promise;
  }, () => buffers.clear());
  canvas.dispatchEvent(new Event('webglcontextlost'));
  assert.equal(handles.size + buffers.size, 0);
  canvas.dispatchEvent(new Event('webglcontextrestored'));
  draws[0].resolve();
  await flush();
  assert.ok(draws[0].signal.aborted && locked && !draws[1].restoring);
  draws[1].resolve();
  await start;
  assert.equal(locked, false);
  canvas.dispatchEvent(new Event('webglcontextlost'));
  canvas.dispatchEvent(new Event('webglcontextrestored'));
  assert.ok(draws[2].restoring);
  canvas.dispatchEvent(new Event('webglcontextlost'));
  draws[2].reject(new Error('old context'));
  await flush();
  assert.ok(locked && !failure);
  advance(30_001);
  assert.match(failure, /Exit/);
  assert.equal(getEventListeners(canvas, 'webglcontextrestored').length, 0);
});

test('loss during the first draw starts recovery before the delayed browser event', async (t) => {
  const { pause, startup } = launchClock(t);
  const canvas = new EventTarget();
  let lost = false, releases = 0;
  const renderer = {
    domElement: canvas, getContext: () => ({ isContextLost: () => lost }),
    properties: { dispose() {} },
  };
  const launch = watchGraphics(renderer, pause, () => {
    if (releases === 0) {
      lost = true;
      throw new Error('Graphics sync failed');
    }
  }, () => releases++, startup);
  await flush();
  assert.ok(pause.recovering);
  const delayed = new Event('webglcontextlost', { cancelable: true });
  canvas.dispatchEvent(delayed);
  assert.ok(delayed.defaultPrevented);
  assert.equal(releases, 1);
  lost = false;
  canvas.dispatchEvent(new Event('webglcontextrestored'));
  await launch;
  assert.equal(pause.recovering, false);
  assert.equal(pause.state, 'paused');
  startup.abort();
});

test('a reset loop stops rebuilding and a late restore cannot unlock the room', async (t) => {
  const { pause, startup } = launchClock(t);
  const canvas = new EventTarget(), draws = [];
  const renderer = {
    domElement: canvas, getContext: () => ({ isContextLost: () => false }),
    properties: { dispose() {} },
  };
  const launch = watchGraphics(renderer, pause, (signal) => {
    const draw = Promise.withResolvers();
    draws.push({ ...draw, signal });
    return draw.promise;
  }, () => {}, startup);
  await flush();
  for (let i = 0; i < 2; i++) {
    canvas.dispatchEvent(new Event('webglcontextlost'));
    canvas.dispatchEvent(new Event('webglcontextrestored'));
    await flush();
    assert.ok(pause.recovering && draws[i].signal.aborted);
  }
  canvas.dispatchEvent(new Event('webglcontextlost'));
  await assert.rejects(launch, /lost repeatedly/);
  canvas.dispatchEvent(new Event('webglcontextrestored'));
  for (const draw of draws) draw.resolve();
  await flush();
  assert.equal(draws.length, 3);
  assert.ok(draws.every((draw) => draw.signal.aborted));
  assert.equal(pause.state, 'paused');
  assert.equal(getEventListeners(canvas, 'webglcontextrestored').length, 0);
});

test('successful rebuilds give independent future resets a fresh recovery budget', async (t) => {
  const { pause, startup } = launchClock(t);
  const canvas = new EventTarget();
  const renderer = {
    domElement: canvas, getContext: () => ({ isContextLost: () => false }),
    properties: { dispose() {} },
  };
  let restored = 0;
  await watchGraphics(renderer, pause, (_, restoring) => {
    if (restoring) restored++;
  }, () => {}, startup);
  for (let i = 0; i < 3; i++) {
    pause.set('running');
    canvas.dispatchEvent(new Event('webglcontextlost'));
    canvas.dispatchEvent(new Event('webglcontextrestored'));
    await flush();
    assert.equal(pause.recovering, false);
    assert.equal(pause.state, 'paused');
  }
  assert.equal(restored, 3);
  startup.abort();
});

test('an unavailable GPU at startup cannot trap the loading screen', async (t) => {
  const advance = clock(t);
  const renderer = {
    domElement: new EventTarget(), getContext: () => ({ isContextLost: () => true }),
    properties: { dispose() {} },
  };
  const start = watchGraphics(renderer, null, () => assert.fail('no context'), () => {});
  advance(30_001);
  await assert.rejects(start, /did not recover/);
});

test('a slow shader can finish but polling an unresponsive one cannot keep the room loading', async (t) => {
  const advance = clock(t);
  const shader = { isReady: () => true, getUniforms: () => advance(70_000) };
  const renderer = {
    domElement: new EventTarget(), getContext: () => ({ isContextLost: () => false }),
    info: { programs: [shader] },
  };
  const launch = () => watchGraphics(renderer, null, async (signal, restoring, progress) => {
    await linkPrograms(renderer, signal, progress);
    advance(70_000);
    signal.throwIfAborted();
  });
  await launch();
  shader.isReady = () => false;
  const stalled = launch();
  advance(65_000);
  await flush();
  advance(55_001);
  await assert.rejects(stalled, /Graphics setup timed out/);
});

test('slow texture uploads remain bounded and can finish again offline', async (t) => {
  const advance = clock(t);
  const textures = new Map(Array.from({ length: 17 }, (_, i) => [i, 'srgb']));
  const images = apartmentImages(textures, (n) => n);
  await images.fetch(async (n) => new Blob([String(n)]));
  let live = 0, peak = 0;
  globalThis.createImageBitmap = async (blob) => {
    peak = Math.max(++live, peak);
    return { id: Number(await blob.text()), close() { live--; } };
  };
  t.after(() => { delete globalThis.createImageBitmap; });
  for (let pass = 0; pass < 2; pass++) {
    const uploaded = new Set();
    const renderer = {
      domElement: new EventTarget(), getContext: () => ({ isContextLost: () => false }),
      initTexture(map) {
        advance(20_000);
        uploaded.add(map.image.id);
      },
    };
    await watchGraphics(renderer, null, (signal, restoring, progress) => images.upload(renderer, signal, progress));
    assert.deepEqual(uploaded, new Set(textures.keys()));
    assert.equal(live, 0);
    assert.ok([...textures.values()].every((map) => map.image === null));
  }
  assert.ok(peak <= 3);
});
