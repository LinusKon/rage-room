import { BufferAttribute, BufferGeometry, Group, Points, ShaderMaterial, Vector3 } from 'three'
import { createRng } from '../util/rng.js'
import { bead, box, cord, face, fracture, grid, join, turn } from './craft.js'
import { place, spun } from './salon-forms.js'
import { waterSurface } from './spa-optics.js'
import { spaFlow } from './spa-flow.js'
import { bindShell } from './spa-shell.js'

const { sin, cos, PI } = Math
const cx = 7.43, cz = 1.22, a = .43, b = .74
const normal = ([x, z, angle], r, y) => [x + r * cos(angle), y, z - r * sin(angle)]

// The coping, waterline, liner and bobbin nozzles all use the same piecewise
// parallel curves. Split the bends as well: a box across a quadrant would
// prevent walking through the opening left by a single missing section.
const sections = []
for (let i = 0; i < 4; i++) {
  const x = i === 0 || i === 3 ? a : -a, z = i < 2 ? -b : b, angle = i * PI / 2
  const n = i % 2 ? 1 : 3
  for (let j = 0; j < n; j++) {
    const span = t => 2 * (j + t) / n - 1
    sections.push(t => [i % 2 ? x * span(t) : x, i % 2 ? z : z * span(t), angle])
  }
  for (let j = 0; j < 2; j++) sections.push(t => [x, z, angle + (t + j) * PI / 4])
}
const jetSites = [0, 1, 2, 4, 6, 8, 9, 10, 12, 14]
const jacket = i => `spa-tub-side-${i}`
const rim = i => `spa-tub-rim-${i}`
const jet = i => `spa-jet-${i}`

// Cut across the actual jacket (including its sloping liner), not a rectangle
// across the bounding box. The outer ring meets the skin exactly; its jagged
// inner edge is the perimeter of the rough, unglazed porcelain underneath.
function sectionCap(station, profile, back, wall) {
  const [x, z, angle] = station
  const rim = [], core = []
  const phase = 29*x + 41*z + angle
  for (let i = 0; i < profile.length; i++) {
    const [r, y] = profile[i], [s, h] = profile[(i+1)%profile.length]
    const [a, b] = profile[(i+profile.length-1)%profile.length]
    const d = Math.hypot(s-r,h-y), prev = Math.hypot(r-a,y-b)
    const n = Math.ceil(d/.023)
    for (let j = 0; j < n; j++) {
      const u = r+(s-r)*j/n, v = y+(h-y)*j/n
      const f = phase + 1.74*rim.length
      const chip = .5+.33*sin(f)+.17*sin(2.58*f)
      const width = (wall ? .0034 : .0018)*(1+1.32*chip)
      let nr = (y-h)/d, ny = (s-r)/d
      if (!j) {
        // Mitre short returns without folding the underside of the coping.
        const mr = nr+(b-y)/prev, my = ny+(r-a)/prev
        const m = 1/Math.max(.75,mr*nr+my*ny)
        nr = mr*m; ny = my*m
      }
      rim.push([u,v,0])
      core.push([u+width*nr,v+width*ny,(back ? 1 : -1)*width*(.28+.68*chip)])
    }
  }
  if (back) { rim.reverse(); core.reverse() }
  const edge = grid(rim.length,1,(i,j) => {
    const k = i%rim.length
    return [j ? core[k] : rim[k], wall ? (j ? 0x116054 : 0x58c2a2) : (j ? 0xb2a083 : 0xfff3cd)]
  },true)
  const bisque = face(core,0xfffef7)
  // The loft cut shader reads -1 as fresh white ceramic instead of clay.
  bisque.attributes.outside.array.fill(-1)
  return join(edge,bisque).rotateY(angle).translate(x,0,z)
}

