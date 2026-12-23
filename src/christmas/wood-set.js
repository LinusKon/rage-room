import {Box3, BoxGeometry, BufferAttribute, Ray, Triangle, Vector3} from 'three'
import {bands, refinedGeometry} from '../render/refine.js'
import {profile} from '../physics/contact-pullout.js'
import {bladeAxis, strikeProfile} from '../physics/contact-strike-profile.js'
import {pressureField} from '../physics/contact-hammer.js'
import {blankOf, blanks, joints} from './blank.js'

const sat=x=>Math.max(0,Math.min(1,x))
const smooth=x=>{x=sat(x);return x*x*(3-2*x)}
const stamps=new WeakMap(), beds=new WeakMap()

// First exit, including on a bevel. The crease must stop on the near side
// of thin stock. Ignore the picked skin and knife marks lying flush with it.
function gauge(g,origin,dir){
  const ids=g.index.array, pos=g.attributes.position, ray=new Ray(origin,dir)
  const tri=new Triangle(), q=new Vector3()
  let nearest=Infinity
  for(let i=0;i<ids.length;i+=3){
    tri.setFromAttributeAndIndices(pos,ids[i],ids[i+1],ids[i+2])
    if(!ray.intersectTriangle(tri.a,tri.b,tri.c,false,q))continue
    const d=q.distanceToSquared(origin)
    if(d>2.5e-7&&d<nearest)nearest=d
  }
  return Math.sqrt(nearest)
}

// R151 pressure law (hammerContact), in metres in the player's mesh.
// Cane: broad blunt contact. Sledge: greater work with a larger hammer
// face. A cutting board laid on a block is backed; a cantilever isn't.
function contact(p,hit,g){
  const {drive,localPoint:centre,seed}=hit, normal=hit.localNormal.clone()
  if(drive.dot(normal)>0)normal.negate()
  const size=p.size.toArray(), thin=size.indexOf(Math.min(...size))
  const deck=normal.getComponent(thin)
  if(Math.abs(deck)>.65)normal.set(0,0,0).setComponent(thin,Math.sign(deck))
  const incidence=-drive.dot(normal)
  if(incidence<.04)return
  const depth=gauge(g,centre,normal.clone().negate())
  if(!Number.isFinite(depth)||depth<.003)return
  const along=new Vector3().setComponent(p.axis,1).projectOnPlane(normal)
  if(along.lengthSq()<.01)along.copy(bladeAxis(null,normal,size))
  along.normalize()
  const side=new Vector3().crossVectors(normal,along)
  const hammer=strikeProfile('hammer','wood'), heavy=hit.tool==='mallet'
  const profile=heavy?hammer:strikeProfile('bat','wood')
  const radius=hammer.radius*(heavy?1.38:profile.spread)
  const root=centre.clone().addScaledVector(normal,-Math.min(.45*depth,.58*radius))
  const left=gauge(g,root,side.clone().negate()),right=gauge(g,root,side)
  const edge=Math.min(left,right), sign=left<right?-1:1, free=sat(1-edge/radius)
  const backed=p.winter?.type==='board'&&normal.y>.8||p.winter?.mount==='slab'
  const work=profile.pressure*(heavy?1.62:1.18)
  const pressure=work*Math.sqrt(incidence)*(backed?1:.76)
  const strain=Math.min(2,(hit.stage-1)*work),power=Math.sqrt(sat(pressure/1.25))
  const bite=Math.min(.62*depth,(.0003+.0078*pressure)*(1+.55*free+.16*strain))
  const width=radius*(.47+.76*power+.12*strain)
  const length=radius*(1.4+2.85*power+.65*strain)
  return {centre:centre.clone(),normal,drive,along,side,depth,edge,sign,free,bite,width,length,power,seed}
}

// The field returns the total set. Light only dies in its narrow tensile
// slit, along the same wandering grain line as the study's.
function slitOf({drive,along,side,length,seed}){
  const phase=(Math.imul(seed,2654435761)>>>0)*Math.PI/2147483648, shear=drive.dot(side)
  return ({s,x})=>{
    const u=s/length, axis=x-.0008*Math.sin(112*s+phase)-.00046*Math.sin(289*s-phase)-.035*s*shear
    return smooth((1-Math.abs(u))/.38)*Math.exp(-((axis/(.0014+.0018*(1-u*u)))**2))
  }
}

const reach=new Vector3()
function footprint({centre,normal,along,side,width,length,depth}){
  reach.set(0,0,0)
  for(const [v,r] of [[along,length],[side,1.28*width],[normal,.95*depth]])
    for(let i=0;i<3;i++)reach.setComponent(i,reach.getComponent(i)+Math.abs(v.getComponent(i))*r)
  return new Box3(centre.clone().sub(reach),centre.clone().add(reach))
}

