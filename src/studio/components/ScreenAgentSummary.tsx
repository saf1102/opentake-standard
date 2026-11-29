import {AgentMark} from './AgentMark';
export type ScreenAgentInfo={provider:string;providerName:string;model:string;effortLabel:string;connected:boolean};
export function ScreenAgentSummary({agent,onChange}:{agent:ScreenAgentInfo;onChange:()=>void}){
 return <div style={{display:'flex',alignItems:'center',gap:8,padding:'8px 12px',fontSize:13}}>
  <AgentMark id={agent.provider} size={28}/><div style={{flex:1,minWidth:0}}><strong>{agent.providerName} · {agent.model}</strong><small style={{display:'block',opacity:.72}}>{agent.connected?agent.effortLabel:'智能体未接通'}</small></div>
  <button type="button" onClick={onChange}>更换</button>
 </div>;
}
