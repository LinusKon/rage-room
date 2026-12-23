import {RepeatWrapping,SRGBColorSpace,TextureLoader,Vector4} from 'three';
import {bindStock,loadStock} from './stock.js';
import mulled from '../../content/christmas/mulled.webp?url';
import spruce from '../../content/christmas/spruce.webp?url';
import linen from '../../content/christmas/linen.webp?url';
import tartan from '../../content/christmas/tartan.webp?url';
import woodcut from '../../content/christmas/woodcut.webp?url';
import spray from '../../content/christmas/spray.webp?url';

// Same native meshes, UVs, seams, fold shading, nap and normal relief as before.
// The coordinates of every piece of broken glass are also in rest space. Only
// spray the inside face, never the opposite reflection or a new fracture edge.
const outfits=[
  [mulled,2045,11014,19262,22025], [spruce,2047,11019,19264],
  [linen,2049,15284], [tartan,2051,11021], [woodcut,11221],
];
const snowLayer=`
  vec2 snowUV=restPoint.zy*stencil.xy+stencil.zw;
  float snow=texture2D(spraySnow,snowUV).r;
  snow*=smoothstep(-2.365,-2.363,restPoint.x)*step(.5,exterior)*(1.-paintCover);
  float powder=1.-(1.-snow)*(1.-snow);
  // Powder is backlit by the same bay as the glass. The opaque deposit
  // scatters less sky than a thin edge; keep the warm reflection of nearby
  // bulbs on the clear parts, including a fresh fracture through the motif.
  float openSky=max(passage.r,max(passage.g,passage.b));
  float deposit=smoothstep(.19,.99,snow);
  vec3 frost=vec3(.53,.68,.91)*(.52+.48*openSky)*(1.-.21*deposit);
  frost+=vec3(.83,.88,.95)*min(totalDiffuse,vec3(1.3))*(.46+.18*deposit);
  scatter=mix(scatter,frost,powder);
  totalSpecular*=1.-.93*powder;
  alpha=mix(alpha,1.,powder);
`;

// The night key subtends a third of the daytime disk. Narrow the search and
// depth bias with it. Four diameters cover this penumbra; the two stratified
// air samples each carry three times the radiance of a daytime tap at night.
const moonFilter=`float receiver=q.z-min(.002,gap*.00019);
  for(int i=0;i<4;i++){
    vec2 d=dir*sqrt((float(i)+.5)/4.)*disk;
    total+=texture2DCompare(depths,q.xy+d,receiver)+texture2DCompare(depths,q.xy-d,receiver);
    dir=mat2(-.707107,.707107,-.707107,-.707107)*dir;
  }
  return mix(1.,total/8.,intensity);`;

// The lens projects a pair of glowing leads. Filter the filament to a
// pixel; the wider frosted shoulder carries the glow at room distance.
const filament=`{
  vec3 eye=normalize(vViewPosition),n=nonPerturbedNormal;
  float face=dot(n,eye);
  vec2 at=(n-eye*face).xy;
  vec2 lead=vec2(abs(at.x)-.17+.12*at.y,max(0.,abs(at.y-.028)-.32));
  float haze=1./(1.+21.*dot(lead,lead));
  float wick=1.-smoothstep(.021,.044+fwidth(at.x),length(lead));
  float glass=smoothstep(.59,.675,vColor.g);
  diffuseColor.rgb*=1.-.78*glass*(1.-paintCover);
  totalEmissiveRadiance*=glass*(vec3(.143,.093,.052)+
    vec3(.54,.45,.36)*face*face+vec3(1.,1.15,1.42)*(.69*haze+3.7*wick));
}`;

