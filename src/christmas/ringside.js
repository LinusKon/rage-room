import * as T from 'three';
import {windowReflection} from './loft-light.js';
import {recording} from './cast-lines.js';
import weave from '../../content/christmas/cast-weave.webp?url';
import portrait from '../../content/christmas/cast-portrait.webp?url';
import './ringside.css';

export function ringside(stage,guard,hearts){
  const german=(new URLSearchParams(location.search).get('lang')||navigator.language).startsWith('de');
  const language=german?'de':'en';
  // Localise the subtitle, never the recording or its timing.
  const fireLine={...recording('fire-en')};
  if(german)fireLine.caption='Oh, Scheiße. Ich weiß, wie wir das löschen. Machen wir oben den Whirlpool kaputt!';
  const bar=document.createElement('div');bar.className='ringside';bar.lang=language;
  bar.innerHTML=`<div class="duel-flash" hidden></div><div class="duel-score" hidden>
    <div><span>${german?'Du':'You'}</span><meter min="0" max="${hearts}"></meter></div>
    <span class="duel-number">5B</span>
    <span class="duel-hint" role="status" hidden></span>
    <div class="rival"><span>Bruno</span><meter min="0" max="${guard}" aria-label="Bruno"></meter></div>
    <div class="rival boxer"><span>Santa</span><meter min="0" max="${guard}" aria-label="Santa"></meter></div></div>
    <output aria-live="polite" hidden><span></span><span></span></output>
    <div class="duel-heat" role="status" hidden>${german?'Zu heiß! Zur Wohnungstür.':'Too hot! Head for the front door.'}</div>
    <div class="duel-entry" hidden>
      <span class="entry-number">5B</span>
      <div role="status" aria-atomic="true"><strong></strong>
        ${german?'Die Tür öffnet sich automatisch.':'The door opens automatically.'}</div>
      <progress hidden value="0" aria-label="${german?'Ladefortschritt für 5B':'5B loading progress'}"></progress>
    </div>`;
  stage.append(bar);
  const [flash,score,caption,heat,entry]=bar.children,[guest,host,boxer]=score.querySelectorAll('meter');
  const phaseName=entry.querySelector('strong'),progress=entry.querySelector('progress');
  const phases=german?{hands:'Werkzeug loslassen',loading:'Wohnung wird geladen',linking:'Grafik wird vorbereitet',ready:'Bruno kommt zur Tür'}:
    {hands:'Release your tool',loading:'Loading the apartment',linking:'Preparing graphics',ready:'Bruno is coming to the door'};
  function admission(phase,done,total){
    if(!phase){entry.hidden=true;return}
    if(entry.hidden||entry.dataset.phase!==phase){
      phaseName.textContent=phases[phase];entry.dataset.phase=phase;
      progress.hidden=!total;entry.hidden=false;
    }
    if(total){
      if(progress.max!==total)progress.max=total;
      if(progress.value!==done)progress.value=done;
    }
  }
  guest.setAttribute('aria-label',german?'Du':'You');
  const hint=score.querySelector('.duel-hint');
  const [reply,shout]=caption.children,boxerName=boxer.previousElementSibling;
  const words=german?{
    exit:'E · Grüne Wohnungstür öffnen',stairs:'Die Treppe hoch zu 5B',bath:'Schlag die Seitenwand des Whirlpools ein.',
    dripping:'Unten tropft Wasser von der Decke.',out:'Das Feuer ist aus.',
    knock:'E · An 5B klopfen',retry:'5B konnte nicht geladen werden. E · Noch mal klopfen',
    windup:'B oder rechte Maustaste halten',parry:'Abgewehrt!',counter:'Jetzt kontern!',lost:'Bruno setzt dich vor die Tür.',yielded:'Bruno gibt auf.',
  }:{exit:'E · Open the green front door',stairs:'Up the stairs to 5B',bath:'Smash the side of the hot tub.',
    dripping:'Water is dripping through the ceiling downstairs.',out:'The fire’s out.',
    knock:'E · Knock on 5B',retry:'5B couldn’t load. E · Knock again',
    windup:'Hold B or right-click to block',parry:'Blocked!',counter:'Counter now!',lost:'Bruno shows you the door.',yielded:'Bruno gives up.'};
  const santa=german?{
    alert:'B: mit Santa boxen · E: gehen lassen',lost:'Santa setzt dich vor die Tür.',yielded:'Santa gibt auf.',
    aid:'Santa hilft Bruno!',jab:'Führhand',straight:'Gerade',hook:'Haken',upper:'Aufwärtshaken',kick:'Stiefeltritt',high:'Hoher Stiefeltritt',
  }:{alert:'B: box with Santa · E: let him go',lost:'Santa shows you the door.',yielded:'Santa gives up.',
    aid:'Santa joins Bruno!',jab:'Jab',straight:'Cross',hook:'Hook',upper:'Uppercut',kick:'Front kick',high:'High kick'};
  const cuts=german?{chop:'Hieb',sweep:'Querhieb',thrust:'Ausfall',cross:'Rückhand',rise:'Von unten',hook:'Haken',plunge:'Von oben',reap:'Tief'}:
    {chop:'Chop',sweep:'Sweep',thrust:'Lunge',cross:'Backhand',rise:'Rising cut',hook:'Hook',plunge:'Overhead',reap:'Low cut'};
  let touch;
  if(matchMedia('(any-pointer: coarse), (hover: none)').matches){
    const actions=document.createElement('div');actions.className='duel-touch';
    actions.innerHTML='<button type="button" class="glass" hidden></button><button type="button" class="glass" hidden></button>';
    bar.append(actions);
    const [use,guard]=actions.children;
    const labels=german?{knock:'Klopfen',retry:'Erneut klopfen',door:'Tür',guard:'Blocken',fight:'Boxen',leave:'Gehen lassen'}:
      {knock:'Knock',retry:'Knock again',door:'Door',guard:'Block',fight:'Box',leave:'Let go'};
    touch={use,guard,labels,door:false,keyboard:matchMedia('(any-hover: hover)').matches};
    if(!touch.keyboard){
      words.exit=german?'Grüne Wohnungstür öffnen':'Open the green front door';
      words.retry=german?'5B konnte nicht geladen werden.':'5B couldn’t load.';
      words.windup=german?'Blocken halten':'Hold Block';
      santa.alert=german?'Mit Santa boxen?':'Box with Santa?';
    }
  }
  function button(node,text){
    if(node.hidden===!!text)node.hidden=!text;
    if(text&&node.textContent!==text)node.textContent=text;
  }
  function row(meter,actor,visible,focus){
    const div=meter.parentNode;
    if(div.hidden===visible)div.hidden=!visible;
    if(!visible)return;
    const struck=actor.thump>0&&actor.taken>0;
    if(meter.value!==actor.hp||struck&&!div.classList.contains('struck')){
      meter.value=actor.hp;
      meter.style.setProperty('--left',100*actor.hp/meter.max+'%');
      meter.style.setProperty('--before',100*(actor.hp+actor.taken)/meter.max+'%');
    }
    div.classList.toggle('focus',actor===focus);div.classList.toggle('struck',struck);
  }
  function draw(p,here,guide,dialogue,santaLine='',match,prompt,hot=false){
    if(heat.hidden===hot){heat.hidden=!hot;bar.classList.toggle('too-hot',hot)}
    const foe=match?.focus??p,s=match?.s;
    const bruno=p.mode!=='idle'&&(p.hp>0||p.mode==='yielded');
    const boxing=!!s&&(s.mode==='alert'?s.inviting:s.mode!=='idle'&&s.mode!=='flee');
    const show=(bruno||boxing)&&(here||!p.life);
    if(score.hidden===show)score.hidden=!show;
    let action='';
    if(show){
      const winding=!!p.life&&foe.mode==='windup';
      if(guest.value!==p.life)guest.value=p.life;
      if(boxer.max!==s.maxHp)boxer.max=s.maxHp;
      const name=s.finale?'Santa · Finale':'Santa';
      if(boxerName.textContent!==name)boxerName.textContent=name;
      boxer.parentNode.classList.toggle('finale',s.finale);
      row(host,p,bruno,foe);row(boxer,s,boxing,foe);
      score.classList.toggle('incoming',winding);score.classList.toggle('critical',p.life<=hearts*.5);
      score.classList.toggle('blocking',!!p.blocking);
      score.classList.toggle('offer',s.inviting&&!bruno);
      if(winding){
        hint.style.setProperty('--loaded',foe.warning);
        const owner=foe===s?'Santa':'Bruno',move=foe===s?santa[s.highKick?'high':s.attack]:cuts[p.attack];
        action=`${match.bearing} ${owner} · ${move} · ${words.windup}`.trim();
      }else if(p.life)action=foe.opening?words.counter:foe.mode==='parry'?words.parry:s.inviting?santa.alert:
        s.helping&&!s.swings&&s.age<1.5&&s.hp&&p.hp?santa.aid:'';
    }
    if(hint.textContent!==action){hint.textContent=action;hint.hidden=!action}
    const result=!p.life?(p.lostTo==='santa'?santa.lost:words.lost):
      show&&!dialogue&&foe.mode==='yielded'?(foe===s?santa.yielded:words.yielded):'';
    const knocking=touch&&(prompt==='knock'||prompt==='retry');
    if(touch){
      const {labels,guard}=touch,offer=here&&s?.inviting&&!bruno;
      button(touch.use,knocking?labels[prompt]:offer?labels.leave:touch.door?labels.door:null);
      button(guard,show&&p.life&&(p.hp&&bruno||s.hp&&boxing)?(offer?labels.fight:labels.guard):null);
      const held=String(!!p.blocking);
      if(guard.getAttribute('aria-pressed')!==held)guard.setAttribute('aria-pressed',held);
    }
    const line=(!p.life&&result)||dialogue||((!knocking||touch.keyboard||prompt==='retry')&&words[prompt])||
      ((!show||guide==='out'||guide==='dripping'||foe.mode==='yielded')&&words[guide])||result||'';
    if(reply.textContent!==line)reply.textContent=line;
    if(shout.textContent!==santaLine)shout.textContent=santaLine;
    const silent=!line&&!santaLine;
    if(caption.hidden!==silent)caption.hidden=silent;
    const alpha=!p.life?.88:Math.min(.72,1.8*p.flash);
    flash.classList.toggle('deflected',foe.mode==='parry');
    if(alpha){flash.hidden=false;flash.style.opacity=alpha}
    else if(!flash.hidden)flash.hidden=true;
  }
  return {draw,admission,language,fireLine,touch};
}

