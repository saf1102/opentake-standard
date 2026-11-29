import {fakeNodeCli,linkFakeNodeCli} from './test-support/fake-cli.ts';
import type {IncomingMessage,ServerResponse} from 'node:http';
import {ROSTER_AGENTS,rosterExecutableCandidates} from './agent-roster.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {probeAcpAuthentication,createAuthProbeCache,AUTH_CONNECTED_TTL,AUTH_RETRY_TTL,probeAgentStatusCommand,acpSessionModelInfo} from './agent-auth-probe.ts';
import {getConnectionStatus,refreshAgentConnection,saveAgentConnection,getConnectionConfig,agentLoginArgs,type ConnectionDependencies} from './agent-connections.ts';
import {connectionReadyForFilm,connectionReadyForLight,AGENT_CONNECTION_IDS,agentAcpArgs,agentCliLoginArgs,connectionDefinition} from '../shared/agent-connections.ts';

test('ACP 只发 initialize 和 session/new：成功、auth_required、超时，结束清理空临时目录',async()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'opentake-acp-test-'));
 try{
  const script=path.join(root,'fake.mjs'),log=path.join(root,'requests.jsonl');
  fs.writeFileSync(script,`import fs from 'node:fs';import readline from 'node:readline';
const scenario=process.argv[2],log=process.argv[3];
readline.createInterface({input:process.stdin}).on('line',line=>{const request=JSON.parse(line);fs.appendFileSync(log,JSON.stringify({request,cwd:process.cwd(),files:fs.readdirSync(process.cwd())})+'\\n');if(scenario==='timeout')return;
 const result=request.method==='initialize'?{protocolVersion:1}:scenario==='success'?{sessionId:'fake-session'}:undefined;
 console.log(JSON.stringify({jsonrpc:'2.0',id:request.id,...(result?{result}:{error:{code:-32000,message:'Authentication required'}})}));});`);
  for(const [scenario,state] of [['success','connected'],['auth','needs-login'],['timeout','unknown']] as const){
   fs.writeFileSync(log,'');
   const result=await probeAcpAuthentication(process.execPath,[script,scenario,log],{tempRoot:root,timeoutMs:scenario==='timeout'?2000:5000});
   assert.equal(result.state,state);
   const requests=fs.readFileSync(log,'utf8').trim().split('\n').filter(Boolean).map(line=>JSON.parse(line));
   assert.deepEqual(requests.map(item=>item.request.method),scenario==='timeout'?['initialize']:['initialize','session/new']);
   for(const item of requests){assert.deepEqual(item.files,[]);assert.equal(fs.existsSync(item.cwd),false);}
   if(scenario!=='timeout')assert.deepEqual(requests[1].request.params.mcpServers,[]);
   assert.deepEqual(fs.readdirSync(root).sort(),['fake.mjs','requests.jsonl']);
  }
 }finally{fs.rmSync(root,{recursive:true,force:true});}
});

test('登录缓存：成功十分钟、失败十五秒；同家并发和强制刷新合为一次',async()=>{
 let now=0,calls=0;const cache=createAuthProbeCache(()=>now);
 const good=async()=>{calls++;return {state:'connected' as const,message:'已接通'}};
 await Promise.all(Array.from({length:20},()=>cache.check('kimi','v1',good,true)));assert.equal(calls,1);
 now=AUTH_CONNECTED_TTL-1;await cache.check('kimi','v1',good);assert.equal(calls,1);
 now=AUTH_CONNECTED_TTL;await cache.check('kimi','v1',good);assert.equal(calls,2);
 const bad=async()=>{calls++;return {state:'needs-login' as const,message:'还没登录'}};
 await cache.check('kimi','v2',bad);assert.equal(calls,3);
 now+=AUTH_RETRY_TTL-1;await cache.check('kimi','v2',bad);assert.equal(calls,3);
 now++;await cache.check('kimi','v2',bad);assert.equal(calls,4);
 await cache.check('codex','v1',good);assert.equal(calls,5,'另一家不共享状态');
});

test('配置变化仍不并发启动同一家，旧缓存不能用于新路径',async()=>{
 const cache=createAuthProbeCache();let release!:()=>void,calls=0;
 const first=cache.check('kimi','old',async()=>{calls++;await new Promise<void>(r=>{release=r});return {state:'connected',message:'旧路径'}});
 await Promise.resolve();const next=cache.check('kimi','new',async()=>{calls++;return {state:'needs-login',message:'新路径'}});
 await Promise.resolve();assert.equal(calls,1);release();await first;assert.equal((await next).state,'needs-login');assert.equal(calls,2);
});

