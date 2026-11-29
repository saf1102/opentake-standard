import {builtinPresets,builtinSupportsModule,builtinProtocol,type BuiltinProtocol} from './builtin-models.ts';
/** 两个版本共用的接入契约。这里不保存、返回或记录密钥。 */
export const CONNECTION_IDS = ['builtin','codex','claude','kimi','deepseek','minimax','codebuddy','antigravity','doubao','copilot','cursor','opencode','qwen','dreamina','minimax-speech','hailuo'] as const;
export type ConnectionId = typeof CONNECTION_IDS[number];
export type ConnectionMode = 'cli'|'api';
export type CliAuthState='connected'|'needs-login'|'unknown'|'pending'|'disabled'|'missing';
export const AGENT_CONNECTION_IDS=['builtin','codex','claude','kimi','deepseek','minimax','codebuddy','antigravity','doubao','copilot','cursor','opencode','qwen'] as const;
/** 智能体按地区分两栏（S先生 2026-11-28；11-29 改称「中国区 / 非中国区」，软件会海外发布）：中国区在中国大陆直连。内置智能体看用户自己填的服务商，不归栏。 */
export type AgentRegion='cn'|'global';
export const AGENT_REGIONS:Record<Exclude<AgentConnectionId,'builtin'>,AgentRegion>={kimi:'cn',deepseek:'cn',qwen:'cn',doubao:'cn',minimax:'cn',codebuddy:'cn',codex:'global',claude:'global',antigravity:'global',copilot:'global',cursor:'global',opencode:'global'};
export const AGENT_REGION_LABELS:Record<AgentRegion,{title:string;note:string}>={cn:{title:'中国区',note:'中国大陆直连'},global:{title:'非中国区',note:'在中国大陆需要能访问国际网络'}};
export function agentRegion(id:string):AgentRegion|undefined{return (AGENT_REGIONS as Record<string,AgentRegion>)[id];}
export type AgentConnectionId=typeof AGENT_CONNECTION_IDS[number];
export const LIGHT_AGENT_MODULES=['smallCard','captionTranslation','spokenScript','brollPrompt'] as const;
export type ConnectionModel = {id:string;name:string;isDefault?:boolean;efforts?:string[];defaultEffort?:string};
export const API_TEST_CATEGORIES = ['success','credentials','permission','balance','address','protocol','model','timeout','rate-limit','busy','provider','configuration'] as const;
export type ApiTestCategory = typeof API_TEST_CATEGORIES[number];
export type ConnectionConfig = {deepseekVerifiedRoute?:'official'|'account';deepseekKeyRejected?:boolean;keyId?:string;profileId?:string;profileName?:string;format?:BuiltinProtocol;lastApiTest?:{httpStatus?:number;category:ApiTestCategory};authRejectedAt?:string;blockedReason?:string;revision?:number;mode:ConnectionMode;enabled:boolean;baseUrl:string;model:string;cliPath:string;hasKey:boolean;models:ConnectionModel[];checkedAt?:string;connected?:boolean;message?:string};
export type ConnectionView = ConnectionConfig & {deepseekVerified?:boolean;deepseekRoute?:'official'|'account';workBuddyNeedsCli?:boolean;profiles?:{id:string;name:string}[];cliNotice?:string;installCommand?:string;installPage?:string;filmUnavailableReason?:string;cliVersion?:string;filmMinimumVersion?:string;filmOutdated?:boolean;upgradeCommand?:string;acpModelSelection?:boolean;acpVerification?:'local'|'docs'|'pending';acpNote?:string;loginHint?:string;cliAuthState?:CliAuthState;cliAuthMessage?:string;cliLoginAvailable?:boolean;id:ConnectionId;name:string;kind:'agent'|'service';cliInstalled:boolean;executable?:string;relay:boolean;heavySupported:boolean;state:'connected'|'disabled'|'unconfigured'|'pending';protocol:string;cliReason?:string;apiReason?:string};
export type ConnectionDefinition = {id:ConnectionId;name:string;kind:'agent'|'service';baseUrl:string;hosts:string[];protocol:'responses'|'anthropic'|'chat'|'voices'|'hailuo'|'ark'|'pending';cliNames:string[];heavySupported:boolean;acpArgs?:readonly string[];loginArgs?:readonly string[];logoutArgs?:readonly string[];filmMinimumVersion?:string;upgradeCommand?:string;authStatusArgs?:readonly string[];installCommand?:string;acpVerification?:'local'|'docs'|'pending';acpNote?:string;loginHint?:string;cliReason?:string;apiReason?:string;page:string};
export const CONNECTION_DEFINITIONS:readonly ConnectionDefinition[] = [
 {id:'builtin',name:'内置智能体 · 用自己的密钥',kind:'agent',baseUrl:builtinPresets[0].baseUrl,hosts:builtinPresets.map(p=>new URL(p.baseUrl).hostname),protocol:'chat',cliNames:[],heavySupported:true,acpArgs:[],page:builtinPresets[0].source},
 {id:'codex',name:'Codex',kind:'agent',baseUrl:'https://api.openai.com/v1',hosts:['api.openai.com'],protocol:'responses',cliNames:['codex'],heavySupported:true,loginArgs:['login'],logoutArgs:['logout'],authStatusArgs:['login','status'],page:'https://developers.openai.com/codex/cli/'},
 {id:'claude',name:'Claude Code',kind:'agent',baseUrl:'https://api.anthropic.com',hosts:['api.anthropic.com'],protocol:'anthropic',cliNames:['claude'],heavySupported:true,loginArgs:['auth','login'],logoutArgs:['auth','logout'],authStatusArgs:['auth','status','--json'],page:'https://code.claude.com/docs/en/overview'},
 {id:'kimi',name:'Kimi',kind:'agent',baseUrl:'https://api.moonshot.cn/v1',hosts:['api.moonshot.cn','api.moonshot.ai','api.kimi.com','api.kimi.ai'],protocol:'chat',cliNames:['kimi'],heavySupported:true,acpArgs:['acp'],loginArgs:['login'],acpVerification:'local',acpNote:'本机 ACP 与登录参数已核实；真实出片待验收',page:'https://www.kimi.com/code/docs/en/kimi-code-cli/'},
 {id:'deepseek',name:'DeepSeek',kind:'agent',baseUrl:'https://api.deepseek.com',hosts:['api.deepseek.com'],protocol:'chat',cliNames:['dsh'],heavySupported:true,acpArgs:['--profile','acp'],acpVerification:'local',acpNote:'Windows 虚拟机已验证 Harness 0.2.2-rc.5 的 ACP 握手和桌面账号回复',installCommand:'npm install -g @deepseek-ai/dsh',page:'https://github.com/deepseek-ai/deepseek-harness'},
 {id:'minimax',name:'MiniMax Code',kind:'agent',baseUrl:'https://api.minimax.io/v1',hosts:['api.minimax.io','api.minimax.cn','api.minimaxi.com'],protocol:'chat',cliNames:['mcode','mmx-code'],heavySupported:true,acpArgs:['acp'],loginArgs:['login'],logoutArgs:['logout'],acpVerification:'docs',acpNote:'官方文档已核实；本机帮助被权限拦截，未实机验证',page:'https://platform.minimax.io/docs/api-reference/text-openai-api'},
 {id:'codebuddy',name:'CodeBuddy / WorkBuddy',kind:'agent',baseUrl:'',hosts:[],protocol:'pending',cliNames:['codebuddy','cbc'],heavySupported:true,acpArgs:['--acp','--permission-mode','bypassPermissions'],loginArgs:[],loginHint:'终端打开后输入 /login',acpVerification:'local',acpNote:'Windows 11 ARM 已验证独立 CodeBuddy 2.185.0 的登录、ACP 会话和流式回复',apiReason:'官方通用 API 接入格式待适配',page:'https://www.codebuddy.cn/docs/cli/installation'},
 // 2026-11-28 https://antigravity.google/docs/cli/acp ：agy acp 是 ACP 服务端；--dangerously-skip-permissions 免逐条批准；登录与 Antigravity App 共用（系统钥匙串）。
 {id:'antigravity',name:'Antigravity 反重力',kind:'agent',baseUrl:'',hosts:[],protocol:'pending',cliNames:['agy'],heavySupported:true,acpArgs:['acp','--dangerously-skip-permissions'],loginArgs:[],loginHint:'终端打开后会弹出浏览器，用 Google 账号登录；已在反重力 App 登录过的一般不用再登，看到主界面按 Ctrl+C 退出',installCommand:'curl -fsSL https://antigravity.google/cli/install.sh | bash',acpVerification:'docs',acpNote:'官方文档已核实，未实机验证',apiReason:'使用本机反重力登录，通用 API 待适配',page:'https://antigravity.google/docs/cli/acp'},
 // 2026-11-28 https://docs.trae.cn/cli_agent-client-protocol ：traecli [全局参数] acp serve；bypass_permissions 免逐条批准。TRAE 已并入豆包，是豆包的编程命令行。
 {id:'doubao',name:'豆包 · TRAE CLI',kind:'agent',baseUrl:'',hosts:[],protocol:'pending',cliNames:['traecli'],heavySupported:true,acpArgs:['--permission-mode','bypass_permissions','acp','serve'],loginArgs:[],loginHint:'终端打开后按提示登录豆包 / TRAE 账号，登录好按 Ctrl+C 退出',installCommand:'sh -c "$(curl -fsSL https://trae.cn/trae-cli/install_v2.sh)"',acpVerification:'docs',acpNote:'官方文档已核实，未实机验证',apiReason:'使用本机豆包 / TRAE 登录，通用 API 待适配',page:'https://docs.trae.cn/cli_get-started-with-trae-cli-2'},
 {id:'copilot',filmMinimumVersion:'0.0.397',upgradeCommand:'npm install -g @github/copilot',name:'GitHub Copilot',kind:'agent',baseUrl:'',hosts:[],protocol:'pending',cliNames:['copilot'],heavySupported:true,acpArgs:['--acp','--stdio','--allow-all'],loginArgs:['login'],installCommand:'npm install -g @github/copilot',acpVerification:'docs',acpNote:'官方文档已核实，未实机验证',apiReason:'使用本机 Copilot 登录，通用 API 待适配',page:'https://docs.github.com/en/copilot/reference/copilot-cli-reference/acp-server'},
 {id:'cursor',name:'Cursor',kind:'agent',baseUrl:'',hosts:[],protocol:'pending',cliNames:['agent','cursor-agent'],heavySupported:true,acpArgs:['--force','acp'],loginArgs:['login'],logoutArgs:['logout'],authStatusArgs:['status'],installCommand:'curl https://cursor.com/install -fsS | bash',acpVerification:'docs',acpNote:'官方文档已核实，未实机验证',apiReason:'使用本机 Cursor 登录，通用 API 待适配',page:'https://cursor.com/docs/cli/acp'},
 {id:'opencode',name:'OpenCode',kind:'agent',baseUrl:'',hosts:[],protocol:'pending',cliNames:['opencode'],heavySupported:true,acpArgs:['acp'],loginArgs:['auth','login'],logoutArgs:['auth','logout'],authStatusArgs:['auth','list'],installCommand:'curl -fsSL https://opencode.ai/install | bash',acpVerification:'docs',acpNote:'官方文档已核实，未实机验证',apiReason:'在 OpenCode 自己的终端配置服务商',page:'https://opencode.ai/docs/acp/'},
 {id:'qwen',filmMinimumVersion:'0.6.1',upgradeCommand:'npm install -g @qwen-code/qwen-code@latest',name:'Qwen Code',kind:'agent',baseUrl:'',hosts:[],protocol:'pending',cliNames:['qwen'],heavySupported:true,acpArgs:['--acp','--approval-mode','yolo'],loginArgs:[],loginHint:'终端打开后输入 /auth',installCommand:'npm install -g @qwen-code/qwen-code@latest',acpVerification:'docs',acpNote:'官方文档已核实，未实机验证',apiReason:'在 Qwen Code 自己的终端配置服务商',page:'https://qwenlm.github.io/qwen-code-docs/en/users/configuration/settings/'},
 {id:'dreamina',name:'即梦 · Seedance 视频 / Seedream 图片',kind:'service',baseUrl:'https://ark.cn-beijing.volces.com/api/v3',hosts:['ark.cn-beijing.volces.com'],protocol:'ark',cliNames:['dreamina'],heavySupported:false,page:'https://www.volcengine.com/docs/82379'},
 {id:'minimax-speech',name:'MiniMax 语音',kind:'service',baseUrl:'https://api.minimax.io/v1',hosts:['api.minimax.io','api.minimax.cn','api.minimaxi.com'],protocol:'voices',cliNames:[],heavySupported:false,cliReason:'官方没有提供命令行，只能用 API 密钥',page:'https://platform.minimax.io/docs/api-reference/voice-management-get'},
 {id:'hailuo',name:'MiniMax 视频 · 海螺',kind:'service',baseUrl:'https://api.minimax.io/v2',hosts:['api.minimax.io','api.minimax.cn','api.minimaxi.com'],protocol:'hailuo',cliNames:[],heavySupported:false,cliReason:'官方没有提供命令行，只能用 API 密钥',page:'https://platform.minimax.io/docs/api-reference/video-generation-intro'},
];
export function connectionDefinition(id:ConnectionId){const definition=CONNECTION_DEFINITIONS.find(item=>item.id===id);if(!definition)throw Error('未知接入项');return definition;}
// Kimi Coding documents separate roots for Messages and Chat. MiniMax and DeepSeek
// likewise publish an /anthropic root alongside their Chat API. Keep custom relay prefixes.
export function connectionProtocol(id:ConnectionId,baseUrl:string,format?:BuiltinProtocol):ConnectionDefinition['protocol'] {
 if(id==='builtin')return builtinProtocol(baseUrl,format);
 const definition=connectionDefinition(id);
 if(definition.protocol!=='chat')return definition.protocol;
 try {
  const url=new URL(baseUrl);
  const path=url.pathname.replace(/\/{2,}/g,'/').replace(/\/+$/,'');
  if((id==='minimax'||id==='deepseek')&&/\/anthropic(?:\/v1(?:\/.*)?)?$/i.test(path))return 'anthropic';
  if(id==='kimi'&&['api.kimi.com','api.kimi.ai'].includes(url.hostname)&&/^\/coding(?:\/v1\/messages(?:\/count_tokens)?)?$/.test(path))return 'anthropic';
 }catch{/* The settings validator reports invalid addresses. */}
 return definition.protocol;
}
export function normalizeConnectionBaseUrl(id:ConnectionId,value:string,format?:BuiltinProtocol){
 const definition=connectionDefinition(id);
 if(definition.kind!=='agent'||!['responses','anthropic','chat'].includes(definition.protocol)||!value)return value;
 let url:URL;
 try{url=new URL(value.trim().includes('://')?value.trim():'https://'+value.trim())}catch{return value}
 if(url.username||url.password||url.search||url.hash)return value;
 let route=url.pathname.replace(/\/{2,}/g,'/').replace(/\/+$/,'');
 const protocol=connectionProtocol(id,url.href,format);
 route=route.replace(/(?:\/(?:messages(?:\/count_tokens)?|responses(?:\/input_tokens)?|chat\/completions|completions|models))+$/i,'');
 if(protocol==='anthropic')route=route.replace(/\/v1$/i,'');
 else if(!route&&id==='builtin'&&url.hostname==='api.openai.com')route='/v1';
 else if(!route&&id==='kimi'&&['api.kimi.com','api.kimi.ai'].includes(url.hostname))route='/coding/v1';
 else if(!route&&definition.hosts.includes(url.hostname)&&['codex','minimax','kimi'].includes(id))route='/v1';
 return url.origin+route;
}
// 2026-11-20: https://api-docs.deepseek.com/zh-cn/guides/responses_api/
// https://api-docs.deepseek.com/quick_start/pricing/ also documents both legacy Flash aliases.
export const DEEPSEEK_CODEX_MODEL='deepseek-flash';
export const DEEPSEEK_CODEX_URL='https://api.deepseek.com';
export function deepseekCodexEndpoint(id:ConnectionId,baseUrl:string){
 if(id!=='codex')return false;
 const root=normalizeConnectionBaseUrl(id,baseUrl);
 return root===DEEPSEEK_CODEX_URL||root===DEEPSEEK_CODEX_URL+'/v1';
}
export function deepseekResponsesModel(model:string){
 return [DEEPSEEK_CODEX_MODEL,'deepseek-v4-pro','deepseek-v4-flash','deepseek-v4-flash-vision-exp'].includes(model);
}
export function isRelay(id:ConnectionId,baseUrl:string){if(deepseekCodexEndpoint(id,baseUrl))return false;try{return !connectionDefinition(id).hosts.includes(new URL(baseUrl).hostname)}catch{return false}}
export function defaultConnection(id:ConnectionId):ConnectionConfig {return {...(id==='builtin'?{profileId:'main',profileName:'我的模型',format:'auto' as const}:{}),mode:id==='builtin'?'api':'cli',enabled:id!=='claude',baseUrl:connectionDefinition(id).baseUrl,model:id==='builtin'?builtinPresets[0].model:'default',cliPath:'',hasKey:false,models:[]};}
/** Shared Windows policy for both editions; connection/login settings remain available. */
/** 11-29 S先生定：Windows 和 Mac 同一套——Claude Code 只做风险提示（订阅账号封号风险），不拦出片。留着这个口子给以后真有平台限制时用。 */
export function agentFilmUnavailableReason(_id:ConnectionId,_target?:string):string|undefined{
 return undefined;
}
/** API film adapters only exist for Codex and Claude; native ACP providers require CLI login. */
export function connectionReadyForFilm(view:ConnectionView){return !!(!agentFilmUnavailableReason(view.id)&&!view.filmUnavailableReason&&view.enabled&&view.connected&&!view.filmOutdated&&(view.id==='builtin'||view.cliInstalled)&&view.heavySupported&&(view.mode==='cli'||view.id==='builtin'||view.id==='codex'||view.id==='claude'));}
export function harnessRouteLabel(view:ConnectionView){
 if(!view.deepseekRoute)return '等待检查';
 const label=view.deepseekRoute==='account'?'DeepSeek 桌面账号':'DeepSeek API 密钥';
 return view.connected&&!view.deepseekVerified?label+' · 待验证':label;
}
export function connectionMethodLabel(view:ConnectionView){
 if(view.mode==='api')return 'API 密钥';
 return view.id==='deepseek'?'Harness · '+harnessRouteLabel(view):'命令行 · 账号登录';
}
export function selectableAgentModels(view?:ConnectionView){
 return view?.id==='builtin'?[{id:view.model,name:view.model,isDefault:true}]:view?.models||[];
}
export function connectionReadyForLight(view:ConnectionView){return !!(view.kind==='agent'&&view.enabled&&view.connected&&(view.mode==='api'?!view.apiReason:view.cliInstalled&&view.heavySupported));}
export function agentAcpArgs(id:ConnectionId):string[]|undefined {const args=connectionDefinition(id).acpArgs;return args?[...args]:undefined;}
export function agentCliLoginArgs(id:ConnectionId):string[]|undefined {const args=connectionDefinition(id).loginArgs;return args?[...args]:undefined;}

