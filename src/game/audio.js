import { isCloth } from '../physics/joints.js';
import { RESONANCE_RATE, resonanceFrames, resonate } from '../physics/instruments.js';
import riffUrl from '../../content/audio/riff.mp3?url&no-inline';
import courtyardUrl from '../../content/audio/courtyard.wav?url&no-inline';

const urls = import.meta.glob(['../../content/audio/*.wav', '!../../content/audio/courtyard.wav'], {
  eager: true,
  import: 'default',
  query: '?url&no-inline',
});

const AIR = ['air-a', 'air-b', 'air-c'];
const SPARK = ['spark-a', 'spark-b'];
const GLASS_TICKS = ['sliver-0', 'sliver-1', 'sliver-2', 'sliver-3'];
const MATERIAL = {
  unknown: { knock: ['padded-drop'], break: [], floor: ['padded-drop'], mass: 0.2 },
  wood: { floor: ['wood-thud'], mass: 1 },
  metal: { knock: ['metal-a', 'metal-b'], break: ['contact-2'], floor: ['metal-a', 'metal-b'], mass: 0.83 },
  screen: {
    knock: ['plastic-knock', 'glass-clink'],
    break: ['glass-shatter'],
    floor: ['glass-drop', 'plastic-knock'],
    mass: 0.91,
  },
  paper: {
    knock: ['paper-a', 'paper-b'],
    break: ['paper-b', 'paper-a'],
    floor: ['paper-a', 'paper-b'],
    mass: 0.17,
  },
  fabric: {
    knock: ['sofa-knock', 'padded-drop'],
    break: ['sofa-collapse'],
    floor: ['padded-drop', 'sofa-knock'],
    mass: 0.68,
  },
  plastic: {
    knock: ['plastic-knock'],
    break: ['plastic-crack'],
    floor: ['plastic-knock', 'contact-1'],
    mass: 0.49,
  },
  glass: { knock: ['glass-clink'], break: ['glass-shatter'], floor: GLASS_TICKS, mass: 0.43 },
  ceramic: { knock: ['glass-clink'], break: ['glass-drop'], floor: ['glass-clink', 'contact-2'], mass: 0.77 },
  plaster: { knock: ['padded-drop'], break: ['crumble'], floor: ['crumble', 'padded-drop'], mass: 0.81 },
};

const CLOTH = { knock: ['cloth-rustle'], break: ['seam-rip'], floor: ['cloth-rustle'], mass: 0.16 };
const MAX_VOICES = 14;
const MAX_LANDINGS = 5;
const LANDING = 0;
const DETAIL = 1;
const SWING = 2;
const BREAK = 3;
const CONTACT = 4;
const MASTER_GAIN = 0.68;
const MUSIC_GAIN = 0.23;
const DUCK_GAIN = 0.082;
const REFLECTIONS = [
  [0.019, -0.66, 0.088],
  [0.037, 0.72, 0.057],
];
const clamp = (x, min, max) => Math.max(min, Math.min(max, x));
const unit = (seed) => (seed >>> 0) / 0x100000000;
const pick = (samples, seed) => samples[(seed >>> 0) % samples.length];

function mix(seed) {
  seed = Math.imul(seed ^ (seed >>> 16), 0x7feb352d);
  seed = Math.imul(seed ^ (seed >>> 15), 0x846ca68b);
  return (seed ^ (seed >>> 16)) >>> 0;
}

// One dry snap followed by successively lighter grains landing at different
// times. Keep the texture in the same bounded voice pool as the recordings.
function crumble(context) {
  const rate = 24000,
    buffer = context.createBuffer(1, rate * 0.46, rate),
    data = buffer.getChannelData(0);
  let seed = 19;
  const random = () => unit((seed = mix(seed + 1)));
  for (let j = 0; j < 82; j++) {
    const start = Math.floor(rate * 0.4 * (j / 82) ** 2);
    const decay = 0.973 + 0.021 * random(),
      weight = 0.19 + random() * 0.69;
    let gain = j ? 0.23 * (1 - j / 112) : 0.65,
      low = 0;
    for (let i = start; gain > 0.0006; i++, gain *= decay) {
      low += weight * (random() * 2 - 1 - low);
      data[i] += gain * low;
    }
  }
  return buffer;
}

