// fal Gallery color system and Pattern Generator palette, in dial order.
export const colors = [
  ['Red', '#EC0648'],
  ['Pink', '#F57EC3'],
  ['Light Pink', '#FFC4D8'],
  ['Light Purple', '#D5BBFF'],
  ['Purple', '#AB77FF'],
  ['Dark Purple', '#5718C0'],
  ['Royal Blue', '#115EF3'],
  ['Baby Blue', '#3FB5FE'],
  ['Light Blue', '#C5E9FF'],
  ['Turquoise', '#99EDFF'],
  ['Sage', '#96AFAC'],
  ['Dark Green', '#004012'],
  ['Chartreuse', '#ADFF00'],
  ['Light Green', '#F1FFD2'],
  ['Yellow', '#FFFF00'],
  ['Light Brown', '#D9D7CC'],
  ['Brown', '#403700'],
  ['Black', '#000000'],
  ['Light Sage', '#E5ECE7'],
  ['White', '#FFFFFF'],
].map(([name, hex]) => {
  const rgb = parseInt(hex.slice(1), 16);
  return { name, hex, r: rgb >> 16, g: (rgb >> 8) & 255, b: rgb & 255 };
});

// Opening and widening in metres, flow at the valve, fan falloff and bore.
// The stencil in the wheel, the free jet and the mark use the same cap.
export const caps = [
  { name: 'Needle', start: 0.009, slope: 0.01, flow: 0.62, falloff: 4.7, bore: 0.5 },
  { name: 'Skinny', start: 0.015, slope: 0.027, flow: 0.78, falloff: 5.1, bore: 0.72 },
  { name: 'Classic', start: 0.028, slope: 0.069, flow: 1, falloff: 5.8, bore: 1 },
  { name: 'Soft', start: 0.047, slope: 0.115, flow: 1.2, falloff: 6.3, bore: 1.18 },
  { name: 'Fat Boy', start: 0.068, slope: 0.184, flow: 1.9, falloff: 3.5, bore: 1.43 },
];
export const standardSpray = { color: 0, cap: 2 };
export const shakeDuration = 1.135;

// Never interrupt a line. Mix a new color, or settle the ball after a few
// seconds of use, between strokes only. Time stops with the game clock.
export function createCan(swing, audio) {
  let selected = standardSpray,
    used = 0,
    due = Infinity,
    until = 0;
  function interrupt() {
    due = Infinity;
    if (!until) return;
    until = 0;
    swing.shake(-Infinity);
    audio.rattle(false);
  }
  return {
    get selected() {
      return selected;
    },
    get shaking() {
      return until > 0;
    },
    select(next, now) {
      if (next.color !== selected.color) due = now;
      selected = next;
      swing.setSpray(next);
    },
    interrupt,
    reset() {
      interrupt();
      used = 0;
    },
    release(now) {
      if (used >= 4) due = now + 0.25;
    },
    step(now, dt, held) {
      if (held) {
        used += dt;
        return;
      }
      if (until && now >= until) until = 0;
      if (now < due) return;
      due = Infinity;
      used = 0;
      until = now + shakeDuration;
      swing.shake(now);
      audio.rattle(true);
    },
  };
}
