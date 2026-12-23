import * as T from 'three';
import R from '@dimforge/rapier3d-compat';
import {bead,box,cord,finish,grid,join,turn} from './craft.js';

const width=.962,pivotX=4.473,pivotZ=5.129;
const pivot=new T.Vector3(),offset=new T.Vector3();

const centre=width/2,brass=0xd9a555,bright=0xffdf94,bronze=0x87532a,patina=0x4b3020;

// A pair of genuine recessed panels. Each ogee runs all the way to a mitre;
// the grain follows its stile or rail rather than stretching over the profile.
function joinery(wood,metal){
  const green=0x1b513c,field=0x154634;
  function board(x,y,z,w,h,d,color,horizontal=false){
    const g=box([x,y,z],[w,h,d],color);
    const {position:p,uv}=g.attributes;
    for(let i=0;i<p.count;i++){
      const a=p.getY(i),b=p.getZ(i);
      uv.setXY(i,.013+(horizontal?b:a)*.46,.061+(horizontal?a:b)*.39);
    }
    wood.push(g);
  }
  board(0,1.014,centre,.044,1.998,width,field);
  for(const s of [-1,1])board(0,1.014,centre+s*.431,.058,1.998,.1,green);
  for(const [y,h] of [[.075,.12],[.794,.106],[1.957,.112]])
    board(0,y,centre,.058,h,.762,green,true);
  const profile=[[0,.028,0x103b31],[.003,.034,0x123c30],[.008,.038,0x31755b],[.012,.039,green],
    [.017,.043,0x225e48],[.021,.044,0x307961],[.024,.043,green],[.028,.038,0x184235],
    [.03,.029,0x0a3026],[.037,.026,0x0c352b],[.044,.023,0x113b2f],[.048,.024,0x1c5e4b],
    [.052,.028,0x2c7057],[.055,.029,green],[.061,.028,field]];
  for(const side of [-1,1])for(const [y,h] of [[.438,.627],[1.374,1.075]]){
    const w=.782;
    function surround(parts,section){
      for(let edge=0;edge<4;edge++){
        const along=edge%2;
        parts.push(grid(1,section.length-1,(i,j)=>{
          const [inset,x,tint]=section[j],k=(i+edge)%4;
          const a=y+(k<2?1:-1)*(h/2-inset),b=centre+(k===0||k===3?1:-1)*(w/2-inset);
          return [[side*x,a,b],tint,.013+(along?a:b)*.46,.061+(along?b:a)*.39];
        }));
      }
    }
    surround(wood,profile);
    surround(metal,[[.016,.041,bronze],[.018,.045,brass],[.021,.046,bright],[.023,.043,bronze]]);
    board(side*.0245,y,centre,.007,h-.121,w-.121,field);
  }
}

// Turned escutcheons share a lathe profile. Dark recesses and very narrow
// polished collars catch the opposing window as the player climbs past them.
function hardware(parts){
  function rosette(side,y,z,r,x){
    const section=[[1,.027,patina],[1,.034,bronze],[.94,.038,bright],[.83,.038,brass],
      [.79,.035,patina],[.68,.036,bronze],[.61,.043,bright],[.53,x,brass],[0,x,bronze]];
    parts.push(grid(28,section.length-1,(i,j)=>{
      const [radius,depth,c]=section[j],a=i*turn/28;
      return [[side*depth,y+r*radius*Math.sin(a),z+r*radius*Math.cos(a)],c];
    },true));
  }
  for(const s of [-1,1]){
    // The plate rolls over the edge; only its lip and screw heads are
    // polished to a mirror. Keep the brushed face in the hinge frame.
    parts.push(box([s*.031,.069,centre],[.006,.078,.903],0xb49459),
      box([s*.032,.971,.896],[.009,.213,.053],patina),
      box([s*.037,.971,.896],[.006,.197,.046],bronze));
    for(const t of [-1,1]){
      parts.push(grid(1,2,(i,j)=>[[s*[.03,.035,.034][j],.069+t*[.04,.038,.035][j],
        centre+(i-.5)*.903],[bronze,bright,brass][j]]));
      for(const y of [.042,.095]){
        parts.push(bead([s*.034,y,centre+t*.439],[.002,.004,.004],bright),
          box([s*.036,y,centre+t*.439],[.0007,.001,.005],patina));
      }
    }
    rosette(s,1.007,.896,.033,.066);
    rosette(s,.925,.896,.021,.045);
    parts.push(box([s*.046,.926,.896],[.003,.004,.021],0x241712),
      cord([[s*.06,1.007,.896],[s*.087,1.007,.896],[s*.101,1.007,.881],[s*.102,1.007,.769],[s*.094,1.007,.753]],.012,brass,22,12),
      bead([s*.094,1.007,.753],[.013,.014,.013],bright,12));
    for(const z of [.775,.782,.868,.875])
      parts.push(bead([s*.102,1.007,z],[.014,.014,.003],bright,14));
    rosette(s,1.625,centre,.033,.046);
    parts.push(bead([s*.046,1.625,centre],[.006,.015,.015],0x1f1916,16));
  }
  // Tapered, folded brass rays; the dark side is a return, not a painted line.
  for(let k=0;k<24;k++){
    const a=k*turn/24,r=k%2?.082:.118;
    parts.push(grid(2,2,(i,j)=>{
      const radius=[.031,.054,r][j],u=(i-1)*[.004,.006,.001][j];
      const x=i===1?[.036,.041,.033][j]:.028;
      return [[x,1.625+radius*Math.cos(a)-u*Math.sin(a),centre+radius*Math.sin(a)+u*Math.cos(a)],
        i===1?bright:i?bronze:brass];
    }));
  }
  rosette(1,1.397,centre,.055,.067);
  rosette(1,1.249,centre,.032,.059);
  parts.push(bead([.068,1.397,centre],[.021,.022,.038],brass,20),
    bead([.06,1.249,centre],[.009,.021,.021],brass,18));
}

