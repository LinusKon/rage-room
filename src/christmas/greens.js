import {CatmullRomCurve3, Color, Euler, Matrix4, Quaternion, Vector3} from 'three';
import {createRng} from '../util/rng.js';
import {bead, cord, finish, grid, join, swatch, turn} from './craft.js';
import {boughs, firMaterial, holly, pinecone} from './floristry.js';

const pi = Math.PI, v = (x, y, z) => new Vector3(x, y, z);
const brass = 0xeaae54, gilt = 0xffda87;
const wine = [0x780e20, 0xb20e29, 0xe32134], honey = [0x9d5020, 0xe99b36, 0xffd67b];
const cream = [0xb37e47, 0xf5d799, 0xffedca];

// Velvet cut on the bias, with two fine gold selvedges. The coordinates
// along the grain continue round the back of each hollow loop.
function ribbon(rows, shades, point) {
  const widths = [-1,-.96,-.9,-.84,-.49,0,.49,.84,.9,.96,1];
  return grid(widths.length-1, rows, (x,y) => {
    const s = widths[x], t = y/rows, [p, light] = point(s,t);
    const tint = Math.abs(s) === .96 ? gilt : shades[light];
    return [p, tint, s*.5+.5, t*rows/6];
  });
}

function bow(shades, fall, spread) {
  const cuts = [];
  for (const side of [-1,1]) {
    cuts.push(ribbon(26, shades, (s,t) => {
      const loop = Math.sin(pi*t), tilt = side === 1 ? .31 : .19;
      const reach = (.014+.136*loop)*(side===1 ? 1 : .92);
      const across = s*(.016+.036*loop);
      const crease = Math.sin(s*7+.4)*.009*(1-.63*loop);
      const depth = .034*Math.sin(turn*t)-.014*loop+crease+.006*s*s;
      return [[side*(reach-across*tilt), reach*tilt+across+.013*Math.sin(turn*t), depth],
        t>.5 ? 0 : s<0 || s>.7 ? 1 : 2];
    }));
    cuts.push(ribbon(18, shades, (s,t) => {
      const w = .024+.016*Math.sin(1.8*t), wave = Math.sin(7*t+side);
      const reach = .017+spread*(1-Math.cos(t*1.72))+.014*wave;
      const notch = .044*(1-Math.abs(s))*t**8;
      return [[side*(reach+s*w), -fall*t*(side===1 ? .91 : 1)+notch+.016*s*t,
        -.014+.014*wave+.009*Math.sin(4*s-6*t)], wave<-.55 ? 0 : s>.4 ? 2 : 1];
    }));
  }
  cuts.push(grid(24, 8, (x,y) => {
    const a = x*turn/24, s = (y-4)/4, fold = .002*Math.cos(9*s+a);
    return [[s*.028+.006*Math.cos(a), (.031+fold)*Math.cos(a), (.046+fold)*Math.sin(a)],
      Math.abs(s)===1 ? shades[0] : shades[Math.sin(a)>.35 ? 2 : 1]];
  }, true));
  return {geometry: join(...cuts), cuts};
}

// Bell mouth turns towards the viewer: rolled lip, shadowed inside wall,
// striker and an eye threaded onto a doubled length of gilt wire.
function bell(side) {
  const profile = [[.002,.001,brass],[.014,.002,gilt],[.023,.009,brass],[.026,.019,brass],
    [.026,.022,gilt],[.025,.025,0x975023],[.027,.044,brass],[.034,.061,gilt],[.041,.067,brass],
    [.043,.071,gilt],[.043,.074,brass],[.039,.076,gilt],[.035,.071,0xa56824],[.023,.046,0x743b16],
    [.021,.018,0x51290e],[.001,.011,0x51290e]];
  const shell = grid(28, profile.length-1, (x,y) => {
    const a = x*turn/28, [r,h,color] = profile[y];
    return [[r*Math.cos(a),-h,r*Math.sin(a)],color];
  }, true);
  const loop = Array.from({length:13}, (_,i) => [.009*Math.cos(i*turn/12), .009+.01*Math.sin(i*turn/12), 0]);
  const casting = join(shell, cord(loop,.0022,gilt,14,5),
    cord([[0,-.008,0],[0,-.04,0],[0,-.072,0]], .0024,brass,3),
    bead([0,-.072,0],[.012,.015,.012],gilt,12));
  casting.rotateX(-.33).rotateZ(side*.31).translate(.032*side,-.041+(side===1 ? 0 : -.022),0);
  return join(casting, cord([[0,0,0],[.017*side,-.008,-.004],
    [.028*side,-(side===1 ? .028 : .050),-.005],[.009*side,-.003,.005]],.0018,gilt,8));
}

