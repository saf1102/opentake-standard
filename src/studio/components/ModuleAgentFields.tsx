import {EffortField} from './EffortField';
import {ChevronDown,Globe,MapPin} from 'lucide-react';
import {DropdownMenu,DropdownMenuContent,DropdownMenuItem,DropdownMenuLabel,DropdownMenuSeparator,DropdownMenuSub,DropdownMenuSubContent,DropdownMenuSubTrigger,DropdownMenuTrigger} from '@/components/ui/dropdown-menu';
import {AGENT_REGIONS,AGENT_REGION_LABELS,agentRegion,moduleAgentProblem,moduleModels,modelInfo,modelEffort,connectionDefinition,groupModelVariants,VARIANT_PREFIX,type ConnectionView,type AgentConnectionId,type ConnectionModel} from '../../../shared/agent-connections';
import {type AgentChoice,type AgentModule} from '../agent-settings';
import {AgentMark} from './AgentMark';
import './module-agent-fields.css';

// 第二级组内顺序和设置、一键部署一致：中国区 Kimi、DeepSeek、通义千问、豆包、MiniMax、CodeBuddy；非中国区 Codex、Claude、反重力、Copilot、Cursor、OpenCode。
const REGION_ORDER=Object.keys(AGENT_REGIONS);
// 两级菜单（S先生 2026-11-29）：第一级只有内置 / 中国区 / 非中国区，第二级才是具体智能体；能用的绿点呼吸灯，没接通空心灰圈。
// 菜单压在最上层（不再被「不用风格」的面板盖住），第二级向右展开、碰到屏幕边缘自动翻转，笔记本上也不出界。
export function ModuleAgentMenu({connections,module,value,work,onChange,disabled,initialOpen}:{connections:ConnectionView[];module:AgentModule;value:AgentConnectionId;work:string;onChange:(id:AgentConnectionId)=>void;disabled?:boolean;initialOpen?:boolean}){
 const agents=connections.filter(item=>item.kind==='agent');
 const ready=(view:ConnectionView)=>!moduleAgentProblem(view,module);
 const dot=(ok:boolean)=><i className={'module-agent-dot'+(ok?' is-ready':'')} aria-hidden="true"/>;
 const item=(view:ConnectionView)=>{
  const reason=moduleAgentProblem(view,module);
  return <DropdownMenuItem key={view.id} data-agent={view.id} data-ready={!reason||undefined} disabled={!!reason} onSelect={()=>onChange(view.id as AgentConnectionId)} aria-current={view.id===value}>
   {dot(!reason)}<AgentMark id={view.id} size={22}/><span className="module-agent-name">{view.id==='builtin'?'内置智能体':view.name}</span>
   <small>{reason||(view.id===value?'正在用 ✓':'可用')}</small>
  </DropdownMenuItem>;
 };
 const builtin=agents.find(c=>c.id==='builtin');
 const regions=(['cn','global'] as const).map(region=>({region,list:agents.filter(c=>agentRegion(c.id)===region).sort((a,b)=>REGION_ORDER.indexOf(a.id)-REGION_ORDER.indexOf(b.id))})).filter(g=>g.list.length);
 return <DropdownMenu defaultOpen={initialOpen}><DropdownMenuTrigger asChild><button className="module-agent-trigger" type="button" aria-label={work+'使用的 Agent'} disabled={disabled}>
  <AgentMark id={value} size={22}/><span>{value==='builtin'?'内置智能体':connectionDefinition(value).name}</span><ChevronDown size={14}/>
 </button></DropdownMenuTrigger><DropdownMenuContent align="start" collisionPadding={10} className="module-agent-menu module-agent-level1">
  <DropdownMenuLabel className="module-agent-head">选择智能体</DropdownMenuLabel>
  {builtin&&<DropdownMenuItem data-agent="builtin" data-ready={ready(builtin)||undefined} disabled={!ready(builtin)} onSelect={()=>onChange('builtin' as AgentConnectionId)} aria-current={value==='builtin'} className="module-agent-group">
   <span className="module-agent-group-icon"><AgentMark id="builtin" size={18}/></span>
   <span className="module-agent-group-text"><b>内置智能体</b><span>用自己的 API 密钥</span></span>
   <span className="module-agent-group-state">{dot(ready(builtin))}{value==='builtin'?'正在用 ✓':moduleAgentProblem(builtin,module)||'可用'}</span>
  </DropdownMenuItem>}
  {regions.map(({region,list})=>{const n=list.filter(ready).length;const Icon=region==='cn'?MapPin:Globe;return <DropdownMenuSub key={region}>
   <DropdownMenuSubTrigger className="module-agent-group" data-current={list.some(c=>c.id===value)||undefined}>
    <span className="module-agent-group-icon"><Icon size={16}/></span>
    <span className="module-agent-group-text"><b>{AGENT_REGION_LABELS[region].title}</b><span>{region==='cn'?AGENT_REGION_LABELS.cn.note:'中国大陆需能访问国际网络'}</span></span>
    <span className="module-agent-group-state">{n?<em>{n} 个可用</em>:<span>暂无可用</span>}<span> / {list.length}</span></span>
   </DropdownMenuSubTrigger>
   <DropdownMenuSubContent collisionPadding={10} className="module-agent-menu module-agent-level2">
    <DropdownMenuLabel className="module-agent-head">{AGENT_REGION_LABELS[region].title} · {AGENT_REGION_LABELS[region].note}</DropdownMenuLabel>
    {list.map(item)}
   </DropdownMenuSubContent>
  </DropdownMenuSub>})}
  <DropdownMenuSeparator/><DropdownMenuItem onSelect={()=>window.dispatchEvent(new CustomEvent('opentake:open-settings',{detail:{group:'agents'}}))}>去「已接入的 Agent」接通更多 →</DropdownMenuItem>
 </DropdownMenuContent></DropdownMenu>;
}
export function ModuleAgentFields({work,module,choice,onChange,connections,codexModels,disabled,mixed=false,initialOpen}:{work:string;module:AgentModule;choice:AgentChoice;onChange:(choice:AgentChoice)=>void;connections:ConnectionView[];codexModels:ConnectionModel[];disabled?:boolean;mixed?:boolean;initialOpen?:boolean}){
 const id=choice.agent||'codex',view=connections.find(c=>c.id===id);
 // 强度写在模型名里的（如反重力 Neon (Medium)）合成一个基础模型，强度只在胶囊里选；存下来的始终是真实模型 id
 const catalog=groupModelVariants(moduleModels(view,id==='codex'?codexModels:[]));
 const models=catalog.models,shown=catalog.resolve(choice.model),model=modelInfo(models,shown.model);
 const name=id==='builtin'?'服务商':connectionDefinition(id).name;
 const inactive=disabled||!view||!!moduleAgentProblem(view,module);
 const fallback=modelInfo(models,'default');
 const current=model??fallback,effort=shown.effort??choice.effort;
 const pickModel=(next:string)=>{const info=modelInfo(models,next);const level=modelEffort(info,effort);onChange({...choice,model:catalog.variant(next,level),effort:level});};
 const pickEffort=(level:string)=>{
  // 跟随默认时如果默认模型是合成的，换档就落到这一档对应的真实模型上
  const base=shown.model==='default'&&fallback?.id.startsWith(VARIANT_PREFIX)?fallback.id:shown.model;
  onChange({...choice,model:catalog.variant(base,level),effort:level});
 };
 return <><ModuleAgentMenu {...{connections,module,value:id,work,disabled,initialOpen}} onChange={agent=>{
  const next=groupModelVariants(moduleModels(connections.find(c=>c.id===agent),agent==='codex'?codexModels:[])).models;
  onChange({agent,model:'default',effort:modelEffort(modelInfo(next,'default'))});
 }}/>
 <select aria-label={work+'模型'} disabled={inactive} value={mixed?'':shown.model} onChange={e=>pickModel(e.target.value)}>
  {mixed&&<option disabled value="">各项不同 · 选一次就统一</option>}
  <option value="default">跟随 {name} 默认{fallback&&fallback.id!=='default'?'（'+fallback.name+'）':''}</option>
  {shown.model!=='default'&&!model&&<option value={shown.model} disabled>{choice.model} · 当前列表没有</option>}
  {models.filter(m=>m.id!=='default').map(m=><option key={m.id} value={m.id}>{m.name}</option>)}
 </select>
 <EffortField id={id} name={name} model={current} value={effort} label={work+'推理强度'} disabled={inactive} onChange={pickEffort}/>
 </>;
}
