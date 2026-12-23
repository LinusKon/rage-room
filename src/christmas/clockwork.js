import {MathUtils,Quaternion,Vector3} from 'three';

// The case is built facing -X. A positive rotation around X advances the
// hands clockwise. The rod is 83 cm from suspension to bob.
const beat=.915,turn=2*Math.PI;
const train=['seat','bridge','great-wheel','pinion','escape-wheel','anchor','suspension','pendulum',
  'roller-left','cable-left','weight-left','carrier','centre-wheel','barrel-left','third-wheel','fourth-wheel','cock'];

export function clockwork(parts,{chips,room,audio,camera,reduced}){
  const clock=new Map();
  for(const p of parts)if(p.winter.key.startsWith('clock-'))clock.set(p.winter.key.slice(6),p);
  const drive=train.map(key=>clock.get(key));
  const stopped=p=>p.loose;
  const point=new Vector3(),rotation=new Quaternion(),level=room.loft.level;
  function pivot(key,y,z){
    const p=clock.get(key);
    y+=level;
    return angle=>{
      if(p.loose)return;
      const m=p.mesh.matrix.makeRotationX(angle),c=m.elements[5],s=m.elements[6];
      m.setPosition(0,y*(1-c)+z*s,z*(1-c)-y*s);
      p.mesh.matrixWorldNeedsUpdate=true;
      // When struck, Rapier takes over at this pose rather than snapping to
      // twelve o'clock. Undo replaces the world, so never retain the body.
      const body=chips.world.getRigidBody(p.handle);
      body.setTranslation(point.copy(p.center).applyMatrix4(m),false);
      body.setRotation(rotation.setFromRotationMatrix(m),false);
    };
  }
  const pendulum=pivot('pendulum',1.348,6.915),anchor=pivot('anchor',1.305,7.020);
  const escape=pivot('escape-wheel',1.240,7.020),great=pivot('great-wheel',1.172,6.915),pinion=pivot('pinion',1.227,6.800);
  const minute=pivot('minute-hand',1.815,6.915),hour=pivot('hour-hand',1.815,6.915),centre=pivot('centre-wheel',1.815,6.915);
  const barrel=pivot('barrel-left',1.736,6.768),third=pivot('third-wheel',1.971,6.915),fourth=pivot('fourth-wheel',2.025,7.004);
  let time=0;
  function tickAt(t){return Math.floor(t/beat+.5)}
  function move(previous){
    const phase=time/beat,swing=Math.sin(Math.PI*phase);
    pendulum(.095*swing);anchor(-.075*swing);
    // Each pallet releases half a tooth at its turning point. The short
    // advance is distinct from the continuous oscillation of the pendulum.
    const ticks=tickAt(time),fraction=phase+.5-ticks;
    if(ticks===previous&&fraction>.24)return;
    const steps=ticks-1+MathUtils.smoothstep(fraction,0,.12);
    const escapement=steps*turn/32,minutes=steps*beat*turn/3600;
    escape(escapement);great(-escapement*16/32);pinion(escapement*16/17);
    minute(minutes);hour(minutes/12);centre(minutes);barrel(-minutes*36/28);
    third(-minutes*36/24);fourth(minutes*36/16);
    if(previous==null||ticks===previous)return;
    point.set(3.91,level+1.24,6.915).applyMatrix4(camera.matrixWorldInverse);
    const distance=point.length();
    if(distance<4.6)audio.tick(ticks%2,1-MathUtils.smoothstep(distance,.45,4.6),point.x/Math.max(distance,.1));
  }
  return {
    step(dt){
      if(reduced.matches||drive.some(stopped))return;
      const previous=tickAt(time);time+=dt;move(previous);
    },
    snapshot:()=>time,
    restore(t){time=t;move()},
    status:()=>({time,running:!reduced.matches&&!drive.some(stopped),angle:clock.get('pendulum').mesh.matrix.elements[6]}),
  };
}