function segment(at, profile, wall = false, start = 0, end = 1) {
  const [x,z,a] = at(0), [u,v,b] = at(1)
  const span = Math.hypot(u-x,v-z)+.617*(b-a)
  // Use the analytic tangent around the bath. Computing it on a single
  // shard would draw a hard vertical reflection at each internal cut.
  const slopes = profile.map((_, j) => {
    const [r, y] = profile[(j + profile.length - 1) % profile.length]
    const [s, h] = profile[(j + 1) % profile.length]
    const d = Math.hypot(h - y, r - s)
    return [(h - y) / d, (r - s) / d]
  })
  const columns = Math.max(2,Math.ceil(18*(end-start)))
  const sheet = grid(columns, profile.length, (i, j) => {
    const t = start+(end-start)*i/columns, [r, y, color] = profile[j%profile.length]
    return [normal(at(t), r, y), color, t, y]
  })
  for (let i = 0; i <= columns; i++) {
    const angle = at(start+(end-start)*i/columns)[2]
    for (let j = 0; j <= profile.length; j++) {
      const [nr, ny] = slopes[j%profile.length]
      sheet.attributes.normal.setXYZ(i+(columns+1)*j,nr*cos(angle),ny,-nr*sin(angle))
    }
  }
  const g = join(sheet,sectionCap(at(start),profile,false,wall),sectionCap(at(end),profile,true,wall))
  g.userData = {profile,span,interval:[start,end]}
  // The rolled lip shears obliquely. Shift both faces of each break by
  // the same profile-dependent amount; the original end seams stay put.
  if (start || end<1) {
    const {position} = g.attributes
    for (let i = 0; i < position.count; i++) {
      const px = position.getX(i), h = position.getY(i), pz = position.getZ(i)
      const t = a===b ? ((px-x)*(u-x)+(pz-z)*(v-z))/(span*span) :
        Math.atan2(-(pz-z)*cos(a)-(px-x)*sin(a),(px-x)*cos(a)-(pz-z)*sin(a))/(b-a)
      const [sx,sz,angle] = at(t)
      const r = (px-sx)*cos(angle)-(pz-sz)*sin(angle)
      const chip = .016*sin(31*r+15*h)+.008*cos(58*r-74*h)+.003*sin(157*r+201*h)
      const taper = Math.min(1,span*Math.max(0,Math.min(t,1-t))/.04)
      position.setXYZ(i,...normal(at(t+taper*chip/span),r,h))
    }
  }
  return g
}

function footwell(put, { m, ink, gold, bright }) {
  const p = []
  for (const at of sections) for (let i = 0; i < 9; i++) p.push(at(i / 9))
  const profile = [[.195, 0, ink], [.195, .149, 0x659a97], [.172, .149, 0x86c8bc], [.163, .149, 0xc4dfd9]]
  const skin = grid(p.length, profile.length - 1, (i, j) => {
    const [r, y, color] = profile[j]
    return [normal(p[i % p.length], r, y), color]
  }, true)
  const floor = join(skin, face(p.map(v => normal(v, .195, 0)).reverse(), ink, [0, 2]),
    face(p.map(v => normal(v, .163, .149)), 0xc4dfd9, [0, 2]))
  const base = put('spa-tub-base', 'panel', 'Enamel footwell', 'slab', 72, m.enamel, floor)
  const grate = [spun([[.079, 0], [.079, .003, bright], [.072, .008], [.055, .008], [.052, .006, ink]], gold)]
  for (let i = -3; i <= 3; i++) grate.push(box([i * .012, .008, 0], [.004, .003, .104 - .009 * Math.abs(i)], gold))
  put('spa-drain', 'fitting', 'Bath waste', base, .3, m.brass, join(...grate).translate(0, .149, -.62))
}

