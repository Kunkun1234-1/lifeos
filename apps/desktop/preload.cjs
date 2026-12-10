const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('desktopPet', {
  read: () => ipcRenderer.invoke('pet:read'),
  configure: patch => ipcRenderer.invoke('pet:configure', patch),
  saveTimer: timer => ipcRenderer.invoke('pet:timer', timer),
  ignoreMouse: ignore => ipcRenderer.send('pet:ignore', ignore === true),
  drag: (phase, delta) => ipcRenderer.send('pet:drag', phase, delta),
  openAI: mode => ipcRenderer.invoke('pet:ai', mode),
  openSettings: () => ipcRenderer.invoke('pet:settings'),
  control: name => ipcRenderer.invoke('pet:control', name),
  onState: callback => { const handler = (_, value) => callback(value); ipcRenderer.on('pet:state', handler); return () => ipcRenderer.removeListener('pet:state', handler); },
  menu: () => ipcRenderer.send('pet:menu'),
  resetPosition: () => ipcRenderer.invoke('pet:position'),
  openProject: () => ipcRenderer.invoke('pet:project'),
  onConfig: callback => { const handler = (_, value) => callback(value); ipcRenderer.on('pet:config', handler); return () => ipcRenderer.removeListener('pet:config', handler); },
  onCommand: callback => { const handler = (_, value) => callback(value); ipcRenderer.on('pet:command', handler); return () => ipcRenderer.removeListener('pet:command', handler); },
  onTimerSync: callback => { const handler = (_, value) => callback(value); ipcRenderer.on('pet:timer-sync', handler); return () => ipcRenderer.removeListener('pet:timer-sync', handler); },
  onReward: callback => { const handler = (_, value) => callback(value); ipcRenderer.on('pet:reward', handler); return () => ipcRenderer.removeListener('pet:reward', handler); },
});

contextBridge.exposeInMainWorld('petAI', {
  read:()=>ipcRenderer.invoke('ai:read'),
  saveConnection:input=>ipcRenderer.invoke('ai:save',input),
  forgetKey:()=>ipcRenderer.invoke('ai:forget'),
  send:input=>ipcRenderer.invoke('ai:send',input),
  cancel:()=>ipcRenderer.invoke('ai:cancel'),
  clear:()=>ipcRenderer.invoke('ai:clear'),
  mode:mode=>ipcRenderer.invoke('ai:mode',mode),
  paste:()=>ipcRenderer.invoke('ai:clipboard'),
  copy:text=>ipcRenderer.invoke('ai:copy',text),
  permission:()=>ipcRenderer.invoke('ai:permission'),
  testConnection:()=>ipcRenderer.invoke('ai:test'),
  onState:callback=>{const handler=(_,value)=>callback(value);ipcRenderer.on('ai:state',handler);return ()=>ipcRenderer.removeListener('ai:state',handler);},
});
