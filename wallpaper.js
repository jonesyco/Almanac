// wallpaper.js - Windows only.
// Puts a BrowserWindow behind the desktop icons and forwards mouse input to it.
//
// How it works:
//  * Sending Progman the undocumented 0x052C message makes Explorer split the
//    desktop into an icon layer (SHELLDLL_DefView) and a WorkerW layer behind it.
//    - Windows 11 24H2+ ("raised desktop"): DefView and WorkerW are children of
//      Progman; our window is parented to Progman, between the two.
//    - Older Windows: DefView lives in a top-level WorkerW; our window is
//      parented to the *next* WorkerW, which sits behind the icons.
//  * Clicks on the desktop go to Explorer, not to us, so a low-level mouse hook
//    watches the mouse. When the desktop itself is under the pointer (not some
//    other app), the event is replayed into the page with sendInputEvent.
//    Nothing is swallowed: Explorer still sees every event.
//  * Keyboard input can't be forwarded reliably, so main.js lifts the window
//    out of the desktop ("edit mode") while you type.

const koffi = require('koffi')

const user32 = koffi.load('user32.dll')
const kernel32 = koffi.load('kernel32.dll')

const POINT = koffi.struct('POINT', { x: 'long', y: 'long' })
const MSLLHOOKSTRUCT = koffi.struct('MSLLHOOKSTRUCT', {
  pt: POINT,
  mouseData: 'uint32_t',
  flags: 'uint32_t',
  time: 'uint32_t',
  dwExtraInfo: 'uintptr_t'
})
const HookProc = koffi.proto('intptr_t __stdcall HookProc(int nCode, uintptr_t wParam, void *lParam)')

const FindWindowExW = user32.func('uintptr_t __stdcall FindWindowExW(uintptr_t parent, uintptr_t after, str16 cls, str16 title)')
const SendMessageTimeoutW = user32.func('intptr_t __stdcall SendMessageTimeoutW(uintptr_t hwnd, uint32_t msg, uintptr_t wp, intptr_t lp, uint32_t flags, uint32_t timeout, _Out_ uintptr_t *result)')
const SetParent = user32.func('uintptr_t __stdcall SetParent(uintptr_t child, uintptr_t parent)')
const GetParent = user32.func('uintptr_t __stdcall GetParent(uintptr_t hwnd)')
const GetAncestor = user32.func('uintptr_t __stdcall GetAncestor(uintptr_t hwnd, uint32_t flags)')
const IsWindow = user32.func('bool __stdcall IsWindow(uintptr_t hwnd)')
const SetWindowPos = user32.func('bool __stdcall SetWindowPos(uintptr_t hwnd, uintptr_t after, int x, int y, int cx, int cy, uint32_t flags)')
const GetWindowLongPtrW = user32.func('intptr_t __stdcall GetWindowLongPtrW(uintptr_t hwnd, int index)')
const SetWindowLongPtrW = user32.func('intptr_t __stdcall SetWindowLongPtrW(uintptr_t hwnd, int index, intptr_t value)')
const GetSystemMetrics = user32.func('int __stdcall GetSystemMetrics(int index)')
const WindowFromPoint = user32.func('uintptr_t __stdcall WindowFromPoint(POINT pt)')
const ClientToScreen = user32.func('bool __stdcall ClientToScreen(uintptr_t hwnd, _Inout_ POINT *pt)')
const GetClassNameW = user32.func('int __stdcall GetClassNameW(uintptr_t hwnd, _Out_ uint16_t *buf, int max)')
const GetDoubleClickTime = user32.func('uint32_t __stdcall GetDoubleClickTime()')
const SetWindowsHookExW = user32.func('uintptr_t __stdcall SetWindowsHookExW(int id, HookProc *proc, uintptr_t hmod, uint32_t thread)')
const CallNextHookEx = user32.func('intptr_t __stdcall CallNextHookEx(uintptr_t hook, int nCode, uintptr_t wParam, void *lParam)')
const UnhookWindowsHookEx = user32.func('bool __stdcall UnhookWindowsHookEx(uintptr_t hook)')
const SetForegroundWindow = user32.func('bool __stdcall SetForegroundWindow(uintptr_t hwnd)')
const keybd_event = user32.func('void __stdcall keybd_event(uint8_t vk, uint8_t scan, uint32_t flags, uintptr_t extra)')
const GetModuleHandleW = kernel32.func('uintptr_t __stdcall GetModuleHandleW(str16 name)')

const GWL_STYLE = -16
const WS_CHILD = 0x40000000
const WS_POPUP = 0x80000000
const SWP_NOSIZE = 0x0001
const SWP_NOMOVE = 0x0002
const SWP_NOZORDER = 0x0004
const SWP_NOACTIVATE = 0x0010
const SWP_SHOWWINDOW = 0x0040
const SWP_FRAMECHANGED = 0x0020
const GA_ROOT = 2
const WH_MOUSE_LL = 14
const SM_XVIRTUALSCREEN = 76
const SM_YVIRTUALSCREEN = 77

