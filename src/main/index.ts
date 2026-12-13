import { join } from 'node:path'
import { BrowserWindow, Menu, type MenuItemConstructorOptions, app, clipboard, dialog, ipcMain, nativeTheme, shell } from 'electron'
import { runCapture } from './capture'
import { registerFileHandlers } from './files'
import { applyTheme, loadSettings, registerSettingsHandlers } from './settings'
import { buildMenu } from './menu'
import { startMcpServer } from './mcp'
import { discardRecovery, registerRecoveryHandlers } from './recovery'

const isMac = process.platform === 'darwin'
const isWin = process.platform === 'win32'
const isDev = !app.isPackaged

/**
 * Automated test mode: PX_EVAL runs an expression, PX_CAPTURE builds sample
 * models and photographs them. Both run unattended and must therefore not
 * behave like an ordinary window.
 */
const DIAGNOSE = isDev && Boolean(process.env['PX_EVAL'] ?? process.env['PX_CAPTURE'])

/** Only relevant where neither vibrancy (macOS) nor Mica (Windows) is available. */
function fallbackBackground(): string {
  return nativeTheme.shouldUseDarkColors ? '#1c1c1e' : '#ececec'
}

function createWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1360,
    height: 880,
    minWidth: 960,
    minHeight: 620,
    show: false,
    // Custom title bar: the tabs live there.
    titleBarStyle: isMac ? 'hiddenInset' : 'hidden',
    trafficLightPosition: isMac ? { x: 14, y: 15 } : undefined,
    titleBarOverlay: isWin
      ? {
          color: '#00000000',
          symbolColor: nativeTheme.shouldUseDarkColors ? '#ffffff' : '#000000',
          height: 44
        }
      : undefined,
    // Translucent window chrome. Requires that the window gets no opaque
    // background -- hence no backgroundColor here.
    vibrancy: isMac ? 'sidebar' : undefined,
    visualEffectState: 'active',
    backgroundMaterial: isWin ? 'mica' : undefined,
    backgroundColor: isMac || isWin ? undefined : fallbackBackground(),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      spellcheck: false,
      // Chromium throttles timers in hidden windows down to one call per minute.
      // For the automated runs, which consist of many short waits, that would
      // mean standstill.
      backgroundThrottling: !DIAGNOSE
    }
  })

  // Only show once something has really been drawn -- no white flash.
  win.on('ready-to-show', () => win.show())

  // External links belong in the browser, not in an app window.
  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url)
    return { action: 'deny' }
  })

  // The app zooms itself; the built-in page zoom would collide with that.
  win.webContents.on('did-finish-load', () => {
    win.webContents.setZoomFactor(1)
    win.webContents.setVisualZoomLevelLimits(1, 1)
  })

  if (isDev && process.env['ELECTRON_RENDERER_URL']) {
    win.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    win.loadFile(join(__dirname, '../renderer/index.html'))
  }

  return win
}

/**
 * Only one running instance. Two would share settings and the recovery
 * file -- the second would take the first one's unsaved models for crash
 * leftovers. A second launch therefore brings the window to the front.
 * Not in test mode: that has to be able to run next to an open app.
 */
// exit quits immediately -- whenReady must not build a window in this instance.
if (!DIAGNOSE && !app.requestSingleInstanceLock()) app.exit(0)
app.on('second-instance', () => {
  const win = BrowserWindow.getAllWindows()[0]
  if (!win) return
  if (win.isMinimized()) win.restore()
  win.focus()
})

