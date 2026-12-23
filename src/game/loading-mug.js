// Keep paint servers and fragment references local even with two loaders mounted.
let serial = 0;

function gradient(id, axis, stops) {
  const [x1, y1, x2, y2] = axis;
  return `<linearGradient id="@${id}" gradientUnits="userSpaceOnUse" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}">${stops
    .map(([at, color, alpha = 1]) => `<stop offset="${at}%" stop-color="#${color}" stop-opacity="${alpha}"/>`)
    .join('')}</linearGradient>`;
}

const glaze =
  gradient(
    'body',
    [67, 0, 189, 0],
    [
      [0, 'b8a894'],
      [2, 'e4d5bd'],
      [9, 'fff9e9'],
      [24, 'fffbed'],
      [39, 'f3ecdb'],
      [56, 'ded2bd'],
      [71, 'b3a38e'],
      [85, '837565'],
      [94, '73665b'],
      [98, '9d988c'],
      [100, 'dee7e2'],
    ],
  ) +
  gradient(
    'turn',
    [0, 126, 0, 176],
    [
      [0, '4b3120', 0],
      [45, '64452e', 0.09],
      [78, '4c3423', 0.47],
      [85, 'e6c294', 0.15],
      [100, '241910', 0.83],
    ],
  ) +
  gradient(
    'blue',
    [70, 0, 186, 0],
    [
      [0, '13235d'],
      [10, '2c54a2'],
      [21, '4568ae'],
      [41, '23468c'],
      [68, '101e51'],
      [93, '060f32'],
      [100, '49678b'],
    ],
  ) +
  gradient(
    'lip',
    [75, 38, 175, 82],
    [
      [0, 'e4d9c6'],
      [18, 'fffff9'],
      [51, 'f5eddc'],
      [85, 'ddd1be'],
      [100, 'fff4d7'],
    ],
  ) +
  gradient(
    'well',
    [90, 70, 176, 39],
    [
      [0, '605143'],
      [43, '94816c'],
      [81, 'e6dac3'],
      [100, 'fff7e6'],
    ],
  ) +
  gradient(
    'brew',
    [128, 47, 131, 77],
    [
      [0, '995027'],
      [13, '54230d'],
      [37, '2b1006'],
      [76, '160904'],
      [100, '51200b'],
    ],
  ) +
  gradient(
    'loop',
    [187, 68, 229, 138],
    [
      [0, '807366'],
      [16, 'bcae95'],
      [25, 'f9efd9'],
      [30, 'fffdec'],
      [48, 'c4b59e'],
      [64, '918477'],
      [77, 'e1d2ba'],
      [100, '8b7866'],
    ],
  ) +
  gradient(
    'clay',
    [72, 45, 175, 176],
    [
      [0, 'fcdfb8'],
      [36, 'a58b72'],
      [64, '6a5342'],
      [100, 'cfaf8d'],
    ],
  ) +
  gradient(
    'spill',
    [0, -66, 8, 56],
    [
      [0, 'faa54c'],
      [24, '9c4210'],
      [48, '502009'],
      [72, '2f0e05'],
      [93, '6b250a'],
      [100, 'b4551c'],
    ],
  ) +
  gradient(
    'wet',
    [0, -17, 0, 17],
    [
      [0, '8b3610'],
      [27, '4a1c09'],
      [44, 'a1582a'],
      [49, '51250f'],
      [68, '1b0b04'],
      [100, '703315'],
    ],
  );

// The returns on the strap sit behind the wall. A second, narrower contour
// describes its rolled inside edge, which catches the bounce from the foot.
const handle = `<path fill="url(#@loop)" fill-rule="evenodd" d="M177 70C196 61 215 61 226 73C244 93 230 131 201 143Q192 147 177 148L177 129C201 131 220 107 217 88Q214 75 200 78Q187 80 178 88Z"/>
  <path fill="#493b32" opacity=".63" d="M185 82C210 66 220 81 220 91C218 76 204 74 185 88ZM183 143C213 142 232 112 232 90C234 119 210 146 183 148Z"/>
  <path fill="#fffcf0" d="M189 66Q219 56 230 80Q219 60 189 68ZM186 129Q206 126 216 102Q208 128 186 132Z"/>
  <path fill="none" stroke="#fff9ec" stroke-linecap="round" opacity=".8" d="M210 67Q224 70 228 84M230 89L230 96M214 117Q206 130 195 134"/>`;

