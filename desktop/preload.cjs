const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('strokeDesktop', {
  config: () => ipcRenderer.invoke('stroke:config'),
  athletes: () => ipcRenderer.invoke('stroke:athletes'),
  saveAthletes: athletes => ipcRenderer.invoke('stroke:saveAthletes', athletes),
  openProject: id => ipcRenderer.invoke('stroke:openProject', id),
  adoptProject: (id, hash) => ipcRenderer.invoke('stroke:adoptProject', id, hash),
  practice: () => ipcRenderer.invoke('stroke:practice'),
  savePractice: (value, running) => ipcRenderer.invoke('stroke:savePractice', value, running),
  openVideos: () => ipcRenderer.invoke('stroke:openVideos'),
  saveBatch: (text, video, summary) => ipcRenderer.invoke('stroke:saveBatch', text, video, summary),
  openVideo: () => ipcRenderer.invoke('stroke:openVideo'),
  removeSession: id => ipcRenderer.invoke('stroke:removeSession', id),
  sessions: () => ipcRenderer.invoke('stroke:sessions'),
  compareProject: id => ipcRenderer.invoke('stroke:compareProject', id),
  saveProject: (text, name, summary) => ipcRenderer.invoke('stroke:saveProject', text, name, summary),
  saveReport: (name, height) => ipcRenderer.invoke('stroke:saveReport', name, height),
  saveExport: (data, name, ext) => ipcRenderer.invoke('stroke:saveExport', data, name, ext),
  saveImage: (data, name) => ipcRenderer.invoke('stroke:saveImage', data, name),
  resetProject: () => ipcRenderer.invoke('stroke:resetProject'),
  verifyVideo: (id, hash) => ipcRenderer.invoke('stroke:verifyVideo', id, hash),
  rememberVideo: (id) => ipcRenderer.invoke('stroke:rememberVideo', id),
  recover: () => ipcRenderer.invoke('stroke:recover'),
  snapshot: (text, dirty) => ipcRenderer.invoke('stroke:snapshot', text, dirty),
  dirty: (value) => ipcRenderer.send('stroke:dirty', value),
  theme: (value) => ipcRenderer.send('stroke:theme', value),
  installUpdate: () => ipcRenderer.invoke('stroke:installUpdate'),
  retryUpdate: () => ipcRenderer.invoke('stroke:retryUpdate'),
  onUpdate: (fn) => {
    const listener = (_event, update) => fn(update);
    ipcRenderer.on('stroke:update', listener);
    return () => ipcRenderer.removeListener('stroke:update', listener);
  },
  onFlush: (fn) => {
    const listener = () => fn();
    ipcRenderer.on('stroke:flush', listener);
    return () => ipcRenderer.removeListener('stroke:flush', listener);
  },
});
