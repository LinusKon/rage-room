import { DataTexture, Group, LinearFilter, LinearMipmapLinearFilter, Mesh, PlaneGeometry, RepeatWrapping,
  ShaderMaterial, Vector2, Vector3 } from 'three'
import { floodLayer } from './spa-flood.js'

// A repeatable patch of capillaries. RG hold signed slopes, B the ridges of
// the compressed pattern on the enamel, A a field of small joined bubbles.
// This is linear data, not one of the worker's sRGB upholstery swatches.
function capillaries(rng) {
  const n = 192, data = new Uint8ClampedArray(n * n * 4)
  const { PI, sin, cos, abs } = Math
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const k = 4 * (x + n * y), u = 2 * PI * x / n, v = 2 * PI * y / n
    const a = 3*u + 2*v + .67*sin(5*v - u), b = 4*v - 2*u + .86*cos(a + v)
    const c = 7*u - 6*v + .9*sin(b), d = 6*u + 8*v + .73*cos(a - b)
    data[k] = 128 + 55*cos(a) - 32*sin(b) + 37*cos(c) - 22*sin(d) + 11*sin(18*u + 11*v + a)
    data[k+1] = 128 + 36*cos(a) + 64*sin(b) - 32*cos(c) - 29*sin(d) + 14*sin(11*u - 17*v + b)
    const fold = abs(cos(a) + .71*sin(b) + .32*cos(c) - .26*sin(d))
    data[k+2] = 255 / (1 + 69*fold*fold)
  }
  // Wrap each bubble across tile edges. The dark pocket inside the rim is
  // visible only at close range; trilinear filtering integrates it at distance.
  for (let i = 0; i < 1360; i++) {
    const x = rng()*n, y = rng()*n, r = .74 + 3.9*rng()**4
    for (let j = Math.floor(y-r); j <= y+r; j++) for (let h = Math.floor(x-r); h <= x+r; h++) {
      const d = ((j-y)**2 + (h-x)**2) / (r*r)
      if (d >= 1) continue
      const k = 4 * ((h+n)%n + n*((j+n)%n)) + 3
      data[k] = Math.max(data[k], (88 + 157*Math.exp(-17*(d-.58)**2)) * Math.min(1, (1-d)*5))
    }
  }
  const texture = new DataTexture(new Uint8Array(data.buffer), n, n)
  texture.wrapS = texture.wrapT = RepeatWrapping
  texture.magFilter = LinearFilter
  texture.minFilter = LinearMipmapLinearFilter
  texture.generateMipmaps = texture.needsUpdate = true
  return texture
}

// Displace the actual waterline, including the round corners. Slopes are
// analytic derivatives in metres. Use a finite-depth dispersion relation
// for the travelling waves and concentric trains around each active outlet.
const surfaceField = `
  uniform float t, level, radius, bedLevel;
  uniform vec3 nozzles[JETS], strike, breaker;
  vec3 wave(vec2 p,vec2 k,float phase,float amplitude){
    float w=length(k);
    float a=dot(p,k)+phase-t*sqrt(9.81*w*tanh(w*.41));
    return amplitude*vec3(sin(a),k*cos(a));
  }
  vec3 surfaceAt(vec2 p,out float plume,out vec2 drift){
    vec3 w=wave(p,vec2(8.1,5.3),.34,.0047)+wave(p,vec2(-11.,14.2),2.9,.0036)
          +wave(p,vec2(23.4,-7.2),1.7,.0026)+wave(p,vec2(-9.7,-32.),5.1,.0016);
    plume=0.;
    drift=vec2(0.);
    for(int i=0;i<JETS;i++){
      vec3 source=nozzles[i];
      vec2 q=p-source.xy;
      float d2=dot(q,q),d=sqrt(.00024+d2);
      float phase=float(i)*2.39996;
      float a=d*47.-t*(12.7+1.5*sin(phase))+phase;
      float e=source.z*exp(-8.8*d2);
      float head=source.z*exp(-43.*d2)*(.88+.12*sin(t*5.7+phase));
      w.x+=.008*e*sin(a)+.017*head;
      w.yz+=q*(.008*e*(47.*cos(a)/d-17.6*sin(a))-1.462*head);
      plume+=head+.26*e;
      drift+=q*(e*1.9);
    }
    if(strike.z>=0.&&strike.z<2.6){
      vec2 q=p-strike.xy;
      float d=sqrt(.0003+dot(q,q)),x=d-1.13*strike.z;
      float g=.035*exp(-13.*x*x-1.7*strike.z);
      w.x+=g*cos(35.*x);
      w.yz-=q*(g*(35.*sin(35.*x)+26.*x*cos(35.*x))/d);
    }
    if(breaker.z>=0.&&breaker.z<2.4){
      vec2 q=p-breaker.xy;
      float d=sqrt(.0003+dot(q,q)),x=d-1.89*breaker.z;
      float g=.094*exp(-7.*x*x-1.46*breaker.z);
      w.x+=g*sin(17.*x);
      w.yz+=q*(g*(17.*cos(17.*x)-14.*x*sin(17.*x))/d);
      plume+=7.6*g;
      drift+=q*3.1*g;
    }
    return w*smoothstep(.0,.052,level-bedLevel);
  }`