export async function winterFinishes(studio,native,parts){
  const loader=new TextureLoader();
  const [,foam,...dyes]=await Promise.all([
    loadStock(),loader.loadAsync(spray),...outfits.map(([url])=>loader.loadAsync(url)),
  ]);
  foam.flipY=false;foam.anisotropy=4;
  const windows=[];
  for(const [i,p] of parts.entries()){
    if(p.role==='window')windows.push(studio.pieces.get(i+1));
    if(p.role==='freezer'||p.role==='fridgeDoor'){
      const piece=studio.pieces.get(i+1),original=piece.material;
      piece.material=original.clone();
      Object.assign(piece.material.defines,original.defines,{SHEET_ENAMEL:1});
      piece.material.roughness=.172;
      piece.material.metalness=.17;
    }
  }
  windows.sort((a,b)=>a.geometry.boundingBox.min.z-b.geometry.boundingBox.min.z);
  if(windows.length!==6)throw Error('Snow atlas requires three pairs of window panes');
  const stencils=new Map();
  windows.forEach((pane,i)=>{
    const {min,max}=pane.geometry.boundingBox;
    const u=1/((max.z-min.z)*windows.length),v=-1/(max.y-min.y);
    // The loader pools identical glass. Keep one shader variant and six UV transforms.
    const original=pane.material;
    pane.material=original.clone();
    Object.assign(pane.material.defines,original.defines,{SPRAY_SNOW:1});
    stencils.set(pane.material,new Vector4(u,v,i/windows.length-min.z*u,-max.y*v));
  });
  const base=studio.material;
  studio.material=(source,shared,helpers)=>{
    const mat=base(source,shared,helpers),stencil=stencils.get(source);
    const shade=mat.onBeforeCompile;
    mat.onBeforeCompile=shader=>{
      shade(shader);
      bindStock(shader);
      // The native light field stores visibility, not watts. Its baked-in
      // return and specular image of the sash must follow the night key too.
      shader.fragmentShader=shader.fragmentShader
        .replace('vec3 flux=passage.rgb','vec3 flux=.165*passage.rgb')
        .replace('3.8*sky*polish','.78*sky*polish')
        .replace('vec3(.85,.96,1.)*revealLight','vec3(.46,.67,1.)*revealLight')
        .replace('vec3(.82,1.23,1.52)*spread','vec3(.56,.99,1.63)*spread')
        .replace('vec3(.32,.39,.37)*washroom;',`vec3(.20,.15,.113)*washroom;
          #ifndef LOFT
            bounce+=vec3(.035,.044,.066)*(.83+.17*worldN.y)*(1.-hall);
          #endif
        `)
        .replace('vec2 stepUV=metre*.045;','vec2 stepUV=metre*.028;')
        .replace(/float receiver=q\.z-min\(\.002,gap\*\.00065\);[\s\S]*?return mix\(1\.,total\/16\.,intensity\);/,moonFilter)
        .replace('for(int s=0;s<6;s++){','for(int s=0;s<2;s++){')
        .replace('((float(s)+offset)/6.)','((float(s)+offset)/2.)')
        .replace('vec3(1.,.82,.59)*(.00048*path*shaft)','vec3(.45,.63,1.)*(.00024*path*shaft)');
      if(source.defines.SHEET_ENAMEL){
        // Broad lacquered surfaces resolve the reflection of the opposite
        // part of the room. A brushed-steel normal map hides small buckles.
        shader.fragmentShader=shader.fragmentShader
          .replace('polish=.094*wipe+(.074+.13*steel)*brush+.16*score+.105*flow;',`
            height*=.14;polish=.026*wipe+.017*flow;`)
          .replace('(1.+1.85*polish)','(1.+4.8*polish)');
      }
      if(source.defines.CELADON){
        // Bath: eight by four tiles printed on one sheet. The kitchen
        // has a single wide tile per map. Follow those UVs across a break.
        shader.fragmentShader='vec2 glazeEdge;\n'+shader.fragmentShader
          .replace('#include <map_fragment>',`#include <map_fragment>
            bool sheet=textureSize(map,0).x==textureSize(map,0).y;
            vec2 tiles=vMapUv*(sheet?vec2(8.,4.):vec2(1.));
            vec2 ratio=sheet?vec2(1.,2.):vec2(2.,1.);
            vec2 rim=(.5-abs(fract(tiles)-.5))*ratio;
            glazeEdge=vec2(min(rim.x,rim.y),length(fwidth(tiles)*ratio));`)
          .replace('polish=.036+.058*pool-.024*slip-.065*line;',`
            float d=glazeEdge.x,aa=.5*glazeEdge.y;
            float lip=1.-smoothstep(.017-aa,.078+aa,d);
            float grout=1.-smoothstep(.013-aa,.023+aa,d);
            height=.42*height-.0018*lip*lip*(1.-smoothstep(.034,.16,aa));
            tone*=1.-.29*grout-.083*lip;
            polish=mix(.079+.038*pool-.062*line,-.33,grout);`);
      }
      studio.christmas.lights.bind(shader,source.defines.LOFT);
      if(source.defines.FILAMENT){
        const coat='totalEmissiveRadiance*=1.-paintCover;';
        shader.fragmentShader=shader.fragmentShader.replace(coat,coat+filament);
      }
      studio.christmas.atlas.bind(shader,source);
      if(!stencil)return;
      shader.uniforms.spraySnow={value:foam};shader.uniforms.stencil={value:stencil};
      const bind='diffuseColor.a=alpha;';
      if(!shader.fragmentShader.includes(bind))throw Error('Window scatter pass missing');
      shader.fragmentShader='uniform sampler2D spraySnow; uniform vec4 stencil;\n'+
        shader.fragmentShader.replace(bind,snowLayer+bind);
    };
    return mat;
  };
  outfits.forEach(([, ...ids],i)=>{
    const map=dyes[i];map.flipY=false;map.colorSpace=SRGBColorSpace;
    map.wrapS=map.wrapT=RepeatWrapping;
    for(const id of ids){
      const piece=studio.pieces.get(native.get(id));
      const source=piece.material,material=source.clone();
      Object.assign(material.defines,source.defines);
      material.map=map;piece.material=material;
    }
  });
  return dyes;
}