// Bisect the longest unresolved edge, like the host's refiner, but in the
// frame of the blow: along the grain, across it and into the stock. An edge
// is judged on its two ends only, so the same edge on two UV charts always
// opens at the same point. Sample much more finely across a bundle than
// along it, and spend nothing on the back or on polished wood outside.
function sample(g,{centre,normal,along,side,width,length,depth},budget){
  const {position}=g.attributes, count=position.count, ids=g.index.array, n=ids.length
  const at=new Float64Array(3*(count+budget))
  for(let i=0,j=0;i<count;i++){
    const x=position.getX(i)-centre.x, y=position.getY(i)-centre.y, z=position.getZ(i)-centre.z
    at[j++]=x*along.x+y*along.y+z*along.z
    at[j++]=x*side.x+y*side.y+z*side.z
    at[j++]=x*normal.x+y*normal.y+z*normal.z
  }
  const rim=1.28*width, floor=-.91*depth, near=.83*length, core=.8*width
  let coarse=1.1, added=0
  function open(i,j){
    const a=3*i, b=3*j, h=at[a+2], k=at[b+2], top=h>k?h:k
    if(top<floor||(h<k?h:k)>.008)return 0
    const du=at[a]-at[b], u=du<0?-du:du, s=(Math.abs(at[a]+at[b])-u)*.5
    if(s>length)return 0
    const dv=at[a+1]-at[b+1], v=dv<0?-dv:dv, x=(Math.abs(at[a+1]+at[b+1])-v)*.5
    if(x>rim)return 0
    // Under the arris only the torn lip is resolved; the wall below it
    // merely shortens, linearly, down to the untouched back.
    const pitch=coarse*(top<-.021?6:x>core||s>near||top<-.008?2:1), w=h-k
    return u*u*23669+v*v*277008+w*w*86505>pitch*pitch?u*u+v*v+w*w:0
  }
  const edges=new Map(), parents=[], indices=[], span=count+budget
  function face(i,j,k){
    const p=open(i,j), q=open(j,k), r=open(k,i)
    if(!p&&!q&&!r){indices.push(i,j,k);return true}
    let a=i, b=j, c=k
    if(q>p&&q>=r){a=j;b=k;c=i}
    else if(r>p&&r>q){a=k;b=i;c=j}
    const key=a<b?a*span+b:b*span+a
    let m=edges.get(key)
    if(m===undefined){
      if(added===budget)return false
      m=count+added++
      edges.set(key,m);parents.push(a,b)
      for(let x=3*a,y=3*b,z=3*m,e=z+3;z<e;)at[z++]=(at[x++]+at[y++])*.5
    }
    return face(a,m,c)&&face(m,b,c)
  }
  // Never stop halfway across a board: coarsen the whole footprint instead.
  for(;;coarse*=1.3){
    let i=0
    while(i<n&&face(ids[i],ids[i+1],ids[i+2]))i+=3
    if(i>=n)return {patch:{indices,parents,groups:[]},at}
    edges.clear();parents.length=indices.length=added=0
  }
}

// Preserve the authored normals (rolled edges, turned legs) everywhere
// except the loaded facets. Their new normals follow the actual torn bed.
function normals(g,loaded){
  const {position,normal}=g.attributes, ids=g.index.array
  const a=new Vector3(),b=new Vector3(),c=new Vector3()
  for(let i=0;i<loaded.length;i++)if(loaded[i])normal.setXYZ(i,0,0,0)
  for(let j=0;j<ids.length;j+=3){
    if(!loaded[ids[j]]&&!loaded[ids[j+1]]&&!loaded[ids[j+2]])continue
    a.fromBufferAttribute(position,ids[j])
    b.fromBufferAttribute(position,ids[j+1]).sub(a)
    b.cross(c.fromBufferAttribute(position,ids[j+2]).sub(a))
    for(let k=j;k<j+3;k++){
      const i=ids[k]
      if(loaded[i])normal.setXYZ(i,normal.getX(i)+b.x,normal.getY(i)+b.y,normal.getZ(i)+b.z)
    }
  }
  for(let i=0;i<loaded.length;i++)if(loaded[i]){
    a.fromBufferAttribute(normal,i).normalize();normal.setXYZ(i,a.x,a.y,a.z)
  }
}

