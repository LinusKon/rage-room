import {Color, DataTexture, LinearFilter, LinearMipmapLinearFilter, SRGBColorSpace, Vector3} from 'three';
import {bead, cord, finish, grid, join, turn} from './craft.js';
import {pipe, Stock} from './needles.js';

const bark = new Color(0x67432e), tie = new Color(0x274231);
const front = new Vector3(0, 0, 1);
const silver = new Color(0x7fa377), fir = new Color(0x436f49);

// Three cuttings at their actual aspect ratio: flat silver fir, a shorter
// blue spruce and a forked cedar spray. Keep the strip used by pipe() white.
export function firMaterial(random) {
  const w = 1024, h = 512, data = new Uint8Array(w * h * 4);
  for (let i = 0; i < data.length; i += 4) {
    if (i / 4 % w > 860) data.fill(255, i, i + 4);
    else { data[i] = 55; data[i+1] = 95; data[i+2] = 60; }
  }
  function stroke(x, y, dx, dy, radius, rgb, gain) {
    const length = Math.hypot(dx, dy), nx = dx / length, ny = dy / length;
    const margin = Math.ceil(radius / ny);
    for (let j = Math.max(0, Math.floor(y-radius)); j <= Math.min(h-1, y+dy+radius); j++) {
      const axis = Math.round(x + (j-y)*dx/dy);
      for (let i = axis-margin; i <= axis+margin; i++) {
        const t = ((i-x)*nx + (j-y)*ny) / length;
        if (t < 0 || t > 1) continue;
        const edge = ((i-x)*ny - (j-y)*nx) / radius;
        if (Math.abs(edge) > .81 + .47*t - 1.26*t**6) continue;
        const light = gain * (.61 + .47*t + .24*Math.exp(-28*(edge-.18)**2) - .14*edge);
        const k = (j*w+i)*4;
        for (let c = 0; c < 3; c++) data[k+c] = Math.min(255, rgb[c]*light);
        data[k+3] = 255;
      }
    }
  }
  for (let s = 0; s < 3; s++) {
    const x = 128 + 256*s;
    stroke(x, 1, 0, 466, 6, [147, 99, 57], 1);
    const n = [134, 155, 28][s];
    for (let i = 0; i < n; i++) {
      const t = i/n, sign = i%2 ? 1 : -1, y = 7 + 429*t;
      const reach = (1 - .87*t**5) * (.61 + .39*random());
      const long = 1 - .6*t**6;
      if (s < 2) {
        const light = .8 + .42*random() + .09*t;
        const color = s ? [68, 116, 95] : [78, 132, 65];
        stroke(x, y, sign * 115*reach, (42+51*random())*long, 2.2+2.3*random(), color, light);
        if (i%3) stroke(x, y, sign * 46*reach, 77*long, 2.6, [109, 157, 105], light*.82);
      } else {
        const dx = sign * 87*reach, dy = 93*long;
        stroke(x, y, dx, dy, 4, [121, 147, 70], 1);
        for (let j = 0; j < 22; j++) {
          const f = j/22;
          stroke(x+dx*f, y+dy*f, sign*(j%2 ? 30 : -7)*reach, (j%2 ? 19 : 36)*long,
            3.6, [113, 144, 69], .74+.37*random()+.12*f);
        }
      }
    }
  }
  const map = new DataTexture(data, w, h);
  map.colorSpace = SRGBColorSpace;
  map.magFilter = LinearFilter;
  map.minFilter = LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.anisotropy = 4;
  map.needsUpdate = true;
  return finish(.76, 0, {map, alphaTest: .36});
}

