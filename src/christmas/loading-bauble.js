import { loadingLayers } from '../game/loading-mug.js';

// A second subject for the loading screen. The intact shell and its shards
// sample the same painting, so the gilding rejoins exactly on rewind.
const finish = `<radialGradient id="@ruby" cx="34%" cy="26%" r="76%">
  <stop stop-color="#ffaf80"/><stop offset=".19" stop-color="#f24431"/>
  <stop offset=".47" stop-color="#cb0a27"/><stop offset=".73" stop-color="#850322"/>
  <stop offset=".89" stop-color="#3c091c"/><stop offset=".98" stop-color="#a41b31"/>
  <stop offset="1" stop-color="#d65642"/>
</radialGradient>
<linearGradient id="@brass">
  <stop stop-color="#95632e"/><stop offset=".21" stop-color="#ffdd79"/>
  <stop offset=".35" stop-color="#fffee4"/><stop offset=".6" stop-color="#ebaf41"/>
  <stop offset=".83" stop-color="#975321"/><stop offset="1" stop-color="#ffe897"/>
</linearGradient>
<radialGradient id="@glow"><stop stop-color="#ec6736" stop-opacity=".42"/><stop offset="1" stop-color="#e58b43" stop-opacity="0"/></radialGradient>
<radialGradient id="@shade"><stop stop-color="#130609"/><stop offset="1" stop-color="#210915" stop-opacity="0"/></radialGradient>
<path id="@ray" fill="none" d="M150 127V99M143 104l7 7 7-7M141 111l9 9 9-9"/>
<path id="@spark" d="M0-8Q1-1 5 0Q1 1 0 8Q-1 1-5 0Q-1-1 0-8"/>`;

const shell = `<circle cx="150" cy="121" r="64" fill="url(#@ruby)" stroke="#ff9678" stroke-width=".8"/>
  <g fill="none" stroke="url(#@brass)">
    <path stroke-width="2.2" d="M100 81C116 93 180 94 200 81M95 153C121 170 180 170 205 153"/>
    <path stroke-width=".9" d="M102 78C117 89 184 90 198 78M99 159C121 173 180 173 201 159"/>
  </g>
  <g id="@flake">${[0,60,120,180,240,300].map(a=>`<use href="#@ray" transform="rotate(${a} 150 127)"/>`).join('')}</g>
  <use href="#@flake" y="1" stroke="#730f1c" stroke-width="3.5"/>
  <use href="#@flake" stroke="#ffdf81" stroke-width="2.6"/>
  <use href="#@flake" x="-.5" y="-.5" stroke="#fffbe4" stroke-width=".8"/>
  <g fill="#ffe293">
    <circle cx="150" cy="127" r="3.2" fill="#fff7cf"/>
    <use href="#@spark" x="108" y="123"/><use href="#@spark" x="192" y="123"/>
    <path d="M116 99l2 3-2 3-2-3zM184 99l2 3-2 3-2-3zM114 144l2 3-2 3-2-3zM186 144l2 3-2 3-2-3z"/>
  </g>
  <path fill="#ffb796" opacity=".69" d="M91 102Q99 74 130 64Q104 77 95 108ZM91 107Q87 126 99 142Q94 123 96 111Z"/>
  <path fill="#fff9df" d="M104 94Q111 77 131 71Q118 81 111 97ZM114 98Q119 85 130 78Q121 89 118 99ZM103 99l6 2-1 4-6-2Z"/>
  <path fill="#ffe6aa" opacity=".7" d="M176 66Q205 82 208 116L205 104Q198 81 176 66ZM124 176Q147 188 171 178Q148 183 124 176Z"/>`;