function basin(put, { m, gold, bright, patina, jade, ivory, ink, loose }) {
  const side = [[.562, 0, ink], [.562, .064, ink], [.606, .08, jade], [.617, .112, jade],
    [.617, .563, 0x226061], [.609, .592, jade], [.597, .609, ink], [.48, .609, ivory],
    [.458, .594, ivory], [.448, .549, 0xf7ffff], [.407, .39, 0xbce8dc], [.356, .273, 0x96cbc1],
    [.302, .209, 0x8ac0b7], [.238, .16, 0x8dbfb7], [.195, .149, 0x8dc6b8], [.195, 0, ink]]
  const lip = [[.604, .609, patina], [.638, .61, gold], [.651, .62, bright], [.652, .631, gold],
    [.651, .637, 0xbaa782], [.651, .663, ivory], [.644, .681, ivory], [.625, .691, ivory],
    [.495, .691, ivory], [.473, .681, ivory], [.462, .66, ivory], [.458, .594, 0xefe8ca], [.48, .609, 0xefe8ca]]
  sections.forEach((at, i) => {
    const panel = segment(at,side,true), { span } = panel.userData
    const part = put(jacket(i), 'panel', 'Whirlpool shell', 'slab', 31, m.enamel, panel)
    put(rim(i), 'panel', 'Rolled porcelain lip', part, 5.1, m.enamel, segment(at, lip))
    const reeds = []
    for (let j = 0; j < 8; j++) {
      const station = at((j + .5) / 8), [x, , z] = normal(station, .615, 0)
      const reed = box([0, .327, 0], [.011, .404, .016], j % 2 ? 0xb27443 : gold)
      const rod = join(reed,bead([0,.533,0],[.008,.026,.009],bright)).rotateY(station[2]).translate(x,0,z)
      rod.userData.railSeat = [(j+.5)*span/8-.006,.125,.012,.428]
      reeds.push(rod)
    }
    for (const [y,width] of [[.118,.013],[.563,.01]]) for (let j = 0; j < 4; j++) {
      const band = grid(4,8,(u,v) => {
        const t = v*turn/8, s = (j*4+u)/16
        return [normal(at(s),.617+width*cos(t),y+width*sin(t)),v<4 ? bright : gold,s,v/8]
      })
      band.userData.railSeat = [j*span/4,y-width,span/4,2*width]
      reeds.push(band)
    }
    put(`spa-tub-flute-${i}`, 'fitting', 'Fluted brass skirt', part, 1.6, m.brass, loose(...reeds))
  })
  for (const i of jetSites) {
    const station = sections[i](.5)
    const ring = spun([[.062, -.031, patina], [.064, -.01], [.059, .005, bright], [.047, .011],
      [.038, .009, patina], [.036, .003, ink]], gold, 24)
    const eye = spun([[.028, .002, ink], [.029, .01, bright], [.021, .023], [.014, .023, patina], [.012, .018, ink]], gold, 16)
    const screws = [-1, 1].map(s => bead([0, .008, s * .05], [.004, .004, .004], ink))
    const shape = join(ring, eye, ...screws).rotateZ(PI / 2 - .33).rotateY(station[2]).translate(...normal(station, .404, .39))
    put(jet(i), 'fitting', 'Swivel massage jet', jacket(i), .36, m.brass, shape)
  }
}

function plumbing(put, { m, gold, bright, patina, ink, loose }) {
  // The short north end is section 5. The cast swan neck projects over the
  // inner edge; both porcelain cross heads mount independently on the deck.
  const socket = spun([[.068, 0], [.068, .019, bright], [.058, .024, patina], [.047, .032],
    [.039, .054], [.045, .059, bright], [.045, .066], [.034, .072]], gold)
  const neck = cord([[0, .052, 0], [0, .235, 0], [0, .3, .026], [0, .346, .11], [0, .334, .201],
    [0, .294, .247], [0, .25, .253]], .032, gold, 32, 16)
  const spout = spun([[.032, .22, ink], [.039, .22], [.039, .226, bright], [.039, .237],
    [.043, .238, patina], [.043, .248, bright], [.034, .258]], gold).translate(0, 0, .253)
  const tap = loose(socket, neck, spout)
  for (const g of [tap.geometry, ...tap.cuts]) g.translate(0, .691, -1.302)
  put('spa-tub-spout', 'fitting', 'Swan-neck filler', rim(5), 1.35, m.brass, tap)
  for (const s of [-1, 1]) {
    const head = [spun([[.048, 0], [.053, .008, bright], [.045, .018], [.023, .038], [.019, .078],
      [.031, .089, bright], [.031, .109], [.024, .114, s < 0 ? 0xb31221 : 0x167393]], gold, 20)]
    for (let i = 0; i < 4; i++) {
      const stem = spun([[.012, 0], [.011, .037], [.017, .059, 0xfff0ce], [.014, .071, 0xfff0ce], [.009, .074]], gold, 12)
      head.push(stem.rotateZ(PI / 2).rotateY(i * PI / 2 + s * .31).translate(0, .096, 0))
    }
    put(`spa-tub-knob-${s}`, 'fitting', s < 0 ? 'Hot tap' : 'Cold tap', rim(5), .43, m.brass,
      join(...head).translate(s * .208, .691, -1.302))
    const rail = cord([[0, 0, -.2], [0, .079, -.2], [0, .098, -.157], [0, .098, .157], [0, .079, .2], [0, 0, .2]], .017, gold, 22, 10)
    const cups = [-.2, .2].map(z => spun([[.038, 0], [.038, .009, bright], [.024, .022]], gold, 16).translate(0, 0, z))
    put(`spa-grip-${s}`, 'fitting', 'Bath grab rail', rim(s > 0 ? 1 : 9), .72, m.brass,
      join(rail, ...cups).translate(s * .99, .691, 0))
  }
}