// A bent spray has two twisted ranks of needles, not a billboard facing the
// camera. The shorter rear comb never enters the surface behind the wreath.
function cutting(stock, random, root, tip, width, exposure) {
  const axis = tip.clone().sub(root).normalize();
  const across = new Vector3().crossVectors(axis, front).normalize().applyAxisAngle(axis, random()-.5);
  const middle = root.clone().lerp(tip, .51).addScaledVector(across, (random()-.5)*.018);
  const p = new Vector3(), n = new Vector3(), tint = new Color();
  const slot = Math.floor(2.35*random());
  for (let plane = 0; plane < 2; plane++) {
    if (plane) across.applyAxisAngle(axis, 1.26+random()*.52);
    const u = .25*(plane && slot === 2 ? 0 : slot), w = width * (plane ? .78 : 1);
    for (let row = 0; row < 3; row++) {
      const c = row === 0 ? root : row === 1 ? middle : tip;
      across.applyAxisAngle(axis, .33*(random()-.5));
      n.crossVectors(across, axis);
      tint.setScalar(exposure * (.44+.41*row));
      const a = stock.vertex(p.copy(c).addScaledVector(across, -w), n, tint, u, row/2);
      stock.vertex(p.copy(c).addScaledVector(across, w), n, tint, u+.25, row/2);
      if (row) stock.quad(a-2, a-1, a+1, a);
    }
  }
  // Projecting needles break the straight silhouette of each rank at
  // grazing angles. A folded rib catches the stair light as the door opens.
  const base = new Vector3(), normal = new Vector3();
  for (let k = 0; k < 4; k++) {
    const f = .24+.19*k;
    if (f < .51) base.copy(root).lerp(middle,f/.51);
    else base.copy(middle).lerp(tip,(f-.51)/.49);
    across.applyAxisAngle(axis,2.4);
    n.crossVectors(across,axis);
    normal.copy(axis).addScaledVector(across,-.66).normalize();
    tint.copy(fir).multiplyScalar(exposure*.76);
    const a = stock.vertex(p.copy(base).addScaledVector(n,-.00092),normal,tint);
    stock.vertex(p.copy(base).addScaledVector(normal,.00048),normal,tint.copy(silver).multiplyScalar(exposure));
    stock.vertex(p.copy(base).addScaledVector(n,.00092),normal,tint.copy(fir).multiplyScalar(exposure));
    stock.vertex(p.copy(base).addScaledVector(across,width*(1-.82*f**4)).addScaledVector(axis,width*.63),
      normal,tint.copy(silver).multiplyScalar(exposure*1.33));
    stock.indices.push(a,a+1,a+3, a+1,a+2,a+3);
  }
}

// Cut through the bundled stems, not through a solid torus. Each fork and
// all the combs growing on it stay together when a section breaks loose.
export function boughs(curve, count, scale, random, lamps, ring = false) {
  const cuts = [], length = curve.getLength(), ties = Math.ceil(length / (count * .014 * scale));
  const steps = Math.ceil(ties / 2);
  for (let k = 0; k < count; k++) {
    const stock = new Stock(true), at = t => curve.getPointAt((k+t)/count);
    const stem = Array.from({length: steps+1}, (_, j) => at(j/steps));
    pipe(stock, stem, .009*scale, 7, bark);
    for (let j = 0; j < ties; j++) {
      const t = (j+.16+.68*random())/ties, f = (k+t)/count;
      const base = at(t), forward = curve.getTangentAt(f);
      const side = new Vector3().crossVectors(forward, front).normalize();
      const sign = (j+k*ties)%2 ? 1 : -1;
      const s = scale * (.77+.31*random());
      // Let the outside tips hang past the last tie but taper into points.
      if (!ring && f < .5) forward.negate();
      const reach = ring ? s : s*Math.min(1, .38+length*Math.min(f,1-f)*6);
      const joint = base.clone().addScaledVector(forward, .049*reach)
        .addScaledVector(side, sign*.023*s).addScaledVector(front, .021*s);
      pipe(stock, [base, joint], [.0037*s, .0017*s], 4, bark, false);
      const lifted = j%3 === 1;
      for (let fork = 0; fork < 5; fork++) {
        const root = base.clone().lerp(joint, fork*.25);
        const tip = root.clone().addScaledVector(forward, (.052+.046*random())*reach)
          .addScaledVector(side, sign*(fork%2 ? -.023 : .042)*s*(.42+.79*random()))
          .addScaledVector(front, s*((lifted ? .037 : -.009)+.024*random()));
        cutting(stock, random, root, tip, (.019+.010*random())*s, (.79+.52*random())*(lifted ? 1.22 : .87));
      }
    }
    for (const {t, point} of lamps) if (Math.floor(t*count) === k) {
      pipe(stock, [curve.getPointAt(t), point], [.0016,.0038], 5, tie);
    }
    cuts.push(stock.geometry());
  }
  return {geometry: join(...cuts), cuts};
}

