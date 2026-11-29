const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {pruneWindowsGnuRollup}=require('./windows-native-package.cjs');
test('只裁剪审核过的MinGW Rollup：未知版本/字节保留报错，其他包不受影响',t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'gnu-rollup-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 fs.mkdirSync(path.join(root,'keep'),{recursive:true});fs.writeFileSync(path.join(root,'keep/file.txt'),'original');assert.deepEqual(pruneWindowsGnuRollup(root),[]);
 const target=path.join(root,'node_modules/@rollup/rollup-win32-x64-gnu');fs.mkdirSync(target,{recursive:true});fs.writeFileSync(path.join(target,'package.json'),JSON.stringify({name:'@rollup/rollup-win32-x64-gnu',version:'4.55.1'}));fs.writeFileSync(path.join(target,'rollup.win32-x64-gnu.node'),'unreviewed');
 assert.throws(()=>pruneWindowsGnuRollup(root),/拒绝裁剪/);assert(fs.existsSync(target));assert.equal(fs.readFileSync(path.join(root,'keep/file.txt'),'utf8'),'original');
});
