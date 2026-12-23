const copy={
  en:{label:'Room loading progress',opening:'Opening the room',download:'Downloading room assets',
    room:'Setting up the apartment',graphics:'Preparing shaders and textures',light:'Rendering the first frame',ready:'Ready to play',
    warning:'We’re taking our time loading so you’ll have even more rage to let out.'},
  de:{label:'Ladefortschritt',opening:'Wohnung wird geöffnet',download:'Raumdaten werden geladen',
    room:'Wohnung wird eingerichtet',graphics:'Shader und Texturen werden vorbereitet',light:'Das erste Bild wird gerendert',ready:'Spielbereit',
    warning:'Wir laden extra lange, damit du gleich noch mehr Rage rauslassen kannst.'},
};

const germanStep={
  'Loading room':'Raumdaten', 'Applying textures':'Texturen',
  'Preparing surfaces…':'Oberflächen werden vorbereitet', 'Preparing materials…':'Materialien werden vorbereitet',
  'Casting shadows…':'Schatten werden berechnet', 'Lighting the room…':'Licht wird berechnet',
  'Setting up furniture…':'Möbel werden aufgestellt', 'Reconnecting…':'Verbindung wird wiederhergestellt',
  'Rebuilding the room…':'Raum wird wiederhergestellt',
};
export function progressText(lang,message){
  if(lang!=='de')return message;
  const dot=message.indexOf(' · '),key=dot<0?message:message.slice(0,dot);
  return germanStep[key]?germanStep[key]+message.slice(key.length):message;
}

export function mountLoading(overlay,startup){
  const lang=/^de(?:-|$)/i.test(new URLSearchParams(location.search).get('lang')??navigator.language)?'de':'en';
  const text=copy[lang],panel=document.createElement('div'),line=document.createElement('div'),
    phase=document.createElement('span'),percent=document.createElement('span'),
    bar=document.createElement('progress'),warning=document.createElement('p');
  panel.className='room-meter';
  panel.lang=lang;
  line.className='room-meter-readout';
  phase.className='room-step';
  phase.lang=lang;
  phase.setAttribute('aria-live','off');
  percent.setAttribute('aria-hidden','true');
  bar.max=100;
  bar.setAttribute('aria-label',text.label);
  warning.className='room-meter-warning';
  warning.textContent=text.warning;
  line.append(phase,percent);
  panel.append(line,bar,warning);
  overlay.append(panel);
  let last=-1,label;
  function show(value,key){
    if(startup.signal.aborted||startup.pause.recovering)return;
    const next=Math.floor(value);
    if(next>last){
      last=next;
      bar.value=next;
      percent.textContent=`${next}%`;
    }
    if(key&&key!==label){
      label=key;
      phase.textContent=text[key];
      bar.setAttribute('aria-label',text.label+' · '+text[key]);
    }
  }
  show(0,'opening');
  return startup.loadMeter={
    download:(received,total)=>show(2+58*received/total,'download'),
    manifest:(ready)=>show(ready?2:0,'download'),
    room:(done)=>show(60+7*done,'room'),
    graphics(signal){
      let texture=0,shader=0,light=0,lighting=false;
      function update(){
        if(!signal.aborted)show(67+13*texture+12*shader+7*light,lighting?'light':'graphics');
      }
      update();
      return {
        texture(units){texture=Math.min(1,texture+units);update()},
        shader(fraction){shader=fraction;update()},
        light(fraction){lighting=true;light=fraction;update()},
      };
    },
    complete(){
      show(100,'ready');
      startup.loadMeter=null;
      // Give the ready state a paint; this does not time or drive the work.
      requestAnimationFrame(()=>requestAnimationFrame(()=>{
        if(panel.parentNode===overlay)overlay.replaceChildren();
      }));
    },
  };
}

// Retry one exact segment before handing its bytes to the decoder: replaying
// a partly consumed GET would corrupt the original gzip/deflate byte stream.
export function readRoomPack(urls,download,compression){
  const unpack=body=>new Response(compression?body.pipeThrough(new DecompressionStream(compression)):body).arrayBuffer();
  if(urls.length===1)return download(urls[0],response=>unpack(response.body));
  let index=0;
  const stream=new ReadableStream({
    async pull(out){
      out.enqueue(new Uint8Array(await download(urls[index++],response=>response.arrayBuffer())));
      if(index===urls.length)out.close();
    },
  },{highWaterMark:0});
  return unpack(stream);
}
