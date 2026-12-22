// desktop-picture.js - Windows only.
// Finds the desktop picture you chose in Windows (file, position and the colour
// around it) so the page can draw it behind a see-through calendar.

const fs = require('fs')
const path = require('path')
const koffi = require('koffi')

const advapi32 = koffi.load('advapi32.dll')
const RegGetValueW = advapi32.func('long __stdcall RegGetValueW(uintptr_t key, str16 subKey, str16 name, uint32_t flags, void *type, _Out_ uint16_t *data, _Inout_ uint32_t *size)')

const HKEY_CURRENT_USER = 0xFFFFFFFF80000001n
const RRF_RT_REG_SZ = 0x2
const READ_TIMEOUT = 3000 // the picture may be on a network drive that is off

// HKCU\Control Panel\Desktop\WallpaperStyle
const FITS = { 0: 'center', 2: 'stretch', 6: 'fit', 10: 'fill', 22: 'span' }

function readString (subKey, name) {
  const buf = new Uint16Array(1024)
  const size = [buf.byteLength]
  if (RegGetValueW(HKEY_CURRENT_USER, subKey, name, RRF_RT_REG_SZ, null, buf, size) !== 0) return ''
  return Buffer.from(buf.buffer, 0, size[0]).toString('utf16le').replace(/\0.*$/s, '')
}

/// windowsCopy() : the local copy of the picture that Windows keeps
function windowsCopy () {
  return path.join(process.env.APPDATA || '', 'Microsoft', 'Windows', 'Themes', 'TranscodedWallpaper')
}

/// readSettings() : { file, fit, color, version }. Cheap, and never touches
/// the picture's own drive. version changes when the picture's copy does.
function readSettings () {
  const desktop = 'Control Panel\\Desktop'
  const tiled = readString(desktop, 'TileWallpaper') === '1'
  const rgb = readString('Control Panel\\Colors', 'Background').split(' ').map(Number)
  const validColor = rgb.length === 3 && rgb.every((n) => n >= 0 && n <= 255)
  let version = 0
  try { version = fs.statSync(windowsCopy()).mtimeMs } catch { /* no copy */ }
  return {
    file: readString(desktop, 'WallPaper'),
    fit: tiled ? 'tile' : FITS[readString(desktop, 'WallpaperStyle')] || 'fill',
    color: validColor ? 'rgb(' + rgb.join(', ') + ')' : 'rgb(0, 0, 0)',
    version
  }
}

/// imageType(bytes) : MIME type if Chromium can show it, else null
function imageType (b) {
  if (b.length < 12) return null
  if (b[0] === 0xFF && b[1] === 0xD8) return 'image/jpeg'
  if (b.readUInt32BE(0) === 0x89504E47) return 'image/png'
  const start = b.toString('latin1', 0, 4)
  if (start.startsWith('BM')) return 'image/bmp'
  if (start === 'GIF8') return 'image/gif'
  if (start === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return 'image/webp'
  return null
}

async function readImage (file) {
  let timer
  const timeout = new Promise((resolve, reject) => {
    timer = setTimeout(() => reject(new Error('timed out')), READ_TIMEOUT)
  })
  try {
    const bytes = await Promise.race([fs.promises.readFile(file), timeout])
    const type = imageType(bytes)
    return type && { bytes, type }
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

/// readPicture(settings) : { bytes, type }, or null if there is no picture or
/// neither it nor Windows' copy can be read
async function readPicture (settings) {
  if (!settings.file) return null
  return await readImage(settings.file) || await readImage(windowsCopy())
}

module.exports = { readSettings, readPicture }
