import test from 'node:test';
import assert from 'node:assert/strict';
import { Matrix4, PerspectiveCamera } from 'three';
import { controls } from '../src/game/controls.js';
import { createRadio } from '../src/game/radio.js';

const tracks = ['wear-and-tear', 'stud-finder', 'deadbolt', 'double-parked', 'curbside', 'drop-cloth'];
const urls = Object.fromEntries(tracks.map((id) => [id, id + '.mp3']));

function storage(t) {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const data = new Map();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key) => data.get(key),
      setItem: (key, value) => data.set(key, value),
    },
  });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'localStorage', original);
    else delete globalThis.localStorage;
  });
}

// Drive metadata, playback promises and end/error events independently, as
// when loading from a slow server and switching twice during the first seek.
function receiver() {
  const loads = [],
    requests = [];
  const media = {
    paused: true,
    load() {
      assert.ok(this.paused, 'stop the old track before replacing it');
      loads.push(this.src);
      this.readyState = this.currentTime = 0;
      this.ended = false;
      this.error = null;
    },
    play() {
      assert.ok(this.paused, 'only one play request at a time');
      this.paused = false;
      return new Promise((resolve, reject) => requests.push({ resolve, reject }));
    },
    pause() {
      this.paused = true;
    },
    metadata() {
      this.readyState = 1;
      this.onloadedmetadata();
    },
    end() {
      this.ended = true;
      this.onended();
    },
  };
  let unavailable = false;
  const radio = createRadio(media, urls, (failed) => {
    unavailable = failed;
  });
  return {
    radio,
    media,
    loads,
    requests,
    get unavailable() {
      return unavailable;
    },
  };
}

test('start loads one song; natural endings and skips wrap each station independently', async (t) => {
  storage(t);
  const { radio, media, loads, requests } = receiver();
  assert.deepEqual(loads, []);
  radio.setActive(true);
  radio.setActive(true);
  radio.select(false);
  assert.deepEqual(loads, ['wear-and-tear.mp3']);
  for (const spray of [false, true]) {
    radio.select(spray);
    const names = tracks.slice(spray ? 3 : 0, spray ? 6 : 3);
    for (const name of names) {
      assert.equal(media.src, urls[name]);
      media.metadata();
      requests.at(-1).resolve();
      await Promise.resolve();
      assert.equal(radio.status().playing, true);
      media.currentTime = 15;
      if (name === names[1]) radio.next();
      else media.end();
      assert.equal(radio.status().playing, false);
      assert.equal(radio.status().offset, 0);
    }
    assert.equal(media.src, urls[names[0]]);
  }
});

test('rapid switches preserve both cursors and discard obsolete successes, errors and ends', async (t) => {
  storage(t);
  const { radio, media, requests } = receiver();
  radio.setActive(true);
  media.metadata();
  media.currentTime = 24.75;
  radio.select(true);
  radio.next();
  media.metadata();
  media.currentTime = 8;
  radio.select(false);
  media.readyState = 1; // loadedmetadata is queued but the seek has not run
  radio.select(true);
  requests[0].resolve();
  requests[1].reject(new Error('late'));
  requests[3].resolve();
  media.onended();
  media.onerror();
  await Promise.resolve();
  assert.equal(radio.status().playing, false);
  assert.equal(media.src, 'curbside.mp3');
  media.metadata();
  assert.equal(media.currentTime, 8);
  radio.select(false);
  media.metadata();
  assert.equal(media.currentTime, 24.75);
  requests.at(-1).resolve();
  await Promise.resolve();
  const replay = receiver();
  replay.radio.setActive(true);
  assert.equal(replay.media.src, 'stud-finder.mp3');
  replay.radio.select(true);
  assert.equal(replay.media.src, 'double-parked.mp3');
});

