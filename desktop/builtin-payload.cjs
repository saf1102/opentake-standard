const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const destination='desktop/builtin-runtime';
const files=['agent.mjs','THIRD-PARTY-NOTICES.txt'];
const resource={from:path.resolve(__dirname,'../.build/builtin-runtime'),to:'app/'+destination,filter:files};
function hashes(directory){
 return Object.fromEntries(files.map(name=>[name,crypto.createHash('sha256').update(fs.readFileSync(path.join(directory,name))).digest('hex')]));
}
function record(receiptFile){
 const receipt=JSON.parse(fs.readFileSync(receiptFile,'utf8'));
 receipt.builtinRuntime=hashes(resource.from);
 fs.writeFileSync(receiptFile,JSON.stringify(receipt,null,2)+'\n');
}
function matches(root,receipt){
 const actual=hashes(path.join(root,destination));
 return files.every(name=>actual[name]===receipt.builtinRuntime?.[name]);
}
// Include the verified inputs beside the bundled executable for a Mac source receipt.
function copyVerifiedInputs(root,packedRoot){
 const receiptFile=path.join(packedRoot,'release-source.json');
 const receipt=JSON.parse(fs.readFileSync(receiptFile,'utf8'));
 for(const rel of Object.keys(receipt.files)){
  if(!rel.startsWith('desktop/builtin-agent/')||/\.test\./.test(rel))continue;
  const part=rel.slice('desktop/builtin-agent/'.length);
  if(part.split('/').some(piece=>!piece||piece==='.'||piece==='..'))throw Error('内置智能体源码路径无效');
  const target=path.join(packedRoot,'desktop/builtin-agent-inputs',part);
  fs.mkdirSync(path.dirname(target),{recursive:true});fs.copyFileSync(path.join(root,rel),target);
 }
 receipt.builtinInputs=true;
 fs.writeFileSync(receiptFile,JSON.stringify(receipt,null,2)+'\n');
}
module.exports={destination,resource,record,matches,hashes,copyVerifiedInputs};
