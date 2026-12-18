import * as T from 'three';

// A small chart fits in one page. Wall pages overlap by one texel on their
// positive edges so a single hardware bilinear sample also works at a join.
export const cell = 64,
  pitch = cell + 1;
const pageBytes = pitch * pitch * 4;

export function paintPages(send) {
  const pages = [],
    dirty = new Set();
  let columns = 4,
    walls = 0,
    table,
    full = false;
  const ink = { value: texture(1) };

  function texture(depth) {
    const side = columns * pitch;
    const map = new T.DataArrayTexture(null, side, side, depth);
    map.magFilter = map.minFilter = T.LinearFilter;
    // Three allocates and binds immutable storage before onUpdate. Upload
    // straight from the pages, without a second, contiguous CPU atlas.
    map.source.dataReady = false;
    map.onUpdate = upload;
    map.needsUpdate = true;
    return map;
  }
  function upload() {
    for (const index of full ? pages.keys() : dirty) {
      const row = Math.floor(index / columns);
      send((index % columns) * pitch, (row % columns) * pitch, Math.floor(row / columns), pitch, pages[index]);
    }
    full = false;
    dirty.clear();
  }
  function restore() {
    full = true;
    ink.value.needsUpdate = true;
  }
  function allocate() {
    const index = pages.length;
    if (index === columns * columns * ink.value.image.depth) {
      // Grow in ~2 MiB steps rather than doubling the whole array. Widen
      // the layers past WebGL2's guaranteed depth; page IDs never change.
      ink.value.dispose();
      if (ink.value.image.depth === 256) columns *= 2;
      const perLayer = columns * columns,
        step = Math.max(128, perLayer);
      ink.value = texture((Math.ceil((index + 1) / step) * step) / perLayer);
      restore();
    }
    pages.push(new Uint8Array(pageBytes));
    return index;
  }
  function write(index) {
    if (!full) {
      if (!dirty.size) ink.value.needsUpdate = true;
      dirty.add(index);
    }
    return pages[index];
  }
  // Keep 256 wall directories per page in the same sampler. A directory
  // holds 4x4 little-endian page numbers (+1, so zero means transparent).
  function wall() {
    if (walls % 256 === 0) table = allocate();
    return table * 256 + (walls++ % 256);
  }
  function wallPage(key, x, y) {
    const directory = Math.floor(key / 256);
    const at = ((key % 256) * 16 + y * 4 + x) * 4;
    const data = pages[directory];
    let page = data[at] | (data[at + 1] << 8) | (data[at + 2] << 16);
    if (!page) {
      page = allocate() + 1;
      write(directory);
      data[at] = page;
      data[at + 1] = page >> 8;
      data[at + 2] = page >> 16;
    }
    return page - 1;
  }
  function clear() {
    pages.length = walls = 0;
    full = false;
    dirty.clear();
    columns = 4;
    ink.value.dispose();
    ink.value = texture(1);
  }
  return {
    ink,
    allocate,
    wall,
    wallPage,
    write,
    restore,
    clear,
    get bytes() {
      return pages.length * pageBytes;
    },
    get layers() {
      return Math.ceil(pages.length / (columns * columns));
    },
  };
}

export const paintLookup = `
ivec3 paintPage(int index){
  int columns=textureSize(sprayPaint,0).x/${pitch};
  int row=index/columns;
  return ivec3((index%columns)*${pitch},(row%columns)*${pitch},row/columns);
}
vec4 readPaint(int index,vec2 uv,bool wall){
  vec2 pixel=clamp(uv*64.,vec2(.5),vec2(63.5));
  if(wall){
    // Pick the page containing the lower texel of the bilinear footprint.
    vec2 lower=clamp(uv*256.-.5,vec2(0.),vec2(255.));
    ivec2 cell=ivec2(lower)/64;
    int at=(index%256)*16+cell.y*4+cell.x;
    ivec3 address=paintPage(index/256)+ivec3(at%${pitch},at/${pitch},0);
    ivec3 id=ivec3(texelFetch(sprayPaint,address,0).rgb*255.+.5);
    index=id.x+id.y*256+id.z*65536-1;
    if(index<0)return vec4(0.);
    pixel=lower-vec2(cell)*64.+.5;
  }
  ivec3 page=paintPage(index);
  vec2 st=(vec2(page.xy)+pixel)/vec2(textureSize(sprayPaint,0).xy);
  return textureLod(sprayPaint,vec3(st,float(page.z)),0.);
}
`;
