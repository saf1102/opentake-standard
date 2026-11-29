import {activeGeneralRuns} from '../general/runner.ts';
import {activeGeneralExports} from '../general/export.ts';
import {activeOpenScreenExports} from '../editor/openscreen-export.ts';
import {nativeRecordingBusy} from '../editor/openscreen-host.ts';
import {desktopHost,trackStorageRequest} from '../editor/storage-activity.ts';
import {scheduleStorageMaintenance} from '../editor/api/storage.ts';
import {handleSharedSettings} from './settings-api.ts';
import {checkCreationEnvironment} from './creation-tools.ts';
import {fontTransport} from '../font-runtime.ts';
import {upgradeApi} from './upgrade.ts';
import type {IncomingMessage,ServerResponse} from 'node:http';import {handleGeneralApi} from '../general/api.ts';import {bodyJson,sendJson} from '../http.ts';import {agentSettingsView,saveAgentSettings} from '../agent-settings.ts';import {handleEditorApi} from './openscreen-api.ts';
export async function standardApi(req:IncomingMessage,res:ServerResponse,next:()=>void){
 const url=new URL(req.url||'/','http://localhost');
 // The upstream editor addresses bundled assets at the origin root. Keep
 // those same-origin routes working in both dev and the packaged App.
 if (/^\/(wallpapers|cursors|wasm)(?:\/|$)/.test(url.pathname)) {res.writeHead(307,{Location:'/openscreen'+url.pathname+url.search});return res.end()}
 if(req.method==='GET'&&url.pathname.startsWith('/_opentake/fonts/')){
  try{const asset=fontTransport.asset(url.pathname);if(asset){res.writeHead(200,{'Content-Type':asset.contentType});return res.end(asset.body);}}
  catch{return sendJson(res,404,{error:'随包字体不可用'});}
 }
 if(!url.pathname.startsWith('/api/'))return next();
 // Vite only binds loopback. Reject cross-site writes to the local filesystem service.
 const origin=req.headers.origin;if(origin&&origin!==`http://${req.headers.host}`&&origin!==`https://${req.headers.host}`)return sendJson(res,403,{ok:false,error:'不接受跨站请求'});
 trackStorageRequest(req,res);if(process.platform==='darwin')scheduleStorageMaintenance();
 if(req.method==='GET'&&url.pathname==='/api/upgrade/activity'){
  const jobs=[];
  if(activeGeneralRuns())jobs.push('通用剪辑生成');
  if(activeGeneralExports())jobs.push('通用剪辑导出');
  if(activeOpenScreenExports())jobs.push('录屏工程导出');
  if(nativeRecordingBusy())jobs.push('屏幕录制');
  return sendJson(res,200,{jobs,writes:desktopHost().activeRequests});
 }
 try{if(req.method==='GET'&&url.pathname==='/api/environment')return sendJson(res,200,await checkCreationEnvironment());if(url.pathname.startsWith('/api/upgrade/'))return await upgradeApi(req,res);if(url.pathname.startsWith('/api/general/')){req.url=req.url!.slice('/api/general'.length);return await handleGeneralApi(req,res)}
 if(url.pathname.startsWith('/api/editor/')){if(await handleSharedSettings(req,res,url.pathname.slice('/api/editor/'.length).split('/').map(decodeURIComponent)))return;return await handleEditorApi(req,res);}
 if(url.pathname==='/api/agent-settings'){const result=req.method==='PUT'?await saveAgentSettings(await bodyJson(req)):req.method==='GET'?await agentSettingsView():undefined;if(result)return sendJson(res,200,{ok:true,result});}
 return sendJson(res,404,{ok:false,error:'Standard 没有这个接口'});
 }catch(e){if(!res.headersSent)sendJson(res,500,{ok:false,error:e instanceof Error?e.message:String(e)});else res.destroy()}
}