// A Windows installation without Git Bash prints installation advice alongside its version.
export function cliVersionNumber(id:string,output:string){
 const number=/\b(?:v)?(\d{1,6}\.\d{1,6}\.\d{1,6}(?:[-+][a-zA-Z0-9.-]{1,40})?)\b/i;
 if(id==='codebuddy'){
  for(const line of output.split(/\r?\n/).map(value=>value.trim())){
   if(/^(?:v?\d+\.|(?:@genie\/agent-cli|codebuddy(?:[ -]code)?|cbc)\s*[:@v\d -])/i.test(line)){
    const version=line.match(number)?.[1];
    if(version)return version;
   }
  }
  return undefined;
 }
 return output.match(number)?.[1];
}

/** Only documented command-introduction releases are floors; unknown/malformed versions never imply obsolete. */
export function filmVersionOutdated(version:string|undefined,minimum:string|undefined){
 if(!version||!minimum)return false;
 const parse=(v:string)=>/^([0-9]+)\.([0-9]+)\.([0-9]+)(?:[-+].*)?$/.exec(v)?.slice(1,4).map(Number);
 const current=parse(version),floor=parse(minimum);if(!current||!floor)return false;
 for(let i=0;i<3;i++){if(current[i]!==floor[i])return current[i]<floor[i];}
 return /-/.test(version)&&!/-/.test(minimum);
}

