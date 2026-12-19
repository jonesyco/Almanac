// Exposes a small, safe API to the page. Keys stay in the main process.
const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('almanac', {
  features: () => ipcRenderer.invoke('almanac:features'),
  weather: (zip, dateKey) => ipcRenderer.invoke('almanac:weather', zip, dateKey),
  horoscope: (sign) => ipcRenderer.invoke('almanac:horoscope', sign),
  // Wallpaper mode: ask for the keyboard (edit mode) or give it back.
  setInteractive: (wanted) => ipcRenderer.send('almanac:interactive', Boolean(wanted)),
  onMode: (callback) => ipcRenderer.on('almanac:mode', (_e, mode) => callback(mode))
})
