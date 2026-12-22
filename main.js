// Almanac - Electron main process
const { app, BrowserWindow, ipcMain, screen, shell, Tray, Menu, nativeImage, powerMonitor, webContents } = require('electron')
const path = require('path')
const fs = require('fs')

const isWindows = process.platform === 'win32'
const { Wallpaper } = isWindows ? require('./wallpaper') : {}
const desktopPicture = isWindows ? require('./desktop-picture') : null
const dreamsFile = require('./web/dreamboard/dreams-file.cjs')

// The app used to be called PlayCal. Move its data folder (tasks, journal,
// events, config.json) to the new name once; if that fails, keep using it.
function migrateOldDataFolder () {
  const current = app.getPath('userData')
  if (current !== path.join(app.getPath('appData'), 'Almanac')) return // custom path (tests)
  const old = path.join(app.getPath('appData'), 'PlayCal')
  // Done already, or never used? ("Local State" exists once Chromium has run.)
  if (!fs.existsSync(old) || fs.existsSync(path.join(current, 'Local State'))) return
  try {
    if (fs.existsSync(current)) fs.rmSync(current, { recursive: true }) // empty shell from this launch
    fs.renameSync(old, current)
  } catch (err) {
    console.error('Could not move ' + old + ', still using it: ' + err.message)
    app.setPath('userData', old)
  }
}
migrateOldDataFolder()

// One copy only: starting it again (or from the login item) opens edit mode.
if (!app.requestSingleInstanceLock()) {
  app.quit()
  return
}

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
// Window preferences (wallpaper on/off, which display), kept in userData.
// ---------------------------------------------------------------------------
const prefsFile = path.join(app.getPath('userData'), 'prefs.json')
const prefs = Object.assign({ wallpaper: isWindows, displayId: null }, readJson(prefsFile))
// Automated tests run the page in an ordinary window.
if (process.env.ALMANAC_NO_WALLPAPER) prefs.wallpaper = false

function readJson (file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')) } catch { return {} }
}
function savePrefs () {
  fs.mkdirSync(path.dirname(prefsFile), { recursive: true })
  fs.writeFileSync(prefsFile, JSON.stringify(prefs, null, 2))
}

// ---------------------------------------------------------------------------
// API calls happen here so keys never reach the page.
// ---------------------------------------------------------------------------
const weatherCache = new Map()

function pad (n) { return String(n).padStart(2, '0') }

// Almanac date keys look like "2024-3-5"; the weather API wants "2024-03-05".
function isoDate (dateKey) {
  const m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(String(dateKey))
  if (!m) throw new Error('Bad date: ' + dateKey)
  return m[1] + '-' + pad(m[2]) + '-' + pad(m[3])
}

ipcMain.handle('almanac:features', () => ({
  weather: Boolean(config.visualCrossingKey),
  horoscope: Boolean(config.apiNinjasKey)
}))