test('自动接通 Kimi 可走通用 ACP 出片，单家刷新不检查其他 Agent，Claude 关闭时不执行探测',async()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'opentake-auto-auth-')),old=process.env.LINKREADER_CONNECTION_SETTINGS_FILE;
 process.env.LINKREADER_CONNECTION_SETTINGS_FILE=path.join(root,'connections.json');
 const calls:string[]=[],deps:ConnectionDependencies={detect:async id=>`/fixture/${id}`,cliTest:async id=>{calls.push(id);return {connected:true}}};
 try{
  const kimi=await getConnectionStatus('kimi',deps);assert.equal(kimi.connected,true);assert.equal(kimi.cliAuthState,'connected');assert.equal(kimi.cliLoginAvailable,true);assert.equal(connectionReadyForFilm(kimi),true);
  await getConnectionStatus('kimi',deps);assert.deepEqual(calls,['kimi']);await refreshAgentConnection('kimi',deps);assert.deepEqual(calls,['kimi','kimi']);
  const claude=await getConnectionStatus('claude',deps);assert.equal(claude.cliAuthState,'disabled');assert.equal(claude.cliAuthMessage,'已安装 · 默认不调用');assert.equal(claude.cliLoginAvailable,false);assert.deepEqual(calls,['kimi','kimi']);
  await saveAgentConnection('kimi',{mode:'api'},deps);assert.deepEqual(calls,['kimi','kimi'],'API 模式不启动 CLI');
  assert.deepEqual(agentLoginArgs('kimi'),['login']);assert.deepEqual(agentLoginArgs('codex'),['login']);assert.deepEqual(agentLoginArgs('claude'),['auth','login']);assert.deepEqual(agentLoginArgs('codebuddy'),[]);
 }finally{if(old===undefined)delete process.env.LINKREADER_CONNECTION_SETTINGS_FILE;else process.env.LINKREADER_CONNECTION_SETTINGS_FILE=old;fs.rmSync(root,{recursive:true,force:true});}
});

test('错误绑定 Claude 的路径、符号链接和硬链接不能作为其他 Agent 执行，自动发现也不读版本',async()=>{
 const {detectConnectionExecutable}=await import('./agent-connections.ts');
 const {isClaudeExecutable,rosterAgentStatus,ROSTER_AGENTS}=await import('./agent-roster.ts');
 const {defaultConnection}=await import('../shared/agent-connections.ts');
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'opentake-wrong-agent-'));
 const old=process.env.LINKREADER_CONNECTION_SETTINGS_FILE;
 process.env.LINKREADER_CONNECTION_SETTINGS_FILE=path.join(root,'connections.json');
 try{
  const marked=path.join(root,'started'),bin=path.join(root,'bin');fs.mkdirSync(bin);
  const claude=fakeNodeCli(path.join(bin,'claude'),`require('node:fs').writeFileSync(${JSON.stringify(marked)},'ran');process.exit(1)`);
  const ext=path.extname(claude),alias=path.join(bin,'kimi'+ext),hard=path.join(bin,'renamed'+ext);
  linkFakeNodeCli(claude,alias);linkFakeNodeCli(claude,hard,'hardlink');
  assert.equal(isClaudeExecutable(claude,{PATH:bin}),true);assert.equal(isClaudeExecutable(alias,{PATH:bin}),true);assert.equal(isClaudeExecutable(hard,{PATH:bin}),true);
  let versions=0;
  const roster=await rosterAgentStatus(ROSTER_AGENTS.find(a=>a.id==='kimi')!,{home:root,env:{PATH:bin},applicationDirs:[],version:async()=>{versions++;return 'must-not-run'}});
  assert.equal(roster.executable,undefined);assert.equal(versions,0);
  for(const id of ['kimi','minimax','codebuddy','deepseek','copilot','cursor','opencode','qwen','dreamina'] as const)for(const cliPath of [claude,alias,hard]){
   // The configured Claude path makes even a renamed hard link a known Claude executable.
   fs.writeFileSync(process.env.LINKREADER_CONNECTION_SETTINGS_FILE!,JSON.stringify({claude:{...defaultConnection('claude'),cliPath:claude},[id]:{...defaultConnection(id),cliPath}}));
   assert.equal(await detectConnectionExecutable(id),undefined,`${id}: ${path.basename(cliPath)}`);
   const view=await getConnectionStatus(id);assert.equal(view.cliInstalled,false);assert.equal(view.connected,false);
  }
  assert.equal(fs.existsSync(marked),false,'没有执行任何误绑程序');
 }finally{if(old===undefined)delete process.env.LINKREADER_CONNECTION_SETTINGS_FILE;else process.env.LINKREADER_CONNECTION_SETTINGS_FILE=old;fs.rmSync(root,{recursive:true,force:true});}
});


