import { colors, caps } from '../materials/spray-kit.js';
import { falMark } from '../render/fal-mark.js';

// Twelve o’clock is sector zero. Include the gaps between adjacent wedges.
export function sectorIndex(x, y, count) {
  return (Math.round((Math.atan2(x, -y) * count) / (2 * Math.PI)) + count) % count;
}
function arc(count, lo, hi, gap) {
  const point = (r, side) => {
    const a = Math.PI / count - gap / r;
    return `${side * r * Math.sin(a)} ${-r * Math.cos(a)}`;
  };
  return `M${point(hi, -1)}A${hi} ${hi} 0 0 1 ${point(hi, 1)}L${point(lo, 1)}A${lo} ${lo} 0 0 0 ${point(lo, -1)}Z`;
}
function chip({ name, hex }, i) {
  return `<g id="paint-${i}" role="option" aria-label="${name}" aria-selected="false" transform="rotate(${(360 * i) / colors.length})">
    <path class="paint-chip" d="${arc(colors.length, 182, 249, 3.5)}" fill="${hex}"/>
    <g class="paint-check" transform="translate(0 -215) rotate(${(-360 * i) / colors.length})">
      <circle r="13"/><path d="m-5 0 3.5 3.5 7-7"/>
    </g></g>`;
}
function nozzle({ name, start, slope }, i) {
  const angle = (360 * i) / caps.length,
    width = 1 + 78 * (start + 0.58 * slope);
  return `<g id="cap-${i}" role="option" aria-label="${name}" aria-selected="false" transform="rotate(${angle})">
    <path class="paint-key" d="${arc(caps.length, 96, 171, 2.5)}"/>
    <g transform="translate(0 -133) rotate(${-angle})">
      <path class="cap-line" d="M-22 -10Q-4 -15 22 -10" stroke-width="${width}"/>
      <text y="17" text-anchor="middle">${name}</text>
    </g></g>`;
}