const cap = `<path fill="none" stroke="url(#@brass)" stroke-width="2.8" d="M145 47C126 21 174 21 155 47"/>
  <path fill="url(#@brass)" stroke="#60371c" stroke-width=".9" d="M137 45Q150 42 163 45L166 61L161 63L157 60L154 63H146L143 60L139 63L134 61Z"/>
  <path fill="none" stroke="#6b381f" d="M139 49l-1 10M143 50l-.7 8M150 50v10M157 50l.7 8M161 49l1 10"/>
  <path d="M135 44Q150 41 165 44V48Q150 51 135 48Z" fill="url(#@brass)"/>
  <path d="M136 45Q148 43 163 45M136 48Q149 51 164 48" fill="none" stroke="#fff4bd" stroke-width=".7"/>`;

// Shared jagged edges, with smaller fractures near the point of impact.
// Path, pivot, travel, apex, landing height, spin, landing time, foreshortening.
const fractures = [
  ['M80 100V52H115L127 91L123 94L138 112L121 124L111 111Z',112,93,-61,61,169,-258,54,.52],
  ['M115 52H174L160 108L152 113L138 112L123 94L127 91Z',146,84,-21,36,175,138,58,.28],
  ['M174 52H220V92L190 110L185 109L177 128L160 108Z',186,93,58,62,174,229,55,.63],
  ['M80 100L111 111L121 124L128 151L80 143Z',107,127,-74,101,177,137,51,.34],
  ['M121 124L138 112L152 113L160 108L148 133L154 144L128 151Z',139,132,-44,88,184,-180,51,.62],
  ['M160 108L177 128L163 156L154 144L148 133Z',164,131,22,78,184,310,53,.42],
  ['M177 128L185 109L190 110L220 92V147L202 136L191 139Z',199,120,68,112,178,-162,47,.5],
  ['M177 128L191 139L202 136L220 147V191H179L176 169L163 156Z',187,153,30,122,177,197,46,.36],
  ['M80 143L128 151L126 162L139 191H80Z',115,161,-40,124,179,-91,48,.66],
  ['M128 151L154 144L146 170L151 191H139L126 162Z',139,165,-13,114,189,188,48,.45],
  ['M154 144L163 156L176 169L179 191H151L146 170Z',161,168,8,149,182,-224,44,.62],
];

export function loadingBauble(reduced) {
  const {stage,layer,fly}=loadingLayers('bauble');
  const cuts=reduced?'':fractures.map(([d],i)=>`<clipPath id="@cut${i}"><path d="${d}"/></clipPath>`).join('');
  layer(`<defs>${finish}${cuts}<g id="@shell">${shell}</g><g id="@cap">${cap}</g>
    <clipPath id="@sphere"><circle cx="150" cy="121" r="64"/></clipPath></defs>
    <ellipse cx="150" cy="185" rx="139" ry="22" fill="url(#@glow)"/>
    <ellipse cx="150" cy="185" rx="64" ry="9" fill="url(#@shade)"/>`);
  const high='translateY(-11%) rotate(-6deg)';
  layer('<use href="#@shell"/><use href="#@cap"/>',reduced?null:[
    {offset:0,opacity:1,transform:high,easing:'ease-in'},
    {offset:.16,opacity:1,transform:'none'},
    {offset:.175,opacity:0,transform:'none'},
    {offset:.935,opacity:0,transform:'none'},
    {offset:.95,opacity:1,transform:'none',easing:'ease-out'},
    {offset:1,opacity:1,transform:high},
  ]);
  if(reduced)return stage;
  for(const [i,[d,...motion]] of fractures.entries()){
    fly(layer,`<g clip-path="url(#@cut${i})"><use href="#@shell"/>
      <path clip-path="url(#@sphere)" d="${d}" fill="none" stroke="#ffe4c8" stroke-width="2"/></g>`,...motion);
  }
  fly(layer,'<use href="#@cap"/>',150,47,71,21,189,287,58,.78,42);
  for(const [dx,apex] of [[-126,127],[-88,56],[-53,42],[-8,79],[38,60],[97,76],[134,114]]){
    fly(layer,'<path fill="#ef382d" stroke="#ffdf9b" stroke-width="1" d="M146 179l8-7-2 10Z"/>',
      150,178,dx,apex,193,dx*4,57-apex/11,.8,16);
  }
  return stage;
}
