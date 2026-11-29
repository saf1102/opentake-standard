import {connectionDefinition,moduleModels,modelInfo,modelEffort,defaultEffortNote,moduleAgentProblem,type ConnectionView} from './agent-connections.ts';
import {EFFORT_LABELS,type AgentChoice,type AgentCatalog} from '../src/studio/agent-settings.ts';

export function screenAgentInfo(choice:AgentChoice,connection:ConnectionView,catalog?:AgentCatalog|null){
 const provider=choice.agent||'codex';
 const providerName=provider==='builtin'?'内置智能体':connectionDefinition(provider).name;
 const models=moduleModels(connection,catalog?.models);
 const model=modelInfo(models,choice.model)??(provider==='codex'?modelInfo(models,'default'):undefined);
 const effort=modelEffort(model,choice.effort);
 return {provider,providerName,model:model?.id&&model.id!=='default'?model.id:choice.model==='default'?'默认模型':choice.model,
  effort,effortLabel:model?.efforts?.length?`推理强度 · ${EFFORT_LABELS[effort]??effort}`:defaultEffortNote(provider,providerName),
  connected:!moduleAgentProblem(connection,'screenEditing')};
}
