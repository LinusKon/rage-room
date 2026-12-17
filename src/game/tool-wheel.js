import './tool-wheel.css';

// The icon cutouts use the same glass as the dial, even over a bright window.
const tools = [
  {
    id: 'axe',
    name: 'Axe',
    effect: 'Chop and split',
    icon: `
    <g transform="translate(-6 3) rotate(36 32 32)">
      <path d="M29 7h7l-1 15c-1 13 2 22 2 35l-2 3h-8l1-5c2-12-1-21 0-33Z"/>
      <path d="M20 9h7l-1 12h-6Zm18 0c7 1 12-1 16-4 3 8 3 19-1 27-5-6-10-9-16-10Z"/>
      <path opacity=".62" d="M55 4l3-2c4 9 4 24-2 33l-2-2c4-8 5-20 1-29Z"/>
    </g>`,
  },
  {
    id: 'mallet',
    name: 'Sledgehammer',
    effect: 'Smash a wide area',
    icon: `
    <g transform="translate(-2 5) rotate(36 32 32)">
      <path d="M28 24h8l-1 14 1 20-2 3h-5l-2-3 2-20Z"/>
      <path d="M18 8h28l3 2v10l-3 2H18l-3-2V10Zm-5 1v12h-3l-2-2v-8l2-2Zm38 0h3l2 2v8l-2 2h-3Z"/>
      <path opacity=".55" d="M20 5h24l2 2H18Zm8 44h8v2h-8Z"/>
    </g>`,
  },
  {
    id: 'pry',
    name: 'Pry bar',
    effect: 'Lift a board or fitting',
    icon: `
    <path d="M4 53l7-2 4-3 29-37c8-10 18-4 16 6l-2 7-7 6 2-6-5 4 5-12c1-3-1-4-3-2L19 53l-7 4-8-1Z"/>
    <path opacity=".55" d="M16 46l-3 2L42 9l3-2ZM4 58l8 1 5-2-4 4Z"/>`,
  },
  {
    id: 'saw',
    name: 'Chainsaw',
    effect: 'Hold to cut wood',
    icon: `
    <g transform="scale(.91) rotate(-35 32 32)">
      <path d="M-1 30h6v-4h6v-5a6 6 0 0 1 6-6h8a5 5 0 0 1 5 5v7h4l3 4v13l-4 3H10l-5-3H0l-5 3-2-3 5-6Zm5 4H1v5h3Zm11-8h11v-6l-1-1h-8l-2 2Zm-4 6v2h11v-2Zm0 5v2h11v-2ZM29 33a4 4 0 1 0 0 8 4 4 0 1 0 0-8Z"/>
      <path d="M39 32h27a6 6 0 0 1 0 12H39Zm4 5v2h23v-2ZM35 28l-2-10 5-2-1 13Z"/>
      <path fill="none" stroke="currentColor" stroke-width="2" stroke-dasharray="2 2" d="M40 30h26a8 8 0 0 1 0 16H40"/>
      <circle cx="29" cy="37" r="1.75"/>
    </g>`,
  },
  {
    id: 'drill',
    name: 'Drill',
    effect: 'Hold to bore a hole',
    icon: `
    <g transform="translate(0 -3) rotate(-14 32 32)">
      <path d="M8 11h24v19H19l-3 13 2 3H7l4-15-5-2-3-6v-7Zm2 5v2h10v-2Zm0 4v2h8v-2Z"/>
      <path d="M34 13h5v15h-5Zm7 1 7 3v7l-7 3Zm9 5h11l3 1.5-3 1.5H50ZM21 32h6l-2 5h-5ZM6 48h16l4 6v4H4v-7Z"/>
      <path opacity=".6" d="M4 60h22l-3 2H7Z"/>
    </g>`,
  },
  {
    id: 'spray',
    name: 'Spray paint',
    effect: 'Hold to paint freely',
    icon: `
    <g transform="translate(2 4) scale(.94) rotate(-12 28 32)">
      <path d="M24 4h9v7h-9Zm-2 9h12l5 6H17Zm-6 8h24v34H16Zm5 6v2h14v-2Zm0 5v2h8v-2Zm-5 25h24l-2 3H18Z"/>
      <path d="M36 7l8-1v3Z"/>
      <circle cx="48" cy="5" r="1.4"/><circle cx="49" cy="10" r="1.6"/><circle cx="54" cy="7" r="1.3"/>
      <circle cx="57" cy="2" r="1"/><circle cx="58" cy="13" r="1.2"/>
    </g>`,
  },
];

