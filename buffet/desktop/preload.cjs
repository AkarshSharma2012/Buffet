const {contextBridge,ipcRenderer,webUtils}=require('electron')
contextBridge.exposeInMainWorld('pc',{
 call:async(name,...args)=>{const r=await ipcRenderer.invoke('call',name,...args);if(r.error)throw Error(r.error);return r.value},
 on:run=>{const f=(_,type,data)=>run(type,data);ipcRenderer.on('tell',f);return()=>ipcRenderer.off('tell',f)},
 pathOf:file=>webUtils.getPathForFile(file)
})
