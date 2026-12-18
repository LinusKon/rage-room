// A one-shot renderer, not a realtime sequencer. Keep the worker self-contained
// so the menu needs neither a second download nor a running audio context.
function pressRecord(rate) {
  const step = rate * 73 / (6 * 64); // 292 frames at 24 fps, four bars per flight
  const length = 192 * step;
  const left = new Float32Array(length), right = new Float32Array(length);
  const room = new Float32Array(length), voice = new Float32Array(3 * rate);
  const radians = 2 * Math.PI / rate;
  const pitch = note => 440 * 2 ** ((note - 69) / 12);
  let seed = 0x72524d;
  function noise() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2147483648 - 1;
  }

  // One shared strike buffer. Each mode is a damped oscillator; the decay
  // parameter is time to -60 dB, not the length of the key press.
  let count;
  function strike(seconds) {
    count = Math.round(seconds * rate);
    voice.fill(0, 0, count);
  }
  function mode(hz, level, seconds) {
    const limit = Math.min(count, Math.round(seconds * rate));
    const r = Math.exp(-6.908 / (seconds * rate));
    const a = 2 * r * Math.cos(hz * radians), b = r * r;
    let prev = 0, now = level * Math.sin(hz * radians);
    for (let i = 1; i < limit; i++) {
      voice[i] += now;
      const next = a * now - b * prev;
      prev = now;
      now = next;
    }
  }
  function print(at, gain, pan, attack, release, send = 0) {
    const l = Math.sqrt(1 - pan), r = Math.sqrt(1 + pan);
    const rise = 1 / (rate * attack), fall = 1 / (rate * release);
    let j = (length + Math.round(at * step)) % length;
    for (let i = 0; i < count; i++) {
      const value = voice[i] * gain * Math.min(1, i * rise, (count - i) * fall);
      left[j] += value * l;
      right[j] += value * r;
      room[j] += value * send;
      if (++j === length) j = 0;
    }
  }

  function keys(at, notes, hold, weight) {
    for (let n = 0; n < notes.length; n++) {
      const f = pitch(notes[n]);
      const touch = weight * (.94 + .06 * noise());
      strike(hold * step / rate + .21);
      // Soft pickup, a slightly sharp tine, and a hammer that dies before
      // the first eighth. Roll the voicing bottom-up, not on a common grid.
      mode(f, .8, 5.1);
      mode(f * 1.003, .34, 3.7);
      mode(f * 2.002, .25 * touch, 1.6);
      mode(f * 3.01, .12, .73);
      mode(f * 6.98, .23 * touch, .25);
      mode(f * 11.76, .08 * touch, .1);
      print(at + .09 + .041 * n + .025 * noise(), .058 * touch, n * .27 - .4, .009, .21, .42);
    }
  }

  // The cup's short, hollow knock and the split ringing modes of the glass
  // trade halves of the phrase from opposite sides of the picture.
  function rim(at, note, weight, glass = false) {
    const f = pitch(note);
    strike(glass ? 2.55 : 1.36);
    mode(f, .85, glass ? 2.55 : 1.36);
    mode(f + (glass ? 2.3 : 5.4), .35, glass ? 1.9 : .82);
    mode(f * (glass ? 2.66 : 2.23), .32, glass ? .83 : .36);
    mode(f * (glass ? 4.87 : 3.72), .19, glass ? .43 : .14);
    mode(f * 6.23, .14, .085);
    mode(1370 + noise() * 140, .41, .038);
    print(at + .024 * noise(), .117 * weight, glass ? .42 : -.33, .0018, .025, .91);
  }
  function bass(at, note, hold, weight = 1) {
    const f = pitch(note);
    strike(hold * step / rate);
    mode(f, 1, 9);
    mode(f * 2, .31, 5.1);
    mode(f * 3, .15, 2.6);
    mode(f * 4, .075, 1.3);
    print(at + .14, .117 * weight, 0, .045, .115);
  }
  function kick(at, weight) {
    strike(.43);
    let phase = 0, hz = 139, amp = 1.1;
    const sweep = Math.exp(-1 / (.017 * rate)), decay = Math.exp(-1 / (.105 * rate));
    for (let i = 0; i < count; i++) {
      phase += (48 + hz) * radians;
      voice[i] = amp * (Math.sin(phase) + .15 * Math.sin(2 * phase));
      hz *= sweep;
      amp *= decay;
    }
    mode(710, .23, .029);
    print(at, .256 * weight, 0, .0015, .05);
  }
  function brush(at, weight, snare, open = false) {
    strike(snare ? .26 : open ? .22 : .085);
    let last = 0, low = 0, amp = 1;
    const decay = Math.exp(-5.2 / count);
    for (let i = 0; i < count; i++) {
      const white = noise();
      low += .32 * (white - low);
      voice[i] = (snare ? low * 2.3 - .54 * last : white - last) * amp;
      last = white;
      amp *= decay;
    }
    if (snare) {
      mode(194, .91, .23);
      mode(327, .38, .13);
      mode(913, .35, .072);
      print(at + .093, .123 * weight, -.045, .0014, .025, .12);
    } else {
      mode(5164, .29, .037);
      mode(7110, .31, .052);
      print(at + .04 + .034 * noise(), .033 * weight, open ? -.39 : .24, .002, .018);
    }
  }

  // Sixteenths. Odd ticks sit late; the backbeat leans back independently.
  // The middle pass opens up, then the floor drops out under the last call.
  const fSharp = [45, 52, 56, 61], d = [45, 50, 54, 64];
  const a = [45, 52, 59, 61], b = [45, 50, 54, 61], e = [47, 52, 56, 61];
  const chords = [fSharp, d, a, e, fSharp, d, b, e, d, b, fSharp, e];
  const roots = [30, 38, 37, 28, 30, 38, 35, 28, 38, 35, 37, 28];
  const kicks = [[0, 6, 10], [0, 7, 10, 14], [0, 3, 9], [0, 6, 11]];
  for (let bar = 0; bar < chords.length; bar++) {
    const tick = n => 16 * bar + n + (n % 2 ? .145 : 0);
    const sparse = bar === 8 || bar === 9;
    const phrase = bar % 4, root = roots[bar], chord = chords[bar];
    keys(tick(0), chord, sparse ? 12 : 6.7, 1);
    if (!sparse) keys(tick([10, 9, 11, 8][phrase]), chord.slice(1), phrase === 3 ? 4.8 : 2.6, .65);
    if (bar === 5 || bar === 10) keys(tick(14), [52, 61], 1, .46);

    if (bar !== 8) {
      bass(tick(0), root, phrase === 2 ? 7.9 : 5.4);
      const answer = [9, 7, 9, 6][phrase];
      bass(tick(answer), root, bar === 11 ? 4 : 5, .8);
      if (bar === 1 || bar === 5) bass(tick(14), 33, 1.7, .65);
      if (bar === 3 || bar === 7) bass(tick(13), 35, 2.5, .7);
    }
    if (!sparse) {
      for (const hit of kicks[phrase]) kick(tick(hit), hit ? .78 : 1);
      brush(tick(4), .93, true);
      if (bar !== 11) brush(tick(12), 1, true);
      if (bar === 2 || bar === 6) brush(tick(15), .26, true);
    } else if (bar === 9) {
      kick(tick(0), .74);
      brush(tick(12), .65, true);
    }
    for (let n = 0; n < 16; n += 2) {
      if ((sparse && n % 4 === 0) || (bar === 11 && n >= 10)) continue;
      brush(tick(n), (n % 4 ? .81 : .39) + .09 * noise(), false, n === 14 && phrase === 1);
    }
    if (bar >= 4 && bar < 8) {
      brush(tick(3), .34, false);
      brush(tick(11), .49, false);
      if (bar === 7) brush(tick(15), .3, false);
    }
  }

  // Double tap, falling third, leap. Leave the last beat to the reflections.
  for (const start of [0, 64, 128]) {
    rim(start + 2, 73, .95);
    rim(start + 5.15, 73, .48);
    rim(start + 6, 69, .83);
    rim(start + 10, 78, .78, true);
    rim(start + 16, 76, .68, true);
    rim(start + 22, start === 128 ? 71 : 73, .83);
  }
  rim(34, 71, .89);
  rim(37.15, 71, .47);
  rim(38, 69, .73);
  rim(44, 76, .75, true);
  rim(54, 68, .66);
  rim(56, 71, .6, true);
  rim(91.15, 69, .5);
  rim(94, 71, .8);
  rim(98, 78, .8, true);
  rim(104, 76, .59, true);
  rim(106, 74, .63);
  rim(112, 71, .81);
  rim(118, 68, .58);
  rim(124, 76, .43, true);
  rim(162, 73, .93);
  rim(165.15, 73, .43);
  rim(166, 69, .78);
  rim(170, 76, .7, true);
  rim(178, 71, .68);
  rim(182, 68, .56);
  rim(184, 66, .69, true);

  // Damped, orthogonal four-line room. Prime the delay lines with the end
  // of the record, including the two tempo-locked reflections, before zero.
  const lines = [1493, 1801, 2081, 2383].map(n => new Float32Array(n));
  const [u, v, w, x] = lines;
  let p = 0, q = 0, s = 0, t = 0, a0 = 0, a1 = 0, a2 = 0, a3 = 0;
  for (let i = -3 * rate; i < length; i++) {
    const j = i < 0 ? i + length : i;
    const first = room[(j + length - 3 * step) % length];
    const second = room[(j + length - 6 * step) % length];
    const input = room[j] + .32 * first + .14 * second;
    a0 += .41 * (u[p] - a0);
    a1 += .41 * (v[q] - a1);
    a2 += .41 * (w[s] - a2);
    a3 += .41 * (x[t] - a3);
    u[p] = input + .404 * (a0 + a1 + a2 + a3);
    v[q] = input + .404 * (a0 - a1 + a2 - a3);
    w[s] = input + .404 * (a0 + a1 - a2 - a3);
    x[t] = input + .404 * (a0 - a1 - a2 + a3);
    if (++p === u.length) p = 0;
    if (++q === v.length) q = 0;
    if (++s === w.length) s = 0;
    if (++t === x.length) t = 0;
    if (i >= 0) {
      left[i] += .22 * second + .156 * (a0 + a2);
      right[i] += .27 * first + .156 * (a1 + a3);
    }
  }
  postMessage([left, right], [left.buffer, right.buffer]);
}

export async function renderMenuScore(signal) {
  signal?.throwIfAborted();
  const sampleRate = 48000;
  const url = URL.createObjectURL(new Blob(['(', pressRecord.toString(), `)(${sampleRate})`], {type: 'text/javascript'}));
  let worker, abort;
  try {
    worker = new Worker(url);
    const [left, right] = await new Promise((resolve, reject) => {
      abort = () => reject(signal.reason);
      signal?.addEventListener('abort', abort, {once: true});
      worker.onerror = event => reject(new Error(event.message));
      worker.onmessage = event => resolve(event.data);
    });
    const buffer = new AudioBuffer({numberOfChannels: 2, length: left.length, sampleRate});
    buffer.copyToChannel(left, 0);
    buffer.copyToChannel(right, 1);
    return buffer;
  } finally {
    signal?.removeEventListener('abort', abort);
    worker?.terminate();
    URL.revokeObjectURL(url);
  }
}
