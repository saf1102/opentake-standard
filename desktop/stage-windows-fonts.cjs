const fs=require('node:fs'),path=require('node:path'),assets=require('../shared/fonts/assets.cjs'),fonts=require('../shared/fonts/registry.cjs');
function stageWindowsFonts(runtime,host){
 if(host!=='win32')return {files:0,bytes:0};
 const bytes=assets.verify();const target=path.join(runtime,fonts.manifest.assetRoot);
 for(const name of new Set(fonts.manifest.files.flatMap(f=>[f.file,f.license]))){const out=path.join(target,name);fs.mkdirSync(path.dirname(out),{recursive:true});fs.copyFileSync(path.join(assets.root(),name),out);}
 assets.verify(target);return {files:fonts.manifest.files.length,bytes};
}
module.exports={stageWindowsFonts};
