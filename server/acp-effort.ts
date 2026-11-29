/** ACP select values are provider-specific. Keep the wire value for the RPC and expose only known levels. */
export function acpEffortOption(options:unknown){
 if(!Array.isArray(options))return;
 const reasoning=(value:unknown)=>/^(thoughtlevel|thinkinglevel|thinkingeffort|reasoninglevel|reasoningeffort)$/.test(String(value).toLowerCase().replace(/[^a-z]/g,''));
 const option=options.find(o=>o?.type==='select'&&typeof o.id==='string'&&(reasoning(o.category)||reasoning(o.id)));
 if(!option||!Array.isArray(option.options))return;
 const values=new Map<string,string>();
 const levels:Record<string,string>={minimal:'minimal',low:'low',light:'low',medium:'medium',high:'high',xhigh:'xhigh',extrahigh:'xhigh',veryhigh:'xhigh',max:'max',maximum:'max',ultra:'ultra'};
 for(const group of option.options){
  for(const item of Array.isArray(group?.options)?group.options:[group]){
   if(typeof item?.value!=='string')continue;
   const level=[item.value,item.name].map(v=>levels[String(v).toLowerCase().replace(/[^a-z]/g,'')]).find(Boolean);
   if(level)values.set(level,item.value);
  }
 }
 if(!values.size)return;
 const current=[...values].find(([,v])=>v===option.currentValue)?.[0];
 return {id:option.id as string,values,current};
}
export function acpEffortInfo(options:unknown){
 const option=acpEffortOption(options);
 return option?{efforts:[...option.values.keys()],defaultEffort:option.current||'none'}:{};
}