const vertex = surfaceField + `
  varying vec3 bath, toEye, swell;
  varying vec2 drift;
  void main(){
    vec2 p=position.xz;
    vec2 corner=max(abs(p)-vec2(.43,.74),0.);
    p-=sign(p)*corner*(1.-(radius/.452)*max(corner.x,corner.y)/max(.0001,length(corner)));
    float plume;
    vec3 w=surfaceAt(p,plume,drift);
    bath=vec3(p.x,level+w.x,p.y);
    swell=vec3(w.yz,plume);
    vec4 world=modelMatrix*vec4(bath,1.);
    toEye=cameraPosition-world.xyz;
    gl_Position=projectionMatrix*viewMatrix*world;
  }`

const optics = `
  uniform sampler2D picture, ripples;
  uniform highp sampler2D depthMap;
  uniform vec2 resolution, clipRange;
  uniform mat4 projectionMatrix;
  uniform float t, power;
  uniform vec2 sconces;
  float zAt(vec2 uv){
    float z=texture2D(depthMap,uv).r;
    return clipRange.x*clipRange.y/mix(clipRange.y,clipRange.x,z);
  }
  vec2 projectPoint(vec3 q){
    return .5-.5*vec2(projectionMatrix[0][0],projectionMatrix[1][1])*q.xy/q.z;
  }
  float border(vec2 uv){
    vec2 d=min(uv,1.-uv);
    return smoothstep(0.,.034,min(d.x,d.y));
  }
  float fresnel(float c){
    float k=sqrt(1.333*1.333-1.+c*c);
    float rs=(c-k)/(c+k),rp=(1.777*c-k)/(1.777*c+k);
    return .5*(rs*rs+rp*rp);
  }
  // Trace the nearby lip, taps, headrest and objects on the rim. Only the
  // first front-to-back crossing counts. Keep the room return on a miss.
  vec3 reflectRoom(vec3 start,vec3 ray,vec3 fallback){
    float nearT=.014;
    for(int i=0;i<7;i++){
      float farT=nearT*1.82+.024;
      vec3 q=start+ray*farT;
      if(q.z>=-clipRange.x)break;
      vec2 uv=projectPoint(q);
      if(border(uv)<=0.)break;
      if(-q.z>zAt(uv)){
        for(int j=0;j<3;j++){
          float mid=(nearT+farT)*.5;
          q=start+ray*mid;
          if(-q.z>zAt(projectPoint(q)))farT=mid;
          else nearT=mid;
        }
        q=start+ray*farT;uv=projectPoint(q);
        float weight=border(uv)*(1.-smoothstep(.032,.12,-q.z-zAt(uv)));
        return mix(fallback,textureLod(picture,uv,0.).rgb,weight);
      }
      nearT=farT;
    }
    return fallback;
  }
`
const fragment = optics + `
  uniform float radius, bedLevel;
  varying vec3 bath, toEye, swell;
  varying vec2 drift;
  // The opaline pendant and the two tall sconces are usually outside the
  // camera frustum. Intersect their angular extents in bath space instead.
  float lamp(vec3 ray,vec3 pos,float r){
    vec3 delta=pos-bath;
    float along=dot(ray,delta);
    vec3 toLight=delta-along*ray;
    float d=dot(toLight,toLight)/(r*r);
    return step(0.,along)*(14.*(1.-smoothstep(.37,1.21,d))+2.4*exp(-.39*d));
  }
  void main(){
    vec2 uv=gl_FragCoord.xy/resolution;
    float eyeZ=1./gl_FragCoord.w;
    float gap=zAt(uv)-eyeZ;
    vec2 p=bath.xz;
    float wall=radius+.003-length(max(abs(p)-vec2(.43,.74),0.));
    float edge=1.-smoothstep(.0,.026,wall);
    float boil=swell.z;
    vec2 baseFlow=.041*vec2(p.y,-p.x)+.17*drift;
    vec2 flowPos=p+.015*vec2(sin(p.y*9.+t*1.2),cos(p.x*8.-t*1.4));
    vec4 a=texture2D(ripples,flowPos*.89-vec2(.094,.061)*t-baseFlow);
    vec4 b=texture2D(ripples,flowPos.yx*1.65+vec2(.071,-.162)*t+.17*(a.gr-.5));
    vec2 detail=vec2(a.rg-.5)+.62*(b.gr-.5);
    vec2 slopes=swell.xy+(.193+.32*boil)*detail;
    vec3 n=normalize(vec3(-slopes.x,1.,-slopes.y));
    vec3 v=normalize(toEye),ray=refract(-v,n,1./1.333);
    vec3 viewPos=mat3(viewMatrix)*(-toEye);
    float depth=clamp(gap*toEye.y/eyeZ,0.,max(0.,bath.y-bedLevel));
    float path=depth/max(.34,-ray.y);
    // Bend the lookup in the *resolved* room buffer. Reject candidates
    // beyond the frame or above the moving sheet (e.g. the brass rail).
    vec3 dest=viewPos+mat3(viewMatrix)*ray*path;
    vec2 bent=projectPoint(dest);
    float below=(toEye.y-ray.y*path)*zAt(bent)/max(.001,-dest.z)-toEye.y;
    float valid=border(bent)*smoothstep(.001,.044,below);
    vec3 under=mix(texture2D(picture,uv).rgb,texture2D(picture,bent).rgb,valid);
    path=mix(path,clamp(below/max(.34,-ray.y),0.,.69),valid);
    vec2 bed=p+ray.xz*path;
    vec4 beam=texture2D(ripples,bed*.57+.018*t+.035*detail);
    vec4 lens=texture2D(ripples,bed.yx*.78-.024*t+.063*(beam.gr-.5));
    float caustic=beam.b*lens.b+.36*(beam.b+lens.b);
    // Drift the whole raft. Warping individual millimetre-scale films by
    // the wave normal stretches their circular rims into bright threads.
    vec2 foamUV=p*2.94-.061*drift+.006*detail+.031*vec2(sin(t),cos(.83*t));
    vec4 film=texture2D(ripples,foamUV);
    vec4 suds=texture2D(ripples,foamUV.yx*2.08+.003*film.gr+.023*t);
    if(gap<=.0003||wall<-.005)discard;
    float access=.18+.82*power;
    float pool=1./(1.+1.23*dot(bed,bed));
    float irradiance=access*(.49+.68*pool)*(.62+.38*smoothstep(.014,.28,wall));
    float deep=smoothstep(.016,.32,path);
    under*=1.+power*deep*(1.83*caustic*(.54+pool)-.32);
    vec3 transmission=exp(-vec3(4.92,1.54,.96)*path);
    vec3 scatter=vec3(.007,.082,.139)*(.68+.34*caustic);
    vec3 body=under*transmission+scatter*irradiance*(1.-transmission);
    float aeration=boil*(.36+.84*a.g+.51*b.r);
    body+=irradiance*vec3(.067,.178,.191)*min(1.,aeration)*deep;
    vec3 r=reflect(-v,n);
    vec3 sky=mix(vec3(.018,.074,.069),vec3(.59,.41,.225),smoothstep(.54,.85,r.y))*access;
    vec3 room=reflectRoom(viewPos,mat3(viewMatrix)*r,sky);
    float key=power*lamp(r,vec3(0.,2.56,0.),.34);
    float tubeY=clamp(bath.y+r.y*(-3.81-p.y)/min(-.01,r.z),1.51,2.27);
    key+=.66*(sconces.x*lamp(r,vec3(-1.276,tubeY,-3.81),.13)+sconces.y*lamp(r,vec3(.656,tubeY,-3.81),.13));
    float f=fresnel(clamp(dot(v,n),0.,1.));
    vec3 reflected=room+vec3(1.,.761,.428)*key;
    vec3 colour=mix(body,reflected,f);
    // Rafts collect over the rising air; only a thin meniscus at the edge.
    float density=aeration+.27*edge+.73*(a.r+b.g-1.)+.26*(film.g-.5);
    float lace=smoothstep(.39,.62,density);
    float piling=smoothstep(.71,1.24,density);
    float foam=lace*min(.97,.04+.34*piling+.73*film.a+.51*suds.a);
    vec3 white=vec3(.85,.88,.79)*(.26*access+.74*irradiance)*(.63+.27*n.y+.16*detail.x);
    colour=mix(colour,white,foam)+.026*foam*key;
    colour*=1.-.33*edge;
    float peak=max(colour.r,max(colour.g,colour.b));
    float excess=max(0.,peak-.65);
    colour*=(min(.65,peak)+.35*excess/(.35+excess))/max(.0001,peak);
    vec2 radial=(uv-.5)*vec2(1.42,1.14);
    gl_FragColor=vec4(colour*(1.-.34*dot(radial,radial)),1.);
    #include <colorspace_fragment>
  }`

