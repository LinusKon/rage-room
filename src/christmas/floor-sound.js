// The first flight turns away from the lower door; at the landing there
// is no line of sound to either flat. Use tread height, not the bobbing eye.
function opening(ascent){
  const t=Math.min(1,Math.max(0,ascent*3));
  return 1-t*t*(3-2*t);
}

export function floorSound(impact,land,splash,shuffle){
  const down={level:1},up={level:0};
  let current,context,previous,upperFloor;
  // A room's load batch does not identify its floor: the number light
  // outside 5B is installed before the door opens. Classify the contact
  // itself, allowing for the thickness of the tiles on the upper slab.
  const at=y=>y>=upperFloor-.04?up:down;
  function set(bus,level){
    if(level===bus.level)return;
    bus.level=level;
    if(!context)return;
    // Close the return as well as the dry path, including scheduled shards.
    const now=context.currentTime;
    for(const node of bus.nodes){
      node.gain.cancelScheduledValues(now);
      node.gain.setTargetAtTime(level,now,.018);
      if(!level)node.gain.setValueAtTime(0,now+.1);
    }
  }
  function from(bus,sound,a,b){
    if(!bus.level)return;
    current=bus;
    try{sound(a,b)}finally{current=undefined}
  }
  return {down,up,at,get current(){return current},
    connect(ctx,output){
      context=ctx;
      for(const bus of [down,up]){
        bus.effects=ctx.createGain();bus.room=ctx.createGain();
        bus.nodes=[bus.effects,bus.room];
        for(const node of bus.nodes)node.gain.value=bus.level;
        bus.effects.connect(output.effects);bus.room.connect(output.room);
      }
    },
    listen(height,storey){
      if(height===previous)return;
      previous=height;upperFloor=storey;
      const ascent=height/storey;
      set(down,opening(ascent));set(up,opening(1-ascent));
    },
    // Only material sounds go through a flat. Speech, the player's hands
    // and steps stay local. An inaudible crash mustn't duck the radio or
    // steal the voice of a second pane breaking next to the player.
    impact:(hit,apartment)=>from(at(hit.point.y),impact,hit,apartment),
    // The original flat's taps, shelves and tipped bottles can keep
    // moving after the player climbs out. The spa has its own spill mix.
    splash:(strength,pan)=>from(down,splash,strength,pan),
    shuffle:kind=>from(down,shuffle,kind),
    land(kind,energy,pan,cloth,radius,study,y=0){
      const bus=at(y);
      if(!bus.level)return;
      current=bus;
      try{land(kind,energy,pan,cloth,radius,study)}finally{current=undefined}
    },
  };
}