// Project onto the listener's right axis. Keep a short centre zone for
// contacts close to the eye, where a centimetre must not swap channels.
export function actorPan(camera,{x,z}){
  const dx=x-camera.position.x,dz=z-camera.position.z,right=camera.matrixWorld.elements;
  return (dx*right[0]+dz*right[2])/Math.max(.32,Math.hypot(dx,dz));
}

// Other soles belong to their moving roots, not to the player's alternating
// left/right stereo pair. Fade across flights rather than cutting out at a tread.
export function footfall({audio,camera,input,room},actor,index,weight,floor=actor.floor){
  const dx=actor.x-input.feet.x,dz=actor.z-input.feet.z,dy=floor-input.level;
  const distance=Math.hypot(dx,dz,1.9*dy);
  if(distance>=5.4)return;
  const right=camera.matrixWorld.elements,pan=(dx*right[0]+dz*right[2])/Math.max(.6,distance);
  const surface=floor>room.loft.level+.001?'rug':'tile';
  audio.footstep(index,weight,surface,pan,1-distance/5.4);
}

export function penumbra(){
  const size=64,data=new Uint8Array(size*size*4);
  for(let j=0;j<size;j++)for(let i=0;i<size;i++){
    const r=((i+.5)/size-.5)**2+((j+.5)/size-.5)**2;
    data[4*(i+j*size)+3]=Math.round(190*Math.max(0,1-4*r)**3);
  }
  const map=new T.DataTexture(data,size,size);map.magFilter=T.LinearFilter;map.needsUpdate=true;
  const mesh=new T.Mesh(new T.PlaneGeometry(1.26,.89),new T.MeshBasicMaterial({map,transparent:true,depthWrite:false}));
  mesh.rotation.x=-Math.PI*.5;return mesh;
}