const rim = `<ellipse cx="128" cy="57" rx="61" ry="22" fill="url(#@lip)"/>
  <ellipse cx="128" cy="57" rx="55.7" ry="18.3" fill="url(#@well)"/>
  <path fill="#fff" d="M69 56C70 43 103 35 131 36C97 37 74 45 69 56ZM141 75Q183 71 184 56C186 65 171 74 141 75Z"/>
  <path d="M80 48Q104 35 148 40" fill="none" stroke="#897865" stroke-width=".65"/>`;

const coffee = `<path fill="url(#@brew)" d="M75 62C78 54 101 48 128 48S178 54 181 62C175 70 153 75.3 128 75.3S81 70 75 62Z"/>
  <path fill="#c47735" d="M76 62C79 53 109 48 129 49C104 50 84 54 80 62Q84 68 104 72Q81 69 76 62Z"/>
  <path fill="#ffd898" d="M83 57Q92 52 112 51Q95 53 83 59ZM158 52Q177 56 179 62Q176 57 158 52Z"/>
  <path fill="#ffefcc" opacity=".8" d="M91 58L105 55L100 60L87 63ZM106 55L110 54L107 59L102 60Z"/>
  <path fill="#e4a263" d="M115 51h3v1h-3zM85 65h2v1h-2zM91 67h1v1h-1zM162 66q9-2 14-6q-2 5-14 6"/>`;

const wall =
  'M67 57C67 69 94 79 128 79S189 69 189 57Q188 121 185 144Q184 156 175 161L174 165C166 180 90 180 82 165L81 161Q72 156 71 144Q68 121 67 57Z';
const face = `<path d="${wall}" fill="url(#@body)"/><path d="${wall}" fill="url(#@turn)"/>
  <path fill="url(#@blue)" d="M70.1 133C74 160 182 160 185.9 133L185.3 141C180 169 76 168 70.7 141Z"/>
  <path fill="none" stroke="#1a3271" stroke-width="1.1" d="M71 145C78 172 178 172 185 145"/>
  <path fill="#483126" opacity=".5" d="M81 161C105 174 153 174 175 161Q153 180 81 161Z"/>
  <path fill="#fffef6" opacity=".65" d="M76 72Q78 75 81 76L84 131Q84 140 82 143Q78 140 76 72ZM84 77L86 78L87 114ZM95 81L104 83L103 92L95 90Z"/>
  <path fill="#c5eeff" opacity=".42" d="M183 74L186 70L183 120L181 130ZM177 145L183 138Q182 147 177 151Z"/>
  <path fill="#fffdf6" d="M67 57C71 84 182 85 189 57C187 87 68 89 67 57Z"/>
  <path fill="none" stroke="#fff" stroke-width="1.4" stroke-linecap="round" d="M73 66Q85 75 107 77.5M112 78L119 78.5M165 74L169 73"/>`;

// Only HTML layer transforms and opacity animate. The compositor can keep
// playing the entire loop during synchronous geometry and shader setup.
const cycle = { duration: 2520, iterations: Infinity, delay: 420, fill: 'both' };
const ease = 'cubic-bezier(.36,0,.64,1)';
const rise = 'cubic-bezier(.26,.68,.59,1)',
  fall = 'cubic-bezier(.41,0,.74,.32)';

