import './menu.css';
import seasonalCredits from '../../content/christmas/CREDITS.txt?url&no-inline';

import cover from '../../content/christmas/menu.webp?url';
export function bindEditions(lobby,image,original,motion,options){
  const editions=lobby.querySelector('#editions'),url=new URL(location.href);
  const fallback=editions.querySelector('[checked]').value,asked=url.searchParams.get('edition');
  const credits=document.getElementById('game-credits');
  function select(value){
    const seasonal=value==='christmas';
    document.body.classList.toggle('christmas',seasonal);
    lobby.dataset.edition=value;
    image.src=seasonal&&cover?cover:original;
    credits.href=seasonal?seasonalCredits:'./assets/licenses.txt';
    if(value===fallback)url.searchParams.delete('edition');else url.searchParams.set('edition',value);
    history.replaceState(history.state,'',url);
  }
  const initial=asked==='normal'||asked==='christmas'?asked:fallback;
  editions.querySelector(`[value="${initial}"]`).checked=true;
  select(initial);
  editions.addEventListener('change',e=>{select(e.target.value);motion()},options);
  // The server can paint this button before the entry module reaches
  // the browser. Play is wired synchronously in this same turn.
  lobby.querySelector('#quick-play').disabled=false;
}
