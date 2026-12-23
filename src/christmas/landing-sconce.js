import {bead,box,finish,grid,join,swatch} from './craft.js';

// Local +X is relief and -Z is the reader's right. Both numerals are cut from
// flat stock, not splines threaded through their corners. Each closed ribbon
// has a back, a front and both edges so the sign still works off the wall.
function numeral(strips,outer,inner){
  // Roll the letters to the diffuser radius. A long straight bar would cut
  // into the opal at its centre and throw a heavy shadow at both ends.
  const n=(outer.length-1)*4;
  const point=(i,j,k)=>{
    const strip=j?inner:outer,index=Math.min(i>>2,strip.length-2),t=i/4-index;
    const [a,b]=strip[index],[c,d]=strip[index+1];
    const u=a+t*(c-a),v=b+t*(d-b),curve=Math.sqrt(1-(u/.134)**2);
    return [[(k?.038:.026)+.121*curve,v,-u],k?0x734228:0xaf7639];
  };
  for(const side of [0,1]){
    strips.push(grid(n,1,(i,j)=>point(i,j,side)),grid(n,1,(i,k)=>point(i,side,k)),
      grid(1,1,(j,k)=>point(n*side,j,k)));
  }
}

export function addressLantern(level){
  const frame=[],dark=0x493021,bronze=0x9e652e,lit=0xf9cf84;
  frame.push(box([.011,0,0],[.026,.4,.305],dark),box([.026,0,0],[.01,.385,.282],bronze));
  for(const s of [-1,1]){
    frame.push(box([.041,0,s*.139],[.032,.346,.017],bronze),
      box([.055,0,s*.137],[.012,.334,.008],lit));
    for(const [d,h,w,v,c] of [[.165,.019,.303,.147,dark],[.156,.009,.293,.161,lit],
      [.133,.022,.26,.176,bronze],[.102,.009,.207,.191,lit],[.067,.022,.155,.204,dark]]){
      frame.push(box([.014+d/2,s*v,0],[d,h,w],c));
    }
    frame.push(bead([.089,.204*s,0],[.012,.01,.01],lit,12));
    for(const h of [.103,.114])frame.push(grid(24,1,(i,j)=>{
      const a=(i/24-.5)*Math.PI;
      return [[.03+.125*Math.cos(a),s*h+(j-.5)*.004,.138*Math.sin(a)],bronze];
    }));
  }
  numeral(frame,[[-.014,.071],[-.1,.071],[-.104,-.005],[-.073,.002],[-.05,.002],[-.037,-.005],[-.031,-.018],
    [-.031,-.036],[-.042,-.05],[-.061,-.055],[-.079,-.051],[-.095,-.039]],
    [[-.014,.055],[-.084,.055],[-.086,.015],[-.072,.018],[-.047,.018],[-.025,.007],[-.015,-.013],
      [-.015,-.041],[-.033,-.063],[-.061,-.071],[-.086,-.067],[-.106,-.052]]);
  numeral(frame,[[.017,-.072],[.017,.071]],[[.033,-.072],[.033,.071]]);
  for(const s of [-1,1]){
    const points=(v,w,h)=>[[.033,s*v],[w,s*v],[w+.022,s*(v-.008)],[w+.03,s*(v-.021)],
      [w+.03,s*(h+.019)],[w+.021,s*(h+.006)],[w,s*h],[.033,s*h]];
    numeral(frame,points(s>0?.071:.072,s>0?.069:.075,0),points(s>0?.055:.056,s>0?.053:.059,.008));
  }
  // The curved, milk-white diffuser shares the breakable part's material.
  // Keep the metal at the dark end of the emissive swatch.
  const metal=join(...frame);
  const {position,uv,normal}=metal.attributes;
  for(let i=0;i<position.count;i++){
    // The underside of the top cap and tops of the lower returns catch
    // the glass. Keep the front of the numerals opaque against the source.
    const y=position.getY(i);
    const bounce=Math.abs(y)>.13&&y*normal.getY(i)<-.1;
    uv.setXY(i,bounce?.117:.03125,.5);
  }
  const opal=grid(40,8,(i,j)=>{
    const a=(i/40-.5)*Math.PI,v=j/8;
    const flute=.002*Math.cos(i*Math.PI);
    return [[.03+(.121+flute)*Math.cos(a),.28*(v-.5),.134*Math.sin(a)],0xfde6c2,.25+.5*i/40,.17+.66*v];
  });
  const glow=swatch(64,64,(u,v)=>{
    const edge=Math.max(0,1-2.24*Math.abs(u-.5)),core=1-2*Math.abs(v-.5);
    if(u<.15)return [0xffaf45,u>.08?.207:0];
    return [0xfff9ea,.72+.13*edge+.15*core];
  });
  const material=finish(.31,.43,{emissiveMap:glow,emissive:0xffefd3,emissiveIntensity:13});
  return {key:'ph-number',kind:'metal',type:'fitting',parent:[],mount:'wall',label:'Apartment 5B',mass:.66,
    geometry:join(metal,opal).translate(4.54,level+1.53,4.855),material};
}
