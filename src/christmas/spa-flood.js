import { BufferAttribute, BufferGeometry, DataTexture, DoubleSide, FloatType, Mesh, Points,
  RGBAFormat, ShaderMaterial } from 'three'
import { fallTime } from './spa-flow.js'

// No particles in the physics world. The floor reads the solver's conserved
// quantities directly, including the air transported around the two bends.
function floorMesh({cols,rows,x0,z0,dx}) {
  const geometry = new BufferGeometry(), xyz = new Float32Array(cols*rows*3)
  const indices = new Uint16Array((cols-1)*(rows-1)*6)
  for (let j = 0, k = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const n = i+cols*j
    xyz[n*3] = x0+i*dx; xyz[n*3+2] = z0+j*dx
    if (j+1 === rows || i+1 === cols) continue
    indices[k++] = n; indices[k++] = n+cols; indices[k++] = n+1
    indices[k++] = n+1; indices[k++] = n+cols; indices[k++] = n+cols+1
  }
  geometry.setIndex(new BufferAttribute(indices,1))
  geometry.setAttribute('position',new BufferAttribute(xyz,3))
  return geometry
}

// Build only on a change of topology. Each end of a strip knows its own
// sill and lintel, so neighbouring triangles meet along the jagged opening.
// The underside of a submerged jet is visible when viewed from below.
function spillMesh(sites,spray) {
  const geometry = new BufferGeometry(), xyz = [], shapes = [], bounds = [], indices = []
  const along = 24
  for (const site of sites) for (const lane of site.lanes) {
    function emit(p,s,roll) {
      xyz.push(p.x,p.u,p.z)
      shapes.push(p.nx,p.nz,s,roll)
      bounds.push(p.low,p.high,site.born,p.across)
    }
    if (spray) {
      // Repeatable phase at the lower edge, independent of undo order.
      for (let i = 0; i < 3; i++) {
        const seed = Math.abs(Math.sin(577*lane.u+25*site.side+i*21.37))
        emit(lane.left,(9+3*i)/along,seed)
      }
      continue
    }
    const corners = [lane.left,lane.right,lane.right,lane.left]
    for (let j = 0; j <= along; j++) {
      const base = xyz.length/3
      for (let i = 0; i < 4; i++) {
        emit(corners[i],j/along,i<2 ? 0 : 1)
        if (j===along) continue
        // Only close the ends; do not insert translucent ribs between
        // adjacent strips of the same moving surface.
        if (i===1 && lane.right.across<.99999 || i===3 && lane.left.across>-.99999) continue
        const k = base+i, h = base+(i+1)%4
        indices.push(k,k+4,h,h,k+4,h+4)
      }
    }
  }
  geometry.setAttribute('position',new BufferAttribute(new Float32Array(xyz),3))
  geometry.setAttribute('shape',new BufferAttribute(new Float32Array(shapes),4))
  geometry.setAttribute('opening',new BufferAttribute(new Float32Array(bounds),4))
  if (!spray) geometry.setIndex(indices)
  return geometry
}

const floorVertex = `
  uniform highp sampler2D runoff;
  uniform float spacing;
  varying vec3 p,toEye;
  varying vec4 current;
  varying vec2 tilt;
  // A wall impact turns the top of the column into spray, not a spike.
  float heightAt(float h){return .001+min(h,.16)+.23*max(0.,h-.16);}
  float surfaceAt(ivec2 q){return heightAt(texelFetch(runoff,q,0).x);}
  void main(){
    ivec2 size=textureSize(runoff,0);
    ivec2 q=ivec2(gl_VertexID%size.x,gl_VertexID/size.x);
    current=texelFetch(runoff,q,0);
    p=vec3(position.x,heightAt(current.x),position.z);
    // A centred gradient across triangles, not a separate flat mirror on
    // every facet of the bore. The outermost ring is always dry.
    tilt=vec2(0.);
    if(current.x>0.){
      ivec2 u=ivec2(1,0), v=ivec2(0,1);
      tilt=vec2(surfaceAt(q-u)-surfaceAt(q+u),surfaceAt(q-v)-surfaceAt(q+v))/(2.*spacing);
    }
    vec4 world=modelMatrix*vec4(p,1.);
    toEye=cameraPosition-world.xyz;
    gl_Position=projectionMatrix*viewMatrix*world;
  }`

