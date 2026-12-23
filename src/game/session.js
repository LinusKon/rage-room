import { play } from './play.js';
import { readyWithin } from './apartment-load.js';

const palette = {
  unknown: '#696f74',
  wood: '#c48948',
  metal: '#87a4ed',
  glass: '#55d6df',
  fabric: '#d47981',
  plastic: '#ab8cdb',
  paper: '#f0ce70',
  ceramic: '#ece8d6',
  screen: '#72ba77',
};

export async function launch(audio, pause, startup) {
  const { loadApartment } = await readyWithin(import('./apartment.js'), startup);
  const { world, media } = await loadApartment(Object.keys(palette), startup);
  await startup.checkpoint();
  if(document.body.classList.contains('christmas')){
    const {dress}=await readyWithin(import('../christmas/apartment.js'),startup);
    await readyWithin(dress(world,media),startup);
    document.querySelector('#world-name').textContent='Rage Room · Christmas Edition';
    await startup.checkpoint();
  }
  const { title, layout, recipe, regions } = world;
  const { model, studio, empty } = media;
  const room = { model, layout, key: 'apartment', title, studio };
  return play(
    {
      room,
      canonical: layout,
      recipe,
      regions,
      buffer: null,
      photo: empty,
      empty,
      palette,
      atlas: null,
      offsets: null,
    },
    { qa: new URLSearchParams(location.search).has('qa'), audio, pause, startup },
  );
}