export function createSprayWheel(dock, wheel, can, apply, cancel) {
  dock.insertAdjacentHTML(
    'beforeend',
    `<button id="spray-toggle" class="glass" type="button" aria-haspopup="dialog" aria-controls="tool-wheel" aria-expanded="false" aria-keyshortcuts="E" hidden><kbd>E</kbd><i></i><span></span></button>`,
  );
  wheel.insertAdjacentHTML(
    'beforeend',
    `<div id="spray-dial" class="tool-dial" hidden>
    <svg viewBox="-260 -260 520 520" role="presentation">
      <g id="spray-colors" role="listbox" tabindex="0" aria-label="Paint color" aria-describedby="spray-keys">${colors.map(chip).join('')}</g>
      <g id="spray-caps" role="listbox" tabindex="0" aria-label="Spray cap" aria-describedby="spray-keys">${caps.map(nozzle).join('')}</g>
    </svg>
    <button type="button" id="spray-done" aria-label="Apply paint and cap">
      <svg viewBox="0 0 1521 743" aria-label="fal"><path fill="currentColor" d="${falMark}"/></svg>
      <strong></strong><span></span><small></small>
    </button>
    <span class="sr-only" id="spray-keys"></span>
  </div>`,
  );
  const toggle = dock.querySelector('#spray-toggle'),
    dial = wheel.querySelector('#spray-dial');
  const done = dial.querySelector('button'),
    keys = dial.querySelector('#spray-keys');
  const rings = [...dial.querySelectorAll('[role=listbox]')],
    items = rings.map((r) => [...r.children]);
  let choice,
    hover,
    pressed = false,
    previewRing = -1,
    previewIndex;
  function badge() {
    const { color, cap } = can.selected;
    toggle.style.setProperty('--pigment', colors[color].hex);
    toggle.querySelector('span').textContent = caps[cap].name;
    toggle.title = `Hold E for paint and cap · ${colors[color].name} / ${caps[cap].name}`;
    toggle.setAttribute('aria-label', toggle.title);
  }
  // Only the current sector overrides a choice. Crossing the inner ring on
  // the way to a color must never stage a cap change.
  const value = (r) => (r === previewRing ? previewIndex : choice[r]);
  function draw(only) {
    for (let r = 0; r < 2; r++) {
      rings[r].querySelector('[aria-selected=true]')?.setAttribute('aria-selected', 'false');
      if (only !== undefined && only !== r) {
        rings[r].removeAttribute('aria-activedescendant');
        continue;
      }
      const item = items[r][value(r)];
      item.setAttribute('aria-selected', 'true');
      rings[r].setAttribute('aria-activedescendant', item.id);
    }
    const color = colors[value(0)];
    dial.style.setProperty('--pigment', color.hex);
    done.querySelector('strong').textContent = color.name;
    done.querySelector('span').textContent = caps[value(1)].name;
  }
  function show(held) {
    const { color, cap } = can.selected;
    choice = [color, cap];
    previewRing = -1;
    pressed = false;
    dial.hidden = false;
    toggle.setAttribute('aria-expanded', 'true');
    done.disabled = held;
    done.querySelector('small').textContent = held ? 'Release E' : 'Done';
    keys.textContent =
      'Left and right change color. Up and down change cap. ' +
      (held ? 'Release E' : 'Press Enter') +
      ' to apply or Escape to pause.';
    draw(held ? -1 : undefined);
    rings[0].focus({ preventScroll: true });
  }
  function hide() {
    dial.hidden = true;
    toggle.setAttribute('aria-expanded', 'false');
    highlight(null);
  }
  function commit() {
    const color = value(0),
      cap = value(1);
    cancel();
    if (color === can.selected.color && cap === can.selected.cap) return;
    apply({ color, cap });
    badge();
  }
  function highlight(item) {
    if (item === hover) return;
    hover?.classList.remove('pointed');
    hover = item;
    hover?.classList.add('pointed');
  }
  function aim(x, y, ring) {
    const index = ring < 0 ? -1 : sectorIndex(x, y, items[ring].length);
    if (ring === previewRing && (ring < 0 || previewIndex === index)) return;
    previewRing = ring;
    previewIndex = index;
    draw(ring);
    if (ring >= 0 && document.activeElement !== rings[ring]) rings[ring].focus({ preventScroll: true });
  }
  function pointer(event, e) {
    if (event === 'pointermove' || event === 'pointerdown') {
      const rect = dial.getBoundingClientRect(),
        scale = 520 / rect.width;
      const x = (e.clientX - rect.left) * scale - 260,
        y = (e.clientY - rect.top) * scale - 260;
      const r = Math.hypot(x, y),
        ring = items[+(r < 177)];
      highlight(r > 260 ? null : r < 91 ? done : ring[sectorIndex(x, y, ring.length)]);
      if (event === 'pointerdown') pressed = e.button === 0;
    } else if (event === 'click' && (pressed || !e.detail)) {
      pressed = false;
      if (!e.detail) highlight(e.target.closest('[role=option],#spray-done'));
      if (!hover) {
        cancel();
        return;
      }
      if (hover === done) {
        commit();
        return;
      }
      const r = rings.indexOf(hover.parentElement);
      choice[r] = items[r].indexOf(hover);
      draw();
      rings[r].focus({ preventScroll: true });
    }
  }
  function key(e) {
    const { code } = e;
    if (code === 'Enter' || code === 'Space') {
      if (!e.repeat) commit();
      return;
    }
    if (code === 'Tab') {
      const stops = done.disabled ? rings : [...rings, done],
        i = stops.indexOf(document.activeElement);
      stops[(i + (e.shiftKey ? stops.length - 1 : 1)) % stops.length].focus({ preventScroll: true });
      return;
    }
    if (!code.startsWith('Arrow')) return;
    const ring = +(code === 'ArrowDown' || code === 'ArrowUp'),
      n = items[ring].length;
    choice[ring] = (value(ring) + (code === 'ArrowDown' || code === 'ArrowRight' ? 1 : n - 1)) % n;
    previewRing = -1;
    highlight(null);
    draw();
    rings[ring].focus({ preventScroll: true });
  }
  badge();
  return { toggle, show, hide, aim, commit, pointer, key };
}