// The whole face, including the brass work, travels on the pin. From the
// landing +Z is screen left. Reuse the stair's full-resolution oak atlas.
export function frontDoor(studio,loft,light,oak){
  const timber=[],metal=[];
  joinery(timber,metal);hardware(metal);
  const leaf=new T.Mesh(join(...timber),finish(.33,.035,{map:oak}));
  const fittings=new T.Mesh(join(...metal),finish(.255,.74,{map:light.grain}));
  light.apply(leaf.material);light.apply(fittings.material,'brass');
  const ring=new T.Mesh(grid(12,44,(j,i)=>{
    const a=i*turn/44,b=j*turn/12;
    const r=(.0085+.006*(1-Math.cos(a))*.5)*Math.cos(b);
    return [[(.01+.005*(1-Math.cos(a))*.5)*Math.sin(b),(.074+r)*Math.cos(a)-.074,
      (.064+r)*Math.sin(a)],j===1||j===5?bright:j===9?bronze:brass];
  },true),fittings.material);
  ring.position.set(.077,1.397,centre);leaf.add(fittings,ring);
  for(const mesh of [leaf,fittings,ring]){
    mesh.geometry.computeBoundingBox();mesh.castShadow=mesh.receiveShadow=true;
  }
  leaf.material.defines.ENTRY_LEAF=1;
  leaf.position.set(pivotX,loft.level,pivotZ);leaf.name='5B-door';leaf.updateMatrixWorld(true);
  studio.model.add(leaf);studio.scenery.push(leaf);
  // The latch keeps the full opening shut until the trailing edge clears the
  // player. Once open the visible thickness still obstructs the right jamb.
  const barrier={box:new T.Box3()};loft.barriers.push(barrier);
  let handle;
  function pose(open,knock,world){
    light.pose(open,knock);
    leaf.rotation.y=-open*Math.PI*.5;ring.rotation.z=.045+knock*.75;
    leaf.updateMatrixWorld(true);
    const {min,max}=barrier.box;
    min.set(open===1?pivotX-width:pivotX-.033,loft.level,5.12);
    max.set(pivotX+.033,loft.level+2.015,open===1?5.164:6.10);
    if(!world)return;
    if(handle==null)handle=world.createCollider(R.ColliderDesc.cuboid(.029,1.005,width/2).setCollisionGroups(0x00010006)).handle;
    const body=world.getCollider(handle);
    pivot.copy(leaf.position);offset.set(0,1.008,width/2).applyQuaternion(leaf.quaternion);
    body.setTranslation(pivot.add(offset));body.setRotation(leaf.quaternion);
  }
  pose(0,0);
  const ray=new T.Raycaster(),aim=new T.Vector2(),hits=[];
  // The last steps slope down away from the sill. The player's foot height
  // on them differs from the apartment floor even within knocking distance.
  function nearby(camera){
    const {x,y,z}=camera.position;
    return x>=pivotX&&x<=pivotX+1.96&&y>=loft.level+.55&&z>=4.96&&z<=6.22;
  }
  function facing(camera){
    if(!nearby(camera))return false;
    ray.setFromCamera(aim,camera);ray.far=2;hits.length=0;
    ray.intersectObject(leaf,false,hits);
    return !!hits.length;
  }
  return {pose,facing,nearby,bindSconce:light.bindSconce};
}
