const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('installProgress',Object.freeze({
  state:()=>ipcRenderer.invoke('standard-progress:state'),
  openOld:()=>ipcRenderer.invoke('standard-progress:open-old')
}));
