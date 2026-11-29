import {useEffect,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {AgentPicker} from '../general/AgentPicker';
import {BrowserRouter} from 'react-router';
import {AGENT_CONNECTION_IDS,connectionDefinition,defaultConnection,type ConnectionView} from '../../shared/agent-connections';
import {screenAgentInfo} from '../../shared/screen-agent';
import {AGENT_ROWS,defaultAgentSettings,type AgentChoice} from '../studio/agent-settings';
import {AgentSettingsDialog} from '../studio/components/AgentSettingsDialog';
import {ModuleAgentFields} from '../studio/components/ModuleAgentFields';
import {ScreenAgentSummary} from '../studio/components/ScreenAgentSummary';
import {ConnectionList} from '../studio/components/ConnectionSettings';
import {DeployWizard} from '../onboarding/DeployWizard';
import {setDeployOpen} from '../onboarding/onboarding-store';

const settings=defaultAgentSettings();
const codexModels=[{id:'gpt-6-astra',name:'GPT-6-Astra',efforts:['low','medium','high','xhigh'],defaultEffort:'high',isDefault:true}];
const connections:ConnectionView[]=AGENT_CONNECTION_IDS.map(id=>{
 const connected=['builtin','codex','deepseek','kimi','doubao','antigravity','qwen'].includes(id);
 const model=({antigravity:'Gemini-4-Neon',kimi:'kimi-k2.6',builtin:'qwen3-max',deepseek:'deepseek-v4-flash',doubao:'Doubao-Seed-Code'} as Record<string,string>)[id]||id;
 const efforts=id==='antigravity'?['medium','high','xhigh']:['doubao','deepseek'].includes(id)?['low','medium','high']:[];
 return {...defaultConnection(id),...connectionDefinition(id),connected,model,cliInstalled:connected&&id!=='builtin',state:connected?'connected':'unconfigured',relay:false,hasKey:id==='builtin',acpModelSelection:true,models:[{id:model,name:model,isDefault:true,efforts,defaultEffort:efforts.at(-1)||'none'}]};
});
for(const row of AGENT_ROWS){
 const id=({cardPlanning:'kimi',halfDiagram:'antigravity',generalEditing:'antigravity',spokenScript:'builtin',screenEditing:'doubao',smallCard:'deepseek'} as Record<string,AgentChoice['agent']>)[row.id]||'codex';
 const connection=connections.find(c=>c.id===id)!;
 for(const module of [row.id,...row.also||[]])settings.modules[module]={agent:id,model:id==='codex'?codexModels[0].id:connection.model,effort:id==='codex'?'high':connection.models[0].defaultEffort||'none'};
}
const catalog={models:codexModels,cliVersion:'Codex',executable:'codex',checkedAt:new Date().toISOString()};
function Preview({initial}:{initial:string}){
 const [view,setView]=useState(initial),[custom,setCustom]=useState<AgentChoice>(),[change,setChange]=useState(false);
 useEffect(()=>{
  const go=()=>setView('agents');
  window.addEventListener('opentake:open-settings',go);
  setDeployOpen(view==='deploy');
  return ()=>{window.removeEventListener('opentake:open-settings',go);setDeployOpen(false)};
 },[view]);
 const record=view==='record',choice=custom||(record?{agent:'kimi' as const,model:'kimi-k2.6',effort:'none'}:settings.modules.generalEditing);
 const fields=<span className="module-fields"><ModuleAgentFields module={record?'screenEditing':'generalEditing'} work={record?'录屏运镜':'通用剪辑出片'} choice={choice} onChange={setCustom} connections={connections} codexModels={codexModels}/></span>;
 if(record)return <main className="module-preview-record"><aside><h3>AI 助手</h3><ScreenAgentSummary agent={screenAgentInfo(choice,connections.find(c=>c.id===choice.agent)!,catalog)} onChange={()=>setChange(!change)}/>{change&&fields}<p className="module-preview-message mine">开头 3 秒推近到鼠标点的按钮，再慢慢拉回全屏</p><p className="module-preview-message">0–3 秒跟着鼠标推近到「导出」按钮，3–5 秒回到全屏。已改好，点预览看看。</p><input readOnly placeholder="用一句话改镜头…" aria-label="镜头调整示例"/></aside><section>录屏预览</section></main>;
 if(view==='new')return <main className="module-preview-new"><h2>谁来做这条片子</h2><p>默认跟设置里的「通用剪辑出片」一致，这个工程可以单独改。</p><AgentPicker value={custom} onChange={setCustom}/></main>;
 if(view==='deploy')return <DeployWizard/>;
 return <div className="system-settings-layout" style={{height:'100vh'}}><nav aria-label="设置分类"><h3>系统设置</h3><small>AI 与 Agent</small><button onClick={()=>setView('agents')}>已接入的 Agent</button><button onClick={()=>setView('settings')}>工作模块的模型</button></nav><main id="settings-panel">{view==='agents'?<ConnectionList/>:<AgentSettingsDialog embedded previewMenu={view==='menu'}/>}</main></div>;
}
/** Standalone DEV entry. All fixture requests stay in memory, including writes from the demonstrated controls. */
export function renderModuleAgentPreview(view:string){
 const query=new URLSearchParams(location.search);
 document.documentElement.dataset.uiTheme=query.get('theme')==='warm'?'warm':'original';
 Object.defineProperty(window,'EventSource',{value:undefined,configurable:true});
 window.fetch=async(input,init)=>{
  const url=new URL(input instanceof Request?input.url:String(input),location.origin);
  if(url.pathname==='/api/editor/agent-connections')return Response.json({ok:true,result:{connections}});
  if(url.pathname==='/api/editor/agent-settings'||url.pathname==='/api/agent-settings'){
   if(init?.method==='PUT')Object.assign(settings,JSON.parse(String(init.body)));
   return Response.json({ok:true,result:{settings,catalog,runs:[]}});
  }
  if(url.pathname.startsWith('/api/editor/onboarding/'))return Response.json({ok:true,result:{state:'ok',id:url.pathname.split('/').pop(),text:'已就绪'}});
  return Response.json({ok:false,error:'预览数据只用于查看工作模块。'},{status:404});
 };
 createRoot(document.getElementById('root')!).render(<BrowserRouter><Preview initial={view}/></BrowserRouter>);
}