// One ballistic arc and a short bounce, then a faster sweep home. Each
// fragment has a tight view box so the small chips cost only a small layer.
function fly(layer, art, x, y, dx, top, floor, spin, land, fold, size = 90) {
  const t = land / 100;
  function at(offset, drift, height, turn, scale, easing = 'linear', opacity = 1) {
    const px = (100 * dx * drift) / size,
      py = (100 * (height - y)) / size;
    return {
      offset,
      opacity,
      easing,
      transform: `translate(${px}%,${py}%) rotate(${turn * spin}deg) scaleY(${scale})`,
    };
  }
  const bounce = floor - (floor - top) * 0.12,
    drop = size === 16;
  const frames = [
    at(0, 0, y, 0, 1, 'linear', 0),
    at(0.16, 0, y, 0, 1, 'linear', 0),
    at(0.175, 0, y, 0, 1, 'linear', drop ? 0 : 1),
  ];
  // Slow only the vertical component at the apex. The shards keep
  // travelling sideways and turning through the crest in both directions.
  for (let i = 1; i <= 10; i++) {
    const u = i / 10,
      v = 2 * u - 1;
    const height = top + v * v * ((v < 0 ? y : floor) - top);
    frames.push(
      at(
        0.175 + (t - 0.175) * u,
        0.91 * u,
        height,
        u,
        i <= 5 ? 1 + (fold - 1) * 2 * u : fold + (0.54 - fold) * v,
      ),
    );
  }
  frames.push(
    at(t + 0.045, 0.97, bounce, 1.08, 0.79, fall),
    at(t + 0.1, 1, floor, 1.13, 0.47),
    at(0.69, 1, floor, 1.13, 0.47),
  );
  for (let i = 1; i <= 12; i++) {
    const u = i / 12,
      v = u * u * (3 - 2 * u);
    const height = floor + (y - floor) * v - 4 * v * (1 - v) * ((floor + y) * 0.5 - top);
    frames.push(
      at(
        0.69 + 0.245 * u,
        1 - v,
        height,
        1.13 * (1 - v),
        0.47 + 0.53 * v,
        'linear',
        drop ? Math.min(1, (1 - v) * 10) : 1,
      ),
    );
  }
  frames.push(at(0.95, 0, y, 0, 1, 'linear', 0), at(1, 0, y, 0, 1, 'linear', 0));
  layer(art, frames, x - size / 2, y - size / 2, size, size);
}

// Shared fracture vertices, not a grid. Each mask takes its own patch of
// the original glaze and stripe with it. The clay below is the cut edge.
const pieces = [
  ['M61 48L96 69L102 88L100 91L115 109L91 102L85 103L61 91Z', 85, 85, -45, 66, 169, -173, 52, 0.61],
  ['M96 69L137 73L134 94L127 102L122 116L115 109L100 91L102 88Z', 117, 93, -6, 32, 166, 194, 56, 0.74],
  ['M137 73L172 68L158 89L152 90L132 111L122 116L127 102L134 94Z', 146, 91, 18, 53, 168, 131, 51, 0.46],
  ['M172 68L195 48L195 103L169 105L155 100L132 111L152 90L158 89Z', 170, 88, 54, 62, 166, 210, 57, 0.79],
  ['M61 91L85 103L91 102L115 109L122 116L94 126L80 121L61 126Z', 90, 113, -53, 117, 186, 164, 50, 0.51],
  [
    'M122 116L132 111L155 100L169 105L195 103L195 129L168 123L150 129Z',
    159,
    115,
    66,
    99,
    185,
    -154,
    53,
    0.58,
  ],
  ['M61 126L80 121L94 126L122 116L107 135L103 150L80 171L61 154Z', 88, 143, -20, 92, 171, -217, 55, 0.81],
  ['M80 171L103 150L107 135L122 116L127 148L121 155L125 183L80 183Z', 111, 154, -6, 123, 184, 71, 49, 0.57],
  ['M122 116L150 129L158 151L153 181L125 183L121 155L127 148Z', 140, 151, 1, 99, 182, -89, 54, 0.69],
  ['M150 129L168 123L195 129L192 176L153 181L158 151Z', 171, 149, 10, 130, 187, 163, 48, 0.7],
];

