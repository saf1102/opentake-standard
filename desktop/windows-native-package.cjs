// Shared Windows build-time pruning. Official MSVC Node/Electron never select
// Rollup's MinGW ABI variant (rollup/dist/native.js selects it only for MINGW).
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const GNU_ROLLUP=Object.freeze({name:'@rollup/rollup-win32-x64-gnu',version:'4.55.1',file:'rollup.win32-x64-gnu.node',sha256:'9676f12e346ab91404f51f3de92ac65300acf17f064de6e8b358fbab29e7f120',bytes:1964032});
function pruneWindowsGnuRollup(root){
 const removed=[];root=path.resolve(root);
 function visit(dir){for(const e of fs.readdirSync(dir,{withFileTypes:true})){
  const file=path.join(dir,e.name);if(e.isSymbolicLink())throw Error('Windows 装配拒绝链接：'+file);if(!e.isDirectory())continue;
  if(e.name==='rollup-win32-x64-gnu'&&path.basename(dir)==='@rollup'&&path.basename(path.dirname(dir))==='node_modules'){
   const pkg=JSON.parse(fs.readFileSync(path.join(file,'package.json'),'utf8')),binary=fs.readFileSync(path.join(file,GNU_ROLLUP.file));
   const sha256=crypto.createHash('sha256').update(binary).digest('hex');
   if(pkg.name!==GNU_ROLLUP.name||pkg.version!==GNU_ROLLUP.version||binary.length!==GNU_ROLLUP.bytes||sha256!==GNU_ROLLUP.sha256)throw Error('未用 Rollup MinGW 变体与锁不同，拒绝裁剪；请重新审核');
   const msvc=path.join(dir,'rollup-win32-x64-msvc');
   const replacement=JSON.parse(fs.readFileSync(path.join(msvc,'package.json'),'utf8'));
   if(replacement.name!=='@rollup/rollup-win32-x64-msvc'||replacement.version!==pkg.version||!fs.existsSync(path.join(msvc,'rollup.win32-x64-msvc.node')))throw Error('缺少对应 Rollup MSVC 变体，拒绝裁剪');
   fs.rmSync(file,{recursive:true});removed.push({path:path.relative(root,file).split(path.sep).join('/'),...GNU_ROLLUP});
  }else visit(file);
 }}visit(root);return removed;
}
module.exports={GNU_ROLLUP,pruneWindowsGnuRollup};