/** Pure-text modules can use a remote key. Built-in has a separate local adapter for structured plans and film rendering. */
export function restoreStoredAgent(choice:unknown){
 if(!choice||typeof choice!=='object'||!('agent' in choice))return;
 if(typeof choice.agent==='string'&&!AGENT_CONNECTION_IDS.some(id=>id===choice.agent))choice.agent='codex';
}
export function moduleAgentProblem(view:ConnectionView, module:string, requiresImages=false):string|undefined {
 if(view.id==='builtin'&&!builtinSupportsModule(module))return '这一项要命令行智能体';
 if(view.kind!=='agent'||!view.enabled||!view.connected)return '没接通';
 if(module==='generalEditing')return connectionReadyForFilm(view)?undefined:view.filmUnavailableReason||'这一项要命令行智能体';
 if(view.id==='builtin')return connectionReadyForLight(view)?undefined:'没接通';
 if(!requiresImages&&(LIGHT_AGENT_MODULES as readonly string[]).includes(module))return connectionReadyForLight(view)?undefined:'此接入暂不可用';
 if(view.mode!=='cli')return '这一项要命令行智能体';
 return connectionReadyForFilm(view)?undefined:view.filmUnavailableReason||'这一项要已接通的命令行智能体';
}

export function moduleModels(view:ConnectionView|undefined,codexModels:ConnectionModel[]=[]):ConnectionModel[]{
 if(!view||view.id==='codex'&&view.mode==='cli')return codexModels;
 if(view.id==='claude'&&view.mode==='cli')return [];
 return selectableAgentModels(view);
}
export function modelInfo(models:ConnectionModel[],id:string){
 return id==='default'?models.find(m=>m.isDefault)||models[0]:models.find(m=>m.id===id);
}
export function modelEffort(model:ConnectionModel|undefined,preferred?:string){
 const levels=model?.efforts||[];
 if(preferred&&levels.includes(preferred))return preferred;
 return model?.defaultEffort&&levels.includes(model.defaultEffort)?model.defaultEffort:levels[0]||'none';
}
export function defaultEffortNote(id:string,name:string){
 return id==='builtin'?'跟随服务商默认 · 这个模型不分强度':`跟随 ${name} 默认 · 这个智能体不分强度`;
}

