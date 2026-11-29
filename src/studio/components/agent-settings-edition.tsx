import {UNIFIED_AGENTS} from '../../general/platform';
import {AgentPicker as UnifiedAgentPicker} from './AgentPicker';
export function AgentPicker(props:Parameters<typeof UnifiedAgentPicker>[0]){return UNIFIED_AGENTS?<UnifiedAgentPicker {...props}/>:<span className="agent-picker" aria-label={`${props.work}使用的 Agent：Codex`}>Codex</span>}
export function VoiceSettings(){return null}
export const modelsDescription=UNIFIED_AGENTS?'每项工作选一个智能体、模型和推理强度。要用其他智能体，先到「已接入的 Agent」里接通。':'使用你自己的 Codex。检测安装、选择程序路径，并测试当前工作模块所选的模型连接。';
export const testAllCatalogModels=false;

export function SpeechModelSettings(){return null}
