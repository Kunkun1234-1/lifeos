const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('lifeosDesktop', {
  isDesktop: true,
  togglePet: () => ipcRenderer.invoke('app:pet-toggle'),
  showPet: () => ipcRenderer.invoke('app:pet-show'),
  hidePet: () => ipcRenderer.invoke('app:pet-hide'),
  openPetSettings: () => ipcRenderer.invoke('app:pet-settings'),
  openAI: mode => ipcRenderer.invoke('app:ai-open', mode),
  assistantLocalAvailable: () => ipcRenderer.invoke('app:assistant-local-available'),
  assistantModel: enabled => ipcRenderer.invoke('app:assistant-model', enabled),
  assistantComplete: prompt => ipcRenderer.invoke('app:assistant-complete', prompt),
  onAssistantRequest: callback => {
    const handler = (_, draft) => callback(draft);
    ipcRenderer.on('app:assistant-open', handler);
    ipcRenderer.send('app:assistant-listen', true);
    return () => {
      ipcRenderer.removeListener('app:assistant-open', handler);
      ipcRenderer.send('app:assistant-listen', false);
    };
  },
  configurePet: patch => ipcRenderer.invoke('app:pet-configure', patch),
  syncCompanion: payload => ipcRenderer.invoke('app:companion-sync', payload),
  getCompanionState: () => ipcRenderer.invoke('app:companion-get'),
  onCompanionAction: callback => {
    const handler = (_, value) => callback(value);
    ipcRenderer.on('app:companion-action', handler);
    return () => ipcRenderer.removeListener('app:companion-action', handler);
  },
  notifyReward: info => ipcRenderer.send('app:reward', info),
  updateTodaySummary: summary => ipcRenderer.send('app:today-summary', summary),
  onNavigate: callback => {
    const handler = (_, path) => callback(path);
    ipcRenderer.on('app:navigate', handler);
    return () => ipcRenderer.removeListener('app:navigate', handler);
  },
  startOAuth: url => ipcRenderer.invoke('app:oauth-start', url),
});
