import { app, BrowserWindow, Tray, Menu, globalShortcut, screen, ipcMain, Notification } from 'electron'
import { runtimeAsset } from './runtime-assets'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

export function hudAnchor(display: { x: number; y: number; width: number; height: number }) {
  return [
    Math.round(display.x + (display.width - 680) / 2),
    Math.round(display.y + display.height * 0.16)
  ] as const
}

export function resident(win: BrowserWindow, autonomy: any, event: Function, stop: Function) {
  const file = runtimeAsset('hud.html')
  const tray = new Tray(path.join(__dirname, 'iris.ico'))
  tray.setToolTip('IRIS 2.0 Personale')
  const hud = new BrowserWindow({
    width: 680,
    height: 76,
    show: false,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: false,
    hasShadow: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      devTools: false
    }
  })
  hud.setAlwaysOnTop(true, 'screen-saver')
  hud.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  hud.webContents.on('will-navigate', (e) => e.preventDefault())
  void Promise.resolve(hud.loadFile(file)).catch((error) => {
    console.error('Caricamento HUD non riuscito', error)
    event({ type: 'notice', message: 'HUD non disponibile. Controlla i file di IRIS.' })
  })
  // Read only the HWND, before the HUD takes keyboard focus. Resolve it against
  // a fresh window enumeration on each request so closed windows are discarded.
  let previous = 0
  let foreground: (() => number) | undefined
  try {
    foreground = require('koffi').load('user32.dll').func('uintptr_t __stdcall GetForegroundWindow()')
  } catch {
    /* use the current Z order if native bindings are unavailable */
  }
  const remember = () => {
    if (foreground && !win.isFocused() && !hud.isFocused()) previous = foreground()
  }
  let quitting = false
  let closing: ReturnType<typeof setTimeout> | undefined
  let maxHeight = 440
  let currentHeight = 76
  function resize(value: number) {
    if (!Number.isFinite(value)) return
    const height = Math.min(maxHeight, Math.max(76, Math.ceil(value)))
    if (height !== currentHeight) {
      hud.setSize(680, height)
      currentHeight = height
    }
  }
  function dismiss() {
    if (closing) return
    send('dismiss')
    closing = setTimeout(() => {
      closing = undefined
      if (!hud.isDestroyed()) hud.hide()
    }, 140)
  }
  const show = () => {
    remember()
    hud.hide()
    if (win.isMinimized()) win.restore()
    win.show()
    win.focus()
  }
  const toggle = () => {
    if (hud.isVisible() && !closing) {
      dismiss()
      return
    }
    clearTimeout(closing)
    closing = undefined
    const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint())
    const bounds = display.bounds || display.workArea
    maxHeight = Math.min(440, Math.floor(bounds.height * 0.78))
    resize(76)
    remember()
    hud.setPosition(...hudAnchor(bounds))
    hud.show()
    hud.focus()
    send('focus')
  }
  const send = (type: string, text = '') => {
    if (!hud.isDestroyed() && (type !== 'token' || hud.isVisible())) hud.webContents.send('iris-event', { type, text })
  }
  const command = (e: any, op: string, text: string) => {
    if (
      e.sender !== hud.webContents ||
      e.senderFrame !== hud.webContents.mainFrame ||
      e.senderFrame?.url !== pathToFileURL(file).href
    )
      return
    if (op === 'resize' && hud.isVisible()) resize(Number(text))
    if (op === 'stop') {
      stop()
      event({ type: 'hud-stop' })
      hud.hide()
    }
    if (op === 'main') show()
    if (op === 'mic') event({ type: 'hud-mic' })
    if (op === 'submit' && typeof text === 'string' && text.trim())
      event({ type: 'hud-command', text: text.slice(0, 4000) })
  }
  ipcMain.on('hud-control', command)
  const login = {
    path: process.execPath,
    args: [...(app.isPackaged ? [] : [app.getAppPath()]), '--iris-tray']
  }
  // Electron uses HKCU\Software\Microsoft\Windows\CurrentVersion\Run on Windows.
  const refresh = () =>
    tray.setContextMenu(
      Menu.buildFromTemplate([
        { label: 'Apri HUD (Alt+Spazio)', click: toggle },
        { label: 'Apri Finestra Principale', click: show },
        { type: 'separator' },
        {
          label: 'Autonomia Totale',
          type: 'checkbox',
          checked: autonomy.isActive(),
          click: (item) => autonomy.set(item.checked)
        },
        {
          label: 'Avvio automatico con Windows',
          type: 'checkbox',
          checked: app.getLoginItemSettings(login).openAtLogin,
          click: (item) => {
            app.setLoginItemSettings({ ...login, openAtLogin: item.checked })
            refresh()
          }
        },
        { type: 'separator' },
        { label: 'Esci completamente', click: () => app.quit() }
      ])
    )
  refresh()
  tray.on('double-click', show)
  if (!globalShortcut.register('Alt+Space', toggle))
    new Notification({
      title: 'IRIS',
      body: 'Alt+Spazio occupato. Apri HUD dal menu IRIS.'
    }).show()
  win.on('close', (e) => {
    if (!quitting) {
      e.preventDefault()
      win.hide()
    }
  })
  hud.on('close', (e) => {
    if (!quitting) {
      e.preventDefault()
      dismiss()
    }
  })
  app.once('before-quit', () => {
    quitting = true
    clearTimeout(closing)
    globalShortcut.unregister('Alt+Space')
    ipcMain.removeListener('hud-control', command)
    tray.destroy()
  })
  return { refresh, send, previous: () => previous }
}

export function forwardWatchAlert(telegram:{alert:(text:string)=>Promise<void>},text:string){
 void telegram.alert(text).catch(()=>console.warn('Inoltro avviso Telegram non riuscito.'))
}
