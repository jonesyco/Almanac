// Exposes a small, safe API to the page. Keys stay in the main process.
const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('almanac', {
  features: () => ipcRenderer.invoke('almanac:features'),
  weather: (zip, dateKey) => ipcRenderer.invoke('almanac:weather', zip, dateKey),
  horoscope: (sign) => ipcRenderer.invoke('almanac:horoscope', sign),
  // See-through calendar: the Windows desktop picture and how it is placed.
  desktopPicture: () => ipcRenderer.invoke('almanac:desktop-picture'),
  onDesktopPictureChange: (callback) => ipcRenderer.on('almanac:desktop-picture-changed', () => callback()),
  // Wallpaper mode: ask for the keyboard (edit mode) or give it back.
  setInteractive: (wanted) => ipcRenderer.send('almanac:interactive', Boolean(wanted)),
  onMode: (callback) => ipcRenderer.on('almanac:mode', (_e, mode) => callback(mode))
})

// Dream board: dreams.json (shared with Morrow) goes through the main process.
contextBridge.exposeInMainWorld('dreams', {
  load: () => ipcRenderer.invoke('dreams:load'),
  save: (data) => ipcRenderer.invoke('dreams:save', data),
  image: (ref) => ipcRenderer.invoke('dreams:image', ref),
  addImage: (bytes, ext) => ipcRenderer.invoke('dreams:add-image', bytes, ext),
  onChange: (callback) => ipcRenderer.on('dreams:changed', (_e, data) => callback(data))
})