// A raised guard interrupts the key and the head shades the open collar.
// Use the same four moving volumes throughout the pose, never the previous
// image or eased positions (a parry or rewind can change them in one tick).
function castVolumes(root,volumes){
  const spine=root.getObjectByName('Spine'),head=root.getObjectByName('Head');
  const hands=[];
  if(head.isBone)hands.push(root.getObjectByName('RightHandMiddle1'),root.getObjectByName('LeftHandMiddle1'));
  else root.traverse(o=>{if(o.name==='Knuckle')hands.push(o)});
  const p=new T.Vector3();
  function sphere(i,joint,y,z,r){
    p.set(0,y,z).applyMatrix4(joint.matrixWorld).toArray(volumes,i);
    volumes[i+3]=r;
  }
  return (centres,index)=>{
    centres[index+3]=root.visible?1:0;
    if(!root.visible)return;
    // The portrait is rigged in metres from the neck; Santa's joints
    // are in centimetres, with the head pivot between the ears.
    if(head.isBone){
      sphere(0,head,.116,.048,.111);
      sphere(4,spine,-.138,.067,.215);
    }else{
      sphere(0,head,0,1,.103);
      sphere(4,spine,24,2,.207);
    }
    p.toArray(centres,index);
    sphere(8,hands[0],0,0,.061);
    sphere(12,hands[1],0,0,.061);
  };
}