// Short, overlapping chirps from collapsing air bubbles, with a bed of spray.
function waterSound(context) {
  const rate = 24000,
    buffer = context.createBuffer(1, rate * 0.32, rate),
    data = buffer.getChannelData(0);
  let seed = 417;
  const random = () => unit((seed = mix(seed + 1)));
  for (let j = 0; j < 72; j++) {
    const start = Math.floor(0.225 * rate * random() ** 2);
    const pitch = (2 * Math.PI * (380 + random() ** 2 * 3880)) / rate;
    const gain = (0.039 + 0.082 * random()) * (1 - start / data.length);
    let phase = 0;
    for (let i = 0; i < 1600; i++) {
      const t = i / 1600;
      phase += pitch * (1 + 0.46 * t);
      const envelope = Math.min(1, t * 60) * (1 - t) ** 5;
      data[start + i] += gain * envelope * (Math.sin(phase) + random() - 0.5);
    }
  }
  return buffer;
}

// A bending pane rings briefly below the sharp, staggered fracture fronts.
// Render once at unlock, not during a physics step.
function paneSnap(context) {
  const rate = 32000,
    buffer = context.createBuffer(1, rate * 0.44, rate),
    data = buffer.getChannelData(0);
  let seed = 731;
  const random = () => unit((seed = mix(seed + 1)));
  for (const [pitch, gain, decay] of [
    [153, 0.23, 19],
    [307, 0.11, 24],
    [533, 0.14, 16],
    [1263, 0.063, 13],
    [3172, 0.028, 26],
  ]) {
    const w = (2 * Math.PI * pitch) / rate;
    for (let i = 0; i < data.length; i++) data[i] += gain * Math.sin(i * w) * Math.exp((-decay * i) / rate);
  }
  for (let j = 0; j < 31; j++) {
    const start = Math.floor(rate * 0.205 * (j / 31) ** 2);
    const w = (2 * Math.PI * (2100 + 4700 * random())) / rate;
    const gain = (j ? 0.09 + random() * 0.18 : 0.52) * (1 - j / 35);
    let prior = 0;
    for (let i = 0; i < 1300; i++) {
      const noise = random() - 0.5;
      data[start + i] +=
        gain * ((noise - prior) * Math.exp(-i / 52) + 0.38 * Math.sin(i * w) * Math.exp(-i / 213));
      prior = noise;
    }
  }
  return buffer;
}

// Keep the individual contacts in the recorded decay, not its initial crash.
// A single falling fragment must never replay the whole broken window.
function slivers(context, buffer, buffers) {
  const rate = buffer.sampleRate,
    source = buffer.getChannelData(0);
  for (const [j, start] of [0.181, 0.273, 0.362, 0.431].entries()) {
    const clip = context.createBuffer(1, Math.round(0.143 * rate), rate),
      data = clip.getChannelData(0);
    const offset = Math.round(start * rate);
    let peak = 0;
    for (let i = 0; i < data.length; i++) {
      data[i] = source[offset + i] * Math.min(1, i / (0.0015 * rate), (data.length - i) / (0.05 * rate));
      peak = Math.max(peak, Math.abs(data[i]));
    }
    for (let i = 0; i < data.length; i++) data[i] *= 0.68 / peak;
    buffers.set(GLASS_TICKS[j], clip);
  }
}

function makeOutput(context) {
  const dry = context.createDynamicsCompressor();
  dry.threshold.value = -13;
  dry.knee.value = 10;
  dry.ratio.value = 8;
  dry.attack.value = 0.003;
  dry.release.value = 0.12;
  const master = context.createGain();
  master.gain.value = MASTER_GAIN;
  dry.connect(master).connect(context.destination);

  // The mastered stereo loop bypasses both the Foley compressor and the room.
  const music = context.createGain();
  music.gain.value = MUSIC_GAIN;
  music.connect(master);

  // Two short wall returns, no feedback or artificial sustain. Dry location stays intelligible.
  const room = context.createBiquadFilter();
  room.type = 'lowpass';
  room.frequency.value = 2450;
  room.Q.value = 0.5;
  const wet = context.createGain();
  wet.connect(dry);
  for (const [seconds, side, level] of REFLECTIONS) {
    const delay = context.createDelay(seconds);
    delay.delayTime.value = seconds;
    const pan = context.createStereoPanner();
    pan.pan.value = side;
    const gain = context.createGain();
    gain.gain.value = level;
    room.connect(delay).connect(pan).connect(gain).connect(wet);
  }
  return { dry, room, wet, music, master };
}