function broken(layer) {
  const back = `<path fill="url(#@well)" d="M67 57A61 22 0 0 1 189 57L182 89L159 76L143 93L119 74L89 87Z"/>
    <path fill="url(#@lip)" d="M67 57A61 22 0 0 1 189 57L184 57A56 18 0 0 0 72 57Z"/>`;
  layer(
    `<g transform="translate(144 181)">
    <path fill="url(#@wet)" stroke="#ad5e25" stroke-width=".75" d="M-111 -4Q-98 -8 -73 -7C-28 -7 -45 -21 6 -15S109 -16 97 -6S129 3 91 6S75 17 38 13S-23 24 -49 13S-101 15 -87 6S-130 4 -111 -4Z"/>
    <path fill="#ffc98b" d="M-75 -3Q-20 -10 -4 -7L-32 -4ZM-28 13Q-13 15 0 12Q-6 16 -28 13ZM52 1L90 -2L75 1Z"/>
    <ellipse cx="-115" cy="10" rx="7" ry="1.6" fill="#89451c"/><ellipse cx="114" cy="5" rx="4" ry="1" fill="#b56827"/>
  </g>`,
    [
      { offset: 0, transform: 'scale(0)' },
      { offset: 0.36, transform: 'scale(0)', easing: rise },
      { offset: 0.59, transform: 'scale(1)' },
      { offset: 0.69, transform: 'scale(1)', easing: ease },
      { offset: 0.84, transform: 'scale(0)' },
      { offset: 1, transform: 'scale(0)' },
    ],
    14,
    161,
    260,
    40,
  );
  fly(layer, '<use href="#@handle"/>', 206, 105, 48, 79, 171, 161, 55, 0.67);
  fly(layer, `<g clip-path="url(#@left)">${back}</g>`, 95, 60, -30, 39, 164, -152, 54, 0.58);
  fly(layer, `<g clip-path="url(#@right)">${back}</g>`, 154, 60, 30, 42, 165, 155, 56, 0.49);
  layer(
    coffee,
    [
      { offset: 0, opacity: 0 },
      { offset: 0.16, opacity: 0 },
      { offset: 0.175, opacity: 1 },
      { offset: 0.23, opacity: 0 },
      { offset: 0.88, opacity: 0 },
      { offset: 0.935, opacity: 1 },
      { offset: 0.95, opacity: 0 },
      { offset: 1, opacity: 0 },
    ],
    72,
    44,
    112,
    36,
  );
  splash(layer);
  for (const [i, [d, ...motion]] of pieces.entries()) {
    const mask = `clip-path="url(#@part${i})"`;
    fly(
      layer,
      `<g transform="translate(2 4)" ${mask}><path d="${wall}" fill="url(#@clay)"/></g>
      <g ${mask}><use href="#@face"/><path d="${d}" fill="none" stroke="#fff5da" stroke-width="2" clip-path="url(#@wall)"/></g>`,
      ...motion,
    );
  }
  for (let i = 0; i < 12; i++) {
    const side = i % 2 ? 1 : -1,
      dx = side * (14 + ((i * 37) % 96)),
      chip = i % 3 === 1;
    const art = chip
      ? '<path d="M-3 -4L3 0L1 5L-2 3Z" fill="#f9ecd0"/><path d="M-3 -4L-2 3L1 5L-4 3Z" fill="#aa8461"/>'
      : `<ellipse rx="${1 + (i % 3) * 0.6}" ry="${2 + (i % 5)}" fill="#9d4618" stroke="#ef8f46" stroke-width=".55"/><path d="M0 -2L1 0L0 1Z" fill="#ffdeb0"/>`;
    const x = 101 + ((i * 17) % 56);
    fly(
      layer,
      `<g transform="translate(${x} 62)">${art}</g>`,
      x,
      62,
      128 + dx - x,
      10 + ((i * 43) % 95),
      170 + ((i * 7) % 24),
      side * (97 + i * 11),
      46 + (i % 12),
      0.85,
      16,
    );
  }
}

