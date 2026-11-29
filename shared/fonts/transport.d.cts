declare const transport:{asset:(pathname:string,host?:string)=>{body:Buffer;contentType:string}|undefined;transform:(body:Buffer,type:string,host?:string)=>Buffer};export=transport;
