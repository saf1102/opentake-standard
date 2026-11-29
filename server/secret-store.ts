/** Shared OS-protected secrets. macOS identities remain unchanged; Windows uses CurrentUser DPAPI. */
import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import platform from './platform.ts';
import {atomicWriteFileSync,removeWithRetrySync} from './file-ops.ts';
export const dpapiScript=`$ErrorActionPreference='Stop'; Add-Type -AssemblyName System.Security;
$request=[Console]::In.ReadToEnd() | ConvertFrom-Json;
$bytes=[Convert]::FromBase64String($request.data); $entropy=[Text.Encoding]::UTF8.GetBytes($request.scope);
if($request.action -eq 'protect'){$result=[Security.Cryptography.ProtectedData]::Protect($bytes,$entropy,[Security.Cryptography.DataProtectionScope]::CurrentUser)}
else{$result=[Security.Cryptography.ProtectedData]::Unprotect($bytes,$entropy,[Security.Cryptography.DataProtectionScope]::CurrentUser)};
[Console]::Out.Write([Convert]::ToBase64String($result));`;
export type SecretRunner=typeof spawnSync;
export function dpapiTransform(action:'protect'|'unprotect',data:Buffer,scope:string,run:SecretRunner=spawnSync):Buffer{
 const exe=path.win32.join(process.env.SystemRoot||'C:\\Windows','System32','WindowsPowerShell','v1.0','powershell.exe');
 const result=run(exe,['-NoLogo','-NoProfile','-NonInteractive','-Command',dpapiScript],{input:JSON.stringify({action,scope,data:data.toString('base64')}),encoding:'utf8',windowsHide:true,timeout:15000,maxBuffer:65536,stdio:['pipe','pipe','ignore']});
 if(result.error||result.status!==0||!String(result.stdout).trim()||!/^[A-Za-z0-9+/]+={0,2}$/.test(String(result.stdout).trim()))throw Error('Windows 无法保护或读取此用户的密钥');
 return Buffer.from(String(result.stdout).trim(),'base64');
}
export function protectedSecretStore(options:{account:string;service:string;id:string;directory?:string;scope?:string;platform?:NodeJS.Platform;run?:SecretRunner}){
 const host=options.platform||process.platform,run=options.run||spawnSync;
 if(!/^[a-z][a-z0-9-]{0,40}$/.test(options.id))throw Error('密钥标识无效');
 const target=path.join(options.directory||path.join(platform.appDataRoot(), 'OpenTake', 'secrets'),options.id+'.dpapi'),scope=options.scope||'opentake.pro.'+options.service;
 const mac=(args:string[],input?:string)=>run('/usr/bin/security',args,{input,encoding:'utf8',timeout:15000,maxBuffer:65536,stdio:['pipe','pipe','ignore']});
 return {
  read():string{
   if(host==='win32')return fs.existsSync(target)?dpapiTransform('unprotect',fs.readFileSync(target),scope,run).toString('utf8'):'';
   if(host!=='darwin')throw Error('当前系统尚未适配密钥存储');
   const result=mac(['find-generic-password','-a',options.account,'-s',options.service,'-w']);
   if(result.status===44)return '';
   if(result.error||result.status!==0)throw Error('读不了本机钥匙串，请检查钥匙串访问权限');
   return String(result.stdout).trim();
  },
  write(key:string){
   if(!/^[A-Za-z0-9._~+\/-]{8,4096}={0,2}$/.test(key))throw Error('密钥格式不正确，请勿包含空格、换行或引号');
   if(host==='win32'){atomicWriteFileSync(target,dpapiTransform('protect',Buffer.from(key),scope,run),{mode:0o600});return;}
   if(host!=='darwin')throw Error('当前系统尚未适配密钥存储');
   const quote=(s:string)=>'"'+s.replace(/\\/g,'\\\\').replace(/"/g,'\\"')+'"';
   const result=mac(['-i'],`add-generic-password -U -a ${quote(options.account)} -s ${quote(options.service)} -w ${quote(key)}\n`);
   if(result.error||result.status!==0)throw Error('无法保存到本机钥匙串，请检查钥匙串访问权限');
  },
  remove(){
   if(host==='win32'){removeWithRetrySync(target,{force:true});return;}
   if(host!=='darwin')throw Error('当前系统尚未适配密钥存储');
   const result=mac(['delete-generic-password','-a',options.account,'-s',options.service]);
   if(result.error||![0,44].includes(result.status??-1))throw Error('无法删除本机钥匙串密钥');
  },
 };
}