function sector({ id, name, effect, icon }, i) {
  const angle = i * 60;
  return `<g id="tool-${id}" data-tool="${id}" role="option" aria-label="${i + 1}. ${name}. ${effect}" aria-selected="false" transform="rotate(${angle})">
    <path class="tool-slice" d="M-111-202Q-113-205-110-207A234 234 0 0 1 110-207Q113-205 111-202L64-121Q62-117 58-119A132 132 0 0 0-58-119Q-62-117-64-121Z"/>
    <path class="tool-rim" d="M-79-216A230 230 0 0 1 79-216"/>
    <text transform="translate(0 -212) rotate(${-angle})" y="5" text-anchor="middle">${i + 1}</text>
    <g class="tool-icon" transform="translate(0 -171) rotate(${-angle}) translate(-32 -32)">${icon}</g>
  </g>`;
}

export function createToolWheel({ stage, canvas, enabled, openChange, select }) {
  stage.insertAdjacentHTML(
    'beforeend',
    `
    <button type="button" id="tool-toggle" class="glass" aria-haspopup="dialog" aria-expanded="false" aria-controls="tool-wheel" aria-keyshortcuts="Q" title="Hold Q or press 1–6 to switch tools">
      <kbd>Q</kbd><svg class="tool-icon" aria-hidden="true" viewBox="0 0 64 64"></svg><span></span>
    </button>
    <div id="tool-wheel" role="dialog" aria-label="Choose a tool" aria-modal="true" hidden>
      <div class="tool-dial">
        <div id="tool-options" role="listbox" tabindex="0" aria-label="Tools" aria-describedby="tool-hint">
          <svg role="presentation" viewBox="-240 -240 480 480">
            <defs><linearGradient id="tool-gold" x2="0" y2="1"><stop stop-color="#ffa63b" stop-opacity=".44"/><stop offset="1" stop-color="#f49224" stop-opacity=".15"/></linearGradient></defs>
            ${tools.map(sector).join('')}
            <path id="tool-needle" d="M-6-121L0-130 6-121Z"/>
          </svg>
        </div>
        <div class="tool-hub">
          <span id="tool-hint"></span><strong id="tool-name"></strong><span id="tool-effect"></span>
          <button type="button" id="tool-cancel">Cancel</button>
        </div>
      </div>
    </div>`,
  );
  const q = (s) => stage.querySelector(s);
  const toggle = q('#tool-toggle'),
    wheel = q('#tool-wheel'),
    list = q('#tool-options'),
    dismiss = q('#tool-cancel');
  const hint = q('#tool-hint'),
    name = q('#tool-name'),
    effect = q('#tool-effect'),
    needle = q('#tool-needle');
  const options = tools.map(({ id }) => q(`#tool-${id}`));
  const locked = () => document.pointerLockElement === canvas;
  let selected = 0,
    active,
    held = false,
    relativePress = false,
    x = 0,
    y = 0;

  function badge() {
    const tool = tools[selected];
    toggle.dataset.tool = tool.id;
    toggle.querySelector('svg').innerHTML = tool.icon;
    toggle.querySelector('span').textContent = tool.name;
    toggle.setAttribute('aria-label', `Change tool. Current tool: ${tool.name}`);
  }
  badge();
  function preview(i) {
    if (i === active) return;
    options[active]?.setAttribute('aria-selected', 'false');
    active = i;
    const tool = tools[i];
    options[i].setAttribute('aria-selected', 'true');
    list.setAttribute('aria-activedescendant', options[i].id);
    name.textContent = tool.name;
    effect.textContent = tool.effect;
    needle.setAttribute('transform', `rotate(${60 * i})`);
  }
  function show(hold) {
    if (!enabled()) return;
    held = hold;
    relativePress = false;
    x = y = 0;
    hint.textContent = held ? 'Release Q' : 'Choose a tool';
    wheel.classList.toggle('relative', held || locked());
    preview(selected);
    if (wheel.hidden) {
      stage.classList.add('choosing-tool');
      wheel.hidden = false;
      toggle.setAttribute('aria-expanded', 'true');
      openChange(true);
    }
    list.focus({ preventScroll: true });
  }
  function cancel() {
    if (wheel.hidden) return;
    held = false;
    wheel.hidden = true;
    stage.classList.remove('choosing-tool');
    toggle.setAttribute('aria-expanded', 'false');
    openChange(false);
    if (enabled()) canvas.focus({ preventScroll: true });
  }
  function equip(i) {
    if (!enabled()) {
      cancel();
      return;
    }
    cancel();
    if (i === selected) return;
    selected = i;
    badge();
    select(tools[i].id);
  }

  // Pointer lock retargets even menu clicks to the canvas. Intercept before the room's
  // handlers, without ever dropping the lock (which would itself pause the game).
  function consume(e) {
    e.preventDefault();
    e.stopImmediatePropagation();
  }
  function aim(e) {
    if (!enabled()) {
      cancel();
      return;
    }
    if (e.pointerType !== 'touch' && (held || locked())) {
      // Start at the hub regardless of cursor position. Bound the accumulated travel
      // so one fast flick doesn't require an equally long trip back to change tools.
      x += e.movementX;
      y += e.movementY;
      const r = Math.hypot(x, y);
      if (r > 90) {
        x *= 90 / r;
        y *= 90 / r;
      }
      if (r < 14) preview(selected);
      else preview((Math.round((Math.atan2(x, -y) * 3) / Math.PI) + 6) % 6);
    } else {
      const option = e.target.closest('[role=option]');
      if (option) preview(options.indexOf(option));
    }
  }
  toggle.addEventListener('click', () => show(false));
  for (const event of ['pointerdown', 'pointermove', 'pointerup', 'click', 'contextmenu']) {
    stage.addEventListener(
      event,
      (e) => {
        if (wheel.hidden) return;
        consume(e);
        if (event === 'pointermove') aim(e);
        else if (event === 'pointerdown') {
          relativePress = e.pointerType === 'mouse' && (held || locked());
          if (!relativePress) aim(e);
        } else if (event === 'contextmenu') cancel();
        else if (event === 'click') {
          // Ignore the release of an action that began before Q was pressed.
          if (relativePress) equip(active);
          else if (e.target !== canvas) {
            const option = e.target.closest('[role=option]');
            if (option) equip(options.indexOf(option));
            else cancel();
          }
        }
      },
      true,
    );
  }
  window.addEventListener(
    'keydown',
    (e) => {
      if (e.ctrlKey || e.altKey || e.metaKey) {
        cancel();
        return;
      }
      if (!enabled()) {
        cancel();
        return;
      }
      const digit = /^(?:Digit|Numpad)([1-6])$/.exec(e.code);
      if (e.code === 'KeyQ' || digit) {
        consume(e);
        if (!e.repeat) {
          if (digit) equip(+digit[1] - 1);
          else show(true);
        }
        return;
      }
      if (wheel.hidden) return;
      consume(e);
      switch (e.code) {
        case 'Escape':
          cancel();
          break;
        case 'Tab':
          (document.activeElement === list ? dismiss : list).focus({ preventScroll: true });
          break;
        case 'ArrowUp':
        case 'ArrowLeft':
        case 'ArrowDown':
        case 'ArrowRight':
          list.focus({ preventScroll: true });
          preview((active + (e.code === 'ArrowUp' || e.code === 'ArrowLeft' ? 5 : 1)) % 6);
          break;
        case 'Enter':
        case 'Space':
          if (!e.repeat) {
            if (document.activeElement === dismiss) cancel();
            else equip(active);
          }
      }
    },
    true,
  );
  window.addEventListener(
    'keyup',
    (e) => {
      if (!held || e.code !== 'KeyQ') return;
      consume(e);
      equip(active);
    },
    true,
  );
  window.addEventListener('blur', cancel);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) cancel();
  });
  return {
    get open() {
      return !wheel.hidden;
    },
    get selected() {
      return tools[selected].id;
    },
    cancel,
  };
}
