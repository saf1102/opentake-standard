export interface RetryOptions {
 platform?:string; timeoutMs?:number; now?:()=>number; sleep?:(ms:number)=>void|Promise<void>;
}
export function retry<T>(operation:()=>T|Promise<T>,options?:RetryOptions):Promise<T>;
export function renameWithRetry(from:string,to:string,options?:RetryOptions & {rename?:(from:string,to:string)=>Promise<void>}):Promise<void>;
export function retrySync<T>(operation:()=>T,platform?:string,sleep?:(ms:number)=>void,options?:RetryOptions):T;
export function renameWithRetrySync(from:string,to:string,options?:RetryOptions & {rename?:(from:string,to:string)=>void}):void;
export function atomicWriteFileSync(file:string,data:string|NodeJS.ArrayBufferView,options?:{mode?:number;encoding?:BufferEncoding}):void;
export function atomicJsonSync(file:string,value:unknown,options?:{mode?:number;indent?:number}):void;
export function removeWithRetrySync(target:string,options?:{recursive?:boolean;force?:boolean}):void;
export function cleanupPathSync(target:string,options?:{recursive?:boolean;force?:boolean}):Error|undefined;