function press(g,stamp,budget){
  const {frame,field,slit}=stamp, {normal,along,bite,free,width,length,power,seed}=frame
  const {patch,at}=sample(g,frame,budget), next=refinedGeometry(g,patch), {position,normal:shade}=next.attributes
  const loaded=new Uint8Array(position.count), p0=new Vector3(), n0=new Vector3(), rim=1.28*width, floor=-.95*frame.depth
  let skin=next.attributes.outside, changed=false
  // Below zero identifies the occluded slit. Zero is a clean tear and 1
  // still carries the varnish. No extra vertex stream or per-frame pass.
  if(!(skin.array instanceof Float32Array)){
    skin=new BufferAttribute(Float32Array.from(skin.array),1)
    next.setAttribute('outside',skin)
  }
  for(let i=0,j=0;i<position.count;i++,j+=3){
    if(Math.abs(at[j])>length||Math.abs(at[j+1])>rim||at[j+2]>.008||at[j+2]<floor)continue
    const q=field(p0.fromBufferAttribute(position,i))
    if(q.set<.000016)continue
    n0.fromBufferAttribute(shade,i)
    // Bundles release in tension just past the bruised shoulders. Lift
    // their running ends in the stock, never a card suspended over a hole.
    // A bundle spans at least four stations, or its crests alias into ribs.
    const tail=Math.abs(q.s)-width*.77, lane=Math.sin(q.x*790+seed+.6*Math.sin(q.s*47))
    const lift=bite*.59*sat(tail/.012)*sat((.95*length-Math.abs(q.s))/.019)*
      sat((q.h+.003)/.003)*sat(lane)*Math.min(1,q.set*7/bite)
    const point=q.bed.addScaledVector(normal,lift)
    position.setXYZ(i,point.x,point.y,point.z)
    let torn=sat((q.set+lift)/bite*2.15-.21)
    // Beneath a crushed arris the varnish holds. Only the lip tears, and
    // its lower edge runs out along the grain, not down to the underside.
    const wall=1-sat((Math.abs(n0.dot(normal))-.2)/.5)
    if(wall){
      const u=q.s/length, taper=1-u*u
      const rag=.5+.31*Math.sin(q.s*91+seed)+.19*Math.sin(q.s*207-seed)
      const lip=(.0032+.0125*free*power)*taper*(.45+.9*rag)
      torn*=1-wall*(1-sat(1+(q.h+lip)/.0042))
    }
    const deep=slit(q)*sat(1.4*q.set/bite)*(1-.7*wall)
    skin.setX(i,Math.min(skin.getX(i),1-torn*(1+.95*deep)))
    loaded[i]=1;changed=true
  }
  if(!changed)return
  normals(next,loaded)
  next.userData={...g.userData};next.computeBoundingBox();next.computeBoundingSphere()
  blanks.set(next,blankOf(g));stamps.set(next,[...stamps.get(g)??[],stamp])
  return next
}

export function pressWood(p,hit){
  if(!hit.drive||!hit.localNormal||!hit.localPoint||p.shards||p.loose||p.free||p.kind!=='wood')return
  const g=p.mesh.geometry, before=g.attributes.position.count
  if(!g.index||g.userData.rim||before>9600)return
  const frame=contact(p,hit,g)
  if(!frame)return
  const stamp={frame,field:pressureField(frame),slit:slitOf(frame),box:footprint(frame)}
  const next=press(g,stamp,Math.min(2800,9800-before))
  if(!next)return
  beds.set(hit,stamp.field)
  hit.crushed=true;hit.chipSize=.235+.26*frame.free+.14*frame.power
  hit.scatter=Math.round(5+5*frame.free+5*frame.power)
  return next
}

// The pressed bed itself, for the slivers which still stand on it. Asking
// the field beats a dozen rays through the finished mesh.
export const bedOf=hit=>beds.get(hit)

// Compile the solver behind the loading screen. Cold, the first dent of the
// evening cost two frames; the ones after it about a third of one.
export function primeWood(){
  const geometry=new BoxGeometry(.62,.07,.12,3,1,2), size=new Vector3(.62,.07,.12)
  geometry.setAttribute('outside',new BufferAttribute(new Float32Array(geometry.attributes.position.count).fill(1),1))
  const p={kind:'wood',axis:0,size,mesh:{geometry}}, drive=new Vector3(.12,-.86,.41).normalize()
  for(let i=0;i<9;i++)pressWood(p,{drive,seed:977*i,stage:1+i%2,tool:'cane',
    localPoint:new Vector3(.03*i-.12,.035,-.051),localNormal:new Vector3(0,1,0)})
}

