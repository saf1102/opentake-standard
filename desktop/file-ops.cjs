const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');

// Existing callers are synchronous read/modify/write transactions. Bound Windows
// sharing-violation retries without yielding between reading and replacing JSON.
const waits=[15,30,50,90,140,220,250];
const sleeper=new Int32Array(new SharedArrayBuffer(4));
const sleepSync=ms=>Atomics.wait(sleeper,0,0,ms);
const lockMessage='文件被其他程序占用（常见是杀毒软件扫描），请稍后重试';
// One policy for sync transactions and async promotion. A monotonic clock bounds
// elapsed time; accumulated delays also bound injectable/no-op sleepers in tests.
function retryPolicy({platform=process.platform,timeoutMs=30000,now=()=>performance.now()}={}){
 if(!Number.isFinite(timeoutMs)||timeoutMs<0)throw new RangeError('重试时限必须是非负有限数');
 const started=now();let waited=0,attempt=0,original;
 const next=error=>{
  if(platform!=='win32'||!['EBUSY','EPERM','EACCES','ENOTEMPTY'].includes(error.code))throw error;
  original??=error;
  const remaining=timeoutMs-Math.max(now()-started,waited);
  if(remaining<=0){
   if(!original.message.includes(lockMessage))original.message+='；'+lockMessage;
   throw original;
  }
  const delay=Math.min(waits[Math.min(attempt++,waits.length-1)],remaining);
  waited+=delay;return delay;
 };
 next.check=()=>{if(original&&Math.max(now()-started,waited)>=timeoutMs){if(!original.message.includes(lockMessage))original.message+='；'+lockMessage;throw original;}};
 return next;
}
function retrySync(operation,platform=process.platform,sleep=sleepSync,options={}){
 const next=retryPolicy({...options,platform});
 for(;;){try{return operation()}catch(error){sleep(next(error));next.check();}}
}
async function retry(operation,options={}){
 const {sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms))}=options;
 const next=retryPolicy(options);
 for(;;){try{return await operation()}catch(error){await sleep(next(error));next.check();}}
}
function fileError(error,operation,target,extra={}){
 // Native rmSync's Windows error text can use the ANSI code page. Preserve the
 // original JS Unicode path rather than displaying that converted error string.
 const hint=error.message?.includes(lockMessage)?'；'+lockMessage:'';
 const result=new Error(`${operation}失败（${error.code||'UNKNOWN'}）：${target}${hint}`,{cause:error});
 Object.assign(result,{code:error.code,syscall:error.syscall,path:target},extra);
 return result;
}
function renameWithRetrySync(from,to,options={}){
 try{return retrySync(()=> (options.rename||fs.renameSync)(from,to),options.platform??process.platform,options.sleep??sleepSync,options)}catch(error){
  if((options.platform??process.platform)==='win32')throw error;
  throw fileError(error,'重命名',to,{source:from,dest:to});
 }
}
async function renameWithRetry(from,to,options={}){
 return retry(()=> (options.rename||fs.promises.rename)(from,to),options);
}
function atomicWriteFileSync(file,data,options={}){
 fs.mkdirSync(path.dirname(file),{recursive:true});
 const temp=`${file}.${process.pid}.${crypto.randomUUID()}.tmp`;
 try{
  fs.writeFileSync(temp,data,{...options,flag:'wx'});
  renameWithRetrySync(temp,file);
 }catch(error){
  // Do not delete the original or the recoverable new bytes when replacement
  // fails. In particular, cleanup must never mask the first write/rename error.
  const recoveryFile=fs.existsSync(temp)?temp:undefined;
  const wrapped=fileError(error,'保存文件',file,{recoveryFile});
  if(recoveryFile)wrapped.message+=`；未覆盖原文件，待恢复数据：${recoveryFile}`;
  throw wrapped;
 }
}
function atomicJsonSync(file,value,options={}){
 const {indent=2,...writeOptions}=options;
 return atomicWriteFileSync(file,JSON.stringify(value,null,indent),writeOptions);
}
function removeWithRetrySync(target,options={}){
 try{return retrySync(()=>{
  if(options.recursive)return fs.rmSync(target,{...options,maxRetries:0});
  try{return fs.unlinkSync(target)}catch(error){if(options.force&&error.code==='ENOENT')return;throw error}
 })}catch(error){throw fileError(error,'清理文件',target)}
}
function cleanupPathSync(target,options={}){
 try{removeWithRetrySync(target,{force:true,...options});return undefined}catch(error){
  // Cleanup is secondary. Keep the artifact and leave a diagnostic, while the
  // task's original error/completed output remains the authoritative result.
  console.warn(`[OpenTake cleanup] ${error.message}`);
  return error;
 }
}
module.exports={retry,retrySync,renameWithRetry,renameWithRetrySync,atomicWriteFileSync,atomicJsonSync,removeWithRetrySync,cleanupPathSync};