function headrest(put, { m, gold }) {
  // Padded saddle, with a separate welt at each end and two low leather
  // straps. Only the south ceramic rim carries it.
  const burgundy = 0x862235, end = .354
  function roll(x, angle) {
    const u = x / end, r = 1 - .16 * u ** 6 - .026 * cos(9 * PI * u)
    return [x, .773 + .101 * r * cos(angle) + .029 * u*u, 1.275 + .135 * r * sin(angle)]
  }
  const skins = [], caps = []
  for (const s of [-1, 1]) {
    const disk = x => Array.from({ length: 32 }, (_, i) => roll(x, s * turn * i / 32))
    const endCap = face(disk(s * end), burgundy, [1, 2])
    const piping = grid(32, 6, (i, j) => {
      const t = i * turn / 32, a = j * turn / 6
      const [x, y, z] = roll(s * end, t)
      return [[x + .006 * sin(a), y + .006 * cos(a) * cos(t), z + .006 * cos(a) * sin(t)], gold]
    }, true)
    const pad = grid(32, 28, (i, j) => {
      const x = s * end * j / 28
      const band = Math.abs(Math.abs(x) - .265) < .019
      return [roll(x, s * i * turn / 32), band ? 0x4e1824 : burgundy]
    }, true)
    skins.push(join(pad, piping, endCap))
    caps.push([face(disk(0).reverse(), 0xd7b894, [1, 2])])
  }
  put('spa-headrest', 'upholstery', 'Piped neck bolster', rim(13), 1.12, m.satin, fracture(skins, caps))
}

export function whirlpool(add, kit) {
  const put = place(add, cx, cz)
  footwell(put, kit)
  basin(put, kit)
  plumbing(put, kit)
  headrest(put, kit)
}