// A pin and keeper run through the bound stems. Unlike the small pins on
// cabinets, the door boss carries the ring by a visible doubled wire loop.
function mounting(door) {
  const parts = [bead([0,0,.004],[.019,.019,.006],brass,12),
    cord([[0,0,door ? -.015 : -.001],[0,0,.033],[0,.006,.057]],.0043,brass,5,7),
    bead([0,.006,.056],[.008,.008,.009],gilt,10)];
  if (door) parts.push(cord([[0,0,.03],[-.046,-.103,.041],[0,-.121,.062],[.046,-.103,.041],[0,0,.03]],.0026,brass,20));
  return join(...parts);
}

export function greens(add) {
  const random = createRng(241292);
  const metal = finish(.29,.74), waxy = finish(.25,.055), woody = finish(.88);
  const foliage = firMaterial(random);
  const velvet = finish(.77,.06,{map:swatch(96,96,(u,t) => [0xffffff,.88+.12*random()+.036*Math.sin((u+t)*turn*27)])});
  const bulbs = finish(.22,0,{emissive:new Color(0xffad47),emissiveIntensity:2.4});

  // Design in the visitor's view (+Z out of the surface), then put both
  // intact and broken skins into world metres before physics sees them.
  function area(prefix, origin, yaw, entry = false) {
    const frame = new Matrix4().makeRotationY(yaw).setPosition(...origin);
    function part(name, type, label, kind, parent, mass, material, mesh, at = v(), size = 1, rotation = [], lights) {
      const key = `${prefix}-${name}`;
      const matrix = new Matrix4().compose(at,new Quaternion().setFromEuler(new Euler(...rotation)),v(size,size,size)).premultiply(frame);
      const geometry = mesh.geometry ?? mesh;
      geometry.applyMatrix4(matrix);
      for (const cut of mesh.cuts ?? []) cut.applyMatrix4(matrix);
      add({key,type,label,kind,parent,mass,material,geometry,cuts:mesh.cuts,entry,lights});
      return key;
    }
    function mount(name, parent, x, y) {
      return part(name,'anchor','Brass garland hook','metal',parent,.039,metal,mounting(entry),v(x,y,0));
    }
    function tie(name, parent, at, size, shade, angle, fall = .245, spread = .079) {
      return part(name,'bow','Wired velvet bow','fabric',parent,.064*size,velvet,bow(shade,fall,spread),at,size,[0,0,angle]);
    }
    function chime(name, parent, at, side, size) {
      part(name,'bell','Cast brass bell','metal',parent,.093*size,metal,bell(side),at,size);
    }
    function berry(name, parent, at, size) {
      part(name,'holly','Winter holly','wood',parent,.025*size,waxy,holly(random),at,size,[0,0,turn*random()]);
    }
    function cone(name, parent, at, angle, size) {
      part(name,'cone','Scots pine cone','wood',parent,.037*size,woody,pinecone(random),at,size,[.56,0,angle,'ZXY']);
    }
    function swag(name, parent, route, scale, shade, accents, lamps) {
      const curve = new CatmullRomCurve3(route.map(([x,y]) => v(x,y,.045)));
      const length = curve.getLength(), lights = [];
      for (let i=0; i<lamps; i++) {
        const t = (i+.55+.27*(random()-.5))/lamps;
        const point = curve.getPointAt(t);
        point.y += (i%2 ? .039 : -.045)*scale;
        point.z += .067*scale;
        lights.push({point,t});
      }
      const support = part(name,'swag','Fresh fir garland','wood',parent,.54*length,foliage,
        boughs(curve,Math.ceil(length/.24),scale,random,lights));
      // The sash passes under the tips, then billows over the face every
      // third of a metre. Each cut follows one turn of the same cloth.
      const turns = Math.ceil(length/.4), strips = [];
      for (let i=0; i<turns; i++) strips.push(ribbon(16,shade,(s,t) => {
        const f = (i+t)/turns, a = turn*(t+.32);
        const point = curve.getPointAt(f), side = curve.getTangentAt(f).cross(v(0,0,1)).normalize();
        point.addScaledVector(side,scale*(.055*Math.sin(a)+.017*s));
        point.z += scale*(.038+.039*Math.cos(a)+.005*s*s);
        return [point.toArray(),Math.cos(a)<0 ? 0 : s>.44 ? 2 : 1];
      }));
      part(`${name}-sash`,'ribbon','Gold edged ribbon','fabric',support,length*.021,velvet,
        strips.length>1 ? {geometry:join(...strips),cuts:strips} : strips[0]);
      for (const [i, [t,offset,angle]] of accents.entries()) {
        const at = curve.getPointAt(t);
        at.z += .049*scale;
        at.y += offset;
        if (angle == null) berry(`${name}-holly${i}`,support,at,scale);
        else cone(`${name}-cone${i}`,support,at,angle,scale);
      }
      if (lights.length) {
        const beads = lights.map(({point}) => bead(point.toArray(),[.008,.009,.008],0xffe1a8,8));
        part(`${name}-lights`,'bulb','Rice lights','glass',support,.007*lamps,bulbs,
          {geometry:join(...beads),cuts:beads},v(),1,[],lights.map(({point}) => ({
            at:point.clone().applyMatrix4(frame).toArray(),size:.076,color:0xffb25d,group:prefix
          })));
      }
      return support;
    }
    return {part,mount,tie,chime,berry,cone,swag};
  }

  // Exterior of the swinging apartment door. Leave the middle open for
  // the spyhole, with the bells gathered under the bow, not in the centre.
  const door = area('entry',[2.375,1.50,4.68],pi/2,true);
  const hook = door.mount('hanger',9801,0,.331);
  const circle = (a, r, z) => v(r*Math.sin(a),r*Math.cos(a),z);
  const ring = new CatmullRomCurve3(Array.from({length:24},(_,i) => circle(i*turn/24,.231,.046)),true);
  const wreath = door.part('wreath','wreath','Christmas wreath','wood',hook,.93,foliage,boughs(ring,8,1,random,[],true));
  for (const [i,a] of [.81,1.44,2.07,2.78,3.31,4.12,4.78,5.38].entries()) {
    door.berry(`holly${i}`,wreath,circle(a,i%2 ? .218 : .254,.094),.88+.25*random());
  }
  for (const [i,a] of [1.08,2.46,3.69,5.14].entries()) {
    door.cone(`cone${i}`,wreath,circle(a,.228,.079),-a+(i%2 ? 1.15 : -1.18),1.12);
  }
  const knot = door.tie('velvet',wreath,v(0,.238,.124),1,wine,-.047,.19,.16);
  for (const side of [-1,1]) door.chime(`bell${side}`,knot,v(0,.226,.153),side,.88);

  // Two scallops tied over the living-room side of the bedroom lintel.
  const hall = area('lintel',[.16,2.36,1.01],0);
  const centre = hall.mount('centre',27991,0,0);
  for (const side of [-1,1]) {
    const pin = hall.mount(`end${side}`,side<0 ? 27989 : 27979,.665*side,-.021);
    const support = hall.swag(`spray${side}`,[centre,pin],
      [[0,0],[.31*side,-.128],[.665*side,-.021],[.696*side,-.186]],.87,honey,
      [[.22,.018],[.45,-.008,side*2.5],[.62,-.011],[.84,0]],6);
    hall.chime(`chime${side}`,support,v(side*.66,-.035,.097),side,.72);
  }
  hall.tie('knot',centre,v(0,0,.097),.91,wine,.04,.284);

  // Kitchen and mirror face -Z; positive local x runs to the viewer's right
  // (decreasing world x). Keep fittings on the actual cupboard leaves.
  const kitchen = area('cupboard',[-1.435,2.165,8.506],pi);
  const scallops = [[-.648,0],[-.32,-.177],[.104,0],[.382,-.146],[.65,0]];
  const pins = [[15132,0],[15116,1],[15105,2],[15107,4]].map(([id,i]) => kitchen.mount(`pin${i}`,id,...scallops[i]));
  const festoon = kitchen.swag('festoon',pins,scallops,.79,wine,
    [[.105,-.014],[.212,-.012,2.58],[.366,.014],[.63,0],[.755,.012,-2.24],[.9,-.014]],9);
  for (const [i,x] of [-.648,.104,.636].entries()) kitchen.tie(`knot${i}`,festoon,v(x,-.01,.103),i===1 ? .81 : .63,honey,.085-i*.07,.31);

  const bed = area('headboard',[-1.21,2.374,-4.65],0);
  const pinsBed = [bed.mount('left',107,-.66,0),bed.mount('right',109,.67,0)];
  const swag = bed.swag('mantle',pinsBed,[[-.727,-.202],[-.66,0],[-.33,-.105],[.06,-.132],[.42,-.067],[.67,0],[.72,-.154]],
    .89,wine,[[.086,0],[.21,-.013,2.87],[.323,.01],[.462,.003],[.568,-.014,-2.17],[.72,0],[.81,-.01,2.42],[.947,0]],10);
  bed.tie('left-knot',swag,v(-.66,0,.103),.81,cream,.14,.28);
  bed.tie('right-knot',swag,v(.67,0,.103),.71,cream,-.17);

  // Short, asymmetric spray on the arch, out of the way of both sconces.
  const bath = area('mirror',[.737,2.023,8.794],pi);
  const top = bath.mount('clip',19138,0,0);
  const sprig = bath.swag('crest',top,[[-.247,-.083],[-.145,-.018],[0,0],[.141,-.021],[.237,-.102]],.68,cream,
    [[.092,0],[.267,-.008,-2.24],[.753,0],[.93,.01]],0);
  bath.tie('ribbon',sprig,v(-.023,-.006,.09),.56,wine,-.13,.189);
}