test('Windows PATH 中的命令与改名硬链接指向同一文件时拒绝误绑，内容相同的独立程序仍可用',async t=>{
 const {isClaudeExecutable}=await import('./agent-roster.ts');
 const {default:tools}=await import('./agent-installation.ts');
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'opentake-win-identity-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const bin=path.join(root,'bin');fs.mkdirSync(bin);
 const env={Path:[path.join(root,'unused'),bin].join(';')};
 for(const ext of ['.cmd','.bat','.ps1']){
  const original=path.join(bin,'claude'+ext),alias=path.join(root,'renamed'+ext),other=path.join(root,'independent'+ext);
  fs.writeFileSync(original,ext==='.ps1'?"Write-Output 'fixture'\r\n":"@echo fixture\r\n",{mode:0o755});
  fs.linkSync(original,alias);fs.copyFileSync(original,other);
  for(const file of [alias,other])assert.equal(tools.agentFileStatus(file,'win32'),'executable',file);
  assert.equal(isClaudeExecutable(alias,env,undefined,'win32'),true,ext);
  assert.equal(isClaudeExecutable(other,env,undefined,'win32'),false,ext);
 }
});

test('内置智能体无需 CLI，十二家外置智能体保留 ACP/登录命令；DeepSeek 用官方 ACP profile、不提供登录命令',()=>{
 assert.equal(AGENT_CONNECTION_IDS.length,13);
 for(const id of AGENT_CONNECTION_IDS){
  const def=connectionDefinition(id);
  if(id==='builtin'){assert.equal(def.heavySupported,true);assert.deepEqual(def.cliNames,[]);assert.deepEqual(agentAcpArgs(id),[]);assert.equal(agentCliLoginArgs(id),undefined);continue;}
  if(id==='deepseek'){assert.equal(def.heavySupported,true);assert.deepEqual(agentAcpArgs(id),['--profile','acp']);assert.equal(agentCliLoginArgs(id),undefined);continue;}
  assert.equal(def.heavySupported,true);
  assert.ok(agentCliLoginArgs(id));
  if(id!=='codex'&&id!=='claude')assert.ok(agentAcpArgs(id)?.length);
 }
 assert.deepEqual(agentAcpArgs('copilot'),['--acp','--stdio','--allow-all']);
 assert.deepEqual(agentAcpArgs('qwen'),['--acp','--approval-mode','yolo']);
 assert.deepEqual(agentAcpArgs('cursor'),['--force','acp']);
 assert.deepEqual(agentAcpArgs('codebuddy'),['--acp','--permission-mode','bypassPermissions']);
 assert.equal(agentAcpArgs('claude'),undefined,'Claude 保留现有适配，不能绕进 ACP');
});

test('ACP 模型目录保留默认项，缺目录跟随默认，兼容 configOptions',()=>{
 assert.deepEqual(acpSessionModelInfo({}),{models:[],acpModelSelection:false});
 assert.deepEqual(acpSessionModelInfo({models:{currentModelId:'model-a',availableModels:[{modelId:'model-a',name:'模型 A'},{modelId:'bad id',name:'bad'}]}}),{models:[{id:'model-a',name:'模型 A',isDefault:true}],acpModelSelection:true});
 assert.deepEqual(acpSessionModelInfo({configOptions:[{id:'model',category:'model',currentValue:'p/m',options:[{name:'provider',options:[{value:'p/m',name:'模型'}]}]}]}),{models:[{id:'p/m',name:'模型',isDefault:true}],acpModelSelection:true});
});

test('状态命令只返回归类；Cursor negative优先，OpenCode凭据列表不泄露账号',async()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'opentake-status-test-'));
 try{
  const executable=path.join(root,'fake-cli'+(process.platform==='win32'?'.exe':''));
  for(const [output,args,state] of [
   ['Logged in as private@example.com',['status'],'connected'],
   ['Not authenticated. Previously logged in as private@example.com',['status'],'needs-login'],
   ['Checking connection',['status'],'unknown'],
   ['provider-name OAuth\n└ 1 credentials',['auth','list'],'connected'],
   ['└ 0 credentials',['auth','list'],'needs-login'],
  ] as const){
   fakeNodeCli(executable,`console.log(${JSON.stringify(output)});`);const files=fs.readdirSync(root);
   const result=await probeAgentStatusCommand(executable,args,{tempRoot:root});
   assert.equal(result.state,state);assert.doesNotMatch(JSON.stringify(result),/private@example|provider-name/);
   assert.deepEqual(fs.readdirSync(root),files);
  }
 }finally{fs.rmSync(root,{recursive:true,force:true})}
});

test('轻活允许已接通的 ACP 命令行，但不允许断开/待适配和伪API出片',async()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'opentake-light-select-')),old=process.env.LINKREADER_CONNECTION_SETTINGS_FILE;
 process.env.LINKREADER_CONNECTION_SETTINGS_FILE=path.join(root,'connections.json');
 try{
  const view=await getConnectionStatus('kimi',{detect:async()=>'/fixture/kimi',cliTest:async()=>({connected:true})});
  assert.equal(connectionReadyForLight(view),true);assert.equal(connectionReadyForLight({...view,connected:false}),false);
  assert.equal(connectionReadyForFilm({...view,mode:'api'}),false);
  assert.equal(connectionReadyForLight({...view,id:'deepseek',heavySupported:false}),false);
 }finally{if(old===undefined)delete process.env.LINKREADER_CONNECTION_SETTINGS_FILE;else process.env.LINKREADER_CONNECTION_SETTINGS_FILE=old;fs.rmSync(root,{recursive:true,force:true})}
});


