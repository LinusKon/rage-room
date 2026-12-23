import festive from '../../content/christmas/festive.json';

// Small pops from the close-up of the igniting branch over the full-tree
// NIST recording. Both loops are crossfaded offline, with different periods.
export function crackle(context,master,buffers){
  const air=context.createBiquadFilter();
  air.type='lowpass';air.Q.value=-3;
  air.connect(master);
  function bed(key,response,cue){
    let voice,ending;
    function play(buffer){
      const loop=context.createBufferSource(),volume=context.createGain(),pan=context.createStereoPanner();
      loop.buffer=buffer;loop.loop=true;volume.gain.value=0;
      loop.connect(volume).connect(pan).connect(air);
      loop.onended=()=>{loop.disconnect();volume.disconnect();pan.disconnect()};
      if(cue){loop.loopStart=cue[0];loop.loopEnd=cue[0]+cue[1]}
      loop.start(0,loop.loopStart);
      return {loop,volume,pan};
    }
    return (gain,side,stop)=>{
      const now=context.currentTime;
      if(stop){
        voice?.loop.stop();voice=null;ending=false;return;
      }
      if(gain&&ending){voice.loop.stop();voice=null;ending=false}
      if(!voice){
        const buffer=buffers.get(key);
        if(!gain||!buffer)return;
        voice=play(buffer);
      }
      const {loop,volume,pan}=voice;
      volume.gain.setTargetAtTime(gain,now,gain?response:.051);
      pan.pan.setTargetAtTime(side,now,.086);
      if(!gain){loop.stop(now+.32);ending=true}
    };
  }
  const crack=bed('festive',.038,festive.crack[0]),roar=bed('tree-fire',.101);
  let last=-1;
  function update(intensity,pan,cutoff=10800){
    const now=context.currentTime;
    if(intensity&&(context.state!=='running'||last>=0&&now-last<.075))return;
    if(!intensity&&last<0)return;
    if(intensity){
      if(last<0)air.frequency.setValueAtTime(cutoff,now);
      else air.frequency.setTargetAtTime(cutoff,now,.044);
    }
    last=intensity?now:-1;
    // A single wick is nearly all ticks. The turbulent body blooms only
    // as the near field fills; its apparent width grows around the source.
    crack(.82*Math.sqrt(intensity),pan*.91);
    roar(.88*intensity**1.31,pan*(.82-.37*intensity));
  }
  update.stop=()=>{crack(0,0,true);roar(0,0,true);last=-1};
  return update;
}