function connectVoice(context, output, source, rate, cutoff, level, position) {
  source.playbackRate.value = rate;
  const filter = context.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = cutoff;
  filter.Q.value = 0.5;
  const gain = context.createGain();
  gain.gain.value = level;
  const pan = context.createStereoPanner();
  pan.pan.value = position;
  source.connect(filter).connect(gain).connect(pan).connect(output.dry);
  gain.connect(output.room);
  return { source, filter, gain, pan, level };
}

function connectCourtyard(context, destination, buffer, opening) {
  const loop = context.createBufferSource(),
    filter = context.createBiquadFilter(),
    gain = context.createGain();
  filter.type = 'lowpass';
  filter.Q.value = 0.5;
  filter.frequency.value = 650 + 11700 * opening;
  gain.gain.value = 0.055 + 0.48 * opening;
  loop.buffer = buffer;
  loop.loop = true;
  loop.connect(filter).connect(gain).connect(destination);
  loop.start();
  return (at, value) => {
    gain.gain.setTargetAtTime(0.055 + 0.48 * value, at, 0.15);
    filter.frequency.setTargetAtTime(650 + 11700 * value, at, 0.15);
  };
}

export function createAudio(button) {
  const buffers = new Map();
  const voices = new Set();
  let enabled = button.getAttribute('aria-pressed') !== 'false';
  let context, output, pendingLoop, outside;
  let paused = false;
  let contextFailed = false;
  let musicFailed = false;
  let failedFiles = 0;
  let duckUntil = 0;
  let serial = 0;
  const supported = Boolean(window.AudioContext);
  const totalFiles = Object.keys(urls).length;
  const active = () => enabled && !paused && !document.hidden;
  const audible = () => active() && context?.state === 'running';

  function showState() {
    const unavailable = !supported || contextFailed || (musicFailed && failedFiles === totalFiles);
    const issue = unavailable
      ? 'unavailable'
      : failedFiles
        ? 'some sounds missing'
        : musicFailed
          ? 'music missing'
          : '';
    const preference = enabled ? 'Sound on' : 'Sound off';
    button.textContent = issue ? `${preference} · ${issue}` : preference;
    button.setAttribute('aria-pressed', String(enabled));
    button.title =
      !supported || contextFailed
        ? 'Could not start audio.'
        : [
            failedFiles ? `Could not load ${failedFiles} of ${totalFiles} sound effects.` : '',
            musicFailed ? 'Could not load the music.' : '',
          ]
            .filter(Boolean)
            .join(' ');
  }

  showState();

  async function decode(url) {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return context.decodeAudioData(await response.arrayBuffer());
  }

  function startLoop() {
    if (!pendingLoop || !audible()) return;
    pendingLoop.start();
    pendingLoop = undefined;
  }

  // Only the apartment has openable glazing. A crack leaves the acoustic seal
  // intact. Read the current pane state so undo and room reset also close it.
  function courtyard(windows, eye) {
    if (!context) return;
    if (!outside) {
      outside = { opening: 0 };
      decode(courtyardUrl)
        .then((buffer) => {
          outside.buffer = buffer;
          outside.change = connectCourtyard(context, output.master, buffer, outside.opening);
        })
        .catch((error) => {
          failedFiles++;
          showState();
          console.warn('Foley: courtyard', error);
        });
    }
    let count = 0,
      nearest = 6.4;
    for (const p of windows)
      if (p.loose) {
        const d = Math.hypot(p.center.x - eye.x, p.center.z - eye.z);
        if (d < 6.4) {
          nearest = Math.min(d, nearest);
          count++;
        }
      }
    const t = clamp((6.4 - nearest) / 5.4, 0, 1);
    const opening = t * t * (3 - 2 * t) * (count === 1 ? 0.8 : 1);
    if (opening === outside.opening || (opening && Math.abs(opening - outside.opening) < 0.001)) return;
    outside.opening = opening;
    outside.change?.(context.currentTime, opening);
  }

  function loadSounds() {
    buffers.set('crumble', crumble(context));
    buffers.set('pane-snap', paneSnap(context));
    buffers.set('water', waterSound(context));
    decode(riffUrl)
      .then((buffer) => {
        pendingLoop = context.createBufferSource();
        pendingLoop.buffer = buffer;
        pendingLoop.loop = true;
        pendingLoop.connect(output.music);
        startLoop();
      })
      .catch((error) => {
        musicFailed = true;
        showState();
        console.warn('Music: riff', error);
      });
    for (const [file, url] of Object.entries(urls)) {
      const name = file.slice(file.lastIndexOf('/') + 1, -4);
      decode(url)
        .then((buffer) => {
          buffers.set(name, buffer);
          if (name === 'glass-shatter') slivers(context, buffer, buffers);
        })
        .catch((error) => {
          failedFiles++;
          showState();
          console.warn(`Foley: ${name}`, error);
        });
    }
  }

  function resume() {
    context.resume().then(
      () => {
        if (contextFailed) {
          contextFailed = false;
          showState();
        }
        startLoop();
      },
      (error) => {
        if (!active()) return;
        contextFailed = true;
        showState();
        console.warn('AudioContext.resume', error);
      },
    );
  }

  function unlock() {
    if (!enabled || !supported || document.hidden) return;
    if (!context) {
      try {
        context = new window.AudioContext();
      } catch (error) {
        contextFailed = true;
        showState();
        console.warn('AudioContext', error);
        return;
      }
      output = makeOutput(context);
      contextFailed = false;
      showState();
      syncPlayback();
      loadSounds();
    } else if (!paused && context.state !== 'running') resume();
  }

  function syncPlayback() {
    if (!context) return;
    if (active()) {
      output.master.gain.value = MASTER_GAIN;
      // Queue resume even if an earlier suspend hasn't changed the reported state yet.
      resume();
    } else {
      output.master.gain.value = 0;
      stop();
      // Freeze the loop's playhead. Inactive documents may reject suspend; stay muted.
      context.suspend().catch((error) => console.warn('AudioContext.suspend', error));
    }
  }

  function setPaused(value) {
    if (paused === value) return;
    paused = value;
    syncPlayback();
  }

  function duck(time, shatter) {
    const gain = output.music.gain;
    // Retrigger from the current envelope without shortening a glass tail.
    duckUntil = Math.max(duckUntil, time + (shatter ? 0.36 : 0.16));
    gain.cancelScheduledValues(time);
    gain.setTargetAtTime(DUCK_GAIN, time, 0.004);
    gain.setTargetAtTime(MUSIC_GAIN, duckUntil, 0.14);
  }

  function release(voice) {
    voices.delete(voice);
    voice.source.disconnect();
    voice.filter.disconnect();
    voice.gain.disconnect();
    voice.pan.disconnect();
  }

  function kill(voice) {
    voice.source.stop();
    release(voice);
  }

  function play(sound, time, level, panValue, rate, cutoff, priority) {
    const recorded = typeof sound === 'string';
    const buffer = recorded ? buffers.get(sound) : null;
    if (recorded && !buffer) return; // Never play a late contact when a recording is still loading.
    let landings = 0;
    let weakest;
    for (const voice of voices) {
      if (voice.priority === LANDING) landings++;
      if (
        !weakest ||
        voice.priority < weakest.priority ||
        (voice.priority === weakest.priority && voice.level < weakest.level)
      )
        weakest = voice;
    }
    if (voices.size >= MAX_VOICES || (priority === LANDING && landings >= MAX_LANDINGS)) {
      if (priority < weakest.priority || (priority === weakest.priority && level <= weakest.level)) return;
      kill(weakest);
    }
    const source = context.createBufferSource();
    if (recorded) source.buffer = buffer;
    else {
      // Allocate only after voice admission. A whole cluster shares the same
      // pan, room, priority and stop/undo lifetime as a single recorded contact.
      const ring = context.createBuffer(1, resonanceFrames(sound), RESONANCE_RATE);
      resonate(ring.getChannelData(0), sound);
      source.buffer = ring;
    }
    const voice = connectVoice(context, output, source, rate, cutoff, level, clamp(panValue, -1, 1) * 0.8);
    voice.priority = priority;
    voices.add(voice);
    source.onended = () => {
      if (voices.has(voice)) release(voice);
    };
    source.start(time);
    if (priority >= BREAK) duck(context.currentTime, sound === 'glass-shatter');
  }

  function footstep(index, speed, soft) {
    if (!audible()) return;
    const side = index % 2 ? 0.13 : -0.13,
      variation = unit(mix(++serial));
    const rate = 0.91 + speed * 0.09 + 0.1 * (variation - 0.5);
    const sample = (index + 2 * Math.floor(index / 4)) % 4;
    play(
      `step-${soft ? 'soft' : 'wood'}-${sample}`,
      context.currentTime,
      0.12 + 0.16 * speed,
      side,
      rate,
      soft ? 3600 : 5700,
      DETAIL,
    );
  }

  function shuffle(kind) {
    if (!audible()) return;
    const seed = mix(++serial);
    const clip =
      kind === 'fabric'
        ? 'cloth-rustle'
        : kind === 'glass'
          ? 'glass-clink'
          : pick(MATERIAL[kind].floor, seed);
    play(clip, context.currentTime, 0.14, 0, 0.78 + 0.22 * unit(seed), 3100, DETAIL);
  }

  function splash(strength, pan) {
    if (!audible()) return;
    play(
      'water',
      context.currentTime,
      0.15 + 0.48 * strength,
      pan,
      0.78 + 0.54 * unit(mix(++serial)),
      7400,
      DETAIL,
    );
  }

  let runningTool;
  function motor(tool, loaded = false) {
    if (!tool) {
      if (!runningTool) return;
      const { gain, source } = runningTool,
        now = context.currentTime;
      gain.gain.setTargetAtTime(0, now, 0.019);
      source.playbackRate.setTargetAtTime(0.55, now, 0.068);
      source.stop(now + 0.13);
      runningTool = null;
      return;
    }
    if (!audible()) return;
    const now = context.currentTime;
    if (!runningTool) {
      const buffer = buffers.get(`tool-${tool}`);
      if (!buffer) return;
      const source = context.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      const voice = connectVoice(
        context,
        output,
        source,
        tool === 'spray' ? 1 : 0.62,
        tool === 'saw' ? 8600 : 10600,
        0,
        0.14,
      );
      source.onended = () => release(voice);
      source.start(now);
      runningTool = voice;
      if (tool === 'spray') play('metal-b', now, 0.075, 0.14, 1.65, 4700, DETAIL);
    }
    if (runningTool.loaded === loaded) return;
    runningTool.loaded = loaded;
    const rate = tool === 'spray' ? 1 : loaded ? 0.89 : 1.12;
    runningTool.source.playbackRate.setTargetAtTime(rate, now, 0.054);
    runningTool.gain.gain.setTargetAtTime(tool === 'spray' ? 0.69 : loaded ? 0.54 : 0.32, now, 0.013);
  }
  function swing(pan, variant, tool, contact = 0.156) {
    if (!audible()) return;
    const seed = mix(++serial);
    const weight = tool === 'mallet' ? 0.75 : tool === 'pry' ? 1.21 : 1;
    play(
      AIR[variant % AIR.length],
      context.currentTime + Math.max(0, contact - 0.057 / weight),
      0.27,
      pan,
      weight * ([0.99, 1.09, 0.89, 1.15][variant] + 0.05 * unit(seed)),
      6700,
      SWING,
    );
  }

  function woodHit(hit, time, force, variant) {
    const { stage, broken, instrument, pan, woodSpan, rehit } = hit;
    const rate = clamp(1.21 - 0.24 * woodSpan, 0.8, 1.19) + 0.13 * (unit(variant) - 0.5);
    const loose = rehit && !broken;
    if (instrument) play(hit, time, 0.95 * force, pan, 1, 8400, CONTACT);
    else play(hit, time, loose ? 0.34 : 0.83 * force, pan, 1, 7900, CONTACT);
    play('wood-knock', time, (instrument ? 0.23 : loose ? 0.31 : 0.61) * force, pan, rate, 6400, CONTACT);
    if (loose) return;
    if (woodSpan > 0.55 && !instrument) {
      play('wood-thud', time + 0.008, 0.36 * force, pan, rate * 0.92, 1450, DETAIL);
    }
    if (broken) {
      play('wood-split-a', time + 0.006, 0.72 * force, pan, rate, 8900, BREAK);
      play('wood-split-b', time + 0.019, 0.76 * force, pan + 0.11, rate * 0.87, 7500, BREAK);
    } else if (stage >= 2) {
      play(
        stage === 2 ? 'wood-split-a' : 'wood-split-b',
        time + 0.019,
        stage === 2 ? 0.28 : 0.49,
        pan,
        rate * 1.15,
        6300,
        DETAIL,
      );
    }
  }

  function impact(hit, apartment = false) {
    if (!audible()) return;
    const { id, kind, seed, stage, electric, pan, broken } = hit;
    const {
      knock,
      break: fracture,
      mass,
    } = hit.plaster ? MATERIAL.plaster : isCloth(hit) ? CLOTH : MATERIAL[kind];
    const variant = mix(seed ^ Math.imul(id, 7919) ^ Math.imul(stage, 65537));
    const time = context.currentTime;
    const force = hit.landing
      ? clamp(hit.speed * 0.21, 0.34, 0.94)
      : Math.min(1, 0.74 + 0.075 * (stage - 1) + 0.04 * broken);
    const rate = 1.12 - 0.24 * mass + 0.16 * unit(mix(variant));
    const cutoff = (kind === 'fabric' ? 3800 : 8100) * (0.87 + 0.24 * unit(variant));
    // Same short, pitched glove contact as the native view. Secondary
    // collisions use only their own material, not another player contact.
    if (hit.tool === 'mallet') {
      play('wood-thud', time, 0.64, pan, 0.69, 920, CONTACT);
      if (kind === 'ceramic' || kind === 'glass') play('tool-mallet', time, 0.58, pan, rate, 10100, BREAK);
    } else if (hit.tool === 'pry') play('tool-pry', time, 0.56, pan, rate, 7400, CONTACT);
    else if (hit.tool === 'axe' && kind === 'wood' && broken)
      play('tool-axe', time, 0.5, pan, rate, 9400, BREAK);
    if (hit.tool === 'drill' || hit.tool === 'saw') {
      if (!broken && !electric && !hit.instrument && !hit.spill) {
        const contact =
          kind === 'metal'
            ? 'metal-b'
            : kind === 'glass' || kind === 'screen'
              ? 'glass-clink'
              : kind === 'wood'
                ? 'wood-knock'
                : kind === 'plastic'
                  ? 'plastic-knock'
                  : kind === 'paper'
                    ? 'paper-a'
                    : kind === 'fabric'
                      ? 'cloth-rustle'
                      : 'crumble';
        play(contact, time, 0.11, pan, 1.3 + 0.4 * unit(variant), 5400, DETAIL);
        return;
      }
    } else if (apartment && !hit.landing)
      play('contact-2', time, 0.39 * force, pan, 0.94 + 0.035 * hit.variant, 4600, CONTACT);
    if (hit.spill) {
      const filling = hit.spill.kind;
      if (filling === 'playingCard') {
        play('paper-a', time + 0.062, 0.41, pan - 0.13, 1.4, 7300, DETAIL);
        play('paper-b', time + 0.155, 0.25, pan + 0.18, 1.15, 8100, DETAIL);
      } else if (filling === 'crisp') {
        play('paper-b', time + 0.024, 0.45, pan, 1.49, 9800, DETAIL);
        play('crumble', time + 0.11, 0.33, pan, 1.87, 9400, DETAIL);
      } else if (filling === 'cereal' || filling === 'oat') {
        for (let i = 0; i < 3; i++)
          play(
            'crumble',
            time + 0.13 + i * 0.16,
            0.24 - i * 0.045,
            pan + 0.08 * i,
            1.65 + 0.49 * unit(mix(variant + i)),
            7600,
            DETAIL,
          );
      }
    }
    if (electric) {
      play(pick(SPARK, mix(variant + 2)), time + 0.021, 0.27, pan, 0.92 + 0.19 * unit(variant), 7400, DETAIL);
    }
    if (kind === 'wood') {
      woodHit(hit, time, force, variant);
      return;
    }
    if (hit.back) woodHit(hit.back, time + 0.013, force * 0.72, variant);
    if (hit.role === 'brick' || hit.role === 'screed' || hit.role === 'grout') {
      const mortar = hit.masonry?.bed || hit.role !== 'brick';
      play('contact-3', time, 0.72 * force, pan, mortar ? 0.87 : 0.69, 2550, CONTACT);
      play('crumble', time + 0.009, (broken ? 0.77 : 0.44) * force, pan, mortar ? 1.23 : 0.87, 6900, BREAK);
      if (broken) play('contact-1', time + 0.078, 0.48 * force, pan, 0.61, 1650, DETAIL);
      return;
    }
    if (hit.plaster) {
      // A chalky skim over a hard wall, then a deeper knock and loose rubble.
      const core = stage >= 3;
      play(
        core ? 'contact-3' : 'padded-drop',
        time,
        0.68 * force,
        pan,
        rate * (core ? 0.82 : 1.14),
        core ? 3150 : 1950,
        CONTACT,
      );
      play(
        'crumble',
        time + 0.012,
        (stage === 1 ? 0.31 : 0.62) * force,
        pan,
        rate * (core ? 0.88 : 1.19),
        cutoff,
        core ? BREAK : DETAIL,
      );
      if (core)
        play(
          'crumble',
          time + 0.13 + 0.08 * unit(variant),
          0.25 * force,
          pan - 0.16,
          rate * 1.33,
          5100,
          DETAIL,
        );
      if (broken) play('contact-1', time + 0.043, 0.58, pan, 0.73, 2200, BREAK);
      return;
    }
    if (kind === 'glass') {
      const pane = hit.role === 'window' || hit.role === 'showerScreen' || hit.role === 'mirror';
      if (hit.rehit) {
        play(pick(GLASS_TICKS, variant), time, 0.63, pan, rate, 10400, CONTACT);
        if (broken) play('pane-snap', time + 0.009, 0.32, pan, 1.48, 7800, DETAIL);
        return;
      }
      if (!hit.landing)
        play(
          pane ? 'contact-3' : 'contact-1',
          time,
          (pane ? 0.53 : 0.3) * force,
          pan,
          0.91 + 0.14 * unit(variant),
          2400,
          CONTACT,
        );
      if (pane)
        play(
          'pane-snap',
          time + 0.004,
          broken ? 0.45 : 0.92,
          pan,
          0.91 + 0.2 * unit(variant),
          11200,
          CONTACT,
        );
      else play('glass-clink', time, 0.46 * force, pan, rate, 9400, CONTACT);
      if (broken) {
        const tail = hit.motion?.tail ?? 1;
        play(
          'glass-shatter',
          time + 0.014,
          (pane ? 0.86 : 0.53) * force,
          pan,
          ((pane ? 0.78 : 1.05) + 0.12 * unit(variant)) / Math.sqrt(tail),
          11600,
          BREAK,
        );
        if (pane)
          for (let i = 0; i < 3; i++) {
            const s = mix(variant + i);
            play(
              pick(GLASS_TICKS, s),
              time + 0.076 + i * 0.09 * tail + 0.04 * unit(s),
              0.34 - i * 0.055,
              pan + (i % 2 ? -0.41 : 0.37),
              0.9 + 0.43 * unit(s),
              11900,
              DETAIL,
            );
          }
      }
      return;
    }
    if (hit.spill?.kind === 'peel' || hit.spill?.kind === 'crumb' || hit.spill?.kind === 'soil') {
      play('crumble', time, 0.42 * force, pan, 1.53, 5200, CONTACT);
      if (hit.spill.kind === 'peel') play('padded-drop', time + 0.021, 0.37, pan, 1.22, 1900, DETAIL);
      return;
    }
    if (hit.spill?.kind === 'page' || hit.spill?.kind === 'note') {
      play('paper-a', time, 0.54 * force, pan, rate, 6600, CONTACT);
      play('paper-b', time + 0.19 * (hit.motion?.tail ?? 1), 0.36, pan - 0.13, rate * 0.9, 7200, DETAIL);
      return;
    }
    if (hit.instrument) play(hit, time, 0.95 * force, pan, 1, 8400, CONTACT);
    const contact = (0.46 + 0.33 * mass) * force * (hit.instrument ? 0.62 : 1);
    play(pick(knock, variant), time, contact, pan, rate, cutoff, CONTACT);
    if (!hit.landing && !hit.rehit && kind !== 'fabric' && kind !== 'paper') {
      const body = kind === 'metal' ? 'contact-3' : 'contact-1';
      play(body, time, 0.39 * mass * force, pan, 0.82 + 0.26 * unit(variant), 1850, DETAIL);
    }
    if (broken > 0 && fracture.length) {
      const level = 0.38 + 0.095 * Math.min(broken, 4);
      play(
        pick(fracture, mix(variant + 1)),
        time + 0.008,
        level * force,
        pan,
        kind === 'ceramic' ? rate * 0.73 : rate,
        cutoff,
        BREAK,
      );
      if (kind === 'ceramic') play('crumble', time + 0.015, 0.61 * force, pan, 1.27, 7200, DETAIL);
    }
    if (hit.weave === 'pile' && stage >= 2)
      play('seam-rip', time + 0.024, 0.46, pan, rate * 0.87, 6300, DETAIL);
    if (kind === 'fabric' && !isCloth(hit)) {
      play('cloth-rustle', time + 0.025, 0.43, pan, rate, 4200, DETAIL);
      if (hit.filling && stage > 1)
        play('seam-rip', time + 0.023, broken ? 0.58 : 0.34, pan, rate * 0.94, 5700, DETAIL);
    }
    if (hit.paper && kind !== 'paper') {
      play(pick(MATERIAL.paper.knock, variant), time + 0.049, 0.41, pan, rate, 6300, DETAIL);
    }
  }

  function land(kind, energy, pan, cloth, radius) {
    if (!audible() || energy < 0.045) return;
    const { floor, mass } = cloth ? CLOTH : MATERIAL[kind];
    const force = Math.min(energy, 1);
    const seed = mix(++serial);
    const level = (kind === 'glass' ? 0.58 : 0.19 + 0.33 * mass) * force ** 0.72;
    const pitch = clamp(1.25 - 1.2 * radius, 0.78, 1.26) + 0.13 * (unit(seed) - 0.5);
    if (kind === 'wood') {
      play(
        radius < 0.22 ? 'wood-knock' : 'wood-thud',
        context.currentTime,
        level,
        pan,
        pitch,
        3200 + force * 2800,
        LANDING,
      );
      if (radius >= 0.22 && force > 0.39)
        play(
          'wood-knock',
          context.currentTime + 0.014 + 0.045 * unit(seed),
          level * 0.54,
          pan,
          pitch * 1.31,
          5800,
          LANDING,
        );
      return;
    }
    play(
      pick(floor, seed),
      context.currentTime,
      level,
      pan,
      kind === 'ceramic' ? pitch * 0.77 : pitch,
      (kind === 'fabric' ? 2900 : kind === 'glass' ? 11500 : 6600) * (0.55 + 0.45 * force),
      LANDING,
    );
  }

  function stop() {
    if (!context) return;
    motor(null);
    for (const voice of voices) kill(voice);
    // Flush delayed wall returns, including voices already ended; next hits keep their dry sound.
    const now = context.currentTime;
    duckUntil = now;
    output.music.gain.cancelScheduledValues(now);
    output.music.gain.setTargetAtTime(MUSIC_GAIN, now, 0.04);
    output.wet.gain.cancelScheduledValues(now);
    output.wet.gain.setValueAtTime(0, now);
    output.wet.gain.setValueAtTime(1, now + REFLECTIONS.at(-1)[0]);
  }

  document.addEventListener('visibilitychange', syncPlayback);
  button.addEventListener('click', () => {
    enabled = !enabled;
    showState();
    if (enabled && !context) unlock();
    else syncPlayback();
  });

  return { unlock, swing, motor, impact, land, splash, footstep, shuffle, courtyard, stop, setPaused };
}