test('Kimi 带逗号的 thinking 模型在接入设置、模块设置和工程选择里原样往返',async()=>{
 const {parseAgentChoice,atomicAgentJson,readAgentSettings}=await import('./agent-settings.ts');
 const {defaultAgentSettings}=await import('../src/studio/agent-settings.ts');
 const {parseAgent}=await import('./general/store.ts');
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'opentake-model-comma-'));
 const oldConnections=process.env.LINKREADER_CONNECTION_SETTINGS_FILE,oldSettings=process.env.LINKREADER_AGENT_SETTINGS_FILE;
 process.env.LINKREADER_CONNECTION_SETTINGS_FILE=path.join(root,'connections.json');process.env.LINKREADER_AGENT_SETTINGS_FILE=path.join(root,'settings.json');
 try{
  const model='kimi-code/kimi-for-coding,thinking';
  const parsed=acpSessionModelInfo({models:{currentModelId:model,availableModels:[{modelId:model,name:'Kimi 思考'}]}});
  assert.equal(parsed.models[0]?.id,model);assert.equal(parsed.acpModelSelection,true);
  await saveAgentConnection('kimi',{model},{detect:async()=>undefined});
  assert.equal(getConnectionConfig('kimi').model,model);
  const choice={agent:'kimi' as const,model,effort:'medium'};
  assert.deepEqual(parseAgentChoice(choice),choice);assert.deepEqual(parseAgent(choice),choice);
  const settings=defaultAgentSettings();settings.modules.generalEditing=choice;
  atomicAgentJson(process.env.LINKREADER_AGENT_SETTINGS_FILE!,settings);
  assert.deepEqual(readAgentSettings().modules.generalEditing,choice);
  for(const bad of ['model;echo secret','model$(echo secret)','model\nsecret']){
   assert.throws(()=>parseAgentChoice({...choice,model:bad}));assert.throws(()=>parseAgent({...choice,model:bad}));
   await assert.rejects(saveAgentConnection('kimi',{model:bad},{detect:async()=>undefined}));
  }
 }finally{
  if(oldConnections===undefined)delete process.env.LINKREADER_CONNECTION_SETTINGS_FILE;else process.env.LINKREADER_CONNECTION_SETTINGS_FILE=oldConnections;
  if(oldSettings===undefined)delete process.env.LINKREADER_AGENT_SETTINGS_FILE;else process.env.LINKREADER_AGENT_SETTINGS_FILE=oldSettings;
  fs.rmSync(root,{recursive:true,force:true});
 }
});

