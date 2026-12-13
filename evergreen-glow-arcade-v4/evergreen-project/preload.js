const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('evergreen', {
  navigate: value => ipcRenderer.invoke('browser:navigate', value),
  newTab: value => ipcRenderer.invoke('browser:new-tab', value),
  switchTab: id => ipcRenderer.invoke('browser:switch-tab', id),
  closeTab: id => ipcRenderer.invoke('browser:close-tab', id),
  action: action => ipcRenderer.invoke('browser:action', action),
  setSidebar: collapsed => ipcRenderer.invoke('browser:sidebar', collapsed),
  openExternal: value => ipcRenderer.invoke('browser:external', value),
  onTabs: callback => ipcRenderer.on('tabs:state', (_event, tabs) => callback(tabs)),
  onUrl: callback => ipcRenderer.on('browser:url', (_event, data) => callback(data))
});