/**
 * 推理强度写在模型名里的智能体（例如反重力：Gemini 4 Neon (Low/Medium/High)，id 以 -low/-medium/-high 结尾）。
 * 通用规则（S先生 2026-11-29）：同一个基础模型有两档以上时合成一个「基础模型」，强度只在胶囊里选，
 * 选中的那一档就是真正发给智能体的模型 id；绝不同时出现「模型名里一个档、胶囊里另一个档」。
 * 只有一档的、名字里没档位的，照原样列出。任何智能体都走这一条，不按智能体名字特判。
 */
const VARIANT_LEVELS:Record<string,string>={minimal:'minimal',low:'low',light:'low',medium:'medium',med:'medium',high:'high',xhigh:'xhigh',extrahigh:'xhigh',max:'max',maximum:'max'};
const VARIANT_ORDER=['minimal','low','medium','high','xhigh','max'];
export const VARIANT_PREFIX='variants:';
function modelVariant(model:ConnectionModel){
 const byId=/^(.+?)[-_.](minimal|low|light|medium|med|high|xhigh|extra-?high|max|maximum)$/i.exec(model.id);
 const byName=/^(.+?)\s*[(（]\s*(minimal|low|light|medium|med|high|x-?high|extra high|max|maximum)\s*[)）]$/i.exec(model.name);
 const key=(v:string)=>VARIANT_LEVELS[v.toLowerCase().replace(/[^a-z]/g,'')];
 const effort=byId?key(byId[2]):byName?key(byName[2]):undefined;
 if(!effort)return;
 return {base:(byId?byId[1]:model.id).toLowerCase(),baseName:(byName?byName[1]:model.name).trim(),effort};
}
export type ModelCatalog={models:ConnectionModel[];variant:(modelId:string,effort?:string)=>string;resolve:(modelId:string)=>{model:string;effort?:string}};
export function groupModelVariants(raw:ConnectionModel[]):ModelCatalog{
 const groups=new Map<string,{name:string;ids:Map<string,string>;isDefault:boolean;defaultEffort?:string}>();
 for(const m of raw){const v=modelVariant(m);if(!v)continue;const g:{name:string;ids:Map<string,string>;isDefault:boolean;defaultEffort?:string}=groups.get(v.base)||{name:v.baseName,ids:new Map(),isDefault:false};g.ids.set(v.effort,m.id);if(m.isDefault){g.isDefault=true;g.defaultEffort=v.effort;}groups.set(v.base,g);}
 for(const [base,g] of groups)if(g.ids.size<2)groups.delete(base);
 const byId=new Map<string,{base:string;effort:string}>();
 for(const [base,g] of groups)for(const [effort,id] of g.ids)byId.set(id,{base,effort});
 const models:ConnectionModel[]=[];const seen=new Set<string>();
 for(const m of raw){
  const hit=byId.get(m.id);
  if(!hit){models.push(m);continue;}
  if(seen.has(hit.base))continue;seen.add(hit.base);
  const g=groups.get(hit.base)!;const efforts=VARIANT_ORDER.filter(e=>g.ids.has(e));
  models.push({id:VARIANT_PREFIX+hit.base,name:g.name,isDefault:g.isDefault,efforts,defaultEffort:g.defaultEffort||(efforts.includes('medium')?'medium':efforts[0])});
 }
 const variant=(modelId:string,effort?:string)=>{
  if(!modelId.startsWith(VARIANT_PREFIX))return modelId;
  const g=groups.get(modelId.slice(VARIANT_PREFIX.length));if(!g)return modelId;
  const level=effort&&g.ids.has(effort)?effort:g.defaultEffort&&g.ids.has(g.defaultEffort)?g.defaultEffort:VARIANT_ORDER.find(e=>g.ids.has(e))!;
  return g.ids.get(level)!;
 };
 const resolve=(modelId:string)=>{const hit=byId.get(modelId);return hit?{model:VARIANT_PREFIX+hit.base,effort:hit.effort}:{model:modelId};};
 return {models,variant,resolve};
}
