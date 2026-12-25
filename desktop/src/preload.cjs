// The app's own screens talk to the app through this. The editor's page and the film get nothing.
const { contextBridge, ipcRenderer } = require('electron');

if (location.protocol === 'launchxd:') {
  contextBridge.exposeInMainWorld('launchxd', {
    screen: () => ipcRenderer.invoke('screen'),
    onScreen: (hear) => void ipcRenderer.on('screen', (_, s) => hear(s)),
    act: (name, value) => ipcRenderer.invoke('act', name, value),
  });
}