test('运行时凭据拒绝立即清缓存并持久锁定；后台查询不解锁，重新检查和登录用一句话测试确认，匿名会话不能假恢复',async()=>{
 const {markAgentCredentialsRejected,onAgentCredentialsRejected,onAgentConnectionStatusChanged,testUnifiedConnection,completeAgentLogin}=await import('./agent-connections.ts');
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'opentake-auth-rejected-')),old=process.env.LINKREADER_CONNECTION_SETTINGS_FILE;
 process.env.LINKREADER_CONNECTION_SETTINGS_FILE=path.join(root,'connections.json');
 // 匿名会话总能打开（只开会话的探测永远成功）；只有一句话测试能看出真的能不能用。
 let plain=0,verified=0,events=0,loggedIn=true;
 const deps:ConnectionDependencies={detect:async id=>`/fixture/${id}`,cliTest:async(_id,_exe,verify)=>{if(verify){verified++;return {connected:loggedIn}}plain++;return {connected:true}}};
 const off=onAgentCredentialsRejected(id=>{assert.equal(id,'kimi');assert.ok(getConnectionConfig(id).authRejectedAt);events++});
 const statusEvents:{id:string;revision:number}[]=[];const offStatus=onAgentConnectionStatusChanged(event=>statusEvents.push(event));
 try{
  assert.equal((await getConnectionStatus('kimi',deps)).connected,true);assert.equal(verified,1,'第一次接通做一句话测试');
  assert.equal(getConnectionConfig('kimi').connected,true,'测试通过后记下已确认接通');
  await refreshAgentConnection('kimi',deps);assert.equal(verified,1,'确认过以后后台查询不再重复测试');
  markAgentCredentialsRejected('kimi','api');assert.equal(events,0,'旧API任务不污染当前CLI');
  markAgentCredentialsRejected('kimi','cli');assert.equal(events,1);markAgentCredentialsRejected('kimi','cli');assert.equal(events,1,'重复回调幂等');
  assert.equal(getConnectionConfig('kimi').connected,false);
  loggedIn=false;const before=verified;
  const background=await getConnectionStatus('kimi',deps);assert.equal(background.connected,false);assert.equal(background.cliAuthMessage,'还没登录');assert.equal(verified,before,'后台查询不探测');
  const refreshed=await refreshAgentConnection('kimi',deps);assert.equal(refreshed.connected,false);assert.equal(refreshed.cliAuthState,'needs-login');assert.equal(refreshed.cliLoginAvailable,true);assert.equal(verified,before+1,'重新检查做一句话测试');
  assert.equal((await testUnifiedConnection('kimi',deps)).ok,false,'匿名会话不能让测试连接通过');
  const persisted=JSON.parse(fs.readFileSync(process.env.LINKREADER_CONNECTION_SETTINGS_FILE!,'utf8'));assert.ok(persisted.kimi.authRejectedAt,'重启后保留拒绝证据');
  const revision=getConnectionConfig('kimi').revision;
  assert.equal((await completeAgentLogin('kimi',revision,deps)).connected,false);assert.ok(getConnectionConfig('kimi').authRejectedAt);
  loggedIn=true;assert.equal((await completeAgentLogin('kimi',revision,deps)).connected,true);assert.equal(getConnectionConfig('kimi').authRejectedAt,undefined);
  assert.ok(statusEvents.length>=3);assert.ok(statusEvents.at(-1)!.revision>statusEvents[0].revision);assert.deepEqual(Object.keys(statusEvents.at(-1)!).sort(),['id','revision']);
  markAgentCredentialsRejected('kimi','cli',0);assert.equal(getConnectionConfig('kimi').authRejectedAt,undefined,'迟到的旧任务不能撤销新登录');
  // 重新检查也能解锁：再被拒一次后，用户登录好了直接点「重新检查」。
  markAgentCredentialsRejected('kimi','cli');assert.ok(getConnectionConfig('kimi').authRejectedAt);
  const recovered=await refreshAgentConnection('kimi',deps);assert.equal(recovered.connected,true);assert.equal(getConnectionConfig('kimi').authRejectedAt,undefined);
 }finally{off();offStatus();if(old===undefined)delete process.env.LINKREADER_CONNECTION_SETTINGS_FILE;else process.env.LINKREADER_CONNECTION_SETTINGS_FILE=old;fs.rmSync(root,{recursive:true,force:true})}
});

test('运行中旧探测与旧登录完成都不能覆盖较新的凭据拒绝',async()=>{
 const {markAgentCredentialsRejected,completeAgentLogin}=await import('./agent-connections.ts');
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'opentake-auth-race-')),old=process.env.LINKREADER_CONNECTION_SETTINGS_FILE;
 process.env.LINKREADER_CONNECTION_SETTINGS_FILE=path.join(root,'connections.json');
 let release!:(value:{connected:boolean})=>void;
 const deps:ConnectionDependencies={detect:async()=>'/fixture/kimi',cliTest:()=>new Promise(resolve=>{release=resolve})};
 try{
  const pending=getConnectionStatus('kimi',deps);await new Promise(resolve=>setImmediate(resolve));
  markAgentCredentialsRejected('kimi','cli');release({connected:true});assert.equal((await pending).cliAuthState,'needs-login');
  const revision=getConnectionConfig('kimi').revision;
  const login=completeAgentLogin('kimi',revision,deps);await new Promise(resolve=>setImmediate(resolve));
  await saveAgentConnection('kimi',{model:'changed'},{detect:async()=>undefined});release({connected:true});assert.equal((await login).cliAuthState,'needs-login');
  assert.ok(getConnectionConfig('kimi').authRejectedAt);
 }finally{if(old===undefined)delete process.env.LINKREADER_CONNECTION_SETTINGS_FILE;else process.env.LINKREADER_CONNECTION_SETTINGS_FILE=old;fs.rmSync(root,{recursive:true,force:true})}
});

test('forget 使进行中的旧探测不能重新填满十分钟缓存',async()=>{
 const cache=createAuthProbeCache();let release!:()=>void,calls=0;
 const pending=cache.check('kimi','v1',async()=>{await new Promise<void>(resolve=>{release=resolve});return {state:'connected',message:'旧成功'}});
 await Promise.resolve();cache.forget('kimi');release();await pending;
 const current=await cache.check('kimi','v1',async()=>{calls++;return {state:'needs-login',message:'还没登录'}});
 assert.equal(calls,1);assert.equal(current.state,'needs-login');
});

