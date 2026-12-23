import song from '../../content/christmas/sleigh-bell-brawl.mp3?url&no-inline';

// Encoder guard frames surround 32 bars; don't play the guard or a decoder's padding.
const first=.384, length=53.448;

// The carol keeps its streaming element and playhead. Only 5B gets a decoded loop.
export function boutRadio(carols,decode,bus){
  let signal,buffer,loading,failed=false,active=false,fighting=false;
  let source,gain,since=0,offset=0;
  const position=()=>source?(source.context.currentTime-since+offset)%length:offset;
  function play(){
    if(!active||!fighting||!buffer||source)return;
    const music=bus(),ctx=music.context;
    carols.setActive(false);
    gain=ctx.createGain();gain.connect(music);
    source=ctx.createBufferSource();source.buffer=buffer;source.loop=true;
    source.loopStart=first;source.loopEnd=first+length;
    source.connect(gain);since=ctx.currentTime;
    gain.gain.setValueAtTime(0,since);
    // The radio is mixed for background carols. Bring the riff up 7 dB
    // before the shared dialogue duck, without changing either voice.
    gain.gain.linearRampToValueAtTime(2.25,since+.006);
    source.start(since,first+offset);
  }
  function stop(){
    if(!source)return;
    offset=position();
    const player=source,node=gain,t=player.context.currentTime;
    source=gain=null;
    if(active){
      player.onended=()=>{player.disconnect();node.disconnect()};
      const level=node.gain.value;
      node.gain.cancelScheduledValues(t);node.gain.setValueAtTime(level,t);
      node.gain.linearRampToValueAtTime(0,t+.09);player.stop(t+.09);
    }else{
      player.stop();player.disconnect();node.disconnect();
    }
  }
  async function prepare(){
    if(!active||!signal||signal.aborted||loading||buffer||failed)return;
    const request=loading=signal;
    try{
      const track=await decode(song,request);
      if(request.aborted||request!==signal)return;
      buffer=track;play();
    }catch(error){
      if(!request.aborted&&request===signal){failed=true;console.warn('Sleigh Bell Brawl',error)}
    }finally{if(request===loading)loading=null}
  }
  function status(){
    if(!fighting||!buffer)return carols.status();
    return {genre:'christmas',index:0,track:'sleigh-bell-brawl',title:'Sleigh Bell Brawl',
      offset:position(),playing:!!source,failed:false};
  }
  return {
    status,select:carols.select,
    load(next){signal=next;loading=buffer=null;failed=false;prepare()},
    engage(next){
      if(fighting===next)return;
      fighting=next;
      if(next)play();
      else{stop();offset=0;carols.setActive(active)}
    },
    setActive(value){
      active=value;
      if(active){prepare();play()}else stop();
      carols.setActive(active&&!source);
    },
    next(announce){
      if(!fighting)return carols.next(announce);
      if(failed){failed=false;prepare()}
      announce?.(status());
    }
  };
}