// Every break starts again from the clean courses. Set the earlier blows
// into the new pieces in the order they fell: a dent on the far bank must
// not polish itself out when the board gives way somewhere else. The field
// is a function of rest space, so both sides of a new cut stay mated.
export function imprint(source,cells,free){
  const marks=stamps.get(source)
  if(!marks||!cells?.length)return cells
  let budget=7200
  return cells.map(g=>{
    if(!g.index||!g.attributes.outside)return g
    if(!g.boundingBox)g.computeBoundingBox()
    let next=g
    for(const stamp of marks){
      if(budget<200||!stamp.box.intersectsBox(g.boundingBox))continue
      const before=next.attributes.position.count
      const cut=press(next,stamp,Math.min(1500,budget))
      if(!cut)continue
      budget-=cut.attributes.position.count-before
      if(next!==g)next.dispose()
      next=cut
    }
    if(next!==g&&free?.delete(g))free.add(next)
    return next
  })
}

// Drawn bundles and the short snaps between them (Study: pullout).
// A transverse break exposes the *ends* of these bundles. Compress the
// stations across the grain and extend the relief along it. Both lips of
// every cut follow one piecewise-linear field; never randomise per shard.
export function tearEnds(stock,at,rng,shell,chips){
  const {min,max}=stock.boundingBox,size=stock.boundingBox.getSize(new Vector3()).toArray()
  const [grain,across,depth]=[0,1,2].sort((a,b)=>size[b]-size[a])
  const c=at.getComponent(across),low=min.getComponent(grain),high=max.getComponent(grain)
  const lo=Math.max(c-.068,min.getComponent(across)),hi=Math.min(c+.068,max.getComponent(across))
  if(hi-lo<.032||size[depth]<.006)return
  const knots=profile({lo:2*(lo-c),hi:2*(hi-c),bottom:0,top:size[depth],points:[]},rng()*0x100000000|0)
  const levels=Float32Array.from(knots,k=>c+k.s*.5)
  // Bundles also let go at different depths. A tongue that only varied from
  // side to side would leave a sawn comb instead of a splintered end.
  const count=Math.max(2,Math.min(7,Math.round(size[depth]/.0095))), courses=new Float32Array(count-1)
  for(let i=1;i<count;i++)courses[i-1]=min.getComponent(depth)+size[depth]*(i+.62*(rng()-.5))/count
  const rows=[min.getComponent(depth),...courses,max.getComponent(depth)]
  const field=rows.map(()=>{const pull=.62+.76*rng();return knots.map(k=>4.35*k.top.x*pull+.0074*(rng()-.5))})
  const first=levels[0],last=levels[levels.length-1]
  function span(list,v){
    let i=0,j=list.length-1
    while(j-i>1){const m=(i+j)>>1;if(v<list[m])j=m;else i=m}
    return i
  }
  function relief(v,d){
    if(v<=first||v>=last)return 0
    const i=span(levels,v),k=span(rows,d),top=field[k],bottom=field[k+1]
    const t=(v-levels[i])/(levels[i+1]-levels[i]),r=sat((d-rows[k])/(rows[k+1]-rows[k]))
    const a=top[i]+(top[i+1]-top[i])*t,b=bottom[i]+(bottom[i+1]-bottom[i])*t
    return (a+(b-a)*r)*sat(Math.min(v-first,last-v)/.004)
  }
  // Shared stations, even across bevels and UV splits. Apply atomically:
  // never remesh just one side of a joint when the budget runs out.
  let budget=9400
  const patches=[]
  for(const cells of [shell,chips])for(const [i,g] of cells.entries()){
    const box=g.boundingBox, corners=g.attributes.position.count
    if(box.max.getComponent(across)<=lo||box.min.getComponent(across)>=hi)continue
    const patch=bands(g,across,levels,budget)
    if(!patch)return
    budget-=patch.parents.length/2
    const wide=patch.parents.length?refinedGeometry(g,patch):g, layers=bands(wide,depth,courses,budget)
    if(!layers)return
    budget-=layers.parents.length/2
    patches.push({cells,i,corners,g:layers.parents.length||wide===g?refinedGeometry(wide,layers):wide})
  }
  const tear={count:patches.length}
  for(const {cells,i,corners,g:next} of patches){
    // The section's own corners already bound the piece. Do not cook a hull
    // from every tooth of its torn end.
    next.userData.hullIndices=Array.from({length:corners},(_,j)=>j)
    const {position,outside}=next.attributes
    const loaded=new Uint8Array(position.count)
    for(let j=0;j<position.count;j++){
      const u=position.getComponent(j,grain)
      // Lock the factory ends. The taper exceeds the longest tongue so
      // neighbouring sections never exchange places even at the edge.
      const weight=sat(Math.min(u-low,high-u)/.034)
      if(weight)position.setComponent(j,grain,u+weight*relief(position.getComponent(j,across),position.getComponent(j,depth)))
      if(outside.getX(j)===0)loaded[j]=1
    }
    normals(next,loaded);next.computeBoundingBox()
    joints.set(next,{tear,section:cells[i]})
    cells[i]=next
  }
}