function hwndOf (win) {
  const buf = win.getNativeWindowHandle()
  return Number(buf.length >= 8 ? buf.readBigUInt64LE(0) : buf.readUInt32LE(0))
}

function className (hwnd) {
  const buf = new Uint16Array(64)
  const n = GetClassNameW(hwnd, buf, 64)
  return String.fromCharCode(...buf.slice(0, n))
}

/// findDesktopLayers() : asks Explorer for the wallpaper layer and returns
/// { parent, below, raised } - where to put our window.
function findDesktopLayers () {
  const progman = FindWindowExW(0, 0, 'Progman', null)
  if (!progman) throw new Error('Progman not found (is Explorer running?)')
  SendMessageTimeoutW(progman, 0x052C, 0xD, 0x1, 0, 1000, [0])
  SendMessageTimeoutW(progman, 0x052C, 0, 0, 0, 1000, [0])

  const defView = FindWindowExW(progman, 0, 'SHELLDLL_DefView', null)
  if (defView) {
    // Windows 11 24H2+: layers are children of Progman.
    const workerw = FindWindowExW(progman, 0, 'WorkerW', null)
    return { parent: progman, defView, workerw, raised: true }
  }
  // Older layout: find the top-level WorkerW that holds the icons; the
  // wallpaper WorkerW is the next one in z-order.
  let after = 0
  for (;;) {
    const w = FindWindowExW(0, after, 'WorkerW', null)
    if (!w) break
    if (FindWindowExW(w, 0, 'SHELLDLL_DefView', null)) {
      const behind = FindWindowExW(0, w, 'WorkerW', null)
      if (behind) return { parent: behind, raised: false }
    }
    after = w
  }
  throw new Error('Could not find the desktop wallpaper layer')
}

/// Wallpaper(win) : controller for one BrowserWindow
class Wallpaper {
  constructor (win) {
    this.win = win
    this.hwnd = hwndOf(win)
    this.attached = false
    this.layers = null
    this.rect = null        // physical-pixel rect on screen
    this.scale = 1
    this.originalStyle = null
    this.hook = 0
    this.hookPtr = null
    this.inside = false
    this.lastMove = ''
    this.buttons = { left: false, right: false, middle: false }
    this.lastDown = { time: 0, x: 0, y: 0, button: '', count: 0 }
  }

  /// setTarget(physicalRect, scaleFactor) : where the calendar should cover
  setTarget (rect, scale) {
    this.rect = rect
    this.scale = scale
    if (this.attached) this.place()
  }

  attach () {
    this.layers = findDesktopLayers()
    if (this.originalStyle === null) this.originalStyle = GetWindowLongPtrW(this.hwnd, GWL_STYLE)
    const style = (Number(this.originalStyle) & ~WS_POPUP) | WS_CHILD
    SetWindowLongPtrW(this.hwnd, GWL_STYLE, style)
    SetParent(this.hwnd, this.layers.parent)
    this.attached = true
    this.place()
    this.startHook()
  }

  /// place() : size and stack the window inside the desktop
  place () {
    if (!this.rect) return
    const vx = GetSystemMetrics(SM_XVIRTUALSCREEN)
    const vy = GetSystemMetrics(SM_YVIRTUALSCREEN)
    const { x, y, width, height } = this.rect
    const L = this.layers
    // In the raised layout, sit directly below the icon layer.
    const after = L.raised ? L.defView : 0
    SetWindowPos(this.hwnd, after, x - vx, y - vy, width, height,
      SWP_NOACTIVATE | SWP_SHOWWINDOW | SWP_FRAMECHANGED | (after ? 0 : SWP_NOZORDER))
    // ...and keep Explorer's own wallpaper layer below us.
    if (L.raised && L.workerw) {
      SetWindowPos(L.workerw, this.hwnd, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE)
    }
  }

  /// detach() : back to a normal top-level window (used for edit mode)
  detach () {
    if (!this.attached) return
    this.stopHook()
    this.sendLeave()
    SetParent(this.hwnd, 0)
    if (this.originalStyle !== null) SetWindowLongPtrW(this.hwnd, GWL_STYLE, this.originalStyle)
    this.attached = false
    if (this.rect) {
      const { x, y, width, height } = this.rect
      SetWindowPos(this.hwnd, 0, x, y, width, height, SWP_NOZORDER | SWP_FRAMECHANGED | SWP_SHOWWINDOW)
    }
  }

  /// pageOrigin() : where the page's top-left corner is on screen, in physical
  /// pixels. Windows keeps a few pixels of border even on a frameless window.
  pageOrigin () {
    const pt = { x: 0, y: 0 }
    ClientToScreen(this.hwnd, pt)
    return pt
  }

