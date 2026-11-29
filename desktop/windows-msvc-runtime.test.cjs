const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto');
const msvc=require('./windows-msvc-runtime.cjs');
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
function versionBytes(version){const b=Buffer.alloc(128);b.write('VS_VERSION_INFO\0',6,'utf16le');const at=40;b.writeUInt32LE(0xfeef04bd,at);b.writeUInt32LE(0x10000,at+4);b.writeUInt32LE(version[0]*65536+version[1],at+8);b.writeUInt32LE(version[2]*65536+version[3],at+12);return b;}
test('微软运行库整包及逐 DLL 固定 SHA，必需文件齐全，禁止伪来源',()=>{
 const lock=msvc.runtimeLock();assert.equal(lock.files.length,12);assert.equal(lock.signer,'Microsoft Corporation');
 for(const mut of [l=>l.sha256='0',l=>l.files[0].sha256='bad',l=>l.files=l.files.filter(r=>r.name!=='msvcp140.dll'),l=>l.url='https://example.com/'+l.file,l=>l.signer='Other']){const bad=structuredClone(lock);mut(bad);assert.throws(()=>msvc.validateLock(bad));}
 const b=Buffer.from('fixed');msvc.verifyBytes(b,{bytes:5,sha256:hash(b)});assert.throws(()=>msvc.verifyBytes(Buffer.from('other'),{bytes:5,sha256:hash(b)}),/SHA/);
});
test('Windows 文件版本比较及 app-local 冲突：同原件保持、旧版更新、新版拒绝降级',t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'msvc-unit-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const newer=versionBytes([14,51,36247,0]),older=versionBytes([14,44,0,0]);
 assert.deepEqual(msvc.fileVersion(newer),[14,51,36247,0]);assert.throws(()=>msvc.fileVersion(Buffer.alloc(30)),/拒绝覆盖/);
 const file={name:'vcruntime140.dll',bytesData:newer,bytes:newer.length,sha256:hash(newer),fileVersion:[14,51,36247,0]};
 const archive={lock:{version:'test',url:'https://example.com',sha256:'x'},files:[file],license:Buffer.from('license')};
 fs.writeFileSync(path.join(root,file.name),older);let r=msvc.stageMsvcRuntime(root,archive,{staticAudit:true});assert.equal(r.changes[0].action,'部署锁定原件');assert.equal(r.authenticodeVerified,false);
 r=msvc.stageMsvcRuntime(root,archive,{staticAudit:true});assert.equal(r.changes[0].action,'保留相同原件');
 const newest=versionBytes([15,0,0,0]);fs.writeFileSync(path.join(root,file.name),newest);assert.throws(()=>msvc.stageMsvcRuntime(root,archive,{staticAudit:true}),/拒绝降级/);assert.deepEqual(fs.readFileSync(path.join(root,file.name)),newest);
});
test('Mac 不能把 SHA 当作微软 Authenticode 签名',()=>{if(process.platform!=='win32')assert.throws(()=>msvc.verifyAuthenticode('/unused'),/必须在 Windows/);});
test('锁定 ZIP 只读唯一指定成员，拒绝截断和重复',()=>{
 function archive(names){const locals=[],central=[];let offset=0;for(const name of names){const n=Buffer.from(name),data=Buffer.from('value'),h=Buffer.alloc(30);h.writeUInt32LE(0x04034b50);h.writeUInt32LE(data.length,18);h.writeUInt32LE(data.length,22);h.writeUInt16LE(n.length,26);const c=Buffer.alloc(46);c.writeUInt32LE(0x02014b50);c.writeUInt32LE(data.length,20);c.writeUInt32LE(data.length,24);c.writeUInt16LE(n.length,28);c.writeUInt32LE(offset,42);locals.push(h,n,data);central.push(c,n);offset+=h.length+n.length+data.length;}const body=Buffer.concat(locals),directory=Buffer.concat(central),end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50);end.writeUInt16LE(names.length,8);end.writeUInt16LE(names.length,10);end.writeUInt32LE(directory.length,12);end.writeUInt32LE(body.length,16);return Buffer.concat([body,directory,end]);}
 const zip=archive(['a.dll']);assert.equal(msvc.zipMember(zip,'a.dll').toString(),'value');assert.throws(()=>msvc.zipMember(zip,'b.dll'),/缺失/);assert.throws(()=>msvc.zipMember(archive(['a.dll','a.dll']),'a.dll'),/重复/);assert.throws(()=>msvc.zipMember(zip.subarray(0,60),'a.dll'),/无效/);
});

test('逐 DLL 签名回执拒绝遗漏、重复、非微软组织、无效签名与SHA不同',()=>{
 const lock=msvc.runtimeLock(),rows=lock.files.map(r=>({name:r.name,sha256:r.sha256,status:'Valid',subject:'CN=Microsoft Corporation, O=Microsoft Corporation, C=US',thumbprint:'a'.repeat(40)}));
 assert.equal(msvc.validateSignatures(rows,lock),rows);
 for(const mutate of [r=>r.pop(),r=>r[0]=r[1],r=>r[0].subject='O=Another Company',r=>r[0].status='UnknownError',r=>r[0].sha256='0'.repeat(64)]){const bad=structuredClone(rows);mutate(bad);assert.throws(()=>msvc.validateSignatures(bad,lock),/必须逐 DLL/);}
});
