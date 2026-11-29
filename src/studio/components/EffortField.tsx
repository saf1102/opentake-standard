import type {CSSProperties} from 'react';
import {defaultEffortNote,modelEffort,type ConnectionModel} from '../../../shared/agent-connections';
import {EFFORT_LABELS} from '../agent-settings';
import './module-agent-fields.css';
/**
 * 推理强度：滑动胶囊（S先生 2026-11-29）。总宽固定，几档就几等分（5 档 5 等分、3 档 3 等分），
 * 选中的那一档由一颗琥珀色胶囊滑过去；只列这个模型真有的档位，换智能体后表格各列不再跟着挪。
 */
export function EffortField({id,name,model,value,onChange,disabled,label='推理强度'}:{id:string;name:string;model?:ConnectionModel;value:string;onChange:(effort:string)=>void;disabled?:boolean;label?:string}){
 if(!model?.efforts?.length)return <span className="module-effort-note">{defaultEffortNote(id,name)}</span>;
 const levels=model.efforts,current=modelEffort(model,value),index=Math.max(0,levels.indexOf(current));
 return <span className="module-effort" role="radiogroup" aria-label={label} aria-disabled={disabled||undefined}
  style={{'--effort-count':levels.length,'--effort-index':index} as CSSProperties}>
  <i className="module-effort-pill" aria-hidden="true"/>
  {levels.map((level,i)=><button key={level} type="button" role="radio" aria-checked={i===index} aria-pressed={i===index} disabled={disabled}
   onClick={()=>onChange(level)}>{EFFORT_LABELS[level]||level}</button>)}
 </span>;
}