// Holly blades fold down the midrib and scallop between alternating spines.
// A dark style scar sits on the end of each lacquered berry.
export function holly(random) {
  const blades = [], berries = [], brown = 0x60311d;
  for (let i = 0; i < 4; i++) {
    const a = i*1.9 + random()*.4, length = .062+.035*random();
    const axis = new Vector3(Math.cos(a),Math.sin(a),.12+.22*random());
    const cross = new Vector3(-axis.y,axis.x,0).applyAxisAngle(axis.clone().normalize(), random()-.5);
    const green = i%2 ? 0x286339 : 0x1c5137;
    blades.push(grid(4, 12, (x, y) => {
      const t = y/12, s = (x-2)/2;
      const spike = (y%3 === 1 ? .026 : .017)*Math.sin(Math.PI*t)**.68;
      const p = axis.clone().multiplyScalar(length*t + (x%4 === 0 ? .22*spike : 0))
        .addScaledVector(cross, (.0006+spike)*s);
      p.z += .009*Math.sin(Math.PI*t) + .006*s*s*Math.sin(11*t+a) - .005*Math.abs(s);
      return [p.toArray(), x === 2 ? 0x638443 : x%2 ? green : 0x3e7743];
    }));
  }
  for (let i = 0; i < 7; i++) {
    const a = i*turn/6, radius = .0091+.0027*random();
    const x = i ? Math.cos(a)*.0205 : 0, y = i ? Math.sin(a)*.0205 : 0, z = i ? .019+.012*random() : .036;
    const fruit = i%3 ? 0xdc1424 : 0xff4121;
    berries.push(cord([[0,0,0],[x*.8,y*.8,z*.4],[x,y,z]],.0013,brown,2,3),
      bead([x,y,z],[radius,radius,radius*1.05],fruit,9),
      bead([x*1.22,y*1.22,z+radius*.92],[.002,.0017,.0012],0x3c1e19,5));
  }
  const cuts = [join(...blades),join(...berries)];
  return {geometry: join(...cuts), cuts};
}

// Open woody scales run in opposing Fibonacci spirals, with a pale woody
// lip and a much darker shadow in each pocket. Local +Y points to the tip.
export function pinecone(random) {
  const pieces = [bead([0,.04,0],[.018,.042,.018],0x522a1a,10)];
  for (let i = 0; i < 57; i++) {
    const t = i/57, a = i*2.39996;
    const r = .027 * (.44+.56*Math.sin(Math.PI*(.08+t**.72))) * (.93+.14*random());
    const color = i%3 ? 0xac6339 : 0x935433;
    pieces.push(grid(3, 2, (x, y) => {
      const s = (x-1.5)/1.5, angle = a+s*(y===2 ? .36 : .46);
      const radius = r*(y===0 ? .34 : y===1 ? .91 : 1.12)-.003*s*s;
      return [[radius*Math.cos(angle), .003+t*.069 + .009*y - .003*s*s, radius*Math.sin(angle)],
        y===0 ? 0x492219 : y===1 ? color : 0xe2ad70];
    }));
  }
  return join(...pieces);
}