// One forward pass on the canvas, after contact resolution and before the
// hand. All layers sample the same resolved room; never draw back into it.
export function waterSurface(uniforms, rng, x, z, flow) {
  const ripples = capillaries(rng)
  const params = { ...uniforms, ripples: { value: ripples }, strike: { value: new Vector3(0, 0, -1) },
    centre: { value: new Vector2(x,z) }, floodAge: { value: 0 }, motion: { value: 0 },
    breaker: { value: new Vector3(0,0,-1) }, radius: { value: .452 }, bedLevel: { value: .149 },
    sconces: { value: new Vector2() }, picture: { value: null }, depthMap: { value: null },
    resolution: { value: new Vector2() }, clipRange: { value: new Vector2() } }
  const geometry = new PlaneGeometry(1.784, 2.404, 88, 120).rotateX(-Math.PI/2)
  geometry.translate(0, .556, 0)
  const material = new ShaderMaterial({ uniforms: params, defines: { JETS: uniforms.nozzles.value.length },
    vertexShader: vertex, fragmentShader: fragment })
  const surface = new Mesh(geometry, material), layer = new Group()
  const flood = floodLayer(params,flow,optics,surfaceField)
  surface.position.set(x, 0, z)
  layer.add(surface,...flood.objects)
  function update(time, intact, wake, dirty) {
    const {s} = flow
    params.sconces.value.set(+intact('spa-tube--1'), +intact('spa-tube-1'))
    const strike = params.strike.value, breaker = params.breaker.value
    if (wake) strike.set(wake.x-x, wake.z-z, time-wake.time)
    else strike.z = -1
    params.bedLevel.value = s.base && s.y<.149 ? 0 : .149
    params.radius.value = s.radius+.0025
    surface.visible = s.left>0
    breaker.set(s.u,s.v,!time || s.pulse<0 ? -1 : s.age-s.pulse)
    flood.update(dirty)
  }
  function render(renderer, camera, frame, level) {
    if (camera.position.y <= level+.015) return
    layer.position.y = level
    params.picture.value = frame.texture
    params.depthMap.value = frame.depthTexture
    params.resolution.value.set(frame.width, frame.height)
    params.clipRange.value.set(camera.near, camera.far)
    const auto = renderer.autoClear
    try {
      renderer.autoClear = false
      // The cached room resolve does not clear the previous hand's depth.
      // Start an independent water depth layer for pool, spray and cascade.
      renderer.clearDepth()
      renderer.render(layer, camera)
    } finally { renderer.autoClear = auto }
  }
  return { update, render, dispose() {
    flood.dispose(); geometry.dispose(); material.dispose(); ripples.dispose()
    params.picture.value = params.depthMap.value = null
  } }
}
