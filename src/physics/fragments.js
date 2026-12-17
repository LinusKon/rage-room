import * as T from 'three';

// The small debris is instanced by material. Deform only the render mesh; Rapier keeps its proxy.
const shape = {
  wood: `float tip=clamp(transformed.y+.5,0.,1.);
    transformed.xz*=1.-tip*tip*(.49+.48*chipSeed);
    transformed.y+=transformed.x*(.12+.42*chipSeed);
    transformed.x+=tip*tip*(chipSeed-.5)*1.15;`,
  paper: `float lift=clamp(instanceMatrix[3].y*6.,0.,1.);
    float fold=pow(abs(position.x+.19),2.);
    transformed.z+=fold*(1.8+lift*(5.+2.*sin(clock*8.+chipSeed*21.)));`,
  fabric: `float tuft=fract(sin(dot(position,vec3(4.,13.,37.))+chipSeed)*739.1);
    transformed*=.68+.54*tuft;
    transformed.y+=.087*sin(position.x*12.+chipSeed*67.);
    transformed.z*=.58+.33*chipSeed;`,
  ceramic: `transformed.z+=.51*position.x*position.x-.08;`,
  plaster: `float skew=chipSeed-.5;
    transformed.xy+=vec2(position.y*position.x,position.x*position.x)*skew*1.27;
    transformed.z*=.93+.43*position.x+.31*position.y;
    transformed.z+=.09*sin(position.x*14.+position.y*8.+chipSeed*73.);`,
  glass: `transformed.x*=1.-(.5+position.y)*(.55+.44*chipSeed);
    transformed.x+=position.y*(chipSeed-.47)*.73;`,
};
const finish = {
  wood: `float grain=detail*sin(42.*p.x+6.*p.z+2.5*p.y+chipSeed*11.);
    float raw=smoothstep(.39,.45,abs(p.y)+fleck*.08);
    float thin=pow(1.-min(1.,abs(dot(normal,normalize(vViewPosition)))),3.);
    outgoingLight*=.74+.22*grain+.32*fleck;
    outgoingLight+=vec3(.19,.104,.046)*(.32+.68*power)*(raw+.75*thin);`,
  paper: `float line=fract(p.y*21.+chipSeed*9.);
    float printArea=(1.-smoothstep(.35,.39,abs(p.x)))*(1.-smoothstep(.4,.44,abs(p.y)));
    outgoingLight*=1.-printArea*step(.59,line)*(.25+.41*fleck);`,
  fabric: `float fluff=1.-abs(dot(normal,normalize(vViewPosition)));
    float curl=.5+.5*sin(91.*p.y+sin(18.*p.x+chipSeed*31.)*4.+fleck*2.);
    outgoingLight*=.55+.33*fleck+.21*curl;
    outgoingLight+=vec3(.22,.18,.12)*fluff*fluff*(.35+.65*power);`,
  ceramic: `float glaze=step(.65,abs(normalize(cross(dFdx(p),dFdy(p))).z));
    outgoingLight=mix(vec3(.49,.29,.15)*(.65+.35*fleck),outgoingLight,glaze);`,
  plaster: `float paint=smoothstep(.39,.49,p.z+.027*fleck);
    float lime=smoothstep(.08,.22,p.z+.07*fleck);
    vec3 layer=mix(vec3(.53,.41,.32),vec3(1.06,1.02,.95),lime);
    layer=mix(layer,vec3(.64,.78,.88),paint);
    if(diffuseColor.r>diffuseColor.g*2.)layer=vec3(.68+.34*lime);
    outgoingLight*=layer*(.7+.6*fleck);
    outgoingLight+=vec3(.033,.026,.018)*power*fleck;`,
  metal: `outgoingLight*=.76+.39*fleck;
    outgoingLight+=vec3(.8,.86,.93)*glint*power;`,
  plastic: `if(keyTile>.5){
      vec2 a=abs(p.xy);
      if(p.z>.49){
        // A tiny pad-printed stroke, antialiased into the face when the key is far away.
        vec2 u=p.xy+vec2(.145,-.13);
        float bar=max(abs(u.x)-.088,abs(u.y)-.018);
        if(chipSeed>.36)bar=min(bar,max(abs(u.x+.07)-.018,abs(u.y+.066)-.082));
        if(chipSeed>.69)bar=min(bar,max(abs(u.x-.07)-.018,abs(u.y+.066)-.082));
        float ink=1.-smoothstep(-pixel,pixel,bar);
        outgoingLight+=vec3(.51,.53,.55)*ink*power*(1.-smoothstep(.06,.23,pixel));
      }else if(p.z<-.49){
        float socket=max(max(a.x,a.y)-.19,min(a.x,a.y)-.047);
        outgoingLight*=.19+.86*smoothstep(.31,.4,max(a.x,a.y))+(1.-smoothstep(-pixel,pixel,socket))*.62;
      }
      outgoingLight+=vec3(.15,.16,.18)*glint*power;
    }else{
      float lip=1.-smoothstep(.24,.49,abs(p.z));
      outgoingLight+=vec3(.23,.22,.19)*lip*(.46+.6*fleck)*power+vec3(.35)*glint*power;
    }`,
};