test('Windows 五家的官方命令行目录只列公开的文件名，桌面安装根可从登记位置注入',()=>{
 const home='C:\\Users\\tester',env={USERPROFILE:home,Path:'C:\\other',LOCALAPPDATA:'C:\\Local'};
 const expected=[
  ['kimi','C:\\Users\\tester\\.kimi-code\\bin\\kimi.exe'],['minimax','C:\\Users\\tester\\.minimax-code\\mcode.cmd'],
  ['codebuddy','C:\\Local\\codebuddy\\bin\\codebuddy.exe'],['cursor','C:\\Local\\cursor-agent\\agent.ps1'],
  ['deepseek','D:\\custom\\深度\\resources\\runtime\\cli\\bin\\dsh.cmd'],
 ] as const;
 for(const [id,file] of expected){
  const agent=ROSTER_AGENTS.find(item=>item.id===id)!;
  const candidates=rosterExecutableCandidates(agent,{platform:'win32',home,env,installedRoots:['D:\\custom\\深度','relative'],applicationDirs:[]});
  assert(candidates.includes(file),id);assert(!candidates.some(path=>path.includes('Contents')||path.includes('relative')));
  if(id==='deepseek')assert(!candidates.includes(file.replace('.cmd','.exe')));
 }
});

test('统一列表重新查找只重读一次登录环境，随后刷新单家也跳过缓存', {skip:process.platform==='win32'},async()=>{
 const {handleAgentConnectionsApi}=await import('./agent-connections-api.ts');
 const {defaultConnection,AGENT_CONNECTION_IDS}=await import('../shared/agent-connections.ts');
 const home=fs.mkdtempSync(path.join(os.tmpdir(),'task57-refresh-'));
 const keys=['HOME','SHELL','PATH','LINKREADER_CONNECTION_SETTINGS_FILE','LINKREADER_AGENT_SETTINGS_FILE'] as const;
 const saved=Object.fromEntries(keys.map(key=>[key,process.env[key]]));
 try{
  const shell=path.join(home,'shell'),counter=path.join(home,'reads'),settings=path.join(home,'connections.json'),bin=path.join(home,'new');
  Object.assign(process.env,{HOME:home,SHELL:shell,PATH:'/bin',LINKREADER_CONNECTION_SETTINGS_FILE:settings,LINKREADER_AGENT_SETTINGS_FILE:path.join(home,'agents.json')});
  // Every other provider is pinned to a missing fixture. The only command run is the fake local CLI.
  fs.writeFileSync(settings,JSON.stringify(Object.fromEntries(AGENT_CONNECTION_IDS.map(id=>[id,{...defaultConnection(id),mode:'api',cliPath:id==='kimi'?'':path.join(home,'missing',id)}]))));
  const script=(dir:string)=>fs.writeFileSync(shell,"#!/bin/sh\nprintf x >> '"+counter+"'\nprintf '__CW_LOGIN_ENV_7B31__\\0PATH="+dir+":/bin\\0'\n",{mode:0o755});
  script(path.join(home,'old'));fs.mkdirSync(bin);fs.writeFileSync(path.join(bin,'kimi'),'#!/bin/sh\necho 1.2.3\n',{mode:0o755});
  const call=async(method:string,...parts:string[])=>{
   const req={method,headers:{},socket:{remoteAddress:'127.0.0.1'}} as IncomingMessage;
   let body='';const res={setHeader(){},end(value:string){body=value}};
   await handleAgentConnectionsApi(req,res as unknown as ServerResponse,['agent-connections',...parts],false);
   const payload=JSON.parse(body);assert.equal(payload.ok,true);return payload.result;
  };
  const kimiFound=(payload:{connections:{id:string;executable?:string}[]})=>payload.connections.find(item=>item.id==='kimi')?.executable;
  assert.equal(kimiFound(await call('GET')),undefined);
  script(bin);
  assert.equal(kimiFound(await call('GET')),undefined);
  assert.equal(kimiFound(await call('POST','recheck')),path.join(bin,'kimi'));
  assert.equal(fs.readFileSync(counter,'utf8'),'xx','十张卡只读一次登录环境');
  script(path.join(home,'newer'));
  assert.equal((await call('POST','kimi','recheck')).cliInstalled,false);
  assert.equal(fs.readFileSync(counter,'utf8'),'xxx');
 }finally{
  for(const key of keys){if(saved[key]===undefined)delete process.env[key];else process.env[key]=saved[key];}
  fs.rmSync(home,{recursive:true,force:true});
 }
});

