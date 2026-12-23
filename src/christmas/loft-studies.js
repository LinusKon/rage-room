// Reuse only the measured motion envelope, never the source object's joints,
// hit boxes or break pattern. A glass shade and a stem glass share a stock,
// but not their release or spin. This table is only imported by the 5B worker.
import profiles from '../../content/christmas/study_motion.json' with {type:'json'};

function family({key:k,type,kind}){
  switch(kind){
    case 'fabric':
      if(type==='rug')return 'rug';
      if(k.includes('-roll-'))return 'sofa-arm';
      if(k.includes('-throw-')||k==='spa-headrest')return 'pillow';
      if(type==='upholstery')return 'sofa';
      if(k.startsWith('spa-towel'))return 'bath-towel';
      if(k.startsWith('spa-linen'))return 'folded-towels';
      if(k.startsWith('suite-'))return 'tea-towel';
      if(/shoe/.test(k))return 'slippers';
      if(/purse|bag/.test(k))return 'shopper';
      if(/spare|suit|glove/.test(k))return 'folded-clothes';
      return 'scarf';
    case 'glass':
      if(type==='glazing')return k.includes('mirror')?'mirror':'window';
      if(type==='lamp')return /bulb|tube|light|fairy/.test(k)?'sconce':'lamp';
      if(/bottle|vintage|decanter|scent|flacon/.test(k))return 'bottle';
      if(k==='spa-basin')return 'basin';
      if(k.includes('drop-'))return 'votive';
      return 'tumbler';
    case 'ceramic':
      if(/-tub-(base|side|rim)/.test(k))return 'shower-tray';
      if(/-floor-/.test(k))return 'screed';
      if(/-coffer-|-ceiling-/.test(k))return 'ceiling';
      if(/-wall-|-sill-|-splash/.test(k))return 'wall-tile';
      if(/-top$|-counter$|-deck$|-stone$|-vanity$/.test(k))return 'worktop';
      if(/-plate|-saucer|-tier|-salver/.test(k))return 'plates';
      if(/-demi/.test(k))return 'ceramic-cup';
      if(/-bowl|-dish/.test(k))return 'fruit-dish';
      if(k.startsWith('lobby-'))return 'phone';
      return 'crock';
    case 'metal':
      if(/-tap|-mixer|-jet-|-spout/.test(k))return 'tap';
      if(/-towel|-warmer/.test(k))return 'towel-rail';
      if(/-fridge/.test(k))return 'fridge';
      if(/-oven/.test(k))return 'oven';
      if(/-pot|-skillet|-cooler|-shaker|-moka/.test(k))return 'casserole';
      if(/-sink/.test(k))return 'sink';
      if(/-legs?\d|-foot/.test(k))return 'stool';
      if(/-rim|-grip|-edge|-pull|-clasp|-band|-fillet|-trim|-crown|-bezel/.test(k))return 'trim';
      if(/-fork|-knife|-spoon|-stirrer|-key-/.test(k))return 'pen';
      if(k.startsWith('clock-'))return 'receiver';
      return 'fixture';
    case 'wood':
      if(type==='bough'||type==='trunk'||type==='festoon')return 'plant';
      if(/-table$|-pier-?1$|-post-?1$/.test(k))return 'coffee-table';
      if(/-sofa-|-chair-|-leg-/.test(k))return 'chair';
      if(/-drawer/.test(k))return 'kitchen-drawer';
      if(/-shelf/.test(k))return 'wall-shelf';
      if(/-console/.test(k))return 'console';
      if(/-wall-/.test(k)||k.startsWith('ph-'))return 'wall';
      if(/-base\d|-high\d|-upper\d|-island\d|-bar\d|-cabinet/.test(k))return 'cupboard';
      return 'board';
    case 'paper':
      if(/-gift|-lid|-hatbox/.test(k)||k.startsWith('bakery-'))return 'shoe-box';
      if(/-bag-\d+$/.test(k))return 'grocery-bag';
      if(/portrait/.test(k))return 'photo';
      if(/-album|-folio/.test(k))return 'book';
      return 'paper';
    case 'bread':return type==='produce'?'citrus':'bread';
    case 'plastic':return 'glasses';
  }
}

export function studyFor(spec){
  const study=family(spec),motion=profiles[study];
  if(!motion)throw Error(`Missing motion study for ${spec.key}: ${study}`);
  return {study,motion};
}