app.whenReady().then(() => {
  app.setAppUserModelId('de.parallax.app')
  // Packaged, the icon comes from the bundle; unpackaged the Dock would show Electron's own.
  if (!app.isPackaged) app.dock?.setIcon(join(app.getAppPath(), 'build/icon.png'))

  registerFileHandlers()
  registerSettingsHandlers()
  startMcpServer()
  // In test mode, neither pull in old models nor leave any behind.
  registerRecoveryHandlers(!DIAGNOSE)

  // Apply the saved appearance before the first frame.
  void loadSettings().then((s) => applyTheme(s.theme))

  // The clipboard goes through the main process: in the renderer, access is
  // restricted depending on the page's origin, here it never is.
  ipcMain.handle('clipboard:write', (_event, text: string) => clipboard.writeText(text))
  ipcMain.handle('clipboard:read', () => clipboard.readText())

  /**
   * Native context menu. Deliberately not rebuilt in HTML: a context menu
   * should feel like the operating system's -- with its font, spacing and
   * keyboard handling.
   */
  ipcMain.handle(
    'menu:context',
    (event, items: { id?: string; label?: string; type?: 'separator'; enabled?: boolean; accelerator?: string }[]) =>
      new Promise<string | null>((resolve) => {
        let answered = false
        const respond = (value: string | null) => {
          if (answered) return
          answered = true
          resolve(value)
        }

        const template: MenuItemConstructorOptions[] = items.map((item) =>
          item.type === 'separator'
            ? { type: 'separator' }
            : {
                label: item.label,
                enabled: item.enabled !== false,
                accelerator: item.accelerator,
                // The shortcuts are only shown as hints; they are bound in the app menu.
                registerAccelerator: false,
                click: () => respond(item.id ?? null)
              }
        )

        const menu = Menu.buildFromTemplate(template)
        const win = BrowserWindow.fromWebContents(event.sender)
        menu.popup({
          ...(win ? { window: win } : {}),
          // Also called when closing without a choice.
          callback: () => setTimeout(() => respond(null), 0)
        })
      })
  )

  /**
   * Question with several answers. Returns the index of the chosen button --
   * or the cancel index if the window is closed.
   */
  ipcMain.handle(
    'app:confirm',
    async (
      event,
      request: { message: string; detail?: string; buttons: string[]; defaultId?: number; cancelId?: number }
    ) => {
      const owner = BrowserWindow.fromWebContents(event.sender)
      const options = {
        type: 'warning' as const,
        message: request.message,
        detail: request.detail,
        buttons: request.buttons,
        defaultId: request.defaultId ?? 0,
        cancelId: request.cancelId ?? request.buttons.length - 1,
        noLink: true
      }
      const { response } = owner
        ? await dialog.showMessageBox(owner, options)
        : await dialog.showMessageBox(options)
      return response
    }
  )

  /**
   * The UI reports how many models are unsaved. The main process needs this
   * when the window closes -- at that point it can no longer ask the UI.
   */
  let unsaved = 0
  ipcMain.on('app:dirty-count', (_event, count: number) => {
    unsaved = Number.isFinite(count) ? count : 0
  })

  ipcMain.handle(
    'app:message',
    async (event, request: { type: 'info' | 'warning' | 'error'; message: string; detail?: string }) => {
      const owner = BrowserWindow.fromWebContents(event.sender)
      const options = {
        type: request.type,
        message: request.message,
        detail: request.detail,
        buttons: ['OK'],
        noLink: true
      }
      if (owner) await dialog.showMessageBox(owner, options)
      else await dialog.showMessageBox(options)
    }
  )

  ipcMain.handle('app:info', () => ({
    version: app.getVersion(),
    platform: process.platform,
    electron: process.versions.electron
  }))

  const win = createWindow()
  buildMenu(win)

  // Ask before closing the window while anything is unsaved.
  // The UI can no longer be queried at that moment -- which is why the main
  // process keeps the counter itself.
  // In test mode (PX_EVAL, PX_CAPTURE) the window has to close without
  // asking -- otherwise an automated run waits forever for an answer nobody
  // gives.
  const automated = DIAGNOSE

  // A crashed or hung UI must never leave a dead window behind. Reloading
  // brings the unsaved models back through the recovery file. At most one
  // reload per minute: a model that crashes again on reopening would loop.
  let lastReload = 0
  const reload = () => {
    if (Date.now() - lastReload < 60_000) return
    lastReload = Date.now()
    win.webContents.reload()
  }
  if (!automated) {
    win.webContents.on('render-process-gone', (_e, details) => {
      if (details.reason !== 'clean-exit') reload()
    })
    win.webContents.on('unresponsive', () => {
      void dialog
        .showMessageBox(win, {
          type: 'warning',
          message: 'Parallax is not responding.',
          detail: 'Reload the window? Unsaved models are restored from the last automatic backup.',
          buttons: ['Wait', 'Reload'],
          defaultId: 0,
          cancelId: 0,
          noLink: true
        })
        .then(({ response }) => {
          if (response !== 1 || win.isDestroyed()) return
          // A hung renderer does not reload by itself; it has to be ended first.
          win.webContents.forcefullyCrashRenderer()
          lastReload = Date.now()
          win.webContents.reload()
        })
    })
  }

  let closeConfirmed = false
  win.on('close', (e) => {
    if (automated || closeConfirmed || unsaved === 0) return
    e.preventDefault()
    void dialog
      .showMessageBox(win, {
        type: 'warning',
        message:
          unsaved === 1
            ? 'A model has unsaved changes.'
            : `${unsaved} models have unsaved changes.`,
        detail: 'They will be lost if you quit.',
        buttons: ['Cancel', 'Quit Anyway'],
        defaultId: 0,
        cancelId: 0,
        noLink: true
      })
      .then(({ response }) => {
        if (response === 1) {
          closeConfirmed = true
          // Explicitly discarded: do not restore on next launch.
          void discardRecovery().finally(() => win.close())
        }
      })
  })

  // Developer tool: evaluate an expression in the running UI and print it.
  // That lets layout questions be checked on the real window instead of
  // being inferred from the source.
  const evalExpr = process.env['PX_EVAL']
  if (isDev && (evalExpr || process.env['PX_CAPTURE'])) {
    // Make UI messages and crashes visible. Without this a failed run hangs
    // silently instead of saying why.
    win.webContents.on('console-message', (_e, level, message, line, source) => {
      if (level >= 2) console.error(`[UI] ${message} (${source}:${line})`)
    })
    win.webContents.on('render-process-gone', (_e, details) => {
      console.error('[UI] crashed:', details.reason)
      app.exit(1)
    })
    win.webContents.on('unresponsive', () => console.error('[UI] is not responding'))
  }
  if (isDev && evalExpr) {
    win.webContents.once('did-finish-load', async () => {
      try {
        const result = await win.webContents.executeJavaScript(evalExpr)
        console.log(JSON.stringify(result, null, 2))
      } catch (error) {
        console.error('Evaluation failed:', error)
      }
      app.quit()
    })
  }

  // Developer tool: produce screenshots and quit. See capture.ts.
  const captureDir = process.env['PX_CAPTURE']
  if (isDev && captureDir) {
    win.webContents.once('did-finish-load', () => {
      runCapture(win, captureDir)
        .then(() => app.quit())
        .catch((error) => {
          console.error('Capture failed:', error)
          app.exit(1)
        })
    })
  }

  // The UI follows light/dark via CSS on its own. Only the window buttons on
  // Windows have to be updated by hand.
  nativeTheme.on('updated', () => {
    if (!isWin) return
    for (const w of BrowserWindow.getAllWindows()) {
      w.setTitleBarOverlay({
        color: '#00000000',
        symbolColor: nativeTheme.shouldUseDarkColors ? '#ffffff' : '#000000',
        height: 44
      })
    }
  })

  // macOS: clicking the Dock icon with no open window opens one.
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) buildMenu(createWindow())
  })
})

app.on('window-all-closed', () => {
  if (!isMac) app.quit()
})