test('CodeBuddy 登录探测与工程工作进程收到同一地区与 ACP 参数',async()=>{
 const {resolveAgentConnectionLaunch,agentRegionEnvironment}=await import('./agent-connections.ts');
 const {filmAgentArgs,startFilmAgent}=await import('./general/agent-adapter.ts');
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'opentake-region-'));
 const old=process.env.LINKREADER_CONNECTION_SETTINGS_FILE;
 try{
  const log=path.join(root,'calls.jsonl'),trace=path.join(root,'methods.log'),lifecycle=path.join(root,'stdio.log');
  const file=fakeNodeCli(path.join(root,'codebuddy'),`const fs=require('node:fs');
const record=event=>fs.appendFileSync(${JSON.stringify(lifecycle)},event+'\\n');
process.on('exit',code=>record('exit '+code));
process.on('uncaughtExceptionMonitor',error=>record(error.name));
process.stdin.on('end',()=>record('stdin EOF'));
fs.appendFileSync(${JSON.stringify(log)},JSON.stringify({args:process.argv.slice(2),region:process.env.CODEBUDDY_INTERNET_ENVIRONMENT})+'\\n');
require('node:readline').createInterface({input:process.stdin}).on('line',line=>{
 record('line first code point '+line.codePointAt(0));
 const m=JSON.parse(line),sessionId='fixture';
 fs.appendFileSync(${JSON.stringify(trace)},m.method+'\\n');
 if(m.method==='session/prompt')console.log(JSON.stringify({jsonrpc:'2.0',method:'session/update',params:{sessionId,update:{sessionUpdate:'agent_message_chunk',content:{type:'text',text:'完成'}}}}));
 const result=m.method==='initialize'?{protocolVersion:1}:m.method==='session/new'?{sessionId}:{stopReason:'end_turn'};
 console.log(JSON.stringify({jsonrpc:'2.0',id:m.id,result}));
});`);
  const args=['--acp','--permission-mode','bypassPermissions'];
  for(const region of [undefined,'ioa','']){
   process.env.LINKREADER_CONNECTION_SETTINGS_FILE=path.join(root,'settings-'+String(region));
   const discoveryEnv={PATH:process.env.PATH,...(process.platform==='win32'?{SystemRoot:process.env.SystemRoot}:{}),...(region===undefined?{}:{CODEBUDDY_INTERNET_ENVIRONMENT:region})};
   const deps={detect:async()=>file,discoveryEnv};
   fs.writeFileSync(log,'');fs.writeFileSync(trace,'');fs.writeFileSync(lifecycle,'');
   const methods=()=>fs.readFileSync(trace,'utf8').trim().split(/\s+/).filter(Boolean);
   const status=await refreshAgentConnection('codebuddy',deps);
   assert.equal(status.cliAuthState,'connected',`${status.cliAuthMessage}；假 CLI 已启动=${!!fs.statSync(log).size}，已收到 ${JSON.stringify(methods())}；进程记录 ${fs.readFileSync(lifecycle,'utf8').trim()}`);
   // 还没确认接通过时会多做一次一句话测试（session/prompt）；确认后只开会话。
   assert.deepEqual(methods().slice(0,2),['initialize','session/new']);assert.ok(methods().length===2||methods()[2]==='session/prompt'&&methods().length===3,JSON.stringify(methods()));
   const launch=await resolveAgentConnectionLaunch('codebuddy',undefined,deps);
   const agent={...launch,agent:'codebuddy' as const,effort:'medium'};
   const cli=filmAgentArgs(agent,{work:root,lastMessage:'',network:false,model:'default',effort:'medium'});
   const options={cwd:root,env:launch.env,projectRoot:root,prompt:'制作测试卡片',onEvent:()=>{}};
   assert.throws(()=>startFilmAgent(agent,cli,{...options,cwd:path.dirname(root)}),/工程目录/);
   const result=await startFilmAgent(agent,cli,options).done;
   assert.equal(result.code,0,result.stderr);
   assert.ok(methods().slice(2).includes('session/prompt'));
   assert.deepEqual(fs.readFileSync(log,'utf8').trim().split('\n').map(s=>JSON.parse(s)),Array(2).fill({args,region:region??'internal'}));
   assert.equal(discoveryEnv.CODEBUDDY_INTERNET_ENVIRONMENT,region);
   assert.deepEqual(agentRegionEnvironment('qwen',{}),{});
  }
 }finally{if(old===undefined)delete process.env.LINKREADER_CONNECTION_SETTINGS_FILE;else process.env.LINKREADER_CONNECTION_SETTINGS_FILE=old;fs.rmSync(root,{recursive:true,force:true});}
});