  /// isHealthy() : still parented where we put it? (Explorer restarts break this)
  isHealthy () {
    return this.attached && this.layers && IsWindow(this.layers.parent) &&
      GetParent(this.hwnd) === this.layers.parent
  }

  /// bringToFront() : focus a detached window even though Explorer had focus
  bringToFront () {
    // Windows only lets the foreground app hand out focus; a synthetic Alt
    // press satisfies that rule.
    keybd_event(0x12, 0, 0, 0)
    keybd_event(0x12, 0, 2, 0)
    SetForegroundWindow(this.hwnd)
  }

  // ---- mouse forwarding ---------------------------------------------------
  startHook () {
    if (this.hook) return
    this.hookPtr = koffi.register((nCode, wParam, lParam) => {
      if (nCode === 0) {
        try {
          this.onMouse(wParam, koffi.decode(lParam, MSLLHOOKSTRUCT))
        } catch (err) {
          console.error('wallpaper mouse hook:', err.message)
        }
      }
      return CallNextHookEx(0, nCode, wParam, lParam)
    }, koffi.pointer(HookProc))
    this.hook = SetWindowsHookExW(WH_MOUSE_LL, this.hookPtr, GetModuleHandleW(null), 0)
    if (!this.hook) console.error('Could not install the mouse hook; the wallpaper will not respond to clicks')
  }

  stopHook () {
    if (this.hook) UnhookWindowsHookEx(this.hook)
    this.hook = 0
    if (this.hookPtr) koffi.unregister(this.hookPtr)
    this.hookPtr = null
  }

  desktopUnder (pt) {
    const h = WindowFromPoint(pt)
    if (!h) return false
    if (h === this.hwnd) return true
    const root = GetAncestor(h, GA_ROOT)
    const cls = className(root)
    return cls === 'Progman' || cls === 'WorkerW'
  }

  send (event) {
    const wc = this.win.webContents
    if (!wc.isDestroyed()) wc.sendInputEvent(event)
  }

  sendLeave () {
    if (!this.inside) return
    this.inside = false
    this.send({ type: 'mouseLeave', x: -1, y: -1 })
  }

  modifiers () {
    const m = []
    if (this.buttons.left) m.push('leftButtonDown')
    if (this.buttons.right) m.push('rightButtonDown')
    if (this.buttons.middle) m.push('middleButtonDown')
    return m
  }

  onMouse (msg, info) {
    if (!this.rect || this.win.isDestroyed()) return
    const { pt } = info
    const r = this.rect
    const inRect = pt.x >= r.x && pt.y >= r.y && pt.x < r.x + r.width && pt.y < r.y + r.height
    const isUp = msg === 0x202 || msg === 0x205 || msg === 0x208
    // Keep delivering button-ups so a drag that started on the desktop ends.
    if (!inRect || (!isUp && !this.desktopUnder(pt))) {
      if (isUp) this.release(msg)
      this.sendLeave()
      return
    }
    const x = Math.round((pt.x - r.x) / this.scale)
    const y = Math.round((pt.y - r.y) / this.scale)
    if (!this.inside) {
      this.inside = true
      this.send({ type: 'mouseEnter', x, y })
    }

    switch (msg) {
      case 0x200: { // move
        const key = x + ',' + y
        if (key === this.lastMove) return
        this.lastMove = key
        this.send({ type: 'mouseMove', x, y, modifiers: this.modifiers() })
        break
      }
      case 0x201: this.down('left', x, y, info.time); break
      case 0x202: this.up('left', x, y); break
      case 0x204: this.down('right', x, y, info.time); break
      case 0x205: this.up('right', x, y); break
      case 0x207: this.down('middle', x, y, info.time); break
      case 0x208: this.up('middle', x, y); break
      case 0x20A: { // wheel
        const delta = (info.mouseData >> 16) << 16 >> 16
        this.send({ type: 'mouseWheel', x, y, deltaX: 0, deltaY: delta, wheelTicksY: delta / 120, canScroll: true })
        break
      }
    }
  }

  down (button, x, y, time) {
    const d = this.lastDown
    const near = Math.abs(d.x - x) <= 4 && Math.abs(d.y - y) <= 4
    const count = d.button === button && near && time - d.time <= GetDoubleClickTime() ? d.count + 1 : 1
    this.lastDown = { time, x, y, button, count }
    this.buttons[button] = true
    this.send({ type: 'mouseDown', x, y, button, clickCount: count, modifiers: this.modifiers() })
  }

  up (button, x, y) {
    this.buttons[button] = false
    this.send({ type: 'mouseUp', x, y, button, clickCount: this.lastDown.count || 1, modifiers: this.modifiers() })
  }

  release (msg) {
    const button = msg === 0x202 ? 'left' : msg === 0x205 ? 'right' : 'middle'
    if (this.buttons[button]) this.up(button, -1, -1)
  }

  dispose () {
    this.stopHook()
  }
}

module.exports = { Wallpaper, hwndOf }