const outflow = `
  uniform vec2 centre;
  uniform float floodAge;
  attribute vec4 shape, opening;
  varying vec3 p,toEye;
  const float fallTime=${fallTime};
  vec2 limitRoom(vec2 q){return min(q,vec2(8.745,2.805));}
  // Travel through the thickness first; only after clearing the skirt
  // can the jet accelerate downwards. The low edge stays on the sill.
  float ribbon(float s,float roll,float time,out float head){
    vec2 dir=shape.xy,tangent=vec2(dir.y,-dir.x);
    float low=opening.x, high=max(low,min(level,opening.y)), u=opening.w;
    float mid=.5*(low+high), wet=high-low;
    head=sqrt(max(0.,level-mid)/.407);
    float channel=min(1.,3.*s),fall=max(0.,1.5*s-.5);
    float reach=max(.655,.62+.63*head);
    float inner=min(radius,.195+.115*smoothstep(.149,.224,mid)+.14*smoothstep(.21,.54,mid));
    float r=mix(inner-.027,.617,channel)+(reach-.617)*fall;
    float phase=dot(position.xz+dir*.617,vec2(18.,27.))+position.y*16.;
    float ripple=sin(phase+23.*s-13.*time)+.41*sin(7.*u+47.*s-21.*time);
    float speed=sqrt(1.+5.9*fall*fall);
    float thickness=wet*(1.-.16*channel*channel)*(1.+.13*fall*ripple)/speed;
    float h=mix(mid,.008,fall*fall)+(.5-roll)*thickness;
    h+=.012*head*fall*(1.-fall)*ripple;
    vec2 q=centre+position.xz+dir*r+tangent*.007*fall*ripple;
    q=limitRoom(q);
    p=vec3(q.x,max(.004,h),q.y);
    return thickness;
  }
  void place(){
    vec4 world=modelMatrix*vec4(p,1.);
    toEye=cameraPosition-world.xyz;
    gl_Position=projectionMatrix*viewMatrix*world;
  }`
const fallVertex = outflow + `
  varying vec4 current;
  varying float pressure;
  void main(){
    float age=max(0.,floodAge-opening.z);
    float s=min(shape.z,age/fallTime);
    float thickness=ribbon(s,shape.w,t,pressure);
    if(s<1./3. && opening.y>=level && shape.w==0.){
      float plume;vec2 drift;
      float rise=surfaceAt(p.xz-centre,plume,drift).x*(1.-smoothstep(.07,.33333,s));
      p.y=clamp(p.y+rise,opening.x,opening.y);
    }
    current=vec4(position.y,s,thickness,shape.w);
    place();
  }`

const sprayVertex = `uniform float t,level,radius;` + outflow + `
  uniform vec2 resolution;
  varying float strength;
  void main(){
    float seed=shape.w, age=floodAge-opening.z-fallTime*shape.z-.042;
    float period=.21+.14*seed;
    float flight=mod(age+period*seed,period);
    if(age<flight || level<=opening.x){
      gl_Position=vec4(2.,2.,2.,1.);gl_PointSize=1.;return;
    }
    float head;
    float thickness=ribbon(shape.z,1.,t-flight,head);
    vec2 dir=shape.xy, tangent=vec2(dir.y,-dir.x);
    float forward=head*(.14+.63*seed+1.8*(shape.z-1./3.));
    p.xz=limitRoom(p.xz+flight*(dir*forward+tangent*(seed-.5)*.47));
    p.y-=flight*(.24+.59*seed+4.905*flight);
    place();
    strength=smoothstep(.01,.045,p.y)*smoothstep(.0,.015,thickness)*(1.-smoothstep(.78,1.,flight/period));
    gl_PointSize=clamp((.0035+.007*seed*seed)*resolution.y*projectionMatrix[1][1]/max(.02,gl_Position.w),1.,22.);
  }`