function splash(layer) {
  layer(
    `
    <path fill="url(#@spill)" stroke="#d3702b" stroke-width=".8" d="M-109 -33Q-74 -11 -61 -14T-33 -4Q-20 1 -30 -30L-39 -57Q-29 -55 -20 -33Q-6 1 2 -22Q9 -37 6 -71Q15 -61 13 -34Q12 -14 28 -30Q46 -53 57 -48Q41 -46 38 -29Q33 -10 62 -21Q92 -35 137 -31Q103 -29 83 -17Q46 -2 41 26Q35 52 1 55Q-44 59 -49 19Q-53 -3 -109 -33Z"/>
    <path fill="#220b01" opacity=".75" d="M-33 6Q-28 28 -3 30T39 12Q26 18 22 9Q1 17 -5 0Q-5 18 -33 6Z"/>
    <path fill="none" stroke="#ffc583" d="M-83 -21Q-60 -10 -53 -13M-28 -45L-23 -31M10 -59Q14 -30 7 -23M56 -17Q88 -31 106 -30M-24 40Q-14 48 3 48M39 -4L52 -10"/>`,
    [
      { offset: 0, opacity: 0, transform: 'translateY(0) scale(.4,.1)' },
      { offset: 0.17, opacity: 0, transform: 'translateY(0) scale(.4,.1)', easing: rise },
      { offset: 0.27, opacity: 1, transform: 'translateY(18%) scale(1)', easing: fall },
      { offset: 0.42, opacity: 0, transform: 'translateY(74%) scale(1,.15)' },
      { offset: 0.72, opacity: 0, transform: 'translateY(74%) scale(1,.15)', easing: rise },
      { offset: 0.82, opacity: 1, transform: 'translateY(16%) scale(.92,.8)', easing: ease },
      { offset: 0.93, opacity: 0, transform: 'translateY(0) scale(.4,.1)' },
      { offset: 1, opacity: 0, transform: 'translateY(0) scale(.4,.1)' },
    ],
    -140,
    -70,
    280,
    140,
    128,
    60,
  );
}

export function loadingLayers(kind) {
  const stage = document.createElement('div');
  stage.className = 'loading-prop loading-' + kind;
  stage.setAttribute('aria-hidden', 'true');
  const prefix = `prop${++serial}-`;
  function layer(art, frames, x = 0, y = 0, w = 300, h = 210, cx = x + w / 2, cy = y + h / 2) {
    const node = document.createElement('div');
    Object.assign(node.style, {
      left: `${(cx - w / 2) / 3}%`,
      top: `${(cy - h / 2) / 2.1}%`,
      width: `${w / 3}%`,
      height: `${h / 2.1}%`,
    });
    node.innerHTML = `<svg viewBox="${x} ${y} ${w} ${h}">${art}</svg>`.replaceAll('@', prefix);
    stage.append(node);
    if (frames) node.animate(frames, cycle);
  }
  return { stage, layer, fly };
}

export function loadingMug(reduced = false) {
  const { stage: mug, layer } = loadingLayers('mug');
  const cuts = reduced
    ? ''
    : `<clipPath id="@wall"><path d="${wall}"/></clipPath>
    <clipPath id="@left"><path d="M60 30H124L119 49L123 56L116 94H60Z"/></clipPath>
    <clipPath id="@right"><path d="M124 30H190V94H116L123 56L119 49Z"/></clipPath>
    ${pieces.map(([d], i) => `<clipPath id="@part${i}"><path d="${d}"/></clipPath>`).join('')}`;
  layer(`<defs>${glaze}${cuts}<g id="@handle">${handle}</g><g id="@face">${face}</g>
    <radialGradient id="@floor"><stop stop-color="#c7a379" stop-opacity=".3"/><stop offset="1" stop-color="#c7a379" stop-opacity="0"/></radialGradient>
    <radialGradient id="@shadow"><stop offset=".38"/><stop offset="1" stop-opacity="0"/></radialGradient></defs>
    <ellipse cx="145" cy="176" rx="135" ry="23" fill="url(#@floor)"/>
    <ellipse cx="132" cy="173" rx="76" ry="12" fill="url(#@shadow)"/>`);
  layer(
    `<use href="#@handle"/>${rim}${coffee}<use href="#@face"/>`,
    reduced
      ? null
      : [
          { offset: 0, opacity: 1, transform: 'rotate(0deg)', easing: ease },
          { offset: 0.115, opacity: 1, transform: 'rotate(-5deg)', easing: fall },
          { offset: 0.16, opacity: 1, transform: 'rotate(0deg)' },
          { offset: 0.175, opacity: 0 },
          { offset: 0.935, opacity: 0 },
          { offset: 0.95, opacity: 1, transform: 'rotate(0deg)', easing: ease },
          { offset: 0.975, opacity: 1, transform: 'rotate(1deg)', easing: ease },
          { offset: 1, opacity: 1, transform: 'rotate(0deg)' },
        ],
  );
  if (!reduced) broken(layer);
  return mug;
}
