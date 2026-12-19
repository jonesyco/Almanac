// Exposes a small, safe API to the page. Keys stay in the main process.
const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('playcal', {
  features: () => ipcRenderer.invoke('playcal:features'),
  weather: (zip, dateKey) => ipcRenderer.invoke('playcal:weather', zip, dateKey),
  horoscope: (sign) => ipcRenderer.invoke('playcal:horoscope', sign),
  // Wallpaper mode: ask for the keyboard (edit mode) or give it back.
  setInteractive: (wanted) => ipcRenderer.send('playcal:interactive', Boolean(wanted)),
  onMode: (callback) => ipcRenderer.on('playcal:mode', (_e, mode) => callback(mode))
})