const sprayFragment = `
  varying float strength;
  void main(){
    vec2 q=2.*gl_PointCoord-1.;
    float d=dot(q,q);
    if(d>=1.||strength<=0.||zAt(gl_FragCoord.xy/resolution)<1./gl_FragCoord.w)discard;
    float shine=1.-smoothstep(.0,.43,length(q+vec2(.28,.38)));
    vec3 col=mix(vec3(.29,.61,.63),vec3(.94,1.,1.),.67*d+shine);
    gl_FragColor=vec4(col,strength*(.38+.49*d+.46*shine)*(1.-smoothstep(.72,1.,d)));
    #include <colorspace_fragment>
  }`

// Depth and reflection come from the same resolved room as the main pool.
// Two overlapping, short advections avoid stretching the foam indefinitely.
const liquid = `
  uniform vec2 centre;
  uniform float motion;
  varying vec3 p,toEye;
  varying vec4 current;
  #ifdef CASCADE
    varying float pressure;
  #else
    varying vec2 tilt;
  #endif
  void main(){
    vec2 uv=gl_FragCoord.xy/resolution;
    vec2 q=p.xz;
    #ifdef CASCADE
      vec3 face=cross(dFdx(p),dFdy(p));
      float s=current.y,depth=current.z;
      if(depth<.0002)discard;
      float froth=(.09+.64*s*s+.12*sin(16.*s-13.*t))*(1.-.68*current.w);
      vec2 pattern=vec2(current.x,s-.12*p.y);
      vec2 flow=vec2(.04,.93);
    #else
      // Guard the actual room boundaries even on triangles interpolating
      // across the dry border of the finite-volume grid.
      if(current.x<.00032||q.x< -2.32||q.y< -6.2||q.y>8.75)discard;
      if(q.x>4.34&&q.x<4.48&&(q.y< -2.21||q.y>-.88))discard;
      if(q.x>=4.48&&(q.x>8.76||q.y< -2.81||q.y>2.82))discard;
      vec3 face=vec3(tilt.x,1.,tilt.y);
      float depth=current.x;
      vec2 flow=current.yz/max(.004,depth)*motion;
      float energy=clamp(length(flow)*.66,0.,1.);
      // Aeration is carried with the water. Fast, shallow runoff alone
      // is still transparent; white water gathers where the bore folds.
      float air=clamp(current.w/depth,0.,1.)*motion;
      float front=(1.-smoothstep(.002,.021,depth))*energy;
      float breaking=smoothstep(.044,.34,length(tilt))*energy;
      float froth=air*(.26+.31*energy)+.29*front+.32*breaking;
      vec2 pattern=q;
    #endif
    float gap=zAt(uv)-1./gl_FragCoord.w;
    if(gap<=.0003)discard;
    float f=fract(t*.95), g=fract(f+.5);
    vec4 patchA=texture2D(ripples,pattern*1.17-flow*(f-.5)*.79);
    vec4 patchB=texture2D(ripples,pattern*1.17-flow*(g-.5)*.79+.43);
    vec4 ripple=mix(patchA,patchB,abs(f*2.-1.));
    vec4 small=texture2D(ripples,pattern.yx*2.69+.13*ripple.gr+.038*t);
    vec2 detail=ripple.rg-.5+.57*(small.gr-.5);
    vec3 n=face*inversesqrt(max(1e-18,dot(face,face)));
    vec3 v=normalize(toEye);
    #ifdef CASCADE
      n=normalize(n+vec3(.19*detail.x,.15*detail.y,.26*detail.y));
    #else
      if(depth<.00076+.00063*detail.x)discard;
      n=normalize(n+vec3(detail.x,0.,detail.y)*(.037+.28*energy));
    #endif
    vec3 r=reflect(-v,n);
    vec3 eye=mat3(viewMatrix)*(-toEye);
    float path=min(gap*length(toEye)*gl_FragCoord.w,depth/max(.28,dot(n,v)));
    vec3 ray=refract(-v,n,.75);
    vec3 dest=eye+mat3(viewMatrix)*ray*min(.32,path);
    vec2 bent=projectPoint(dest);
    float valid=border(bent)*smoothstep(.001,.038,zAt(bent)+eye.z);
    vec3 under=texture2D(picture,mix(uv,bent,valid)).rgb;
    vec3 transmit=exp(-vec3(4.9,2.1,1.6)*path);
    float access=mix(.54+.46*power,1.,1.-smoothstep(3.98,4.46,p.x));
    vec3 body=mix(vec3(.018,.21,.24)*access,under*(.73+.19*ripple.b),transmit);
    vec3 returnLight=mix(vec3(.037,.089,.092),vec3(.47,.32,.19),smoothstep(.27,.89,r.y))*access;
    vec3 room=reflectRoom(eye,mat3(viewMatrix)*r,returnLight);
    vec3 off=vec3(centre.x,2.56,centre.y)-p;
    vec3 miss=off-r*max(0.,dot(off,r));
    float bright=step(4.48,p.x)*power*exp(-6.7*dot(miss,miss));
    float gloss=fresnel(clamp(dot(n,v),0.,1.));
    vec3 col=mix(body,room+vec3(6.,4.2,2.1)*bright,.12+.88*gloss);
    float lace=smoothstep(.32,.91,froth+.38*(ripple.r+small.g-1.));
    float foam=lace*min(.93,.08+.68*ripple.a+.55*small.a+.18*ripple.b);
    col=mix(col,vec3(.76,.89,.83)*access*(.68+.14*detail.y+.18*n.y),foam);
    vec2 radial=(uv-.5)*vec2(1.42,1.14);
    #ifdef CASCADE
      // A translucent film over the white core; a fine glint outlines its
      // lower edge. The last film clears as the actual pressure runs out.
      col+=vec3(.24,.36,.35)*access*smoothstep(.87,1.,current.w);
      col=mix(texture2D(picture,uv).rgb,col,smoothstep(0.,.092,pressure));
    #endif
    gl_FragColor=vec4(col*(1.-.34*dot(radial,radial)),1.);
    #include <colorspace_fragment>
  }`

