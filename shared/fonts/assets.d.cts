import type {FontEntry} from './registry.cjs';
declare const assets:{root:()=>string;verify:(base?:string,rows?:FontEntry[])=>number;copyFont:(family:string,destination:string,weight?:number,italic?:boolean)=>{file:string;family:string;weight:number}};export=assets;
