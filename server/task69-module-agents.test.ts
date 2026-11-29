import {moduleAgentArgs} from './general/agent-adapter.ts';
import {fakeNodeCli} from './test-support/fake-cli.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {AGENT_MODULES,defaultAgentSettings,type AgentModule} from '../src/studio/agent-settings.ts';
import {defaultConnection,moduleAgentProblem,connectionDefinition,defaultEffortNote,type ConnectionView} from '../shared/agent-connections.ts';
import {screenAgentInfo} from '../shared/screen-agent.ts';
import {resolveAgent,runAgent} from './agent-runtime.ts';
import {readAgentSettings,saveModuleAgentChoice,recentAgentRuns} from './agent-settings.ts';

test('模块选择读取旧设置，仅未知智能体回到 Codex',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'task69-settings-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const file=path.join(dir,'settings.json');
 const old=process.env.LINKREADER_AGENT_SETTINGS_FILE;process.env.LINKREADER_AGENT_SETTINGS_FILE=file;
 t.after(()=>{if(old===undefined)delete process.env.LINKREADER_AGENT_SETTINGS_FILE;else process.env.LINKREADER_AGENT_SETTINGS_FILE=old});
 const settings=defaultAgentSettings();Object.assign(settings.modules.screenEditing,{agent:'retired-agent',model:'my-model'});
 fs.writeFileSync(file,JSON.stringify(settings));const restored=readAgentSettings();
 assert.equal(restored.modules.screenEditing.agent,'codex');assert.equal(restored.modules.screenEditing.model,'my-model');
 assert.equal(restored.modules.generalEditing.agent??'codex','codex');
});
test('录屏供应商和默认强度取自所选连接，命令行工作说明一致',()=>{
 const view:ConnectionView={...defaultConnection('kimi'),...connectionDefinition('kimi'),state:'connected',cliInstalled:true,connected:true,relay:false,models:[{id:'kimi-local',name:'Kimi local',isDefault:true}]};
 const snapshot=screenAgentInfo({agent:'kimi',model:'default',effort:'high'},view);
 assert.equal(snapshot.providerName,'Kimi');assert.equal(snapshot.model,'kimi-local');assert.equal(snapshot.effort,'none');
 assert.equal(snapshot.effortLabel,defaultEffortNote('kimi','Kimi'));
 assert.equal(moduleAgentProblem({...view,id:'builtin',mode:'api'},'topicResearch'),'这一项要命令行智能体');
 assert.equal(moduleAgentProblem({...view,mode:'api'},'screenEditing'),'这一项要命令行智能体');
});
test('逐个工作模块通过真实 stdio 假 ACP，核对目录、Schema、模型、强度、使用量和权限', {skip:!['darwin','win32'].includes(process.platform)},async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'task69-acp-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 for(const [key,file] of Object.entries({LINKREADER_AGENT_SETTINGS_FILE:'settings.json',LINKREADER_CONNECTION_SETTINGS_FILE:'connections.json'})){
  const old=process.env[key];process.env[key]=path.join(dir,file);
  t.after(()=>{if(old===undefined)delete process.env[key];else process.env[key]=old});
 }
 const log=path.join(dir,'prompts.jsonl');
 const cli=fakeNodeCli(path.join(dir,'fake-kimi'),`
import fs from 'node:fs';
import readline from 'node:readline';
if(process.argv.includes('--version')){console.log('kimi 1.0.0');process.exit(0)}
let model='one',thinking='medium',denied;
function configs(){return [{id:'m',category:'model',type:'select',currentValue:model,options:['one','two'].map(value=>({value,name:value}))},...(model==='two'?[{id:'thinking_level',type:'select',currentValue:thinking,options:['medium','high'].map(value=>({value,name:value}))}]:[])]}
let promptId, text;
const send=(id,result)=>console.log(JSON.stringify({jsonrpc:'2.0',id,result}));
readline.createInterface({input:process.stdin}).on('line',line=>{
 const r=JSON.parse(line);
 if(r.method==='initialize')send(r.id,{protocolVersion:1});
 if(r.method==='session/new')send(r.id,{sessionId:'fixture',configOptions:configs()});
 if(r.method==='session/set_config_option'){if(r.params.configId==='m')model=r.params.value;else if(r.params.configId==='thinking_level')thinking=r.params.value;send(r.id,{configOptions:configs()})}
 if(r.method==='session/prompt'){
  promptId=r.id;text=r.params.prompt[0].text;
  console.log(JSON.stringify({jsonrpc:'2.0',id:987,method:'fs/write_text_file',params:{sessionId:'fixture',path:process.cwd()+'/must-not-write',content:'x'}}));
 }
 if(r.id===987){
  denied=!!r.error;fs.appendFileSync(${JSON.stringify(log)},JSON.stringify({model,thinking,cwd:process.cwd(),denied,text})+'\\n');
  console.log(JSON.stringify({jsonrpc:'2.0',method:'session/update',params:{sessionId:'fixture',update:{sessionUpdate:'agent_message_chunk',content:{type:'text',text:'{"ok":true}'}}}}));
  send(promptId,{stopReason:'end_turn',usage:{inputTokens:4,outputTokens:2}});
 }
});`,true);
 fs.writeFileSync(process.env.LINKREADER_CONNECTION_SETTINGS_FILE!,JSON.stringify({kimi:{...defaultConnection('kimi'),connected:true,cliPath:cli}}));
 const {getConnectionStatus}=await import('./agent-connections.ts');
 const status=await getConnectionStatus('kimi');assert.equal(status.connected,true,status.cliAuthMessage+' / '+status.cliNotice);
 const settings=defaultAgentSettings();
 for(const module of ['roughcut','chapters','cardPlanning','halfDiagram','fullDiagram','brollPrompt','screenEditing','topicResearch','spokenScript','smallCard','captionTranslation'] as AgentModule[]){
  if(!AGENT_MODULES.some(m=>m.id===module))continue;
  await t.test(module,async()=>{
   const choice={agent:'kimi' as const,model:'two',effort:'high'};
   settings.modules[module]=await saveModuleAgentChoice(module,choice);assert.deepEqual(settings.modules[module],choice);
   const agent=await resolveAgent(module,settings);
   const work=path.join(dir,module);fs.mkdirSync(work);const output=path.join(work,'result.json'),schema=path.join(work,'schema.json');
   fs.writeFileSync(schema,'{"type":"object","required":["ok"]}');
   await runAgent(agent,['exec','--sandbox','read-only','-C',work,'--output-last-message',output,'--output-schema',schema,'--','module '+module],{timeout:5000});
   assert.deepEqual(JSON.parse(fs.readFileSync(output,'utf8')),{ok:true});
   const event=JSON.parse(fs.readFileSync(log,'utf8').trim().split('\n').at(-1)!);
   assert.equal(fs.realpathSync.native(event.cwd),fs.realpathSync.native(work));// Windows 上 8.3 短名（RUNNER~1）和长名是同一目录assert.equal(event.denied,true);
   assert.equal(event.model,'two');assert.equal(event.thinking,'high');assert.match(event.text,/JSON Schema/);assert.ok(event.text.includes('module '+module));
   const run=recentAgentRuns().find(r=>r.module===module)!;
   assert.equal(run.transport,'acp');assert.equal(run.reportedModel,'two');assert.equal(run.reportedEffort,'high');assert.equal(run.status,'completed');assert.equal(run.usage?.output,2);
  });
 }
 const normalized=await saveModuleAgentChoice('screenEditing',{agent:'kimi',model:'one',effort:'high'});
 assert.equal(normalized.effort,'none');assert.equal(readAgentSettings().modules.screenEditing.effort,'none');
});

test('模块在只读和工程可写状态都保留 ACP 权限询问',()=>{
 for(const readOnly of [true,false]){
  for(const id of ['doubao','cursor','copilot','opencode','qwen','codebuddy','antigravity'] as const){
   const args=moduleAgentArgs({agent:id,executable:id,model:'default',effort:'none',method:'cli'},{work:'/work',lastMessage:'/work/result',model:'default',effort:'none',network:false},readOnly);
   assert.ok(!args.some(arg=>/bypass|allow-all|skip-permissions|^yolo$|^--force$/.test(arg)),id);
  }
 }
});