// The card is in the original portrait coordinates, NOT the sample moved by
// eyes(). Its two signed masks register the whiskers, wire and glass to the
// scan. Everywhere else read just the blue channel, at the scale of the vest.
const portraitFinish=`
  float faceChart=(1.-step(.25,vMapUv.x))*step(.8,vMapUv.y);
  vec2 density=mix(vec2(12.,15.),vec2(4.,5.),faceChart);
  vec3 ink=(textureGrad(portraitCard,vMapUv*density,dFdx(vMapUv)*density,dFdy(vMapUv)*density).rgb-.502)*cardReady;
  float pane=clamp(ink.g*2.*faceChart,0.,1.);
  float wire=(1.-abs(2.*pane-1.))*(1.-smoothstep(.009,.034,max(fwidth(vMapUv.x),fwidth(vMapUv.y))));
  // The comb-over shares the signed side of the whisker mask. Keep the
  // pigment of each strand distinct from the light scattered by his beard.
  float whiskers=clamp(-2.*ink.g*faceChart,0.,1.);
  float hair=whiskers*(1.-smoothstep(.875,.905,vMapUv.y));
  float stubble=whiskers-hair;
  float lens=smoothstep(.38,.92,pane);
  vec3 dye=diffuseColor.rgb;
  float warmth=dye.g/max(.003,dye.r);
  float bare=(1.-smoothstep(.48,.74,warmth))*smoothstep(.115,.29,warmth);
  float cloth=(1.-faceChart)*(1.-metalnessFactor)*(1.-bare);
  float robe=cloth*(1.-smoothstep(.16,.39,warmth));
  skinWeight=max(bare,.72*faceChart)*(1.-lens)*(1.-wire)*(1.-metalnessFactor)*(1.-.74*stubble-.82*hair);
  pileWeight=cloth*(.35+.39*smoothstep(.44,.72,roughnessFactor));
  float relief=ink.r*faceChart;
  float beard=stubble*(.48+max(0.,relief));
  // Recover colour from the studio shadow on his right cheek. Silver ends
  // scatter across the darker jaw; the dark marks between them stay dark.
  diffuseColor.rgb*=1.+vec3(.26,.32,.36)*skinWeight+skinWeight*faceChart*
    (.11+.41*(1.-smoothstep(.04,.35,dye.r)))+relief*(1.02+.51*stubble+.3*hair)-.19*hair;
  diffuseColor.rgb+=beard*vec3(.034,.038,.043)+hair*max(0.,relief)*vec3(.067,.059,.051);
  // Suppress the blue studio softbox baked into the right pane so the
  // live return can cross the lens without a second stationary reflection.
  diffuseColor.rgb*=1.-.91*lens*smoothstep(.055,.36,dye.b);
  diffuseColor.rgb*=1.+lens*vec3(.68,.85,1.04)+eye*(1.-lid)*vec3(.78,.94,1.02);
  diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.76,.423,.148),.67*wire);
  metalnessFactor=mix(metalnessFactor,.79,wire);
  float oils=skinWeight*(.6+.4*faceChart)*smoothstep(.08,.46,dye.r);
  roughnessFactor=mix(max(.36,roughnessFactor-.19*oils-.24*relief),.72,stubble);
  roughnessFactor=mix(roughnessFactor,.64-.048*relief,hair);

  // The rim is rigid; the very slight crown of the lens steers the reflected
  // window as he turns. Keep the vest rib and nap out of the moving eyes.
  vec2 crown=(p-vec2(8.5*sign(vMapUv.x-.125),9.))*vec2(.0018,.0023);
  float grain=ink.b*cloth;
  // Dark, thin hairs resolve in pigment long after their individual
  // normals have averaged out. Don't turn each one into a white glint.
  float tooth=.45*grain+(.38-.31*hair)*relief;
  vec2 delta=vec2(dFdx(tooth),dFdy(tooth));
  vec3 dx=dFdx(vViewPosition),dy=dFdy(vViewPosition);
  vec3 slope=delta.x*dx*inversesqrt(max(1.e-12,dot(dx,dx)))+delta.y*dy*inversesqrt(max(1.e-12,dot(dy,dy)));
  normal=normalize(normal+slope+min(1.,lens+wire)*(tbn*vec3(crown,0.)));
  diffuseColor.rgb*=1.+grain*.73+robe*vec3(.32,.098,.21);
  roughnessFactor=clamp(mix(roughnessFactor,.49,.8*robe)-.22*grain,.18,1.);
  roughnessFactor=mix(mix(roughnessFactor,.27,wire),.16,lens);
  wet=lens;
`;

