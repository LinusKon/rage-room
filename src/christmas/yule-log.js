import {VideoTexture} from 'three';
import hearth from '../../content/christmas/hearth.webm?url&no-inline';
import light from '../../content/christmas/hearth-light.json';

// A local silent loop. Decode frame zero before the apartment's reflection
// probe is made. The video has no independent clock while the game is paused.
export async function fireSignal(){
  const video=document.createElement('video');
  video.muted=true;video.playsInline=true;video.loop=true;
  await new Promise((resolve,reject)=>{
    video.addEventListener('loadeddata',resolve,{once:true});
    video.addEventListener('error',()=>reject(Error('Cannot read the local fireplace movie')),{once:true});
    video.src=hearth;video.load();
  });
  const texture=new VideoTexture(video);
  texture.needsUpdate=true;
  return {texture,driver:null,failed:false,video,bind:bindScreen};
}

// The same driver that kills pixels also cuts the spill on the cabinet.
// Sample a measured exposure curve rather than inventing an unrelated flicker.
export function television(signal,lights,pause,reduced){
  const {video}=signal,lamp=lights.add(0xff9f58,2.65);
  lamp.position.set(-1.68,.91,3.06);
  function update(){
    const power=signal.driver?.y??1;
    const live=power>0&&!reduced.matches&&(!pause||pause.state==='running');
    if(live&&video.paused){
      video.play().catch(error=>{if(error.name!=='AbortError')throw error});
    }else if(!live&&!video.paused)video.pause();
    const frame=video.currentTime*25;
    lamp.intensity=.29*power*light[Math.floor(frame)%light.length];
  }
  pause?.listen(update);
  reduced.addEventListener('change',update);
  return update;
}

// Insert the picture before the original LCD fault mask. The bezel, glaze,
// missing pixels, detached shards and paint still belong to the actual TV.
function bindScreen(shader,state){
  const start='if(filmState.x<.5){';
  if(!shader.fragmentShader.includes(start))throw Error('Missing display driver');
  this.driver=state;
  shader.uniforms.hearthPicture={value:this.texture};
  shader.fragmentShader='uniform sampler2D hearthPicture;\n'+shader.fragmentShader.replace(start,`
    if(exterior>.5&&filmState.y>0.&&dot(filmPoint,filmPlane.xyz)>-filmPlane.w){
      vec2 screenUV=vec2(dot(filmPoint,filmAcross),dot(filmPoint,filmUp))*filmSize.xy;
      vec3 broadcast=sRGBTransferEOTF(texture2D(hearthPicture,screenUV)).rgb;
      outgoingLight=.69*totalSpecular+(1.-paintCover)*(.002+1.13*broadcast);
    }
    ${start}`);
}
