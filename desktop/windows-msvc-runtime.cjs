// Build-time shared code. Reads PE/ZIP data; never executes a downloaded binary.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),zlib=require('node:zlib');
const {spawnSync}=require('node:child_process');
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const lockPath=path.join(__dirname,'windows-msvc-runtime-lock.json');
function runtimeLock(){const lock=JSON.parse(fs.readFileSync(lockPath,'utf8'));validateLock(lock);return lock;}
function validateLock(lock){
 if(lock.schema!==1||lock.platform!=='win32-x64'||lock.signer!=='Microsoft Corporation'||!/^\d+\.\d+\.\d+$/.test(lock.version))throw Error('微软运行库锁格式无效');
 const url=new URL(lock.url);if(url.protocol!=='https:'||url.hostname!=='files.pythonhosted.org'||url.username||url.password||path.posix.basename(url.pathname)!==lock.file)throw Error('微软运行库来源无效');
 const names=new Set();for(const row of [lock,lock.licenseFile,...lock.files]){
  if(!/^[a-f0-9]{64}$/.test(row.sha256)||!Number.isSafeInteger(row.bytes)||row.bytes<1)throw Error('微软运行库缺少固定 SHA 或大小');
  if(row.member&&(!/^[a-zA-Z0-9_./-]+$/.test(row.member)||row.member.split('/').some(x=>!x||x==='..')))throw Error('微软运行库 ZIP 路径无效');
  if(row.name&&row!==lock){if(!/^(?:msvcp140(?:_1|_2|_atomic_wait|_codecvt_ids)?|vcruntime140(?:_1|_threads)?|concrt140|vcamp140|vccorlib140|vcomp140)\.dll$/.test(row.name)||names.has(row.name)||path.posix.basename(row.member)!==row.name||!Array.isArray(row.fileVersion)||row.fileVersion.length!==4||row.fileVersion.some(n=>!Number.isInteger(n)||n<0||n>65535))throw Error('微软运行库 DLL 登记无效');names.add(row.name);}
 }
 for(const name of ['msvcp140.dll','msvcp140_1.dll','msvcp140_2.dll','vcruntime140.dll','vcruntime140_1.dll','concrt140.dll'])if(!names.has(name))throw Error('微软运行库锁缺少 '+name);
 return lock;
}
function verifyBytes(bytes,row){if(bytes.length!==row.bytes||sha(bytes)!==row.sha256)throw Error('微软运行库 SHA/大小不符：'+(row.name||row.file||row.member));}
// Only extracts named, SHA-pinned entries. No filenames from ZIP become disk paths.
function zipMember(zip,name){
 let end=-1;for(let p=zip.length-22;p>=Math.max(0,zip.length-65557);p--)if(zip.readUInt32LE(p)===0x06054b50&&p+22+zip.readUInt16LE(p+20)===zip.length){end=p;break;}
 if(end<0||zip.readUInt16LE(end+4)||zip.readUInt16LE(end+6))throw Error('微软运行库 ZIP 目录无效');
 const count=zip.readUInt16LE(end+10);let p=zip.readUInt32LE(end+16);const matches=[];
 for(let i=0;i<count;i++){
  if(p+46>end||zip.readUInt32LE(p)!==0x02014b50)throw Error('微软运行库 ZIP 条目无效');
  const flags=zip.readUInt16LE(p+8),method=zip.readUInt16LE(p+10),size=zip.readUInt32LE(p+20),raw=zip.readUInt32LE(p+24),n=zip.readUInt16LE(p+28),extra=zip.readUInt16LE(p+30),comment=zip.readUInt16LE(p+32),offset=zip.readUInt32LE(p+42);
  if(p+46+n+extra+comment>end)throw Error('微软运行库 ZIP 越界');
  if(zip.toString('utf8',p+46,p+46+n)===name){
   if(flags&1||![0,8].includes(method)||raw>16*1024*1024||offset+30>zip.length||zip.readUInt32LE(offset)!==0x04034b50)throw Error('微软运行库 ZIP 压缩格式无效');
   const start=offset+30+zip.readUInt16LE(offset+26)+zip.readUInt16LE(offset+28);if(start+size>zip.length)throw Error('微软运行库 ZIP 数据越界');
   const bytes=zip.subarray(start,start+size),data=method===8?zlib.inflateRawSync(bytes,{maxOutputLength:16*1024*1024}):bytes;if(data.length!==raw)throw Error('微软运行库 ZIP 解压大小不符');matches.push(data);
  }p+=46+n+extra+comment;
 }
 if(matches.length!==1)throw Error('微软运行库 ZIP 条目缺失或重复：'+name);return matches[0];
}
function fileVersion(bytes){
 // VS_FIXEDFILEINFO is preceded by the UTF-16 VS_VERSION_INFO key, aligned to DWORD.
 const key=Buffer.from('VS_VERSION_INFO\0','utf16le');let at=bytes.indexOf(key);
 while(at>=0){const pos=(at+key.length+3)&~3;if(pos+52<=bytes.length&&bytes.readUInt32LE(pos)===0xfeef04bd&&bytes.readUInt32LE(pos+4)===0x10000){const hi=bytes.readUInt32LE(pos+8),lo=bytes.readUInt32LE(pos+12);return [hi>>>16,hi&65535,lo>>>16,lo&65535];}at=bytes.indexOf(key,at+2);}
 throw Error('无法读取已有微软 DLL 的文件版本，拒绝覆盖');
}
function compareVersions(a,b){for(let i=0;i<4;i++)if(a[i]!==b[i])return a[i]-b[i];return 0;}
function loadArchive(cache,lock=runtimeLock()){
 const file=path.join(cache,lock.file),zip=fs.readFileSync(file);verifyBytes(zip,lock);
 const files=lock.files.map(row=>{const bytes=zipMember(zip,row.member);verifyBytes(bytes,row);if(compareVersions(fileVersion(bytes),row.fileVersion)!==0)throw Error('微软运行库文件版本与锁不符：'+row.name);return {...row,bytesData:bytes};});
 const license=zipMember(zip,lock.licenseFile.member);verifyBytes(license,lock.licenseFile);return {lock,files,license};
}
function verifyAuthenticode(directory,lock=runtimeLock(),run=spawnSync){
 if(process.platform!=='win32')throw Error('Authenticode 必须在 Windows 上逐 DLL 验证；Mac 的 SHA 检查不代替签名');
 const quote=s=>"'"+s.replaceAll("'","''")+"'";
 const code=`$ErrorActionPreference='Stop';[Console]::OutputEncoding=[Text.UTF8Encoding]::new();$rows=@();foreach($n in @(${lock.files.map(r=>quote(r.name)).join(',')})){$p=Join-Path ${quote(directory)} $n;$s=Get-AuthenticodeSignature -LiteralPath $p;if($s.Status -ne 'Valid' -or $s.SignerCertificate.Subject -notmatch '(?:^|,\\s*)O=Microsoft Corporation(?:,|$)'){throw ('微软运行库签名不通过: '+$n+' '+$s.Status)};$rows+=@{name=$n;sha256=(Get-FileHash -Algorithm SHA256 -LiteralPath $p).Hash.ToLower();status=[string]$s.Status;subject=$s.SignerCertificate.Subject;thumbprint=$s.SignerCertificate.Thumbprint}};ConvertTo-Json -Compress -InputObject $rows`;
 const result=run(path.join(process.env.SystemRoot,'System32/WindowsPowerShell/v1.0/powershell.exe'),['-NoLogo','-NoProfile','-NonInteractive','-EncodedCommand',Buffer.from(code,'utf16le').toString('base64')],{encoding:'utf8',windowsHide:true,timeout:120000});
 if(result.error||result.status!==0)throw Error('微软运行库 Authenticode 检查失败：'+(result.error?.message||result.stderr));
 return validateSignatures(JSON.parse(result.stdout.trim().replace(/^\uFEFF/,'')),lock);
}
function validateSignatures(rows,lock=runtimeLock()){
 if(!Array.isArray(rows)||rows.length!==lock.files.length||lock.files.some(row=>!rows.some(r=>r.name===row.name&&r.sha256===row.sha256&&r.status==='Valid'&&/(?:^|,\s*)O=Microsoft Corporation(?:,|$)/.test(r.subject||'')&&/^[a-f0-9]{40}$/i.test(r.thumbprint||''))))throw Error('微软运行库签名回执与锁不符，必须逐 DLL 有效且签名者为 Microsoft Corporation');
 return rows;
}
function stageMsvcRuntime(destination,archive,{staticAudit=false}={}){
 if(process.platform!=='win32'&&!staticAudit)throw Error('Mac 只能显式 staticAudit，不能称为 Windows 装配或签名通过');
 fs.mkdirSync(destination,{recursive:true});const changes=[];
 // Preflight every collision before writing any DLL; never downgrade an unknown/newer file.
 for(const row of archive.files){const file=path.join(destination,row.name);let beforeBytes=0,beforeSha256=null,beforeVersion=null;
  if(fs.existsSync(file)){if(fs.lstatSync(file).isSymbolicLink())throw Error('微软 DLL 目标不能是链接');const b=fs.readFileSync(file);beforeBytes=b.length;beforeSha256=sha(b);beforeVersion=fileVersion(b);if(compareVersions(beforeVersion,row.fileVersion)>0)throw Error('已有微软 DLL 更新，拒绝降级，请重新锁定整套运行库：'+file);}
  changes.push({name:row.name,beforeBytes,beforeSha256,beforeVersion,bytes:row.bytes,sha256:row.sha256,fileVersion:row.fileVersion,action:beforeSha256===row.sha256?'保留相同原件':'部署锁定原件'});
 }
 for(const row of archive.files){const file=path.join(destination,row.name);if(changes.find(r=>r.name===row.name).action!=='保留相同原件')fs.writeFileSync(file,row.bytesData);}
 fs.writeFileSync(path.join(destination,'LICENSE-msvc-runtime.txt'),archive.license);
 const signatures=staticAudit?null:verifyAuthenticode(destination,archive.lock);
 const receipt={schema:1,version:archive.lock.version,source:archive.lock.url,archiveSha256:archive.lock.sha256,signatures,authenticodeVerified:!staticAudit,staticAudit,changes,addedBytes:changes.reduce((s,r)=>s+r.bytes-r.beforeBytes,0)};
 fs.writeFileSync(path.join(destination,'msvc-runtime.json'),JSON.stringify(receipt,null,2)+'\n');return receipt;
}
function stageMsvcForTree(root,archive,options={}){
 const {parsePeImports}=require('./windows-pe-dependencies.cjs'),destinations=new Set();root=path.resolve(root);
 function visit(dir){for(const e of fs.readdirSync(dir,{withFileTypes:true})){const file=path.join(dir,e.name);if(e.isSymbolicLink())throw Error('运行库不允许链接：'+file);if(e.isDirectory())visit(file);else if(/\.(?:exe|dll|pyd|node)$/i.test(e.name)){
  const pe=parsePeImports(fs.readFileSync(file));
  if(!pe.dependencies.some(r=>/^(?:msvcp140|vcruntime140|concrt140|vcomp140|vcamp140|vccorlib140)/i.test(typeof r==='string'?r:r.name)))continue;
  if(pe.machine!==0x8664)throw Error('微软就近运行库只支持 x64，发现其他架构依赖：'+file);
  let host=dir;while(host!==root&&!fs.readdirSync(host).some(n=>/\.exe$/i.test(n)))host=path.dirname(host);
  if(!fs.readdirSync(host).some(n=>/\.exe$/i.test(n)))host=dir;
  destinations.add(host);
 }}}visit(root);
 return [...destinations].sort().map(dir=>{
  const receiptFile=path.join(dir,'msvc-runtime.json');
  if(fs.existsSync(receiptFile)){const receipt=JSON.parse(fs.readFileSync(receiptFile,'utf8'));if((options.staticAudit||receipt.authenticodeVerified)&&receipt.archiveSha256===archive.lock.sha256&&archive.files.every(r=>fs.existsSync(path.join(dir,r.name))&&sha(fs.readFileSync(path.join(dir,r.name)))===r.sha256)){if(!options.staticAudit)verifyAuthenticode(dir,archive.lock);return {directory:path.relative(root,dir).split(path.sep).join('/')||'.',...receipt};}}
  return {directory:path.relative(root,dir).split(path.sep).join('/')||'.',...stageMsvcRuntime(dir,archive,options)};
 });
}
function verifyMsvcTree(root,{staticAudit=process.platform!=='win32'}={}){
 const lock=runtimeLock(),receipts=[];
 function visit(dir){for(const e of fs.readdirSync(dir,{withFileTypes:true})){const file=path.join(dir,e.name);if(e.isSymbolicLink())throw Error('微软运行库检查拒绝链接');if(e.isDirectory())visit(file);else if(e.name==='msvc-runtime.json'){
  const receipt=JSON.parse(fs.readFileSync(file,'utf8'));if(receipt.archiveSha256!==lock.sha256)throw Error('微软运行库回执来源与当前锁不同');
  for(const row of lock.files)verifyBytes(fs.readFileSync(path.join(dir,row.name)),row);
  verifyBytes(fs.readFileSync(path.join(dir,'LICENSE-msvc-runtime.txt')),lock.licenseFile);
  const signatures=staticAudit?null:verifyAuthenticode(dir,lock);receipts.push({directory:path.relative(root,dir),authenticodeVerified:!staticAudit,signatures});
 }}}visit(root);return receipts;
}
module.exports={runtimeLock,validateLock,verifyBytes,zipMember,fileVersion,compareVersions,loadArchive,stageMsvcRuntime,stageMsvcForTree,verifyAuthenticode,verifyMsvcTree,validateSignatures};
