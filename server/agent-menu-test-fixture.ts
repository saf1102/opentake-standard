import {agentRegion} from '../shared/agent-connections.ts';
/** DOM APIs used by the portalled menu, supplied by the same document as the real React component. */
export function menuDomGlobals(dom:{window:Pick<typeof globalThis,"Node"|"NodeFilter"|"Element"|"HTMLElement"|"HTMLInputElement"|"CustomEvent"|"Event"|"KeyboardEvent"|"MutationObserver"|"getComputedStyle">}){
 return {Node:dom.window.Node,NodeFilter:dom.window.NodeFilter,Element:dom.window.Element,HTMLElement:dom.window.HTMLElement,
  HTMLInputElement:dom.window.HTMLInputElement,CustomEvent:dom.window.CustomEvent,Event:dom.window.Event,
  KeyboardEvent:dom.window.KeyboardEvent,MutationObserver:dom.window.MutationObserver,getComputedStyle:dom.window.getComputedStyle.bind(dom.window),
  cancelAnimationFrame:clearTimeout,ResizeObserver:class{observe(){}unobserve(){}disconnect(){}}};
}
export function openModuleMenu(){
 document.querySelector<HTMLButtonElement>('.module-agent-trigger')!.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true}));
}
/** 两级菜单（11-29）：先展开这个智能体所在的「中国区 / 非中国区」第二级；内置智能体在第一级，不用展开。 */
export function openAgentGroup(id:string){
 if(id==='builtin')return;
 const title=agentRegion(id as never)==='cn'?'中国区':'非中国区';
 const trigger=[...document.querySelectorAll<HTMLElement>('.module-agent-level1 [aria-haspopup="menu"]')].find(el=>el.querySelector('b')?.textContent===title);
 trigger?.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}));
}
export function menuAgent(id:string){return document.querySelector<HTMLElement>(`.module-agent-menu [data-agent="${id}"]`)}