// Sample the empty room, not an outside HDRI or the current framebuffer. The reflection rotates
// with the shard; the transparent body still reveals the actual moving scene behind it.
export const glassUniforms = `uniform sampler2D reflectionMap;uniform mat4 bindView;uniform float power;`;
export const glassReflection = `
  vec3 sight=normalize(vViewPosition);
  vec3 reflected=mat3(bindView)*(vec4(reflect(-sight,normal),0.)*viewMatrix).xyz;
  vec2 coord=.5+reflected.xy*vec2(.48,.49);
  vec3 envColor=texture2D(reflectionMap,coord).rgb;
  float grazing=pow(1.-clamp(abs(dot(normal,sight)),0.,1.),3.);
  float highlight=pow(max(0.,dot(reflected,normalize(vec3(-.42,.69,.63)))),48.);
  float rim=clamp(.14+grazing*.8+highlight*.9,0.,1.);
  outgoingLight=outgoingLight*.25+(envColor*vec3(.88,1.,1.07)*(.52+rim*.8)+vec3(1.,.99,.91)*highlight*2.8)*power;
  diffuseColor.a=clamp(.12+rim*.64+highlight,.14,.98);
`;

// Some LCD chips carry the polarizer and copper ribbon, others are cover glass only.
const panelFinish = `
  float footprint=max(.002,length(fwidth(chipPos)));
  if(chipSeed>.41){
    float edge=smoothstep(.19,.39,chipPos.z);
    float ribbon=1.-smoothstep(.06,.12,abs(chipPos.x+.19));
    float tracks=.5+.5*cos(127.*chipPos.x)*(1.-smoothstep(.014,.052,footprint));
    vec3 panel=vec3(.009,.012,.019)+vec3(.32,.14,.037)*ribbon*tracks;
    outgoingLight=panel*power+outgoingLight*(.06+edge*.26);
    diffuseColor.a=max(diffuseColor.a,.94-edge*.22);
  }`;
