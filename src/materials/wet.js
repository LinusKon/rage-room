import * as T from 'three';

// Volumes in millilitres, distances in metres. Cells live in the support's
// horizontal frame; a sliding tabletop carries its wet film with it.
const pitch = 0.012;
function filmMaterial(probe) {
  const defines = {};
  if (probe?.mapping === T.CubeUVReflectionMapping) {
    const { width, height } = probe.image;
    Object.assign(defines, {
      ENVMAP_TYPE_CUBE_UV: 1,
      CUBEUV_MAX_MIP: Math.log2(height / 4).toFixed(1),
      CUBEUV_TEXEL_WIDTH: 1 / width,
      CUBEUV_TEXEL_HEIGHT: 1 / height,
    });
  }
  return new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    defines,
    uniforms: { roomProbe: { value: probe } },
    vertexShader: `varying vec2 st;varying vec3 world;
        void main(){st=vec2(uv.x,1.-uv.y);world=(modelMatrix*vec4(position,1.)).xyz;
          gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);}`,
    fragmentShader: `uniform sampler2D film;uniform vec2 stepUV;uniform float power,flow;uniform vec3 tint;
        uniform vec2 extent;uniform vec4 impacts[4];
        uniform sampler2D roomProbe;
        #include <cube_uv_reflection_fragment>
        varying vec2 st;varying vec3 world;
        // Liquids 02: the group envelope travels more slowly than the crests.
        // Use its radial slope directly, with distances in support-local metres.
        vec2 ripple(vec2 p,vec4 hit){
          if(hit.w<=0.)return vec2(0.);
          vec2 d=p-hit.xy;
          float r=length(d),age=hit.z;
          float wave=(r-.29*age)/(.012+.04*age);
          float envelope=exp(-wave*wave-5.*age);
          return d/max(.004,r)*hit.w*envelope*cos(386.*r-108.*age+wave*wave);
        }
        void main(){
          vec2 p=st*extent;
          vec2 uv=st+.19*stepUV*sin(p.yx*133.+sin(p*63.));
          vec2 dx=vec2(stepUV.x,0.),dz=vec2(0.,stepUV.y);
          vec2 west=texture2D(film,uv-dx).rg,east=texture2D(film,uv+dx).rg;
          vec2 north=texture2D(film,uv-dz).rg,south=texture2D(film,uv+dz).rg;
          vec2 layer=.48*texture2D(film,uv).rg+.13*(west+east+north+south);
          float h=layer.r;
          if(h<.078)discard;
          float edge=smoothstep(.078,.145,h);
          // Liquids 05: a pinned edge forms a narrow curved lens around
          // the flatter body. A thick puddle shouldn't look like a bevel.
          vec2 slope=vec2(west.r-east.r,north.r-south.r);
          float lip=1.-smoothstep(.09,.38,h);
          vec2 tilt=slope*(.055+.62*lip);
          for(int i=0;i<4;i++)tilt+=ripple(p,impacts[i]);
          vec3 n=normalize(vec3(tilt.x,1.,tilt.y));
          vec3 eye=normalize(cameraPosition-world),r=reflect(-eye,n);
          float fresnel=.021+.979*pow(1.-clamp(dot(n,eye),0.,1.),5.);
          vec3 reflection=vec3(.12,.16,.20);
          #ifdef ENVMAP_TYPE_CUBE_UV
            reflection=textureCubeUV(roomProbe,r,.09+.18*(1.-flow)).rgb;
          #endif
          float sun=max(0.,dot(r,normalize(vec3(-11.,3.41,-3.52))));
          float glint=pow(sun,176.)+.09*pow(sun,24.);
          float coffee=layer.g/max(h,.001);
          vec3 pigment=mix(vec3(.042,.072,.083),vec3(.18,.041,.006)*exp(-vec3(2.,2.8,3.2)*h),coffee);
          if(flow<1.)pigment=tint*(.61+.32*h);
          float shine=clamp(fresnel+.28*lip*length(slope),0.,1.);
          vec3 color=mix(pigment,reflection,shine)+vec3(1.,.86,.69)*glint;
          float opacity=.22+.68*coffee+.74*(1.-flow)+shine+.28*lip;
          gl_FragColor=vec4(color*(.43+.57*power),edge*min(.97,opacity));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
  });
}

export function wetFilm(surface, cols, rows, impacts, probe) {
  const texture = new T.DataTexture(new Uint8Array(cols * rows * 2), cols, rows, T.RGFormat);
  texture.magFilter = texture.minFilter = T.LinearFilter;
  const material = filmMaterial(probe);
  Object.assign(material.uniforms, {
    film: { value: texture },
    stepUV: { value: new T.Vector2(1 / cols, 1 / rows) },
    power: surface.power,
    extent: { value: new T.Vector2(surface.size.x, surface.size.z) },
    impacts: { value: impacts },
    tint: { value: surface.recipe?.color ?? new T.Color(0) },
    flow: { value: surface.recipe?.flow ?? 1 },
  });
  const mesh = new T.Mesh(
    new T.PlaneGeometry(surface.size.x, surface.size.z).rotateX(-Math.PI / 2),
    material,
  );
  mesh.renderOrder = 1;
  return mesh;
}

// Allocate a texture only on first contact, never for every possible shelf.
// A sparse frontier keeps the CPU cost proportional to wet area, not floor size.
export function makePool(scene, surface, power) {
  const { size } = surface,
    cols = Math.ceil(size.x / pitch),
    rows = Math.ceil(size.z / pitch);
  const dx = size.x / cols,
    dz = size.z / rows,
    cells = new Map(),
    drips = new Map();
  // Four recent contacts, not a full-size wave simulation per puddle.
  const impacts = new Float32Array(16);
  let mesh,
    dirty = false,
    ticks = 0;
  function rippling() {
    return impacts[3] > 0;
  }
  let x0 = cols,
    x1 = 0,
    z0 = rows,
    z1 = 0;
  function add(i, ml, brown) {
    let c = cells.get(i);
    if (!c) {
      const pin = 0.083 + 0.052 * ((Math.imul(i + 13, 2654435761) >>> 0) / 4294967296);
      c = { ml: 0, brown: 0, pin, flow: 0, dye: 0 };
      cells.set(i, c);
      const x = i % cols,
        z = Math.floor(i / cols);
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      z0 = Math.min(z0, z);
      z1 = Math.max(z1, z);
    }
    c.ml += ml;
    c.brown += brown;
  }
  function deposit(x, z, ml, brown) {
    const { min } = surface.box;
    const col = T.MathUtils.clamp(Math.floor((x - min.x) / dx), 0, cols - 1);
    const row = T.MathUtils.clamp(Math.floor((z - min.z) / dz), 0, rows - 1);
    const i = row * cols + col;
    add(i, ml, brown);
    dirty = true;
    if (ml > 0.08) {
      impacts.copyWithin(4, 0, 12);
      impacts[0] = x - min.x;
      impacts[1] = z - min.z;
      impacts[2] = 0;
      impacts[3] = Math.min(0.24, 0.09 * Math.sqrt(ml)) * (surface.recipe?.flow ?? 1);
    }
    // A last bead below the adhesion threshold must not restart an entire
    // settled floor. Give larger additions more time to spread than mist.
    const c = cells.get(i);
    if (c.ml > c.pin) ticks = Math.max(ticks, Math.min(120, Math.ceil(18 + 36 * ml)));
  }
  function pass(c, j, edge, weight = 0.155) {
    if (edge && !surface.part) return; // walls contain the film on the floor
    const to = edge ? drips : cells;
    let q = to.get(j);
    const excess = c.ml - c.pin - (edge ? 0 : (q?.ml ?? 0));
    if (excess < 0.002) return;
    if (!q) {
      if (edge) {
        q = { ml: 0, brown: 0 };
        drips.set(j, q);
      } else {
        add(j, 0, 0);
        q = cells.get(j);
      }
    }
    const flow = weight * excess * (surface.recipe?.flow ?? 1),
      dye = (flow * c.brown) / c.ml;
    c.flow -= flow;
    c.dye -= dye;
    if (edge) {
      q.ml += flow;
      q.brown += dye;
    } else {
      q.flow += flow;
      q.dye += dye;
    }
  }
  function step(drop) {
    const { min, max } = surface.box;
    if (surface.part && (surface.part.free || surface.part.loose)) {
      // No floating decals after a support breaks. Group neighbouring beads
      // before release so a large spill cannot spawn a body for every texel.
      const parcels = new Map();
      for (const [i, c] of cells) {
        const x = i % cols,
          z = Math.floor(i / cols),
          key = (x >> 2) + (z >> 2) * cols;
        let b = parcels.get(key);
        if (!b) {
          b = { x: 0, z: 0, ml: 0, brown: 0 };
          parcels.set(key, b);
        }
        b.x += (x + 0.5) * dx * c.ml;
        b.z += (z + 0.5) * dz * c.ml;
        b.ml += c.ml;
        b.brown += c.brown;
      }
      for (const b of parcels.values())
        drop(min.x + b.x / b.ml, max.y, min.z + b.z / b.ml, 0, 0, b.ml, b.brown);
      for (const [i, b] of drips) release(i, b, drop);
      clear();
      return;
    }
    if (rippling())
      for (let i = 2; i < 16; i += 4) {
        if (impacts[i + 1] > 0 && (impacts[i] += 1 / 60) >= 0.55) impacts[i + 1] = 0;
      }
    if (!ticks) return;
    ticks--;
    // Two passes: neighbours must all see the same pre-step height. Include
    // diagonals to avoid diamond-shaped rings; total outflow is at most 94%.
    let changed = false;
    for (const [i, c] of cells) {
      if (c.ml < c.pin + 0.002) continue;
      const x = i % cols;
      pass(c, x ? i - 1 : -1 - i * 4, !x);
      pass(c, x < cols - 1 ? i + 1 : -2 - i * 4, x === cols - 1);
      pass(c, i >= cols ? i - cols : -3 - i * 4, i < cols);
      pass(c, i < cols * (rows - 1) ? i + cols : -4 - i * 4, i >= cols * (rows - 1));
      if (i >= cols) {
        if (x) pass(c, i - cols - 1, false, 0.08);
        if (x < cols - 1) pass(c, i - cols + 1, false, 0.08);
      }
      if (i < cols * (rows - 1)) {
        if (x) pass(c, i + cols - 1, false, 0.08);
        if (x < cols - 1) pass(c, i + cols + 1, false, 0.08);
      }
    }
    for (const c of cells.values())
      if (c.flow || c.dye) {
        c.ml += c.flow;
        c.brown += c.dye;
        c.flow = c.dye = 0;
        changed = true;
      }
    if (!changed) ticks = 0;
    for (const [i, b] of drips)
      if (b.ml > 0.44 || !ticks) {
        release(i, b, drop);
        drips.delete(i);
      }
    dirty ||= changed;
  }
  function release(key, b, drop) {
    const i = Math.floor((-key - 1) / 4),
      side = (-key - 1) % 4,
      { min, max } = surface.box;
    const sx = side === 0 ? -1 : side === 1 ? 1 : 0,
      sz = side === 2 ? -1 : side === 3 ? 1 : 0;
    drop(
      min.x + ((i % cols) + 0.5) * dx + sx * 0.011,
      max.y,
      min.z + (Math.floor(i / cols) + 0.5) * dz + sz * 0.011,
      sx * 0.14,
      sz * 0.14,
      b.ml,
      b.brown,
    );
  }
  function draw() {
    if (!cells.size) return;
    if (!mesh) {
      mesh = wetFilm({ size, power, recipe: surface.recipe }, cols, rows, impacts, scene.environment);
      mesh.onBeforeRender = () => {
        mesh.material.uniforms.roomProbe.value = scene.environment;
      };
      scene.add(mesh);
    }
    // Rasterise only the wet rectangle, not an apartment-sized transparent quad.
    const { min, max } = surface.box;
    const l = Math.max(0, x0 - 1),
      r = Math.min(cols, x1 + 2),
      b = Math.max(0, z0 - 1),
      t = Math.min(rows, z1 + 2);
    mesh.position.set(min.x + (l + r) * dx * 0.5, max.y + 0.0012, min.z + (b + t) * dz * 0.5);
    mesh.visible = true;
    if (!dirty) return;
    mesh.scale.set((r - l) / cols, 1, (t - b) / rows);
    const uv = mesh.geometry.attributes.uv;
    uv.setXY(0, l / cols, 1 - b / rows);
    uv.setXY(1, r / cols, 1 - b / rows);
    uv.setXY(2, l / cols, 1 - t / rows);
    uv.setXY(3, r / cols, 1 - t / rows);
    uv.needsUpdate = true;
    const texture = mesh.material.uniforms.film.value,
      bytes = texture.image.data;
    for (const [i, c] of cells) {
      const v = Math.min(255, Math.round((255 * c.ml) / 0.19));
      bytes[2 * i] = v;
      bytes[2 * i + 1] = Math.round((v * c.brown) / c.ml);
    }
    texture.needsUpdate = true;
    dirty = false;
  }
  function clear() {
    if (mesh) {
      mesh.visible = false;
      mesh.material.uniforms.film.value.image.data.fill(0);
    }
    cells.clear();
    drips.clear();
    ticks = 0;
    dirty = false;
    impacts.fill(0);
    x0 = cols;
    x1 = 0;
    z0 = rows;
    z1 = 0;
  }
  function snapshot() {
    const state = new Float64Array((cells.size + drips.size) * 3);
    let j = 0;
    for (const entries of [cells, drips])
      for (const [i, c] of entries) {
        state[j++] = i;
        state[j++] = c.ml;
        state[j++] = c.brown;
      }
    return { state, ticks, impacts: rippling() ? impacts.slice() : null };
  }
  function restore(saved) {
    if (!saved && mesh) {
      mesh.removeFromParent();
      mesh.material.uniforms.film.value.dispose();
      mesh.material.dispose();
      mesh.geometry.dispose();
      mesh = null;
    }
    clear();
    if (!saved) return;
    const a = saved.state;
    for (let j = 0; j < a.length; j += 3) {
      if (a[j] < 0) drips.set(a[j], { ml: a[j + 1], brown: a[j + 2] });
      else add(a[j], a[j + 1], a[j + 2]);
    }
    dirty = true;
    ticks = saved.ticks;
    if (saved.impacts) impacts.set(saved.impacts);
  }
  function volume() {
    let ml = 0;
    for (const m of [cells, drips]) for (const c of m.values()) ml += c.ml;
    return ml;
  }
  return {
    step,
    deposit,
    draw,
    snapshot,
    restore,
    volume,
    get awake() {
      return ticks > 0 || rippling();
    },
    get wet() {
      return cells.size > 0;
    },
  };
}
