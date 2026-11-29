import {builtinPresets,type BuiltinProtocol} from '../../../shared/builtin-models';
import {AGENT_REGIONS,AGENT_REGION_LABELS,agentRegion,agentFilmUnavailableReason,connectionProtocol,deepseekCodexEndpoint,deepseekResponsesModel,DEEPSEEK_CODEX_URL,DEEPSEEK_CODEX_MODEL} from '../../../shared/agent-connections';
import {useEffect,useRef,useState} from 'react';
import {acceptConnection,refreshConnections,useConnections} from '../connection-store';
import {ConnectionActions,connectionLabel} from './ConnectionActions';
import {AgentMark} from './AgentMark';
import type {AgentId} from '../agent-marks';
import {Dialog,DialogContent,DialogDescription,DialogTitle} from '@/components/ui/dialog';
import {connectionRequest,connectionDefinition,isRelay,notifyConnectionsChanged,type ConnectionView,type ConnectionMode,type ConnectionModel,type ConnectionId} from '../connections';
import './connection-settings.css';
import {AgentConnectionDetails,AgentUsageTable} from './AgentConnectionDetails';
/** 账号登录要看套餐：套餐不含时登录也会成功，出片才被拒。接通时的一句话测试会查出来，这里先说清楚。 */
const PLAN_NOTES:Partial<Record<string,string>>={
 kimi:'账号登录要求你的 Kimi 套餐包含 Kimi Code。没有的话，可以改用 API 密钥，或在内置智能体里选 Kimi。',
 qwen:'会员账号要 Plus 或 Pro 才包含 Qwen Code。也可以在终端里选「千问AI平台」填 API 密钥，或在内置智能体里选通义千问（百炼）。',
};
const deepseekPreset={mode:'api' as const,baseUrl:DEEPSEEK_CODEX_URL,model:DEEPSEEK_CODEX_MODEL};
type Props={startWithDeepseek?:boolean;onOpenCodex?:()=>void;initialMode?:ConnectionMode;connection:ConnectionView;onChanged:(view:ConnectionView)=>void;onBusyChange?:(busy:boolean)=>void;onDirtyChange?:(dirty:boolean)=>void};
export function ConnectionEditor({connection,onChanged,onBusyChange,onDirtyChange,initialMode,startWithDeepseek,onOpenCodex}:Props){
 const [draft,setDraft]=useState({...connection,...(initialMode?{mode:initialMode}:{})}),[key,setKey]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[confirm,setConfirm]=useState(false),[accountBusy,setAccountBusy]=useState(false),[advanced,setAdvanced]=useState(false);
 const definition=connectionDefinition(connection.id);
 const editing=useRef(false);
 useEffect(()=>{if(!editing.current){setDraft(connection);setError('')}},[connection]);
 useEffect(()=>{
  if(startWithDeepseek)setDraft(value=>({...value,...deepseekPreset,models:deepseekCodexEndpoint('codex',value.baseUrl)?value.models:[]}));
  else if(initialMode)setDraft(value=>({...value,mode:initialMode}));
 },[initialMode,connection.id,startWithDeepseek]);
 const deepseekViaCodex=deepseekCodexEndpoint(connection.id,draft.baseUrl);
 const editedFields=key!==''||(['enabled','baseUrl','model','cliPath','format','profileName'] as const).some(field=>draft[field]!==connection[field]);
 const dirty=editedFields||draft.mode!==connection.mode;
 editing.current=dirty;
 useEffect(()=>{onDirtyChange?.(dirty);return ()=>onDirtyChange?.(false)},[dirty,onDirtyChange]);
 useEffect(()=>{onBusyChange?.(busy||accountBusy);return ()=>onBusyChange?.(false)},[busy,accountBusy,onBusyChange]);
 const act=async(work:()=>Promise<void>)=>{setBusy(true);setError('');try{await work()}catch(e){setError(e instanceof Error?e.message:'接入操作失败')}finally{setBusy(false)}};
 const save=async(value=draft,confirmSubscriptionRisk=false)=>{const next=await connectionRequest<ConnectionView>(connection.id,'PUT',{...(connection.id==='builtin'?{profileId:value.profileId,profileName:value.profileName,format:value.format}:{}),mode:value.mode,enabled:value.enabled,baseUrl:value.baseUrl,model:value.model,...(value.cliPath!==connection.cliPath?{cliPath:value.cliPath}:{}),...(key?{apiKey:key}:{}),...(confirmSubscriptionRisk?{confirmSubscriptionRisk:true}:{})});editing.current=false;setDraft(next);onChanged(next);setKey('');notifyConnectionsChanged(next);return next;};
 const enable=(enabled:boolean)=>{if(enabled&&draft.mode==='cli'){setConfirm(true);return;}void act(async()=>{await save({...draft,enabled})});};
 const mode=(value:ConnectionMode)=>{if(value==='cli'&&connection.id==='claude'&&draft.enabled){setDraft(d=>({...d,mode:value,enabled:false}));setConfirm(true);}else setDraft(d=>({...d,mode:value}));};
 const checkButton=<button type="button" className={connection.id==='builtin'?'connection-builtin-primary':undefined} disabled={busy||accountBusy||(draft.mode==='cli'&&(!draft.enabled||connection.cliAuthState==='pending'))||(draft.mode==='api'&&(!!definition.apiReason||(!connection.hasKey&&!key.trim())))} title={draft.mode==='api'&&!connection.hasKey&&!key.trim()?'先填入 API 密钥':undefined} onClick={()=>void act(async()=>{await save();const result=await connectionRequest<{ok:boolean;error?:string;connection:ConnectionView}>(`${connection.id}/test`,'POST',{});onChanged(result.connection);notifyConnectionsChanged(result.connection);if(!result.ok)setError(result.error||'连接失败')})}>{busy?'正在处理…':draft.mode==='cli'?'重新检查':'测试连接'}</button>;
 const harness=connection.id==='deepseek'&&draft.mode==='cli';
 const harnessModels=connection.mode==='cli'&&!key?draft.models:[];
 const keyField=<><label htmlFor={`connection-${connection.id}-key`}>{harness?'DeepSeek API 密钥（可选）':'密钥'}</label><div className="connection-key"><input id={`connection-${connection.id}-key`} type="password" autoComplete="new-password" value={key} placeholder={draft.hasKey?'已存在系统钥匙串 · 留空不修改':'只保存在系统钥匙串'} disabled={busy} onChange={e=>setKey(e.target.value)}/>{draft.hasKey&&<button type="button" disabled={busy} onClick={()=>void act(async()=>{const next=await connectionRequest<ConnectionView>(`${connection.id}/key`,'DELETE');setKey('');setDraft(d=>({...d,hasKey:false}));onChanged(next);notifyConnectionsChanged(next)})}>删除密钥</button>}</div></>;
 const compactAccount=connection.kind==='agent'&&draft.mode==='cli'&&connection.connected&&!initialMode;
 return <div className={`connection-editor${compactAccount?' connection-editor-account':''}`} aria-busy={busy||accountBusy}>
  {draft.mode==='cli'&&connection.kind==='agent'&&<AgentConnectionDetails connection={connection} disabled={busy||dirty} showRecheck={false} onChanged={onChanged} onBusyChange={setAccountBusy}/>}
  {compactAccount&&<button type="button" className="connection-advanced-toggle" disabled={accountBusy} aria-expanded={advanced} onClick={()=>setAdvanced(value=>!value)}>更多连接设置{advanced?' ▴':' ▾'}</button>}
  <div hidden={compactAccount&&!advanced} inert={accountBusy}>
  {connection.id==='claude'&&<div className="connection-toggle"><b>允许 OpenTake 调用 Claude Code</b><label><span>{draft.enabled?'已打开':'已关闭 · 默认'}</span><input aria-label="允许 OpenTake 调用 Claude Code" role="switch" type="checkbox" checked={draft.enabled} disabled={busy} onChange={e=>enable(e.target.checked)}/></label></div>}
  {connection.id!=='builtin'&&<div className="connection-segments" role="group" aria-label="连接方式"><button type="button" aria-pressed={draft.mode==='cli'} disabled={busy||!definition.cliNames.length} title={definition.cliReason} onClick={()=>mode('cli')}>{connection.id==='deepseek'?'DeepSeek Harness':'命令行 · 账号登录'}{connection.id==='claude'&&<small>有封号风险</small>}</button><button type="button" aria-pressed={draft.mode==='api'} disabled={busy} onClick={()=>mode('api')}>API 密钥</button></div>}
  {draft.mode==='api'?<>
   {connection.id==='builtin'&&<>
    <p className="connection-note">通用剪辑、录屏编辑和字幕翻译可用。请选择支持看图和工具调用的模型。选择一个服务商会填入官方地址和推荐模型。测试将发送一张小图。 <a href="/builtin-agent-notices.txt" target="_blank" rel="noreferrer">开源许可</a></p>
    <div className="connection-fields">
     <label htmlFor="builtin-profile">当前配置</label><div className="connection-model"><select id="builtin-profile" disabled={busy||dirty} value={draft.profileId} onChange={e=>{const id=e.target.value;void act(async()=>{const next=await connectionRequest<ConnectionView>('builtin/profiles','POST',id==='new'?{}:{id});setDraft(next);setKey('');onChanged(next);notifyConnectionsChanged(next)})}}>{connection.profiles?.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}<option value="new">＋ 添加模型配置</option></select></div>
     <label htmlFor="builtin-name">名称</label><input id="builtin-name" value={draft.profileName||''} maxLength={80} disabled={busy} onChange={e=>setDraft({...draft,profileName:e.target.value})}/>
     <label htmlFor="builtin-format">接口格式</label><select id="builtin-format" value={draft.format||'auto'} disabled={busy} onChange={e=>setDraft({...draft,format:e.target.value as BuiltinProtocol})}><option value="auto">按地址自动判断</option><option value="chat">OpenAI Chat Completions</option><option value="responses">OpenAI Responses</option><option value="anthropic">Anthropic Messages</option></select>
    </div>
    <div className="connection-actions" role="group" aria-label="填入官方地址">{builtinPresets.map(p=><button type="button" key={p.name} disabled={busy} onClick={()=>{setKey('');setDraft({...draft,baseUrl:p.baseUrl,model:p.model,profileName:p.name,format:'auto',models:[]})}}>{p.name}</button>)}</div>
   </>}
   <div className="connection-fields"><label htmlFor={`connection-${connection.id}-url`}>接口地址</label><input id={`connection-${connection.id}-url`} value={draft.baseUrl} placeholder="https://api.example.com/v1" disabled={busy} onChange={e=>setDraft(d=>({...d,baseUrl:e.target.value}))}/>
    {keyField}
    <><label htmlFor={`connection-${connection.id}-model`}>模型</label><div className="connection-model">{draft.models.length?<select id={`connection-${connection.id}-model`} disabled={busy} value={draft.model} onChange={e=>setDraft(d=>({...d,model:e.target.value}))}><option value="default">{deepseekViaCodex?'跟随 DeepSeek 推荐模型':`跟随 ${connection.name} 默认`}</option>{draft.model!=='default'&&!draft.models.some(m=>m.id===draft.model)&&<option value={draft.model}>{draft.model} · 已不可用，请重新选择</option>}{draft.models.map(model=><option key={model.id} value={model.id} disabled={deepseekViaCodex&&!deepseekResponsesModel(model.id)}>{model.name}{deepseekViaCodex&&!deepseekResponsesModel(model.id)?' · 不支持 Codex 协议':''}</option>)}</select>:<input id={`connection-${connection.id}-model`} disabled={busy} value={draft.model} placeholder="default：跟随默认，或填写模型名称" onChange={e=>setDraft(d=>({...d,model:e.target.value}))}/>}<button type="button" disabled={busy||!!definition.apiReason} onClick={()=>void act(async()=>{const saved=await save();const models=await connectionRequest<ConnectionModel[]>(`${connection.id}/models`,'POST',{});onChanged({...saved,models})})}>读取模型</button></div></>
   </div>
   {connection.id==='codex'&&!deepseekViaCodex&&<p className="connection-note">用 DeepSeek？<button type="button" disabled={busy} onClick={()=>setDraft(d=>({...d,...deepseekPreset,models:[]}))}>填入官方地址</button></p>}
   {deepseekViaCodex&&<p className="connection-note">这是 DeepSeek 官方 Responses 接口。推荐 {DEEPSEEK_CODEX_MODEL}。填入 DeepSeek 密钥后测试连接。</p>}
   {connection.id==='deepseek'&&<p className="connection-note">当前 API 接口用于纯文字。要用这把密钥出片，可以<a href={connection.installPage||definition.page} target="_blank" rel="noreferrer">安装 DeepSeek Harness</a>并切换到命令行，或{onOpenCodex?<button type="button" disabled={busy||editedFields} title={editedFields?'请先保存当前修改':undefined} onClick={onOpenCodex}>去 Codex 填 DeepSeek 地址</button>:'在 Codex 卡片填 DeepSeek 地址'}。</p>}
   {!deepseekViaCodex&&isRelay(connection.id,draft.baseUrl)&&<p className="connection-warning" role="note">你填的是中转站地址：密钥和发给模型的内容都会经过这家中转站，请选可信的服务商。它要兼容 {connectionProtocol(connection.id,draft.baseUrl)} 接口格式。测试通过后即可使用。</p>}
   {connection.kind==='agent'&&!definition.apiReason&&<p className="connection-note">测试可能发送一次极短请求，服务商可能计费。</p>}
   {definition.apiReason&&<p className="connection-warning">待适配：{definition.apiReason}</p>}
  </>:<><div className="connection-fields"><label htmlFor={`connection-${connection.id}-cli`}>命令行</label><input id={`connection-${connection.id}-cli`} value={draft.cliPath} placeholder={connection.executable||'留空自动检测命令行'} disabled={busy} onChange={e=>setDraft(d=>({...d,cliPath:e.target.value}))}/></div>{connection.cliPath&&<button type="button" disabled={busy||dirty} onClick={()=>void act(async()=>{const next=await connectionRequest<ConnectionView>(connection.id,'PUT',{cliPath:''});setDraft(next);onChanged(next);notifyConnectionsChanged(next)})}>改回自动查找</button>}<p className="connection-note">{connection.cliInstalled?'本机已找到命令行':'本机还没有找到命令行'} · <a href={connection.installPage||definition.page} target="_blank" rel="noreferrer">官方安装说明 ↗</a></p>
   {PLAN_NOTES[connection.id]&&<p className="connection-note">{PLAN_NOTES[connection.id]}</p>}
   {harness&&<>
    <div className="connection-fields">{keyField}
     <label htmlFor="connection-deepseek-harness-model">出片模型</label>
     <select id="connection-deepseek-harness-model" value={draft.model} disabled={busy} onChange={e=>setDraft(d=>({...d,model:e.target.value}))}>
      <option value="default">跟随 Harness 默认模型</option>
      {draft.model!=='default'&&!harnessModels.some(m=>m.id===draft.model)&&<option value={draft.model} disabled>{draft.model} · 请重新选择</option>}
      {harnessModels.map(model=><option key={model.id} value={model.id}>{model.name}</option>)}
     </select>
    </div>
    <p className="connection-note">已登录 Harness 桌面版可直接用账号出片。保存密钥后优先用密钥。重新检查会发送一条极短请求，并更新可选模型。</p>
   </>}{connection.cliAuthState==='pending'&&<p className="connection-warning">{connection.cliAuthMessage||definition.cliReason} <button type="button" onClick={()=>mode('api')}>改用 API 密钥</button></p>}</>}
  {(draft.mode==='cli'||connection.workBuddyNeedsCli)&&connection.kind==='agent'&&!dirty&&<ConnectionActions connection={connection} showRecheck={false} onConfigure={value=>{if(value)mode(value)}}/>}
  <div className="connection-actions"><button type="button" disabled={busy} onClick={()=>void act(async()=>{await save()})}>保存接入</button>{!compactAccount&&checkButton}<span role="status" className={connection.connected&&!dirty?'connection-ok':''}>{dirty?'配置已修改，请保存并重新测试':draft.mode==='cli'?(connection.workBuddyNeedsCli||harness?'':connection.cliAuthMessage||connection.message||'尚未测试连接'):connection.message||(connection.hasKey?'已保存密钥，还没测试连接':'还没填密钥')}</span></div>
  {connection.id!=='builtin'&&draft.mode==='api'&&!definition.apiReason&&connection.kind==='agent'&&<p className={connection.cliInstalled?'connection-note':'connection-warning'} role="note">{connection.cliInstalled
   ?`本机已找到 ${connection.name} 命令行。${connection.id==='codex'||connection.id==='claude'?'':connection.id==='deepseek'?'出片请切换到命令行，运行时使用已保存的密钥或 Harness 账号。':'出片请切换到命令行并登录。'}`
   :<>{connection.cliNotice||`本机没找到 ${connection.name} 命令行。`}只填密钥只能做轻活，出片要先装好命令行。 <a href={connection.installPage||definition.page} target="_blank" rel="noreferrer">官方安装说明 ↗</a></>}</p>}
  {error&&!compactAccount&&<p role="alert" className="connection-warning">{error}</p>}
  </div>
  {compactAccount&&<><div className="connection-actions">{checkButton}</div>{error&&<p role="alert" className="connection-warning">{error}</p>}</>}
  <Dialog open={confirm} onOpenChange={setConfirm}><DialogContent className="connection-risk-dialog"><DialogTitle>允许 OpenTake 调用 Claude Code？</DialogTitle><DialogDescription>你选的是「命令行 · 账号登录」。如果这台电脑上的 Claude Code 登录的是订阅账号（Pro / Max），第三方软件自动调用可能违反 Anthropic 规则，有封号风险。</DialogDescription><p className="connection-warning">推荐改用 API 密钥按量付费。只有你在模块里选择 Claude Code，OpenTake 才会调用它；随时可以关闭。</p><div className="connection-actions"><button onClick={()=>setConfirm(false)}>取消</button><button onClick={()=>{setConfirm(false);void act(async()=>{await save({...draft,enabled:true,mode:'cli'},true)})}}>我了解风险，仍用账号登录</button><button className="connection-primary" onClick={()=>{setConfirm(false);setDraft(d=>({...d,mode:'api'}));void act(async()=>{await save({...draft,enabled:true,mode:'api'})})}}>改用 API 密钥</button></div></DialogContent></Dialog>
 </div>;
}
export function ConnectionList({kind='agent',onDirtyChange,onBusyChange,initialAgent,initialMode}:{kind?:'agent'|'service';initialAgent?:ConnectionId;initialMode?:ConnectionMode;onDirtyChange?:(dirty:boolean)=>void;onBusyChange?:(busy:boolean)=>void}={}){
 const shared=useConnections(),connections=shared.connections.filter(item=>item.kind===kind);
 const [open,setOpen]=useState<string>(initialAgent||''),[editorMode,setEditorMode]=useState<ConnectionMode|undefined>(initialMode),[dirty,setDirty]=useState(false),[busy,setBusy]=useState(false),[tab,setTab]=useState<'connections'|'usage'>('connections');
 const [copyState,setCopyState]=useState<'idle'|'loading'|'copied'|'manual'|'error'>('idle');
 const [manualReport,setManualReport]=useState('');
 const [startWithDeepseek,setStartWithDeepseek]=useState(false);
 async function copyDiagnostics(){
  setCopyState('loading');
  setManualReport('');
  try{
   const report=await connectionRequest<string>('diagnostics');
   try{await navigator.clipboard.writeText(report);setCopyState('copied');}
   catch{setManualReport(report);setCopyState('manual');}
  }catch{setCopyState('error');}
 }
 useEffect(()=>{void refreshConnections()},[kind]);
 useEffect(()=>{if(initialAgent){setStartWithDeepseek(false);setOpen(initialAgent);setEditorMode(initialMode);setTab('connections')}},[initialAgent,initialMode]);
 useEffect(()=>{if(open&&connections.length)requestAnimationFrame(()=>document.getElementById(`connection-row-${open}`)?.scrollIntoView?.({block:'nearest'}))},[open,connections.length]);
 useEffect(()=>{onDirtyChange?.(dirty);return ()=>onDirtyChange?.(false)},[dirty,onDirtyChange]);useEffect(()=>{onBusyChange?.(busy);return ()=>onBusyChange?.(false)},[busy,onBusyChange]);
 const configure=(id:ConnectionId,mode?:'api')=>{if(busy||(dirty&&open!==id))return;setStartWithDeepseek(false);setOpen(id);setEditorMode(mode)};
 const prominent=(item:ConnectionView)=>kind!=='agent'||item.id==='builtin'||item.workBuddyNeedsCli||item.cliInstalled||item.connected||item.hasKey||item.id===open||!!shared.waiting[item.id];
 const renderRow=(item:ConnectionView)=><div id={`connection-row-${item.id}`} className={`connection-row${shared.waiting[item.id]?' is-waiting':''}`} key={item.id}>
 <AgentMark id={item.id as AgentId}/><div className="connection-summary"><div><b>{item.name}</b><span className={`connection-pill${item.filmOutdated?' connection-wait-copy':item.connected?' connection-ok':shared.waiting[item.id]?' connection-wait-copy':''}`}>{item.filmOutdated?'需要升级':connectionLabel(item,shared.waiting[item.id])}</span></div><p className="connection-note">{item.id==='builtin'?'只填一个模型密钥就能出片，不用装命令行':shared.waiting[item.id]?`终端已打开，在里面登录 ${item.name}`:item.mode==='api'?`API 密钥 · ${item.relay?'中转站':'官方'}${item.kind==='agent'&&!item.apiReason&&!item.cliInstalled?' · 只能做轻活，出片要装命令行':''}`:item.cliInstalled?`命令行${item.cliVersion?' '+item.cliVersion:''}${item.cliAuthState==='connected'?(item.id==='deepseek'?'':' · '+item.name+' 账号'):''}`:item.workBuddyNeedsCli?'待安装独立命令行':'没找到命令行'}</p>{(item.filmUnavailableReason||agentFilmUnavailableReason(item.id))&&<p className="connection-note" style={{color:'#9869dc'}}>{item.filmUnavailableReason||agentFilmUnavailableReason(item.id)}</p>}{item.filmOutdated&&item.cliVersion&&item.filmMinimumVersion&&open!==item.id&&<p className="connection-outdated-summary">{item.cliVersion} 太旧，需要 {item.filmMinimumVersion} 以上才能出片</p>}</div>
 <div className="connection-row-actions">{kind==='agent'&&open!==item.id&&<ConnectionActions connection={item} disabled={busy||dirty} onConfigure={mode=>configure(item.id,mode)}/>}<button type="button" disabled={busy||(dirty&&open!==item.id)} aria-expanded={open===item.id} aria-controls={`connection-editor-${item.id}`} onClick={()=>{if(!dirty){setStartWithDeepseek(false);setOpen(open===item.id?'':item.id);setEditorMode(undefined)}}}>{open===item.id?'收起':'连接设置'}</button></div>
 {open===item.id&&<div id={`connection-editor-${item.id}`} className="connection-editor-slot"><ConnectionEditor key={item.id} initialMode={editorMode} startWithDeepseek={item.id==='codex'&&startWithDeepseek} onOpenCodex={()=>{setStartWithDeepseek(true);setEditorMode('api');setOpen('codex')}} connection={item} onDirtyChange={setDirty} onBusyChange={setBusy} onChanged={next=>{acceptConnection(next);setDirty(false)}}/></div>}</div>;
 // 智能体分「中国区」「非中国区」两栏；内置智能体不归栏，放最前（S先生 2026-11-28）。
 const regionOrder=Object.keys(AGENT_REGIONS);
 const byRegion=(items:ConnectionView[])=>{
  if(kind!=='agent')return <div className="connection-list">{items.map(renderRow)}</div>;
  const loose=items.filter(item=>!agentRegion(item.id));
  const groups=(['cn','global'] as const).map(region=>[region,items.filter(item=>agentRegion(item.id)===region).sort((a,b)=>regionOrder.indexOf(a.id)-regionOrder.indexOf(b.id))] as const).filter(([,list])=>list.length);
  return <>{loose.length>0&&<div className="connection-list">{loose.map(renderRow)}</div>}{groups.map(([region,list])=><div className="connection-region" key={region}><h3>{AGENT_REGION_LABELS[region].title}<span>{AGENT_REGION_LABELS[region].note}</span></h3><div className="connection-list">{list.map(renderRow)}</div></div>)}</>;
 };
 return <section className="unified-connections"><div className="connection-list-heading"><h2>{kind==='agent'?'已接入的 Agent':'账号与服务接入'}</h2>{kind==='agent'?<div className="connection-view-tabs" role="tablist" aria-label="智能体设置" onKeyDown={event=>{if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key)||busy||dirty)return;event.preventDefault();const next=event.key==='Home'?'connections':event.key==='End'?'usage':tab==='connections'?'usage':'connections';setTab(next);document.getElementById(next==='connections'?'agent-connections-tab':'agent-usage-tab')?.focus()}}><button id="agent-connections-tab" type="button" role="tab" aria-selected={tab==='connections'} aria-controls="agent-connections-panel" tabIndex={tab==='connections'?0:-1} disabled={busy||dirty} onClick={()=>setTab('connections')}>接入</button><button id="agent-usage-tab" type="button" role="tab" aria-selected={tab==='usage'} aria-controls="agent-usage-panel" tabIndex={tab==='usage'?0:-1} disabled={busy||dirty} onClick={()=>setTab('usage')}>用量对比</button></div>:<button type="button" disabled={shared.loading||busy} onClick={()=>void refreshConnections(true)}>重新查找</button>}</div>
 {kind==='agent'&&tab==='usage'?<AgentUsageTable/>:<div id="agent-connections-panel" role={kind==='agent'?'tabpanel':undefined} aria-labelledby={kind==='agent'?'agent-connections-tab':undefined}><div className="connection-list-intro" style={{flexWrap:'wrap'}}><p className="connection-note" style={{flex:'1 1 220px'}}>{kind==='agent'?'打开软件时自动查找这台电脑上的 Agent；装好、登录好的会自动接上。':'每项服务可使用命令行或 API 密钥接入。'}</p>{kind==='agent'&&<button type="button" disabled={copyState==='loading'||shared.loading} onClick={()=>void copyDiagnostics()}>{copyState==='loading'?'正在整理…':'复制诊断信息'}</button>}{kind==='agent'&&<button type="button" disabled={shared.loading||busy||dirty} onClick={()=>void refreshConnections(true)}>重新查找</button>}</div>
 {kind==='agent'&&copyState==='copied'&&<p role="status" className="connection-note">诊断信息已复制</p>}
 {kind==='agent'&&copyState==='error'&&<p role="alert" className="connection-warning">暂时读不到诊断信息，请重试。</p>}
 {kind==='agent'&&copyState==='manual'&&<label>请选中并复制诊断信息<textarea readOnly value={manualReport} onFocus={e=>e.currentTarget.select()}/></label>}
 {shared.loading&&<p role="status">正在检测本机…</p>}{shared.error&&<p role="alert" className="connection-warning">{shared.error}</p>}{byRegion(connections.filter(prominent))}{connections.some(item=>!prominent(item))&&<details className="connection-more"><summary>更多智能体 · {connections.filter(item=>!prominent(item)).length} 个未安装</summary>{byRegion(connections.filter(item=>!prominent(item)))}</details>}</div>}</section>;
}