ipcMain.handle('almanac:weather', async (_e, zip, dateKey) => {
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

// Horoscopes come from API Ninjas (https://api-ninjas.com/api/horoscope).
// A free key only gets today's reading; the page saves it for that day.
const ZODIAC = ['aries', 'taurus', 'gemini', 'cancer', 'leo', 'virgo', 'libra',
  'scorpio', 'sagittarius', 'capricorn', 'aquarius', 'pisces']

ipcMain.handle('almanac:horoscope', async (_e, sign) => {
  if (!config.apiNinjasKey) return { error: 'No API Ninjas key in config.json' }
  const zodiac = String(sign).toLowerCase()
  if (!ZODIAC.includes(zodiac)) return { error: 'Unknown sign: ' + sign }
  const url = 'https://api.api-ninjas.com/v1/horoscope?zodiac=' + zodiac
  try {
    const res = await fetch(url, {
      headers: { 'X-Api-Key': config.apiNinjasKey },
      signal: AbortSignal.timeout(15000)
    })
    if (res.status === 401 || res.status === 403) return { error: 'API Ninjas rejected the key' }
    if (res.status === 429) return { error: 'API Ninjas limit reached, try again later' }
    if (!res.ok) return { error: 'Horoscope service returned ' + res.status }
    const json = await res.json()
    if (!json || typeof json.horoscope !== 'string') return { error: 'No horoscope in the reply' }
    return { data: { horoscope: json.horoscope, sign: json.sign, date: json.date } }
  } catch (err) {
    return { error: err.name === 'TimeoutError' ? 'horoscope service timed out' : err.message }
  }
})

// ---------------------------------------------------------------------------
// Dream board: dreams.json is shared with Morrow, in Morrow's data folder.
// The page only asks for it once "Dream board" is ticked in the options.
// ---------------------------------------------------------------------------
const dreams = dreamsFile.register(ipcMain, {
  dir: process.env.ALMANAC_DREAMS_DIR || path.join(app.getPath('appData'), 'Morrow'),
  allWebContents: () => webContents.getAllWebContents()
})

// ---------------------------------------------------------------------------
// Window, wallpaper mode and edit mode
//
// Wallpaper mode: a borderless window placed behind the desktop icons; mouse
// input is forwarded to it (see wallpaper.js). When the page needs the
// keyboard (a day is open, a text box is clicked) it asks for "edit mode": the
// window is lifted out of the desktop and focused, and goes back afterwards.
// Window mode: an ordinary maximized window.
// ---------------------------------------------------------------------------
let win = null
let wallpaper = null
let editMode = false
let quitting = false
let tray = null
let healthTimer = null
let leaveTimer = null
let pictureTimer = null
let checkPicture = null
let picture = {} // last one read: { file, version, image }

function targetDisplay () {
  const all = screen.getAllDisplays()
  return all.find((d) => d.id === prefs.displayId) || screen.getPrimaryDisplay()
}

function useWallpaper () {
  return isWindows && prefs.wallpaper
}

function createWindow () {
  const display = targetDisplay()
  const { workArea } = display
  const wallpaperMode = useWallpaper()

  win = new BrowserWindow({
    x: workArea.x,
    y: workArea.y,
    width: workArea.width,
    height: workArea.height,
    frame: !wallpaperMode,
    skipTaskbar: wallpaperMode,
    show: false,
    autoHideMenuBar: true,
    backgroundColor: '#0b1020',
    icon: path.join(__dirname, 'web', 'images', 'android-chrome-512x512.png'),
    title: 'Almanac',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      backgroundThrottling: false
    }
  })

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

  win.once('ready-to-show', () => {
    if (wallpaperMode) {
      startWallpaper()
    } else {
      win.show()
      win.maximize()
    }
  })

  // In edit mode, clicking another app puts the calendar back on the desktop.
  win.on('blur', () => {
    if (editMode) setTimeout(() => { if (editMode && win && !win.isFocused()) leaveEditMode() }, 150)
  })

  win.on('closed', () => {
    if (wallpaper) wallpaper.dispose()
    wallpaper = null
    win = null
    editMode = false
    // Explorer restarting destroys windows parented to the desktop: come back.
    if (!quitting && useWallpaper()) setTimeout(createWindow, 2000)
  })

  win.loadFile(path.join(__dirname, 'web', 'index.html'))
}

function physicalWorkArea () {
  const display = targetDisplay()
  return { rect: screen.dipToScreenRect(null, display.workArea), scale: display.scaleFactor }
}

function startWallpaper () {
  try {
    wallpaper = new Wallpaper(win)
    const { rect, scale } = physicalWorkArea()
    wallpaper.setTarget(rect, scale)
    wallpaper.attach()
    win.showInactive()
    win.setFocusable(false)
    clearInterval(healthTimer)
    healthTimer = setInterval(checkWallpaper, 5000)
  } catch (err) {
    console.error('Wallpaper mode failed, using a normal window:', err.message)
    wallpaper = null
    win.setSkipTaskbar(false)
    win.show()
  }
}

/// checkWallpaper() : re-attach if Explorer rebuilt the desktop
function checkWallpaper () {
  if (!wallpaper || editMode || !win) return
  if (!wallpaper.isHealthy()) {
    try {
      wallpaper.attach()
    } catch (err) {
      console.error('Re-attach failed:', err.message)
    }
  }
}

function repositionWallpaper () {
  if (!win) return
  const { rect, scale } = physicalWorkArea()
  if (wallpaper) wallpaper.setTarget(rect, scale)
  else win.setBounds(targetDisplay().workArea)
}

function enterEditMode () {
  clearTimeout(leaveTimer)
  if (!win) return
  if (!wallpaper) {
    win.show()
    win.focus()
    return
  }
  if (editMode) return
  editMode = true
  win.setFocusable(true)
  wallpaper.detach()
  win.setAlwaysOnTop(true, 'floating')
  win.show()
  wallpaper.bringToFront()
  win.focus()
  // Not topmost for good: only long enough to win focus.
  setTimeout(() => { if (win) win.setAlwaysOnTop(false) }, 300)
  win.webContents.send('almanac:mode', 'edit')
  if (checkPicture) checkPicture() // the page may have shifted by its border
}

function leaveEditMode () {
  clearTimeout(leaveTimer)
  if (!editMode || !win || !wallpaper) return
  editMode = false
  win.setAlwaysOnTop(false)
  try {
    wallpaper.attach()
  } catch (err) {
    console.error('Could not return to the desktop:', err.message)
  }
  win.setFocusable(false)
  win.webContents.send('almanac:mode', 'wallpaper')
  if (checkPicture) checkPicture()
}

// The page says when it needs the keyboard (a day is open, a box has focus).
ipcMain.on('almanac:interactive', (_e, wanted) => {
  if (wanted) enterEditMode()
  else {
    clearTimeout(leaveTimer)
    leaveTimer = setTimeout(leaveEditMode, 250)
  }
})

// See-through calendar: the page draws the desktop picture itself. box is where
// the picture goes, relative to the page; in window mode it fills the window.
function pictureState () {
  const settings = desktopPicture.readSettings()
  let box = null
  if (wallpaper) {
    const { bounds, scaleFactor } = targetDisplay()
    const areas = (settings.fit === 'span' ? screen.getAllDisplays().map((d) => d.bounds) : [bounds])
      .map((area) => screen.dipToScreenRect(null, area))
    const origin = wallpaper.pageOrigin()
    const left = Math.min(...areas.map((a) => a.x))
    const top = Math.min(...areas.map((a) => a.y))
    box = {
      x: (left - origin.x) / scaleFactor,
      y: (top - origin.y) / scaleFactor,
      width: (Math.max(...areas.map((a) => a.x + a.width)) - left) / scaleFactor,
      height: (Math.max(...areas.map((a) => a.y + a.height)) - top) / scaleFactor
    }
  }
  return { settings, box }
}

ipcMain.handle('almanac:desktop-picture', async () => {
  if (!desktopPicture) return null
  const state = pictureState()
  watchPicture(JSON.stringify(state))
  const { file, version } = state.settings
  if (!picture.image || picture.file !== file || picture.version !== version) {
    picture = { file, version, image: await desktopPicture.readPicture(state.settings) }
  }
  const { image } = picture
  return image && { ...image, fit: state.settings.fit, color: state.settings.color, box: state.box }
})

/// watchPicture(shown) : tell the page when the picture, its position or the
/// display differs from what it was last given. Only runs once it has asked.
function watchPicture (shown) {
  clearInterval(pictureTimer)
  checkPicture = () => {
    const now = JSON.stringify(pictureState())
    if (now === shown || !win) return
    shown = now
    win.webContents.send('almanac:desktop-picture-changed')
  }
  pictureTimer = setInterval(checkPicture, 5000)
}

function setWallpaperMode (on) {
  prefs.wallpaper = on
  savePrefs()
  recreateWindow()
}

function setDisplay (id) {
  prefs.displayId = id
  savePrefs()
  if (wallpaper && !editMode) repositionWallpaper()
  else recreateWindow()
  buildTrayMenu()
}

function recreateWindow () {
  if (!win) return createWindow()
  const old = win
  old.removeAllListeners('closed')
  if (wallpaper) wallpaper.dispose()
  wallpaper = null
  editMode = false
  win = null
  old.destroy()
  createWindow()
  buildTrayMenu()
}

// ---------------------------------------------------------------------------
// Tray
// ---------------------------------------------------------------------------
function startWithWindows () {
  return app.getLoginItemSettings(loginItemOptions()).openAtLogin
}

function loginItemOptions () {
  // While developing, Electron itself is the executable and needs the app path.
  return app.isPackaged ? {} : { path: process.execPath, args: [app.getAppPath()] }
}

function buildTrayMenu () {
  if (!tray) return
  const displays = screen.getAllDisplays()
  const current = targetDisplay()
  const menu = Menu.buildFromTemplate([
    { label: 'Edit calendar', click: enterEditMode },
    { type: 'separator' },
    {
      label: 'Wallpaper mode',
      type: 'checkbox',
      checked: useWallpaper(),
      enabled: isWindows,
      click: (item) => setWallpaperMode(item.checked)
    },
    {
      label: 'Display',
      submenu: displays.map((d, i) => ({
        label: 'Display ' + (i + 1) + ' \u2013 ' + d.size.width + '\u00d7' + d.size.height +
          (d.id === screen.getPrimaryDisplay().id ? ' (primary)' : ''),
        type: 'radio',
        checked: d.id === current.id,
        click: () => setDisplay(d.id)
      }))
    },
    {
      label: 'Start with Windows',
      type: 'checkbox',
      checked: startWithWindows(),
      click: (item) => app.setLoginItemSettings({ openAtLogin: item.checked, ...loginItemOptions() })
    },
    { type: 'separator' },
    { label: 'Reload', click: () => win && win.webContents.reload() },
    { label: 'Developer tools', click: () => { if (win) { enterEditMode(); win.webContents.openDevTools({ mode: 'detach' }) } } },
    { type: 'separator' },
    { label: 'Quit Almanac', click: () => { quitting = true; app.quit() } }
  ])
  tray.setContextMenu(menu)
}

function createTray () {
  const icon = nativeImage.createFromPath(path.join(__dirname, 'web', 'images', 'favicon-32x32.png')).resize({ width: 16, height: 16 })
  tray = new Tray(icon)
  tray.setToolTip('Almanac')
  tray.on('double-click', enterEditMode)
  tray.on('click', enterEditMode)
  buildTrayMenu()
}

// ---------------------------------------------------------------------------
app.whenReady().then(() => {
  createWindow()
  createTray()

  screen.on('display-metrics-changed', repositionWallpaper)
  screen.on('display-added', () => { repositionWallpaper(); buildTrayMenu() })
  screen.on('display-removed', () => { repositionWallpaper(); buildTrayMenu() })
  powerMonitor.on('resume', () => setTimeout(() => { repositionWallpaper(); checkWallpaper() }, 3000))

  app.on('second-instance', enterEditMode)
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('before-quit', () => {
  quitting = true
  clearInterval(healthTimer)
  clearInterval(pictureTimer)
  if (wallpaper) wallpaper.dispose()
  dreams.dispose()
})

app.on('window-all-closed', () => {
  // In wallpaper mode the window is recreated if Explorer destroys it.
  if (quitting || !useWallpaper()) app.quit()
})