test('pause during a pending start freezes the cursor; a muted skip waits for resume', async (t) => {
  storage(t);
  const { radio, media, requests, loads } = receiver();
  radio.setActive(true);
  media.metadata();
  media.currentTime = 9;
  radio.setActive(false);
  requests[0].resolve();
  await Promise.resolve();
  assert.ok(media.paused);
  assert.equal(radio.status().playing, false);
  radio.setActive(true);
  assert.equal(media.currentTime, 9);
  radio.setActive(false);
  radio.next();
  assert.deepEqual(loads, ['wear-and-tear.mp3']);
  radio.setActive(true);
  requests[1].reject(new Error('cancelled'));
  await Promise.resolve();
  assert.equal(media.src, 'stud-finder.mp3');
  assert.equal(radio.status().offset, 0);
});

test('an end queued at pause advances only on resume; announced titles follow fallback', (t) => {
  storage(t);
  const { radio, media, loads } = receiver();
  radio.setActive(true);
  radio.setActive(false);
  media.end();
  assert.equal(radio.status().track, 'wear-and-tear');
  radio.setActive(true);
  media.onended();
  assert.deepEqual(loads, ['wear-and-tear.mp3', 'stud-finder.mp3']);
  const titles = [];
  radio.next(({ title }) => titles.push(title));
  media.error = 'unavailable';
  media.onerror();
  assert.deepEqual(titles, ['Deadbolt', 'Wear and Tear']);
  media.end();
  media.end();
  assert.equal(media.src, 'wear-and-tear.mp3');
});

test('a gesture denial retries the same selection; missing files skip once and cannot spin', async (t) => {
  storage(t);
  const set = receiver(),
    { radio, media, requests, loads } = set;
  radio.setActive(true);
  media.paused = true;
  requests[0].reject(new DOMException('gesture', 'NotAllowedError'));
  await Promise.resolve();
  radio.setActive(true);
  assert.equal(media.src, 'wear-and-tear.mp3');
  for (let i = 1; i <= 3; i++) {
    media.error = 'file unavailable';
    media.onerror();
    requests[i].reject(new Error('same failure'));
    await Promise.resolve();
  }
  radio.setActive(true);
  assert.deepEqual(loads, ['wear-and-tear.mp3', 'stud-finder.mp3', 'deadbolt.mp3']);
  assert.ok(set.unavailable);
  radio.select(true);
  assert.equal(media.src, 'double-parked.mp3');
  assert.equal(set.unavailable, false);
  radio.select(false);
  assert.equal(set.unavailable, true);
  radio.next();
  assert.equal(media.src, 'wear-and-tear.mp3');
  assert.equal(set.unavailable, false);
});

test('only a plain R during live play changes the current song, without moving the player', (t) => {
  storage(t);
  const { radio } = receiver();
  globalThis.document = new EventTarget();
  globalThis.window = Object.assign(new EventTarget(), { matchMedia: () => ({ matches: true }) });
  t.after(() => {
    delete globalThis.window;
    delete globalThis.document;
  });
  const canvas = Object.assign(new EventTarget(), {
    style: {},
    focus() {},
    closest: () => null,
    getRootNode: () => document,
  });
  const room = { bindPose: new Matrix4(), parts: [], box: [-3, 3, -4, 2] };
  let live = true;
  const input = controls({
    canvas,
    room,
    camera: new PerspectiveCamera(),
    change() {},
    unlock() {},
    live: () => live,
    nextTrack: radio.next,
  });
  input.reset();
  input.feet.x = 1.5;
  function press(props) {
    window.dispatchEvent(Object.assign(new Event('keydown', { cancelable: true }), { code: 'KeyR' }, props));
  }
  live = false;
  press();
  live = true;
  for (const key of ['repeat', 'shiftKey', 'ctrlKey', 'metaKey', 'altKey', 'isComposing']) {
    press({ [key]: true });
    assert.equal(radio.status().track, 'wear-and-tear');
  }
  press();
  press({ repeat: true });
  assert.equal(radio.status().track, 'stud-finder');
  assert.equal(input.feet.x, 1.5);
});
