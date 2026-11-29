import test from 'node:test';import assert from 'node:assert/strict';
import {groupModelVariants,VARIANT_PREFIX} from '../shared/agent-connections.ts';
// 强度写在模型名里的智能体（如反重力）：合成基础模型，强度只在胶囊里选，存下来的是真实模型 id（S先生 2026-11-29）
test('同一基础模型有两档以上才合并；模型和强度不会互相矛盾',()=>{
 const raw=[{id:'gemini-4-neon-low',name:'Gemini 4 Neon (Low)'},{id:'gemini-4-neon-medium',name:'Gemini 4 Neon (Medium)',isDefault:true},{id:'gemini-4-neon-high',name:'Gemini 4 Neon (High)'},
  {id:'gemini-4-carbon-low',name:'Gemini 4 Carbon (Low)'},{id:'gemini-4-carbon-high',name:'Gemini 4 Carbon (High)'},{id:'gpt-oss-120b-medium',name:'GPT-OSS 120B (Medium)'},{id:'kimi-k2.6',name:'kimi-k2.6'}] as any;
 const c=groupModelVariants(raw);
 assert.deepEqual(c.models.map(m=>m.name),['Gemini 4 Neon','Gemini 4 Carbon','GPT-OSS 120B (Medium)','kimi-k2.6']);
 const neon=c.models[0];assert.equal(neon.id,VARIANT_PREFIX+'gemini-4-neon');assert.deepEqual(neon.efforts,['low','medium','high']);assert.equal(neon.defaultEffort,'medium');assert.equal(neon.isDefault,true);
 assert.deepEqual(c.models[1].efforts,['low','high'],'每个基础模型只列它自己有的档');
 assert.equal(c.variant(neon.id,'high'),'gemini-4-neon-high');
 assert.equal(c.variant(VARIANT_PREFIX+'gemini-4-carbon','medium'),'gemini-4-carbon-low','没有这一档就落到它的默认档');
 assert.deepEqual(c.resolve('gemini-4-neon-low'),{model:neon.id,effort:'low'},'存下来的真实 id 还原成基础模型 + 档');
 assert.deepEqual(c.resolve('kimi-k2.6'),{model:'kimi-k2.6'});
 assert.equal(c.variant('kimi-k2.6','high'),'kimi-k2.6','普通模型不受影响');
 assert.equal(c.models[2].efforts,undefined,'只有一档的不合并、不给强度');
});
test('名字里没有档位的列表原样返回（Codex、Kimi 等）',()=>{
 const raw=[{id:'gpt-6.2-sol',name:'GPT-6.2-Sol',efforts:['low','medium','high','xhigh'],defaultEffort:'medium',isDefault:true}] as any;
 assert.deepEqual(groupModelVariants(raw).models,raw);
});
