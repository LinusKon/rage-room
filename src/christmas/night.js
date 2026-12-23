import * as T from 'three';
import {bead,box,cord,grid,join,turn} from './craft.js';
import {planeTrees} from './planes.js';
import {createRng} from '../util/rng.js';
import facade from '../../content/christmas/neighbours.webp?url';

// The native skyline and its UV islands remain in the apartment portal culler.
function skyline(map,sky){
  return new T.ShaderMaterial({side:T.DoubleSide,uniforms:{atlas:{value:map}},
    vertexShader:`varying vec2 tex; varying vec3 world,faceN;
      void main(){tex=uv;world=position;faceN=normal;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`uniform sampler2D atlas; varying vec2 tex; varying vec3 world,faceN;
      void main(){
        vec3 base=texture2D(atlas,tex).rgb;
        ${sky?`
        vec3 ray=normalize(world-cameraPosition);
        float elevation=smoothstep(.015,.81,ray.y);
        float clouds=dot(base,vec3(.26,.57,.17));
        vec3 c=mix(vec3(.032,.062,.121),vec3(.003,.008,.031),elevation)*(.58+.95*clouds);
        vec3 moon=normalize(vec3(-1.,.31,-.32));
        float d=length(ray-moon),aa=max(.00013,fwidth(d));
        c+=vec3(.26,.39,.62)*(.23*exp(-d*10.)+.49*exp(-d*58.));
        c+=vec3(.72,.79,.89)*(1.-smoothstep(.010-aa,.010+aa,d));
        `:`
        float slot=dot(floor(tex*8.),vec2(1.,8.));
        float bark=step(19.5,slot)*(1.-step(21.5,slot));
        float foliage=step(23.5,slot)*(1.-step(30.5,slot));
        float frost=smoothstep(.39,.98,faceN.y+.24*base.r);
        frost*=1.-.58*foliage;
        float light=.67+.33*dot(faceN,normalize(vec3(-1.,.31,-.32)));
        vec3 c=(base*vec3(.079,.118,.20)+vec3(.004,.007,.014))*light;
        vec3 powder=vec3(.216,.316,.486)*(.62+.56*base.b+.13*faceN.x);
        c=mix(c,powder,frost*(1.-.46*bark));
        float haze=1.-exp(-.0085*max(0.,length(world-cameraPosition)-7.));
        c=mix(c,vec3(.027,.058,.115),haze);
        `}
        gl_FragColor=vec4(c,1.);
        #include <colorspace_fragment>
      }`,
  });
}

const ground=-15.8;
const colour=new T.Color();
function exterior(model,geometry,material){
  const mesh=new T.Mesh(geometry,material);
  mesh.name='courtyard';mesh.renderOrder=2;model.add(mesh);
  return mesh;
}

// Invert the original R36 projection along each ray. This keeps the actual
// silhouettes and returns, but the roof now recedes behind the gutter and
// balconies project from their walls when the eye moves across the room.
function masonry(item,map){
  const {position,uv}=item.geometry.attributes;
  const depth=u=>-position.getX(u);
  const eave=u=>906+Math.max(0,880-u)*.055+Math.max(0,u-3500)*.089;
  function row(u,v,d,light,pixel=v,y=1.56+(971-v)*d/1640){
    return [[-d,y,2+(2048-u)*d/1640],colour.setScalar(light),(u+.5)/4096,(pixel+.5)/2048];
  }
  // Dense columns only at corners, rain pipes and balcony returns. Reuse a
  // whole window course down the well instead of stretching one to ten metres.
  const columns=[0,304,518,531,544,580,588,653,667,789,809,820,880,984,1228,1243,1261,1498,
    1594,1604,1614,1794,1804,1814,1829,2050,2254,2268,2280,2454,2469,2479,2501,2522,
    2787,2965,2978,2992,3011,3186,3198,3211,3252,3415,3500,3508,3522,3758,4095];
  const levels=[0,970,988,1165,1208,1217,1301,1311,1326,1506,1526,1535,1619,1629,1640];
  const wall=grid(columns.length-1,levels.length-1,(i,j)=>{
    const u=columns[i],v=levels[j]||eave(u);
    const balcony=u>=544&&u<=789||u>=1614&&u<=1794||u>=2280&&u<=2454||u>=3011&&u<=3186;
    const front=balcony&&(v>=1217&&v<=1311||v>=1535&&v<=1629);
    const shade=balcony&&(v===1326||v===1640);
    const out=j===0?.18:front?.62:0;
    return row(u,v,depth(u)-out,shade?.58:j===1?.78:1.04);
  });
  // The projected side returns are curved in plan. Subdivide each straight
  // gutter span of the coarser wall exactly, or oblique views see sky cracks.
  let span=0;
  const lip=wall.attributes.position;
  const roof=grid(4095,2,(u,j)=>{
    if(j===2){
      while(columns[span+1]<u)span++;
      const t=(u-columns[span])/(columns[span+1]-columns[span]);
      const x=T.MathUtils.lerp(lip.getX(span),lip.getX(span+1),t);
      const y=T.MathUtils.lerp(lip.getY(span),lip.getY(span+1),t);
      const z=T.MathUtils.lerp(lip.getZ(span),lip.getZ(span+1),t);
      return [[x,y,z],colour.setScalar(1.03),(u+.5)/4096,(eave(u)+.5)/2048];
    }
    // Dormer cheeks and flues are upright; tiles tilt away from the viewer.
    const setback=1.92*Math.min(1,Math.max(0,(Math.abs(u-1450)-111)/160),Math.max(0,(3220-u)/245));
    return row(u,j===0?uv.getY(u)*2048-.5:709,depth(u)+setback,1.03);
  });
  const courses=[];
  for(let floor=0;floor<3;floor++){
    courses.push(grid(columns.length-1,2,(i,j)=>{
      const u=columns[i],d=depth(u),top=1.56+(971-1640)*d/1640;
      const y=T.MathUtils.lerp(top,ground,(floor+j*.5)/3);
      return row(u,0,d,(1.13-.13*floor)*(j===0?.73:1),1757+144*j,y);
    }));
  }
  item.geometry.dispose();
  item.geometry=join(roof,wall,...courses);
  item.material.map=map;item.material.vertexColors=true;item.material.color.setScalar(1);
}

function court(model){
  const pieces=[],lights=[],rng=createRng(2412);
  const iron=0x1a202b,zinc=0x3e4b5d,snow=0xa9bcd7;
  const put=(at,size,tint)=>pieces.push(box(at,size,tint));
  const lamp=(at,radii,tint,radius)=>{
    pieces.push(bead(at,radii,tint,12));
    lights.push({at,radius});
  };
  // Painted enamel wall lamps on the two masonry piers. The diffuse, cut-off
  // wall spill belongs to the plaster atlas, only the small glass cores glow.
  for(const [u,v,width] of [[1550,1120,.178],[2945,1428,.137]]){
    const y=1.56+(971-v)*18.4/1640,z=2+(2048-u)*18.4/1640,x=-18.06;
    put([-18.36,y+.14,z],[.12,.28,.12],iron);
    pieces.push(cord([[-18.35,y+.17,z],[x-.09,y+.26,z],[x,y+.215,z],[x,y+.09,z]],.022,zinc,9));
    const profile=[[1,.07,0x9a7354],[1.04,.09,iron],[.76,.117,zinc],[.29,.19,iron],[.10,.20,snow]];
    pieces.push(grid(12,4,(i,j)=>{
      const [r,h,col]=profile[j],a=turn*i/12;
      return [[x+width*r*Math.cos(a),y+h,z-width*r*Math.sin(a)],col];
    },true));
    lamp([x,y+.014,z],[width*.51,.105,width*.51],0xffe7af,width*5.4);
  }
  // Flashed sills with raised noses and two lengths of rainwater downpipe.
  for(const [u,v,w] of [[1420,1079,117],[1420,1377,124],[1921,1217,127],[1921,1527,128],
      [2167,1216,136],[2167,1517,138],[2645,1081,115],[2645,1384,116],[2878,1221,123],[2876,1513,119]]){
    const y=1.56+(971-v)*18.4/1640,z=2+(2048-u)*18.4/1640,width=w*18.4/1640;
    put([-18.316,y-.052,z],[.18,.098,width],0x27303e);
    pieces.push(grid(4,12,(i,j)=>{
      const h=Math.sin(i*Math.PI/4)*(.042+.024*rng());
      return [[-18.398+i*.045,y+h,z+width*(j/12-.5)],colour.setHex(snow).multiplyScalar(.42+.43*i/4)];
    }));
  }
  for(const u of [1256,2469]){
    const z=2+(2048-u)*18.4/1640;
    pieces.push(cord([[-18.23,ground,z],[-18.23,1.31,z],[-18.17,1.66,z],[-18.22,2.22,z]],.063,0x242c39,28,8));
    for(let h=1.11;h>ground;h-=2.22)put([-18.29,h,z],[.245,.044,.151],zinc);
  }

  // At grade, alongside the existing planted beds, not a floating pavement
  // across the upper storeys. A path light and a gate light share no pattern.
  const pathX=-11.95,pathZ=3.54;
  pieces.push(grid(32,168,(i,j)=>{
    const x=-18.52+7.4*i/32,z=-14.2+32.4*j/168;
    const lane=x+14.08+.52*Math.sin(z*.39);
    const tread=Math.exp(-3.5*lane*lane),rut=Math.exp(-31*(Math.abs(lane)-.31)**2);
    const bank=.26*Math.exp(-1.3*(x+18.41)**2)+.19*Math.exp(-2.7*(x+11.02)**2);
    const h=.097+.027*rng()+bank-.035*tread-.024*rut+.019*Math.sin(.85*z+3*x);
    const light=1/(1+.29*((x-pathX)**2+(z-pathZ)**2));
    const gate=Math.exp(-.25*(z+5.92)**2-.19*(x+18.3)**2);
    colour.setRGB(.101+.46*light+.26*gate,.156+.22*light+.107*gate,.236+.022*gate);
    colour.multiplyScalar(.77+.12*rng()-.28*tread-.14*rut);
    return [[x,ground+h,z],colour];
  }));
  put([pathX,ground+1.63,pathZ],[.085,3.26,.085],iron);
  put([pathX,ground+.36,pathZ],[.17,.72,.17],zinc);
  put([pathX-.22,ground+3.20,pathZ],[.53,.063,.063],iron);
  // Glazed sides are visible from the upstairs windows under a snow cap.
  const head=pathX-.41;
  put([head,ground+3.23,pathZ],[.42,.071,.37],iron);
  put([head,ground+3.28,pathZ],[.404,.039,.36],snow);
  put([head,ground+2.86,pathZ],[.303,.045,.26],zinc);
  for(const side of [-1,1])for(const end of [-1,1])
    put([head+.139*side,ground+3.03,pathZ+.122*end],[.021,.345,.021],iron);
  lamp([head,ground+3.037,pathZ],[.164,.203,.142],0xffdf9d,1.15);
  put([-18.32,ground+1.49,-5.92],[.24,2.98,2.12],0x161b22);
  put([-18.166,ground+2.63,-5.92],[.08,.46,1.77],0xba7641);
  put([-18.12,ground+2.63,-5.92],[.039,.47,.074],iron);
  put([-18.086,ground+3.08,-5.92],[.66,.19,2.49],zinc);
  put([-18.086,ground+3.201,-5.92],[.68,.052,2.51],snow);
  // The outside lips of the apartment reveals stay beyond broken glass.
  for(const z of [-2.58,2.9,6.9]){
    pieces.push(grid(10,62,(i,j)=>{
      const s=i/10,t=j/62;
      const height=.855+Math.sin(Math.PI*s)**.72*(.046+.011*Math.sin(t*19)+.012*rng());
      return [[-2.585+s*.154,height,z+t*2.06-1.03],colour.setHex(snow).multiplyScalar(.58+.32*s+.06*rng())];
    }));
    put([-2.516,.82,z],[.173,.07,2.06],0x536079);
  }
  exterior(model,join(...pieces),new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide}));
  const glow=new T.ShaderMaterial({transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    vertexShader:`varying vec2 v;
      void main(){v=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec2 v;
      void main(){float d=dot(v,v);
        float a=(.12*exp(-d*6.)+.24*exp(-d*59.))*(1.-smoothstep(.63,1.,d));
        gl_FragColor=vec4(1.,.51,.17,a);
        #include <colorspace_fragment>
      }`,
  });
  const geometry=join(...lights.map(({at:[x,y,z],radius})=>
    new T.PlaneGeometry(radius*2,radius*2).rotateY(Math.PI/2).translate(x+.115,y,z)));
  exterior(model,geometry,glow).renderOrder=-4;
  return lights.map(({at})=>new T.Vector3(...at));
}

// Points drift through the court in metres. The inner edge of either volume
// always stays beyond the masonry, including when a pane has been knocked out.
function snowfall(model,lamps){
  const random=createRng(5581),time={value:0};
  const geometry=new T.BufferGeometry(),n=22800,positions=new Float32Array(n*3),seed=new Float32Array(2*n);
  for(let i=0;i<n;i++){
    const east=i>n*.82;
    positions[3*i]=east?8.79+random()*5.45:-2.96-random()*15.1;
    positions[3*i+1]=random();positions[3*i+2]=east?1.6+random()*11:-14+random()*32;
    seed[2*i]=random();seed[2*i+1]=random();
  }
  geometry.setAttribute('position',new T.BufferAttribute(positions,3));
  geometry.setAttribute('seed',new T.BufferAttribute(seed,2));
  geometry.boundingSphere=new T.Sphere(new T.Vector3(-2,-2,2),31);
  const snow=new T.Points(geometry,new T.ShaderMaterial({transparent:true,depthWrite:false,uniforms:{time,lamps:{value:lamps}},
    vertexShader:`uniform float time; uniform vec3 lamps[${lamps.length}];
      attribute vec2 seed; varying float opacity,tilt; varying vec3 light;
      void main(){
        vec3 p=position;
        float phase=seed.x*147.2;
        float t=fract(position.y-time*(.019+.034*seed.x));
        p.y=t*25.6-15.65;p.x+=.253*sin(time*.83+phase)+.11*sin(p.y*1.8+phase);
        p.z+=2.6*(1.-t)+.28*sin(p.y*.71+phase+time*.64);
        vec4 eye=modelViewMatrix*vec4(p,1.);
        float px=(4.8+19.*seed.y*seed.y)*projectionMatrix[1][1]/max(1.,-eye.z);
        // A falling flake rolls through the court light, briefly picking up
        // the warm wall lantern or path light only within its actual pool.
        float roll=.5+.5*sin(phase+time*(2.1+seed.x*2.6));
        light=vec3(.56,.72,.96)*(.53+.56*roll);
        for(int i=0;i<${lamps.length};i++){
          vec3 delta=p-lamps[i];
          light+=vec3(1.43,.61,.11)/(1.+2.8*dot(delta,delta));
        }
        opacity=(.24+.53*seed.y)*smoothstep(0.,1.85,px)*smoothstep(0.,.06,t)*(1.-smoothstep(.91,1.,t));
        gl_Position=projectionMatrix*eye;gl_PointSize=clamp(px,1.45,9.);tilt=.32*sin(time+phase);
      }`,
    fragmentShader:`varying float opacity,tilt; varying vec3 light;
      void main(){vec2 uv=gl_PointCoord*2.-1.;uv.x=(uv.x+tilt*uv.y)*1.32;
        gl_FragColor=vec4(light,opacity*(1.-smoothstep(.03,1.,dot(uv,uv))));
        #include <colorspace_fragment>
      }`,
  }));
  snow.name='courtyard';snow.renderOrder=-3;model.add(snow);
  return time;
}

export async function winterNight(model){
  const map=await new T.TextureLoader().loadAsync(facade);
  map.colorSpace=T.SRGBColorSpace;map.flipY=false;map.anisotropy=4;
  // The apartment loader releases every ImageBitmap after GPU upload. The
  // stair return and the main court share a texture object, not a live image.
  const main=model.children.find(item=>item.name==='courtyard');
  const original=main.material.map,wood=[];
  for(const item of model.children){
    if(item.isDirectionalLight){
      // A thin veil of cloud broadens the lunar disk. Shift some energy
      // from the narrow key to the room return instead of lifting exposure.
      item.intensity*=.039;item.color.setRGB(.35,.56,1);
      item.shadow.radius=.0105;
    }
    if(item.isHemisphereLight){item.intensity*=.48;item.color.setRGB(.7,.68,.74);item.groundColor.setRGB(.68,.35,.17)}
    if(item.isRectAreaLight){
      const {x,y,z}=item.position;
      if(x<0){item.intensity*=.18;item.color.setRGB(.39,.61,1)}
      else if(x>8){item.intensity*=.092;item.color.setRGB(.35,.56,1)}
      else if(x>2){item.intensity*=.87;item.color.setRGB(1,.56,.26)}
      else if(z>7&&y>2){item.intensity*=.31;item.color.setRGB(1,.72,.44)}
      else{item.intensity*=1.24;item.color.setRGB(1,.526,.272)}
    }
    if(!item.isMesh)continue;
    if(item===main)masonry(item,map);
    else if(item.name==='lit'&&item.material.map===original){
      item.material.map=map;item.material.color.setScalar(1.03);
      // The stairwell return used to end in empty sky. Mitre the end of
      // that roof at its gutter so the ridge stays outside the new east wing.
      const {position,uv}=item.geometry.attributes;
      for(let i=0;i<position.count;i++){
        const x=position.getX(i),z=position.getZ(i);
        if(x>=8.89||z>=3.14)continue;
        const inset=3.14-z;
        position.setX(i,x+inset);
        uv.setX(i,uv.getX(i)+inset*(.56836-.42480)/6.9);
      }
    }else if(item.name==='sky')item.material=skyline(item.material.map,true);
    else if(item.name==='sun')item.visible=false;
    else if(item.name==='city'||item.name==='lit'&&item.geometry.attributes.position.count>10000){
      wood.push(item.geometry);item.material=skyline(item.material.map,false);
    }else if(item.name==='lit')item.material.color.setRGB(.92,.73,.56);
  }
  planeTrees(model,wood);
  return snowfall(model,court(model));
}
