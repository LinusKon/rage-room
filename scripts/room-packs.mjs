import {createHash} from 'node:crypto';
import {readFileSync,realpathSync} from 'node:fs';
import {basename,resolve} from 'node:path';

const segmentBytes=2*1024*1024;
const query='?room-pack',virtual='\0room-pack:';
const fireName=/^fire-en-[a-f0-9]{16}\.mp3$/;

// Vite's glob still discovers the original prepared files. Only these asset
// modules are replaced: the apartment manifest and archive remain identical.
export function roomPacks(){
  let dir,canonical,build;
  return {
    name:'room-packs',
    enforce:'pre',
    config(){
      return {build:{rollupOptions:{output:{
        assetFileNames:({names:[name]})=>fireName.test(name)?`assets/${name}`:'assets/[name]-[hash][extname]',
      }}}};
    },
    configResolved({root,command}){
      dir=resolve(root,'packed');
      canonical=resolve(realpathSync(root),'packed');
      build=command==='build';
    },
    resolveId(id,importer){
      if(!id.endsWith(query))return;
      const path=id.slice(0,-query.length);
      const name=basename(path);
      if(!/^[\w-]+\.bin$/.test(name))return;
      const file=importer?resolve(importer,'..',path):path;
      if(path===`/packed/${name}`||file===resolve(dir,name)||file===resolve(canonical,name))return virtual+name;
    },
    load(id){
      if(!id.startsWith(virtual))return;
      const name=id.slice(virtual.length);
      if(!build)return `import url from ${JSON.stringify(`/packed/${name}?url&no-inline`)};export default [url];`;
      const path=resolve(dir,name),data=readFileSync(path),refs=[];
      this.addWatchFile(path);
      if(!data.length)this.error(`Empty room pack: ${name}`);
      for(let offset=0;offset<data.length;offset+=segmentBytes){
        const source=data.subarray(offset,offset+segmentBytes);
        const hash=createHash('sha256').update(source).digest('hex').slice(0,16);
        const index=String(refs.length).padStart(3,'0');
        const fileName=`assets/room/${name.slice(0,-4)}-${index}-${hash}.bin`;
        const ref=this.emitFile({type:'asset',fileName,source});
        refs.push(`import.meta.ROLLUP_FILE_URL_${ref}`);
      }
      return `export default [${refs.join(',')}];`;
    },
  };
}
