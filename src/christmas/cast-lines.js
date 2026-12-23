import ring from '../../content/christmas/bout.json';

import cues from '../../content/christmas/lines.json';
const clips=import.meta.glob('../../content/christmas/voice/*.mp3',{query:'?url&no-inline',import:'default',eager:true});
for(const key in cues)cues[key].url=clips['../../content/christmas/voice/'+(cues[key].file??key+'.mp3')];
// Exertion and breath share the decoded fight reel. Spoken lines are
// fetched on demand; neither belongs on a timer behind an old strike.
for(const group of ['effort','breath'])ring[group].forEach(([start,duration],i)=>{
  cues[`5b-${group}-${i+1}`]={role:'bruno',start,duration,gain:group==='breath'?.38:.71};
});
export const variations={};
for(const name in cues){
  const group=/^5b-(\w+)-\d+$/.exec(name)?.[1];
  if(group)(variations[group]??=[]).push(name.slice(3));
}
export function recording(name){return cues[name]}