// A single draw for the air plumes. The deterministic phase is the only clock;
// rewinding or restoring a nozzle never has to rebuild a particle system.
function bubbles(uniforms, rng) {
  const count = 42 * jetSites.length, geo = new BufferGeometry()
  const sites = new Float32Array(3 * count), motion = new Float32Array(4 * count)
  for (let i = 0; i < count; i++) {
    const j = i % jetSites.length, at = sections[jetSites[j]](.5)
    sites.set(normal(at, .37, .398), 3 * i)
    motion.set([j, rng(), rng() * .2 - .1, rng() * .2 - .1], 4 * i)
  }
  geo.setAttribute('position', new BufferAttribute(sites, 3))
  geo.setAttribute('motion', new BufferAttribute(motion, 4))
  const cloud = new Points(geo, new ShaderMaterial({
    uniforms, transparent: true, depthWrite: false,
    vertexShader: `
      uniform float t, level;
      uniform vec3 nozzles[${jetSites.length}];
      attribute vec4 motion;
      varying float strength;
      void main(){
        vec3 nozzle=nozzles[int(motion.x)];
        float u=fract(t*(1.2+motion.w*3.)+motion.y);
        vec3 v=position;
        v.xz=mix(v.xz,nozzle.xy,sqrt(u))+motion.zw*u;
        v.y+=max(0.,level-.385)*u;
        strength=nozzle.z*smoothstep(0.,.14,u)*(1.-smoothstep(.9,1.,u));
        gl_Position=projectionMatrix*modelViewMatrix*vec4(v,1.);
        gl_PointSize=clamp((5.+4.*motion.y)*projectionMatrix[1][1]/gl_Position.w,1.,34.);
      }`,
    fragmentShader: `
      varying float strength;
      uniform float power;
      void main(){
        vec2 q=2.*gl_PointCoord-1.;
        float d=dot(q,q);
        float edge=smoothstep(.2,.73,d)*(1.-smoothstep(.76,1.,d));
        float shine=1.-smoothstep(.07,.24,length(q+vec2(.26,.44)));
        gl_FragColor=vec4(vec3(.75,1.,.96)*(.25+.75*power),strength*(.45*edge+.68*shine));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }))
  cloud.renderOrder = 2
  return cloud
}

export function spaWater() {
  const root = new Group(), rng = createRng(8014)
  const nozzles = jetSites.map(i => {
    const [x, , z] = normal(sections[i](.5), .232, 0)
    return new Vector3(x, z, 1)
  })
  const walls = []
  function bind(furniture) {
    foot = furniture.get('spa-tub-base')
    const flutes = sections.map((_,i) => furniture.get(`spa-tub-flute-${i}`))
    sections.forEach((at,i) => {
      walls[i] = furniture.get(jacket(i))
      bindShell(walls,flutes,i,furniture.get(rim(i)),at,cx,cz,segment,flow.s,furniture.get(jet(i)))
    })
  }
  const pumps = jetSites.map(jet)
  const flow = spaFlow(sections,cx,cz)
  const uniforms = { t: { value: 0 }, level: { value: .556 }, power: { value: 1 }, nozzles: { value: nozzles } }
  const air = bubbles(uniforms,rng), top = waterSurface(uniforms,rng,cx,cz,flow)
  // Only the plumes are in the room image. The filled flag must not hide
  // the forward-drawn flood when the last water leaves the footwell.
  air.position.set(cx,0,cz)
  root.add(air)
  const lights = ['spa-opal','spa-tube--1','spa-tube-1']
  let foot, wake = null, powered = 7, pumping = (1<<pumps.length)-1
  const lit = key => !!(powered & (1<<lights.indexOf(key)))
  function apply(time,dirty) {
    const { s } = flow
    root.visible = s.left>0
    uniforms.t.value = time
    uniforms.level.value = s.y
    uniforms.power.value = +lit('spa-opal')
    const strength = Math.min(1,Math.max(0,(s.y-.4)/.09))
    air.visible = strength>0 && !!pumping
    for (let j = 0; j < pumps.length; j++) {
      nozzles[j].z = pumping & (1<<j) ? strength : 0
    }
    top.update(time,lit,wake,dirty)
  }
  function update(time,intact,impact,clock=time) {
    powered = pumping = 0
    for (let j = 0; j < lights.length; j++) if (intact(lights[j])) powered |= 1<<j
    for (let j = 0; j < pumps.length; j++) if (intact(pumps[j])) pumping |= 1<<j
    wake = impact
    const dirty = flow.update(clock,walls,foot)
    apply(time,dirty)
    return dirty
  }
  function render(renderer,camera,frame) {
    top.render(renderer,camera,frame,root.position.y)
  }
  function sound(audio,camera) {
    const {rate}=flow.s
    if (!rate) return
    const dx=flow.s.x-camera.position.x, dz=flow.s.z-camera.position.z
    const d=Math.max(.1,Math.hypot(dx,dz)), view=camera.matrixWorld.elements
    audio.surge(Math.min(1,Math.sqrt(rate/530))/(1+.085*d*d),(dx*view[0]+dz*view[2])/d)
  }
  function status() {
    return { filled: root.visible, lamp: !!uniforms.power.value, time: uniforms.t.value,
      jets: jetSites.filter((_,j) => nozzles[j].z), flood: flow.status() }
  }
  function snapshot() {
    return { flow: flow.snapshot(), powered, pumping, time: uniforms.t.value, wake: wake && {...wake} }
  }
  function restore(state) {
    flow.restore(state.flow)
    powered = state.powered; pumping = state.pumping; wake = state.wake
    apply(state.time,true)
  }
  // The encounter's subtree collector normally releases both plume assets
  // first. Standalone disposal must also release them, exactly once.
  air.geometry.addEventListener('dispose',() => air.removeFromParent())
  function dispose() {
    if (air.parent) { air.geometry.dispose(); air.material.dispose() }
    top.dispose()
  }
  return { root, bind, update, render, sound, status, snapshot, restore, dispose,
    get seepage(){return flow.s.seepage}, get draining(){return flow.s.active} }
}
