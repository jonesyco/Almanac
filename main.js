// PlayCal - Electron main process
const { app, BrowserWindow, ipcMain, screen, shell } = require('electron')
const path = require('path')
const fs = require('fs')

// ---------------------------------------------------------------------------
// Config (API keys). Looked up in the user's app-data folder first, then next
// to this file. config.json is git-ignored; see config.example.json.
// ---------------------------------------------------------------------------
function loadConfig () {
  const candidates = [
    path.join(app.getPath('userData'), 'config.json'),
    path.join(__dirname, 'config.json')
  ]
  for (const file of candidates) {
    try {
      if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, 'utf8'))
    } catch (err) {
      console.error('Could not read ' + file + ': ' + err.message)
    }
  }
  return {}
}

const config = loadConfig()

// ---------------------------------------------------------------------------
// API calls happen here so keys never reach the page.
// ---------------------------------------------------------------------------
const weatherCache = new Map()

function pad (n) { return String(n).padStart(2, '0') }

// PlayCal date keys look like "2024-3-5"; the weather API wants "2024-03-05".
function isoDate (dateKey) {
  const m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(String(dateKey))
  if (!m) throw new Error('Bad date: ' + dateKey)
  return m[1] + '-' + pad(m[2]) + '-' + pad(m[3])
}

ipcMain.handle('playcal:features', () => ({
  weather: Boolean(config.visualCrossingKey),
  horoscope: Boolean(config.rapidApiKey)
}))

ipcMain.handle('playcal:weather', async (_e, zip, dateKey) => {
  if (!config.visualCrossingKey) return { error: 'No Visual Crossing key in config.json' }
  if (!/^\d{5}(-\d{4})?$/.test(String(zip))) return { error: 'Invalid ZIP code' }
  const date = isoDate(dateKey)
  const cacheKey = zip + '|' + date
  const todayIso = new Date().toISOString().slice(0, 10)
  // Past days never change; today/future are cached for an hour.
  const hit = weatherCache.get(cacheKey)
  if (hit && (date < todayIso || Date.now() - hit.at < 3600e3)) return hit.data

  const url = 'https://weather.visualcrossing.com/VisualCrossingWebServices/rest/services/timeline/' +
    encodeURIComponent(zip) + '/' + date +
    '?unitGroup=us&include=days&contentType=json&key=' + encodeURIComponent(config.visualCrossingKey)
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(15000) })
    if (!res.ok) return { error: 'Weather service returned ' + res.status }
    const json = await res.json()
    const day = json.days && json.days[0]
    if (!day) return { error: 'No weather data' }
    const data = {
      tempmin: day.tempmin,
      tempmax: day.tempmax,
      conditions: day.conditions,
      moonphase: day.moonphase
    }
    weatherCache.set(cacheKey, { at: Date.now(), data })
    return data
  } catch (err) {
    return { error: err.name === 'TimeoutError' ? 'weather service timed out' : err.message }
  }
})

ipcMain.handle('playcal:horoscope', async (_e, sign) => {
  if (!config.rapidApiKey) return { error: 'No RapidAPI key in config.json' }
  const host = 'best-daily-astrology-and-horoscope-api.p.rapidapi.com'
  const url = 'https://' + host + '/api/Detailed-Horoscope/?zodiacSign=' + encodeURIComponent(sign)
  try {
    const res = await fetch(url, {
      headers: { 'x-rapidapi-key': config.rapidApiKey, 'x-rapidapi-host': host },
      signal: AbortSignal.timeout(15000)
    })
    if (!res.ok) return { error: 'Horoscope service returned ' + res.status }
    const text = await res.text()
    try { return { data: JSON.parse(text) } } catch { return { data: text } }
  } catch (err) {
    return { error: err.name === 'TimeoutError' ? 'horoscope service timed out' : err.message }
  }
})

// ---------------------------------------------------------------------------
// Window
// ---------------------------------------------------------------------------
function createWindow () {
  const { workArea } = screen.getPrimaryDisplay()
  const win = new BrowserWindow({
    x: workArea.x,
    y: workArea.y,
    width: workArea.width,
    height: workArea.height,
    autoHideMenuBar: true,
    backgroundColor: '#20C498',
    icon: path.join(__dirname, 'web', 'images', 'android-chrome-512x512.png'),
    title: 'PlayCal',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false
    }
  })
  win.maximize()

  // Links clicked inside journal entries open in the real browser.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url)) shell.openExternal(url)
    return { action: 'deny' }
  })
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith('file:')) {
      e.preventDefault()
      if (/^https?:/i.test(url)) shell.openExternal(url)
    }
  })

  win.loadFile(path.join(__dirname, 'web', 'index.html'))
  return win
}

app.whenReady().then(() => {
  createWindow()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
