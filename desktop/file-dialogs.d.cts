export function requestFileDialog(kind:'folder'|'file'|'video'|'executable'|'save',options?:{title?:string;defaultPath?:string;filters?:{name:string;extensions:string[]}[]}):Promise<string|null>;