export function floodLayer(params,flow,optics,surfaceField) {
  function shader(vertexShader,fragment,extra) {
    return new ShaderMaterial({ uniforms: params, vertexShader, fragmentShader: optics+fragment, ...extra })
  }
  const {field,cols,rows,dx} = flow.floor
  const runoff = new DataTexture(field,cols,rows,RGBAFormat,FloatType)
  const sheet = new Mesh(floorMesh(flow.floor),shader(floorVertex,liquid,{
    uniforms: { ...params, runoff: { value: runoff }, spacing: { value: dx } },
  }))
  let sites = flow.s.sites
  const fall = new Mesh(spillMesh(sites,false),shader(surfaceField+fallVertex,liquid,{
    side: DoubleSide, defines: {CASCADE:1,JETS:params.nozzles.value.length},
  }))
  const spray = new Points(spillMesh(sites,true),shader(sprayVertex,sprayFragment,{ transparent:true, depthWrite:false }))
  const objects = [sheet,fall,spray]
  for (const item of objects) item.frustumCulled = item.visible = false
  function update(dirty) {
    const {s} = flow
    sheet.visible = s.landed>0
    if (sites!==s.sites) {
      sites = s.sites
      fall.geometry.dispose(); spray.geometry.dispose()
      fall.geometry = spillMesh(sites,false); spray.geometry = spillMesh(sites,true)
    }
    params.floodAge.value = s.age
    fall.visible = s.rate>0
    spray.visible = fall.visible && params.t.value>0
    params.motion.value = Math.min(1,Math.max(0,(s.end-s.age)/2))
    if (dirty && sheet.visible) runoff.needsUpdate = true
  }
  function dispose() {
    runoff.dispose()
    for (const item of objects) { item.geometry.dispose(); item.material.dispose() }
  }
  return { objects, update, dispose }
}
