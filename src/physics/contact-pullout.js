export function profile({lo,hi,bottom,top,points}, seed) {
  const random = () => ((seed = Math.imul(seed,1664525)+1013904223 >>> 0)/4294967296)
  const middle = Math.max(lo+.012,Math.min(hi-.012,0))
  const depth=top-bottom, count=2*Math.max(2,Math.min(8,Math.round(depth/.004)))-1
  const reach=Math.min(.0038,depth*.22)
  const knot = s=>({s,rows:[]})
  const root=knot(middle-.0017), knots=[root]
  for (const direction of [-1,1]) {
    const end=direction<0 ? lo : hi
    let s=middle
    while (Math.abs(end-s)>.018) {
      const run=Math.min(Math.abs(end-s)-.011,(s===middle ? .018 : .009)+.019*random())
      const snap=.0011+.0016*random()
      s+=direction*run
      knots.push(knot(s))
      s+=direction*snap
      knots.push(knot(s))
    }
    knots.push(knot(end))
    if (direction<0) knots.reverse()
  }
  const centre=knots.indexOf(root), last=knots.length-1
  function add(k,j,x,level,s=k.s) {
    k.rows.push({x,y:bottom+depth*level/count,s})
    if (j!==0 && j!==count) return
    // Oil comes away with the pulled tip, exposing a wider shoulder on
    // its socket. Both oil edges stay inside the checked sound margin.
    function wear(sign) {
      if (k===knots[0] || k===knots[last]) return 0
      const scuff=random()**1.7, draw=sign*x/reach
      return .00013+.0022*(draw>0 ? scuff*(1-.55*draw) : scuff-.55*draw*(1-scuff))
    }
    k[j ? 'top' : 'bottom']={x,left:x-wear(1),right:x+wear(-1)}
  }
  for (let j=0; j<count; j+=2) {
    const skin=j===0 || j+1===count
    for (let side=j; side<=j+1; side++) {
      add(knots[0],side,0,side)
      add(knots[last],side,0,side)
    }
    for (const direction of [-1,1]) {
      for (let i=centre+direction; i>0 && i<last; i+=2*direction) {
        const tip=knots[i], socket=knots[i+direction]
        const span=Math.min(Math.abs(tip.s-knots[i-direction].s),Math.abs(knots[i+2*direction].s-socket.s))
        const shift=skin ? 0 : (random()-.5)*.32*span
        const sign=random()<.5 ? -1 : 1
        const draw=sign*reach*(.34+.55*random())
        const drop=-sign*reach*(.2+.67*random())
        // Not every layer lets go here. Some peel on past the shoulder
        // as a long sliver; others part across the grain in 1–3 mm.
        const caught=random()<(skin ? .65 : .52)
        for (let side=j; side<=j+1; side++) {
          const outer=side===0 || side===count
          const level=outer ? side : side+(side===j ? -.24 : .24)+.14*(random()-.5)
          const skew=outer ? 0 : shift+(random()-.5)*.12*span
          const x=draw+reach*.2*(random()-.5)
          const back=(caught ? drop : draw)+reach*.2*(random()-.5)
          // Identical levels across a snap keep its projected triangles
          // upright even when its neighbour breaks several mm earlier.
          add(tip,side,x,level,tip.s+skew)
          add(socket,side,back,level,socket.s+skew)
        }
      }
    }
    // A prior score has a seam at the blow. Cross it inside one run,
    // never on a fold that rounds to two different float32 intersections.
    for (let side=j; side<=j+1; side++) {
      const next=knots[centre+1].rows[side]
      add(root,side,next.x*(root.s-middle)/(next.s-middle),side)
    }
  }
  const outline=feather(knots,root,reach,random)
  // Avoid grazing the apex of an old skin fan, respecting the new
  // narrow tip spacings. Never move the scored root or the old seam.
  points.sort((a,b)=>a.s-b.s)
  let p=0
  for (let i=1; i+1<outline.length; i++) {
    const k=outline[i]
    if (k===root) continue
    let s=k.s
    const limit=Math.min(k.s+.0004,(k.s+outline[i+1].s)/2)
    while (p<points.length && points[p].s<s+.00012 && s<limit)
      s=Math.max(s,points[p++].s+.00012)
    if (s<limit) k.s=s
    k.rows[0].s=k.rows.at(-1).s=k.s
  }
  // The first skin station may now be a shoulder. Continue its slope
  // through the score, taking the stripped oil widths along with it.
  const next=outline[outline.indexOf(root)+1]
  for (const j of [0,count]) {
    const skin=j ? 'top' : 'bottom'
    const edge=root[skin], x=next[skin].x*(root.s-middle)/(next.s-middle)
    edge.left+=x-edge.x
    edge.right+=x-edge.x
    root.rows[j].x=edge.x=x
  }
  return outline
}
function feather(knots,root,reach,random) {
  const outline=[knots[0]], last=knots.length-1
  function shoulder(k,near,short) {
    const span=near.s-k.s
    // A deep strand continuing along the same lip needs its full length.
    const strand=Math.max(k.top.x*near.top.x,k.bottom.x*near.bottom.x)
    const long=Math.abs(span)>.02 && strand>.2*reach*reach
    const run=short ? .00065+.0013*random()
      : Math.min(.009,Math.abs(span)*(long ? .08+.06*random() : .26+.2*random()))
    return {s:k.s+Math.sign(span)*run,rows:[],long}
  }
  for (let i=1; i<last; i++) {
    const a=knots[i]
    if (a===root) { outline.push(a); continue }
    const b=knots[++i]
    const step=Math.max(Math.abs(a.top.x-b.top.x),Math.abs(a.bottom.x-b.bottom.x))
    if (step<.2*reach) {
      outline.push(a,b)
      continue
    }
    const back=random()<.5
    const before=shoulder(a,knots[i-2],back), after=shoulder(b,knots[i+1],!back)
    // Bound the slope of the return. A nearly transverse strip turns
    // any short oil seam into a sliver when packed on the daughter.
    const gap=Math.max(step*.155,(b.s-a.s)*(.1+.18*random()))
    const s=a.s+(b.s-a.s-gap)*(.15+.7*random())
    const first={s,rows:a.rows}, second={s:s+gap,rows:b.rows}
    for (const j of [0,-1]) {
      const skin=j ? 'top' : 'bottom'
      const l=a[skin], r=b[skin], width=r.x-l.x
      // A caught strand doubles back to a fine point. An unbroken one
      // continues between its shoulders, even if the other skin tore.
      const caught=Math.abs(width)>=.2*reach
      const runout=k=>k.long ? .12*random() : .12+.25*random()
      function set(k,t,source) {
        // The shoulders retain the full loss of oil. Only the peeled
        // tips pinch down, with the socket on the opposite daughter.
        const x=l.x+t*width, tip=k===first || k===second
        const wear=tip && caught ? .74 : 1
        k[skin]={x,left:x+wear*(source.left-source.x),right:x+wear*(source.right-source.x)}
        if (tip) k.rows.at(j).x=x
        else k.rows.push({x,y:a.rows.at(j).y,s:k.s})
      }
      set(before,runout(before),l)
      set(first,caught ? 1-.16*random() : .4,caught ? r : l)
      set(second,caught ? .16*random() : .6,caught ? l : r)
      set(after,1-runout(after),r)
    }
    outline.push(before,first,second,after)
  }
  outline.push(knots[last])
  return outline
}