test('一句话测试：真回一句话才算接通；套餐不含不当成没登录；错误文字当回复也能识别',async()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'opentake-acp-verify-'));
 try{
  const script=path.join(root,'fake.mjs'),log=path.join(root,'requests.jsonl');
  fs.writeFileSync(script,`import fs from 'node:fs';import readline from 'node:readline';
const scenario=process.argv[2],log=process.argv[3];
const send=value=>console.log(JSON.stringify({jsonrpc:'2.0',...value}));
readline.createInterface({input:process.stdin}).on('line',line=>{const request=JSON.parse(line);fs.appendFileSync(log,JSON.stringify(request)+'\\n');
 if(request.method==='initialize')return send({id:request.id,result:{protocolVersion:1}});
 if(request.method==='session/new')return send({id:request.id,result:{sessionId:'s1'}});
 const say=text=>send({method:'session/update',params:{sessionId:'s1',update:{sessionUpdate:'agent_message_chunk',content:{type:'text',text}}}});
 if(scenario==='ok'){say('OK');return send({id:request.id,result:{stopReason:'end_turn'}});}
 if(scenario==='plan')return send({id:request.id,error:{code:-32000,message:'Authentication required: Your current subscription does not have access to Kimi Code right now. Upgrade your plan'}});
 if(scenario==='balance')return send({id:request.id,error:{code:-32603,message:'Internal error: MiniMax Code Runtime failed: insufficient balance (1008)'}});
 if(scenario==='login')return send({id:request.id,error:{code:-32000,message:'Authentication required'}});
 if(scenario==='text-plan'){say('当前套餐不包含 Qwen Code。升级到 Plus 或 Pro 即可开始编码。');return send({id:request.id,result:{stopReason:'end_turn'}});}
 if(scenario==='silent')return send({id:request.id,result:{stopReason:'end_turn'}});
});`);
  for(const [scenario,state,message,verified] of [
   ['ok','connected',/一句话测试通过/,true],
   ['plan','unknown',/订阅套餐不包含/,undefined],
   ['balance','unknown',/额度或余额已用完/,undefined],
   ['login','needs-login',/还没登录/,undefined],
   ['text-plan','unknown',/订阅套餐不包含/,undefined],
   ['silent','unknown',/没有正常回复/,undefined],
  ] as const){
   fs.writeFileSync(log,'');
   const result=await probeAcpAuthentication(process.execPath,[script,scenario,log],{tempRoot:root,timeoutMs:5000,verify:true});
   assert.equal(result.state,state,scenario);assert.match(result.message,message,scenario);assert.equal(result.verified,verified,scenario);
   assert.equal(result.blocked,scenario==='plan'||scenario==='balance'||scenario==='text-plan'?true:undefined,scenario+' blocked');
   const requests=fs.readFileSync(log,'utf8').trim().split('\n').map(line=>JSON.parse(line));
   assert.deepEqual(requests.map(item=>item.method),['initialize','session/new','session/prompt'],scenario);
   assert.equal(requests[2].params.prompt[0].text,'只回复 OK。');
  }
  fs.writeFileSync(log,'');
  const plain=await probeAcpAuthentication(process.execPath,[script,'ok',log],{tempRoot:root,timeoutMs:5000});
  assert.equal(plain.state,'connected');assert.equal(plain.verified,undefined,'不要求测试时只开会话');
  assert.deepEqual(fs.readFileSync(log,'utf8').trim().split('\n').map(line=>JSON.parse(line).method),['initialize','session/new']);
 }finally{fs.rmSync(root,{recursive:true,force:true});}
});

test('一句话测试查出套餐、余额问题：清掉旧的凭据被拒，原因留在卡片上；后台不反复测试，重新检查和登录成功后恢复',async()=>{
 const {markAgentCredentialsRejected,completeAgentLogin}=await import('./agent-connections.ts');
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'opentake-auth-blocked-')),old=process.env.LINKREADER_CONNECTION_SETTINGS_FILE;
 process.env.LINKREADER_CONNECTION_SETTINGS_FILE=path.join(root,'connections.json');
 let verified=0,state:'plan'|'ok'='plan';const reason='当前订阅套餐不包含这项服务或所选模型。请到服务商升级套餐，或在设置里改用 API 密钥、内置智能体。';
 const deps:ConnectionDependencies={detect:async id=>`/fixture/${id}`,cliTest:async(_id,_exe,verify)=>{if(!verify)return {connected:true};verified++;return state==='ok'?{connected:true}:{connected:false,blocked:reason}}};
 try{
  markAgentCredentialsRejected('kimi','cli');assert.ok(getConnectionConfig('kimi').authRejectedAt,'旧版本留下的凭据被拒');
  const refreshed=await refreshAgentConnection('kimi',deps);
  assert.equal(refreshed.connected,false);assert.equal(refreshed.cliAuthMessage,reason);assert.notEqual(refreshed.cliAuthState,'needs-login');
  assert.equal(getConnectionConfig('kimi').authRejectedAt,undefined);assert.equal(getConnectionConfig('kimi').blockedReason,reason);
  const before=verified;const background=await getConnectionStatus('kimi',deps);
  assert.equal(background.cliAuthMessage,reason);assert.equal(verified,before,'后台查询不反复测试');
  const login=await completeAgentLogin('kimi',getConnectionConfig('kimi').revision,deps);assert.equal(login.connected,false);assert.equal(login.blockedReason,reason);
  state='ok';const recovered=await refreshAgentConnection('kimi',deps);
  assert.equal(recovered.connected,true);assert.equal(getConnectionConfig('kimi').blockedReason,undefined);
 }finally{if(old===undefined)delete process.env.LINKREADER_CONNECTION_SETTINGS_FILE;else process.env.LINKREADER_CONNECTION_SETTINGS_FILE=old;fs.rmSync(root,{recursive:true,force:true})}
});