export function chipMaterial(kind, optics) {
  const see = kind === 'glass' || kind === 'screen';
  const material = new T.MeshStandardMaterial({
    roughness: see
      ? 0.17
      : kind === 'metal'
        ? 0.28
        : kind === 'ceramic'
          ? 0.36
          : kind === 'plastic'
            ? 0.47
            : 0.84,
    metalness: kind === 'metal' ? 0.51 : 0.015,
    flatShading: true,
    transparent: see,
    depthWrite: !see,
    side: T.DoubleSide,
  });
  material.forceSinglePass = true;
  material.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, optics);
    s.vertexShader = `uniform float clock;varying float chipSeed;varying vec3 chipPos;
      ${kind === 'plastic' ? 'attribute float tile;varying float keyTile;' : ''}
      ${s.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        chipPos=position;chipSeed=.5;
        #ifdef USE_INSTANCING_COLOR
          chipSeed=fract(instanceColor.g*63.75);
        #endif
        ${kind === 'plastic' ? 'keyTile=tile;' : ''}
        ${shape[kind] ?? ''}`,
      )}`;
    s.fragmentShader = `varying vec3 chipPos;varying float chipSeed;
      ${glassUniforms}
      ${kind === 'plastic' ? 'varying float keyTile;' : ''}
      ${s.fragmentShader.replace(
        '#include <opaque_fragment>',
        `${
          see
            ? glassReflection + (kind === 'screen' ? panelFinish : '')
            : `
        vec3 p=chipPos;
        float pixel=max(.001,length(fwidth(p)));
        float detail=1.-smoothstep(.008,.045,pixel);
        ${
          kind === 'metal' || kind === 'plastic'
            ? `
        vec3 ray=reflect(-normalize(vViewPosition),normal);
        vec3 lamp=mat3(viewMatrix)*vec3(-.42,.79,.45);
        float glint=pow(clamp(dot(ray,lamp),0.,1.),34.);`
            : ''
        }
        vec3 noisePoint=fract(floor(p*vec3(83.,49.,61.))*.1031+chipSeed);
        noisePoint+=dot(noisePoint,noisePoint.yzx+33.33);
        float fleck=mix(.5,fract((noisePoint.x+noisePoint.y)*noisePoint.z),detail);
        ${finish[kind]}`
        }
        #include <opaque_fragment>`,
      )}`;
  };
  material.customProgramCacheKey = () => `fragment-${kind}`;
  return material;
}

// A single point pool carries dust, sparks, soot and threads. Streaks are aligned to the projected
// velocity (including gravity), so the trail turns over on the way down even when the camera moves.
export const particleVertex = `
  attribute vec4 timing,shade;
  attribute vec3 motion;
  uniform float time,power;
  varying vec4 col;
  varying vec2 dir;
  varying float type,life,seed;
  void main(){
    float age=time-timing.x;life=age/timing.y;type=shade.w;
    if(age<0.||life>=1.){gl_Position=vec4(-2.,-2.,-2.,1.);gl_PointSize=0.;return;}
    float drag=1./(1.+age*.67);
    vec3 p=position+motion*(age*drag);p.y+=timing.w*age*age;
    seed=fract(dot(motion,vec3(17.19,7.12,26.27))+timing.x*53.);
    float angle=seed*53.+age*(type==1.||type==8.?.74+seed*.5:5.+seed*4.);
    dir=vec2(cos(angle),sin(angle));
    float size=timing.z;
    float alpha=(1.-life*life)*.93;
    if(type==1.){
      p.xz+=dir*(.056*age)+vec2(.044,.017)*age*age;
      size*=.83+life*2.93;alpha*=.32*smoothstep(0.,.14,life);
    }else if(type==8.){
      p.xz+=dir*.095*age;
      alpha*=.19*(1.-life);size*=.7+life*2.54;
    }else if(type==6.){
      p.xz+=dir*.059*age;
      alpha*=.135*(1.-life);size*=.7+life*2.34;
    }else if(type==3.){
      p.xz+=dir*.074*age;
    }
    vec4 view=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*view;
    if(type==2.){
      vec3 velocity=mat3(modelViewMatrix)*(motion*drag*drag+vec3(0.,2.*timing.w*age,0.));
      vec2 projected=velocity.xy-view.xy*velocity.z/min(-.05,view.z);
      float magnitude=length(projected);
      dir=projected*vec2(1.,-1.)/max(magnitude,.001);
      size*=clamp(1.7+magnitude*1.32,2.,6.4);
    }
    gl_PointSize=clamp(size/max(.22,-view.z),1.25,148.);
    col=vec4(shade.rgb*(type==2.?1.:.34+.66*power),alpha);
  }`;

export const particleFragment = `
  varying vec4 col;
  varying vec2 dir;
  varying float type,life,seed;
  float hash(vec2 p){vec3 q=fract(p.xyx*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
  float noise2d(vec2 p){
    vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
    return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+1.),f.x),f.y);
  }
  void main(){
    vec2 q=gl_PointCoord*2.-1.;
    vec2 p=vec2(dot(q,dir),dot(q,vec2(-dir.y,dir.x)));
    vec4 c=col;
    if(type==1.||type==8.){
      float r2=dot(q,q);if(r2>1.)discard;
      vec2 wind=p*2.05+vec2(seed*113.,life*1.71);
      float eddy=noise2d(wind),veil=noise2d(wind*2.17+eddy*.89);
      c.a*=smoothstep(.06,.64,.62*eddy+.38*veil-r2*.59)*(1.-r2);
      c.rgb*=.56+veil*.75;
      if(type==1.)c.rgb+=vec3(.3,.172,.069)*pow(1.-life,8.);
    }else if(type==2.){
      float head=1.-smoothstep(.01,.23,length(p-vec2(.42,0.)));
      float taper=smoothstep(-.95,.38,p.x)*(1.-smoothstep(.4,.6,p.x));
      float core=1.-smoothstep(.01,.052+fwidth(p.y)*.46,abs(p.y));
      float halo=exp(-9.*abs(p.y));
      c.a*=min(1.,head+taper*(core+.35*halo));
      c.rgb=mix(vec3(1.,.124,.014),c.rgb,1.-life)+head*vec3(.74,.79,.82);
    }else if(type==3.){
      float bend=.18*sin(p.x*5.+seed*18.+life*3.);
      float fibre=abs(p.y-bend);
      c.a*=(1.-smoothstep(.018,.095+fwidth(p.y)*.45,fibre))*(1.-smoothstep(.61,.97,abs(p.x)));
    }else if(type==6.){
      float grit=noise2d(p*3.4+seed*98.+life);
      c.a*=smoothstep(.0,.68,.6*grit+.39-dot(p,p));
      c.rgb=mix(c.rgb,vec3(.77,.58,.31),grit*.6);
    }else if(type==4.){
      float d=abs(p.y+.12*p.x)+.09*abs(p.x);
      c.a*=(1.-smoothstep(.59,1.,abs(p.x)))*(1.-smoothstep(.09,.31,d));
      c.rgb*=.76+.65*smoothstep(-.04,.08,p.y);
    }else if(type==5.){
      float star=exp(-abs(p.x*p.y)*66.)*(1.-smoothstep(.1,.99,length(p)));
      c.a*=star;c.rgb+=vec3(.94,.98,1.)*pow(max(0.,cos(72.*life+44.*seed)),8.);
    }else if(type==7.){
      // A clipped, tumbling flake. One plane catches the light and the broken edge stays pale.
      float tilt=cos(seed*67.+life*14.);
      float thick=.12+.48*abs(tilt);
      float edge=max(abs(p.x+.15*p.y)-.72,abs(p.y)-thick);
      edge=max(edge,max(p.x*.81-p.y-.66,-p.x-.86*p.y-.64));
      float aa=max(.035,fwidth(edge)*.55);
      c.a*=1.-smoothstep(-aa,aa,edge);
      c.rgb*=.55+.61*step(-.11,p.y+.28*p.x);
      c.rgb+=vec3(.65,.67,.68)*pow(max(0.,tilt),16.)*(.25+seed*.75);
    }else{
      c.a*=(1.-smoothstep(.05,1.,dot(q,q)))*.71;
    }
    gl_FragColor=c;
    #include <colorspace_fragment>
  }`;
