// Main-process side of the dream board, shared by Morrow and Almanac.
// Reads and writes %APPDATA%\Morrow\dreams.json and its images folder, and
// tells every window when the file changes (also when the other app wrote it).
//
//   const dreamsFile = require('./web/dreamboard/dreams-file.cjs')
//   dreamsFile.register(ipcMain, { dir: path.join(app.getPath('appData'), 'Morrow') })

const fs = require('fs')
const path = require('path')
const crypto = require('crypto')

const FILE = 'dreams.json'
const MAX_JSON = 10 * 1024 * 1024
const MAX_IMAGE = 15 * 1024 * 1024
const MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif' }
const IMAGE_REF = /^images\/[A-Za-z0-9_.-]+$/

function sleepSync (ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)
}

/// createDreamsFile(dir) : file access with no Electron dependency (testable)
function createDreamsFile (dir) {
  const file = path.join(dir, FILE)
  let lastText = null // what we last read or wrote, to skip our own changes

  function readText () {
    try {
      return fs.readFileSync(file, 'utf8')
    } catch (err) {
      if (err.code === 'ENOENT') return null
      throw err
    }
  }

  function parse (text) {
    if (text == null) return null
    try {
      return JSON.parse(text)
    } catch (err) {
      console.error('dreams.json is not valid JSON: ' + err.message)
      return null
    }
  }

  return {
    file,
    dir,

    /// load() : the parsed file, or null if it does not exist (or is broken)
    load () {
      const text = readText()
      lastText = text
      return parse(text)
    },

    /// save(data) : writes a temp file and renames it over dreams.json, so a
    /// crash never leaves half a file behind
    save (data) {
      if (!data || typeof data !== 'object' || !Array.isArray(data.dreams)) throw new Error('Not dream board data')
      const text = JSON.stringify(data, null, 2) + '\n'
      if (text.length > MAX_JSON) throw new Error('dreams.json would be too large')
      fs.mkdirSync(dir, { recursive: true })
      const tmp = file + '.' + process.pid + '.tmp'
      fs.writeFileSync(tmp, text)
      // Windows refuses the rename while the other app is reading: retry briefly.
      for (let attempt = 0; ; attempt++) {
        try {
          fs.renameSync(tmp, file)
          break
        } catch (err) {
          if (attempt >= 8 || !['EPERM', 'EBUSY', 'EACCES'].includes(err.code)) {
            try { fs.unlinkSync(tmp) } catch {}
            throw err
          }
          sleepSync(25 * (attempt + 1))
        }
      }
      lastText = text
    },

    /// changed() : the new contents if the file changed since we last read or
    /// wrote it, else undefined. null means it was deleted.
    changed () {
      let text
      try { text = readText() } catch { return undefined }
      if (text === lastText) return undefined
      lastText = text
      return parse(text)
    },

    /// readImage("images/x.webp") : a data: URL, or null
    readImage (ref) {
      if (!IMAGE_REF.test(String(ref))) return null
      const ext = path.extname(ref).slice(1).toLowerCase()
      if (!MIME[ext]) return null
      try {
        const full = path.join(dir, ref)
        if (fs.statSync(full).size > MAX_IMAGE) return null
        return 'data:' + MIME[ext] + ';base64,' + fs.readFileSync(full).toString('base64')
      } catch {
        return null
      }
    },

    /// addImage(bytes, ext) : saves a photo into images/ and returns its ref
    addImage (bytes, ext) {
      ext = String(ext || '').toLowerCase().replace(/^\./, '')
      if (!MIME[ext]) throw new Error('Unsupported image type: ' + ext)
      const buf = Buffer.from(bytes)
      if (!buf.length || buf.length > MAX_IMAGE) throw new Error('Image is empty or larger than 15 MB')
      const name = 'img_' + crypto.randomBytes(6).toString('hex') + '.' + (ext === 'jpeg' ? 'jpg' : ext)
      fs.mkdirSync(path.join(dir, 'images'), { recursive: true })
      fs.writeFileSync(path.join(dir, 'images', name), buf)
      return 'images/' + name
    }
  }
}

/// register(ipcMain, { dir, allWebContents }) : IPC handlers for preload's
/// window.dreams, and a watcher that sends 'dreams:changed' to every window
/// (allWebContents() returns the webContents to notify).
function register (ipcMain, { dir, allWebContents }) {
  const store = createDreamsFile(dir)
  let watching = false

  function startWatching () {
    if (watching) return
    watching = true
    // Polling stat survives the file being replaced by rename and works
    // before the file (or the folder) exists.
    fs.watchFile(store.file, { interval: 1500 }, () => {
      const data = store.changed()
      if (data === undefined) return
      for (const wc of allWebContents()) {
        if (!wc.isDestroyed()) wc.send('dreams:changed', data)
      }
    })
  }

  ipcMain.handle('dreams:load', () => {
    startWatching()
    return store.load()
  })
  ipcMain.handle('dreams:save', (_e, data) => {
    store.save(data)
    return true
  })
  ipcMain.handle('dreams:image', (_e, ref) => store.readImage(ref))
  ipcMain.handle('dreams:add-image', (_e, bytes, ext) => store.addImage(bytes, ext))

  return {
    store,
    dispose () { fs.unwatchFile(store.file) }
  }
}

module.exports = { createDreamsFile, register }