// Reuse the bump slot and read each swatch once. The colour swatch carries
// the tailored damask, whorls or expression lines; only the three tailoring
// materials also sample the scanned pile. Both follow the same moving chart.
const brushed=`
  float h=sampledDiffuseColor.r*bumpScale;
  if(dot(tailor,tailor)>0.){
    float nap=dot(texture2D(bumpMap,vMapUv).rgb-.502,tailor)*cardReady;
    h+=nap*dot(tailor,vec3(.34,.58,.48));
    diffuseColor.rgb*=1.+nap*dot(tailor,vec3(.63,.94,.56));
    roughnessFactor-=nap*dot(tailor,vec3(.16,.12,.48))+.31*tailor.x*(sampledDiffuseColor.r-.76);
  }
  // The wet margin is on the lower lip, not inside the mouth or on the skin.
  if(wet>0.){
    wet*=1.-smoothstep(.063,.18,abs(vMapUv.y-.18));
    roughnessFactor-=.28*wet;
  }
  roughnessFactor=clamp(roughnessFactor,.23,1.);
  normal=perturbNormalArb(-vViewPosition,normal,vec2(dFdx(h),dFdy(h)),faceDirection);
`;

const actorFinish=`
  float skinWeight=actorLobes.x;
  float pileWeight=actorLobes.y;
  float wet=actorLobes.w;
`;

