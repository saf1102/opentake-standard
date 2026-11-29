import {menuDomGlobals,openModuleMenu,menuAgent,openAgentGroup} from './agent-menu-test-fixture.ts';
import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {fileURLToPath,pathToFileURL} from 'node:url';import {build} from 'esbuild';import {JSDOM} from 'jsdom';
const root=fileURLToPath(new URL('../',import.meta.url));
for (const platform of ['MacIntel','Win32']) test(`任务17：${platform} 工程选择器统一接入并保留完整选择语义`,async()=>{
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),'task17-picker-'));fs.symlinkSync(path.join(root,'node_modules'),path.join(temp,'node_modules'),'dir');
 const dom=new JSDOM('<div id="root"></div>',{url:'http://localhost'}),saved=new Map<string,PropertyDescriptor|undefined>();
 for(const [key,value] of Object.entries({...menuDomGlobals(dom),window:dom.window,document:dom.window.document,navigator:dom.window.navigator,IS_REACT_ACT_ENVIRONMENT:true,requestAnimationFrame:(fn:()=>void)=>setTimeout(fn,0)})){saved.set(key,Object.getOwnPropertyDescriptor(globalThis,key));Object.defineProperty(globalThis,key,{value,configurable:true,writable:true})}
 Object.defineProperty(dom.window.navigator,'platform',{value:platform,configurable:true});
 const oldFetch=globalThis.fetch;let app:any,claudeEnabled=true,connectionRequests=0;const picked:unknown[]=[];
 try {
  const outfile=path.join(temp,'harness.mjs');await build({stdin:{contents:`import React,{act} from 'react';import {createRoot} from 'react-dom/client';import {AgentPicker} from './src/general/AgentPicker';import {defaultAgentSettings} from './src/studio/agent-settings';export {act,createRoot,defaultAgentSettings};function View({onChange}){const [value,setValue]=React.useState();return <AgentPicker value={value} onChange={v=>{setValue(v);onChange(v)}}/>}export const picker=(onChange)=><View onChange={onChange}/>;`,resolveDir:root,loader:'tsx'},outfile,jsx:'automatic',bundle:true,platform:'node',format:'esm',packages:'external',logLevel:'silent'});
  const h=await import(pathToFileURL(outfile).href);const settings=h.defaultAgentSettings();
  globalThis.fetch=(async(input:any)=>{const url=String(input);let result:unknown;
   if(url.endsWith('/agent-settings'))result={settings,catalog:{models:[{id:'m',name:'模型M',efforts:['medium'],defaultEffort:'medium',isDefault:true}]},runs:[]};
   else if(url.endsWith('/agent-connections')){connectionRequests++;result={connections:[
    {id:'codex',name:'Codex',kind:'agent',mode:'cli',connected:true,enabled:true,cliInstalled:true,heavySupported:true,models:[]},
    {id:'claude',name:'Claude Code',kind:'agent',mode:'api',connected:true,enabled:claudeEnabled,cliInstalled:true,heavySupported:true,models:[]},
    {id:'kimi',name:'Kimi',kind:'agent',mode:'api',connected:true,enabled:true,cliInstalled:false,heavySupported:false,models:[]},
    {id:'deepseek',name:'DeepSeek',kind:'agent',mode:'api',connected:false,enabled:true,cliInstalled:false,heavySupported:false,models:[]},
   ]};}else throw Error('意外请求 '+url);
   return Response.json({ok:true,result});}) as typeof fetch;
  app=h.createRoot(document.getElementById('root'));await h.act(async()=>{app.render(h.picker((next:unknown)=>picked.push(next)));await new Promise(r=>setTimeout(r,5))});
  assert.ok(connectionRequests>0,'两个平台均读取统一接入');
  const model=document.querySelector<HTMLSelectElement>('select[aria-label="通用剪辑出片模型"]')!;
  assert.ok(model);assert.equal(model.disabled,false);
  await h.act(async()=>{model.value='m';model.dispatchEvent(new dom.window.Event('change',{bubbles:true}))});
  assert.deepEqual(picked.at(-1),{model:'m',effort:'medium'});
  await h.act(async()=>[...document.querySelectorAll('button')].find(b=>b.textContent==='跟随设置')!.click());
  assert.equal(picked.at(-1),undefined);
  await h.act(async()=>openModuleMenu());
  await h.act(async()=>openAgentGroup('kimi'));
  assert.match(document.body.textContent||'',/中国区 · 中国大陆直连/);
  assert.equal(menuAgent('kimi')?.getAttribute('aria-disabled'),'true');
  assert.equal(menuAgent('deepseek')?.getAttribute('aria-disabled'),'true');
  await h.act(async()=>openAgentGroup('claude'));
  {
   await h.act(async()=>menuAgent('claude')!.click());
   assert.deepEqual(picked.at(-1),{agent:'claude',model:'default',effort:'none'});
   claudeEnabled=false;await h.act(async()=>window.dispatchEvent(new dom.window.Event('opentake-connections-changed')));
   await h.act(async()=>openModuleMenu());
   await h.act(async()=>openAgentGroup('claude'));
   assert.equal(menuAgent('claude')?.getAttribute('aria-disabled'),'true');
  }
  assert.ok(connectionRequests>0);
  await h.act(async()=>{app.unmount();await new Promise(r=>setTimeout(r,20))});app=null;
 }finally{if(app)app.unmount();globalThis.fetch=oldFetch;dom.window.close();for(const [key,value] of saved){if(value)Object.defineProperty(globalThis,key,value);else delete (globalThis as any)[key]}fs.rmSync(temp,{recursive:true,force:true});}
});
