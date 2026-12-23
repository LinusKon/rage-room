import {bindEditions} from '../christmas/menu.js';
import carol from '../../content/christmas/deck-the-halls.mp3?url&no-inline';
import {createMenuGlass} from './menu-glass.js';
import { createMenuMusic } from './menu-music.js';
import { loadingMug } from './loading-mug.js';
import { loadingBauble } from '../christmas/loading-bauble.js';
import {mountLoading} from '../christmas/loading.js';
import flight from '../../content/foyer/flight.webm?url&no-inline';
import poster from '../../content/foyer/flight.webp?url&no-inline';
import masthead from '../../content/foyer/masthead.webp?url&no-inline';
import intro from '../../content/foyer/glass-tax.mp3?url&no-inline';

async function loadIntro(signal, context) {
  const response = await fetch(document.body.classList.contains('christmas')?carol:intro,{signal});
  if (!response.ok) throw new Error(`Intro: HTTP ${response.status}`);
  return context.decodeAudioData(await response.arrayBuffer());
}

// Keep the last frame behind the fragments while the menu hands off to the room.
export function createFoyer(lobby) {
  const video = lobby.querySelector('video'),
    still = lobby.querySelector('#stage img');
  const button = lobby.querySelector('#quick-play'),
    title = lobby.querySelector('h1');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  
  title.querySelector('img').src = masthead;
  title.style.setProperty('--letters', `url("${masthead}")`);
  const events = new AbortController(),
    options = { signal: events.signal };
  let glass, lastQuality, overloaded = false;
  const moving = () => lobby.dataset.edition!=='christmas'&&!document.hidden && !reduced.matches && !overloaded && glass?.animated;
  function motion() {
    if (!document.hidden) glass ??= createMenuGlass(button, video, still);
    lobby.classList.toggle('poster-only', !glass?.animated);
    if (!moving()) {
      lastQuality = null;
      video.hidden = true;
      video.pause();
      return;
    }
    if (!video.src) video.src = flight;
    video.play().catch(() => {
      if (video.paused) video.hidden = true;
    });
  }
  video.addEventListener('playing', () => {
    video.hidden = !moving();
  }, options);
  // A decoder can fall behind even with hardware WebGL. Use the original
  // still if most frames are discarded, not just for a single missed frame.
  video.addEventListener('timeupdate', () => {
    if (!glass?.animated) return motion();
    if (!moving() || !video.getVideoPlaybackQuality) return;
    const quality = video.getVideoPlaybackQuality();
    lastQuality ??= quality;
    const frames = quality.totalVideoFrames - lastQuality.totalVideoFrames;
    if (frames < 60) return;
    overloaded = quality.droppedVideoFrames - lastQuality.droppedVideoFrames > frames / 2;
    lastQuality = quality;
    if (overloaded) motion();
  }, options);
  reduced.addEventListener('change', motion, options);
  document.addEventListener('visibilitychange', motion, options);
  bindEditions(lobby,still,poster,motion,options);
  motion();
  createMenuMusic(lobby.querySelector('#menu-sound'), document.querySelector('#sound'), loadIntro,events.signal,lobby.querySelector('#editions'));
  async function enter(event, audio, loading, startup) {
    events.abort();
    video.pause();
    lobby.inert = true;
    // Commit the compositor layers behind the outgoing film, before the
    // level import can monopolise the main thread.
    const draw = lobby.dataset.edition === 'christmas' ? loadingBauble : loadingMug;
    loading.replaceChildren(draw(reduced.matches));
    mountLoading(loading,startup);
    if (!reduced.matches && glass) {
      audio.entry();
      lobby.classList.add('breaking');
      await glass.shatter(event);
    }
    glass?.dispose();
    lobby.hidden = true;
    // Removing a paused video alone can keep its decoder and last frames alive.
    video.removeAttribute('src');
    video.load();
    video.remove();
    still.removeAttribute('src');
    title.querySelector('img').removeAttribute('src');
    title.style.removeProperty('--letters');
    button.onclick = null;
  }
  return { enter, get hasGraphics() { return !!glass?.animated; } };
}