const modelling=`
  float shade=0.;
  ${windowReflection}
  // A broad return from the lit shades, then the much shorter red return
  // from the rug. The basis of the key is the incident flux, not the eye.
  float foot=1.-smoothstep(.0,.65,roomPoint.y-2.88);
  vec3 warm=lampReturn*(.125+.055*worldN.y);
  vec3 floorLight=vec3(.061,.026,.015)*foot*(.56-.44*worldN.y);
  // The salon's lamp grid and moonlight end at the slab. On the flight
  // the two men face the return window and pick up the limewash, not the
  // red rug. Blend by torso so the face, hands and costume cross together.
  vec3 torso=guardCast[1].xyz;
  float hall=max(1.-smoothstep(2.58,2.86,torso.y),smoothstep(4.4,4.76,torso.x));
  if(hall>.001 && torso.z>3.14 && torso.z<6.2){
    vec3 bay=vec3(8.12,3.,4.39)-roomPoint;
    vec3 beam=bay*inversesqrt(.004+dot(bay,bay));
    float glow=hall/(1.+.022*dot(bay,bay));
    directLight.direction=mat3(viewMatrix)*beam;
    directLight.color=vec3(.62,.78,1.04)*glow;
    directLight.visible=true;
    RE_Direct(directLight,geometryPosition,geometryNormal,geometryViewDir,geometryClearcoatNormal,material,reflectedLight);
    keyVector+=glow*beam;
    vec3 plaster=vec3(.172,.131,.089)*(.79+.21*worldN.y);
    floorLight=mix(floorLight,plaster,hall);
  }
  reflectedLight.indirectDiffuse+=material.diffuseColor*(warm+floorLight);
  float strength=dot(keyVector,keyVector);
  vec3 key=keyVector*inversesqrt(max(.0001,strength));
  float shadow=0.,occlusion=0.;
  for(int i=0;i<4;i++){
    vec4 blocker=guardCast[i];
    vec3 toBlocker=blocker.xyz-roomPoint;
    float r=blocker.w;
    float along=dot(key,toBlocker);
    float front=smoothstep(-.15*r,.72*r,dot(worldN,toBlocker));
    float d2=dot(toBlocker,toBlocker);
    float solidAngle=front*r*r/max(.0001,max(r*r,d2));
    occlusion=max(occlusion,solidAngle);
    float fuzz=.025+.28*max(0.,along);
    float lateral=length(toBlocker-key*along);
    float penumbra=1.-smoothstep(r-fuzz,r+fuzz,lateral);
    shadow=max(shadow,front*penumbra*smoothstep(.5*r,1.1*r,along)*(1.-smoothstep(.31,.72,along)));
  }
  float mainAccess=1.-.71*shadow*smoothstep(.001,.065,strength);
  reflectedLight.directDiffuse*=mainAccess;
  reflectedLight.directSpecular*=mainAccess;
  reflectedLight.indirectDiffuse*=(1.-.56*occlusion)*(1.-.26*shadow);
  reflectedLight.indirectSpecular*=1.-.68*occlusion;
  // The shade has finite width even when its point reflection misses a
  // small cornea. This return follows the live key, never the iris texture.
  if(wet>0.){
    float glint=dot(reflect(-geometryViewDir,normal),mat3(viewMatrix)*key);
    float footprint=actorLobes.w==1.?.982:.87;
    reflectedLight.indirectSpecular+=lampReturn*(.31*wet*mainAccess*pow2(smoothstep(footprint,1.,glint)));
  }
  // A brushed flank catches a band of paler light. Let the silk ground
  // show through the burgundy rather than using the red dye as a mirror.
  float grazing=1.-clamp(dot(normal,geometryViewDir),0.,1.);
  vec3 fibres=reflectedLight.directDiffuse+.57*reflectedLight.indirectDiffuse;
  vec3 silk=mix(fibres,vec3(1.,.84,.76)*max3(fibres),.42);
  reflectedLight.indirectSpecular+=silk*pileWeight*grazing*(.35+1.08*grazing);
  #if defined(USE_BUMPMAP)
    // A silver filament returns a ribbon across the lock, not a circular
    // highlight on each tube. Tangent along constant u, even round a curl.
    if(actorLobes.z>0.){
      vec3 strand=dFdx(vViewPosition)*dFdy(vMapUv.x)-dFdy(vViewPosition)*dFdx(vMapUv.x);
      strand*=inversesqrt(max(1.e-18,dot(strand,strand)));
      vec3 bisector=geometryViewDir+mat3(viewMatrix)*key;
      float along=dot(bisector,strand);
      float band=max(0.,1.-pow2(along)/max(.0001,dot(bisector,bisector)));
      float glint=pow2(pow2(pow2(band)))*smoothstep(.002,.16,strength);
      reflectedLight.indirectSpecular+=fibres*(.63*glint+.62*pow2(grazing));
    }
  #endif
`;

// Unlike a rigid part, a sleeve or face has no fixed room-space position.
// Recover it after the skin and morph passes, before the shared lamp loop.
export function lightActor(root,bind){
  const finishes=new Set(),volumes=new Float32Array(16),body=castVolumes(root,volumes);
  root.traverse(o=>{
    if(!o.isMesh)return;
    // Seal the foreground depth before shading the furniture behind it.
    if(!o.material.transparent)o.renderOrder=-2;
    finishes.add(o.material);
  });
  // Start the small card with its resident. Dye and pattern are independent
  // of decode; the knock never waits on another promise. Santa's card lives
  // in the ordinary bump slot, so the encounter already releases it on Undo.
  const scan=root.getObjectByProperty('isSkinnedMesh',true)?.material;
  const ready={value:0},card=new T.TextureLoader().load(scan?portrait:weave,()=>{ready.value=1});
  card.flipY=!scan;
  card.wrapS=card.wrapT=T.RepeatWrapping;
  card.anisotropy=2;
  if(scan)scan.addEventListener('dispose',()=>card.dispose());
  for(const mat of finishes){
    const surface=mat.onBeforeCompile,name=mat.name;
    const tailor=new T.Vector3(+(name==='velvet'),+(name==='fleece'),+(name==='kidskin'));
    const lobes=new T.Vector4(name==='complexion'||name==='lips'?1:0,tailor.x+.74*tailor.y,
      +(name==='silver'),name==='cornea'?1:name==='lips'?.68:name==='readers'?.44:0);
    if(tailor.lengthSq())mat.bumpMap=card;
    mat.defines.RESIDENT=1;
    mat.onBeforeCompile=(s,renderer)=>{
      surface.call(mat,s,renderer);
      const anchor='#include <lights_fragment_end>',finish='#include <lights_physical_fragment>';
      s.uniforms.guardCast={value:volumes};
      s.uniforms.actorLobes={value:lobes};
      let top='uniform vec4 guardCast[4]; uniform vec4 actorLobes; uniform float cardReady;\n';
      s.uniforms.cardReady=ready;
      if(mat===scan){
        top+='uniform sampler2D portraitCard;\n';
        s.uniforms.portraitCard={value:card};
      }else if(mat.bumpMap){
        top+='uniform vec3 tailor;\n';
        s.uniforms.tailor={value:tailor};
        s.fragmentShader=s.fragmentShader.replace('#include <normal_fragment_maps>','');
      }
      const dressing=mat===scan?portraitFinish:mat.bumpMap?brushed:'';
      s.fragmentShader=top+s.fragmentShader
        .replace(finish,actorFinish+dressing+finish+`
          // The tear film has F0 near .02. It should catch a light as a
          // point, not put a sunglass-sized reflection across the pupil.
          material.specularColor*=actorLobes.w==1.?.52:1.-.32*skinWeight+.64*wet;
        `)
        .replace(anchor,`
          vec3 worldN=normal*mat3(viewMatrix);
          vec3 roomPoint=cameraPosition+geometryPosition*mat3(viewMatrix);
          vec3 keyVector=vec3(0.);
          ${anchor}
          ${modelling}
        `);
      bind(s,body);
    };
  }
}
export function stageResident(scene,{root,knife,curve},{floorAt,land}){
  const skateLength=.083,mid=.5*(.01*curve.at(-1)[0]+skateLength-.08);
  const shade=penumbra(),fallen=knife.clone();
  fallen.scale.setScalar(.01);fallen.visible=false;
  const ground=new T.Quaternion(),angle=new T.Euler(),slope=new T.Quaternion();
  let settled;
  scene.add(root,shade,fallen);
  function release(impact){
    const from=knife.getWorldPosition(new T.Vector3()),turn=knife.getWorldQuaternion(new T.Quaternion());
    const yaw=root.rotation.y,side=Math.sin(yaw),forward=Math.cos(yaw);
    // The handle leaves the moving palm. A blow on the knife side throws
    // it wide; the point then skates another few centimetres on the rug.
    const across=.31-.12*impact.leverage,reach=.39+.2*impact.load;
    const bearing=yaw+.59+.43*impact.leverage,to=root.position.clone();
    // Fit the swept footprint from the butt (-8 cm) to the skated tip,
    // not just the palm pivot. It fits inside the same aisle as Bruno.
    const dx=mid*Math.cos(bearing),dz=-mid*Math.sin(bearing);
    land(to,-forward*across+side*reach-dx,side*across+forward*reach-dz);
    to.x+=dx;to.z+=dz;to.y=floorAt(to.x,to.z)+.021;
    const lift=.53+.47*impact.load,flight=(lift+Math.sqrt(lift*lift+19.62*(from.y-to.y)))/9.81;
    return {from,turn,to,yaw:bearing,flight};
  }
  // Drop time is independent of Bruno's state. A change of pose, going
  // downstairs or rewinding past the exit cannot relaunch the knife.
  function sync(p){
    root.visible=shade.visible=!p.escaped;
    root.userData.fleeing=p.mode==='flee';
    knife.visible=!p.drop;fallen.visible=!!p.drop;
    shade.position.set(p.x,root.position.y+.003,p.z);shade.rotation.z=p.yaw;
    if(!p.drop){settled=null;return}
    // A mid-flight Undo shares the launch record, but not its clock.
    if(settled===p.drop&&p.dropAge>=p.drop.flight+.195){
      // Even after the exit, breaking the rug takes away its thickness.
      const y=floorAt(fallen.position.x,fallen.position.z)+.021;
      if(fallen.position.y!==y){fallen.position.y=y;fallen.updateMatrixWorld(true)}
      return;
    }
    const {from,to,turn,yaw,flight}=p.drop,t=Math.min(1,p.dropAge/flight);
    settled=p.dropAge>=flight+.195?p.drop:null;
    const bounce=T.MathUtils.clamp((p.dropAge-flight)/.195,0,1),skate=skateLength*bounce*(2-bounce);
    fallen.position.lerpVectors(from,to,t);
    fallen.position.x-=skate*Math.cos(yaw);fallen.position.z+=skate*Math.sin(yaw);
    if(t===1)fallen.position.y=floorAt(fallen.position.x,fallen.position.z)+.021;
    fallen.position.y+=4.905*flight*flight*t*(1-t)+.186*bounce*(1-bounce);
    // The thick bolster and the end of the bevel both touch the pile.
    ground.setFromEuler(angle.set(0,yaw,Math.PI/2+.042,'YXZ'));
    slope.setFromAxisAngle(T.Object3D.DEFAULT_UP,2.64*Math.sin(t*Math.PI)+2.6*skate);
    fallen.quaternion.slerpQuaternions(turn,ground,t).premultiply(slope);
    fallen.updateMatrixWorld(true);
  }
  function weapon(p){
    const state=!p.drop?'held':p.dropAge<p.drop.flight?'falling':p.dropAge<p.drop.flight+.195?'bounce':'grounded';
    const m=(p.drop?fallen:knife).matrixWorld;
    const {x,y,z}=new T.Vector3().setFromMatrixPosition(m);
    const tip=curve[curve.length-1],heel=curve[0];
    return {state,x,y,z,heel:new T.Vector3(0,heel[0],heel[2]).applyMatrix4(m).toArray(),
      tip:new T.Vector3(0,tip[0],tip[2]).applyMatrix4(m).toArray()};
  }
  return {sync,release,weapon};
}
