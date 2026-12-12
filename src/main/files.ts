import { access, readFile, rename, writeFile } from 'node:fs/promises'
import { basename, dirname, extname, join } from 'node:path'
import { BrowserWindow, type IpcMainInvokeEvent, app, dialog, ipcMain } from 'electron'

/**
 * File access.
 *
 * Everything goes through the main process: the UI never gets Node rights
 * and so cannot touch anything the user has not released through a dialog.
 */

export interface FileFilter {
  name: string
  extensions: string[]
}

export interface SaveRequest {
  /** Suggested file name without a path. */
  defaultName: string
  filters: FileFilter[]
  /** Text content, or base64 for binary files. */
  content: string
  encoding: 'utf8' | 'base64'
  /** If the path is known, there is no dialog. */
  path?: string
}

export interface FileResult {
  cancelled: boolean
  path?: string
  name?: string
  content?: string
}

function ownerWindow(event: IpcMainInvokeEvent): BrowserWindow | null {
  return BrowserWindow.fromWebContents(event.sender)
}

/**
 * Test mode: if PX_EXPORT_DIR is set, the file dialog is skipped and the
 * file is written into that directory. Only this way can the whole export
 * chain run automatically -- a dialog cannot be remote-controlled. Never
 * applies in the shipped app.
 */
function testTarget(defaultName: string): string | null {
  if (app.isPackaged) return null
  const dir = process.env['PX_EXPORT_DIR']
  return dir ? join(dir, defaultName) : null
}

export function registerFileHandlers(): void {
  ipcMain.handle('files:save', async (event, request: SaveRequest): Promise<FileResult> => {
    let target = request.path ?? testTarget(request.defaultName) ?? undefined
    if (!target) {
      const win = ownerWindow(event)
      const result = win
        ? await dialog.showSaveDialog(win, { defaultPath: request.defaultName, filters: request.filters })
        : await dialog.showSaveDialog({ defaultPath: request.defaultName, filters: request.filters })
      if (result.canceled || !result.filePath) return { cancelled: true }
      target = result.filePath
    }
    await writeFile(target, request.content, request.encoding)
    return { cancelled: false, path: target, name: basename(target) }
  })

  // Renames a saved model file within its folder. Never overwrites: an existing
  // target is an error. A case-only change is the same file on APFS/NTFS and is allowed.
  ipcMain.handle('files:rename', async (_event, request: { from: string; name: string }): Promise<string> => {
    const to = join(dirname(request.from), basename(request.name))
    if (to === request.from) return to
    if (extname(to) !== extname(request.from)) throw new Error('The file extension must not change.')
    if (to.toLowerCase() !== request.from.toLowerCase()) {
      const existing = await access(to).then(
        () => true,
        () => false
      )
      if (existing) throw new Error(`“${basename(to)}” already exists in this folder.`)
    }
    await rename(request.from, to)
    return to
  })

  ipcMain.handle(
    'files:open',
    async (event, request: { filters: FileFilter[] }): Promise<FileResult> => {
      const win = ownerWindow(event)
      const options = { properties: ['openFile' as const], filters: request.filters }
      const result = win
        ? await dialog.showOpenDialog(win, options)
        : await dialog.showOpenDialog(options)
      const target = result.filePaths[0]
      if (result.canceled || !target) return { cancelled: true }
      const content = await readFile(target, 'utf8')
      return { cancelled: false, path: target, name: basename(target), content }
    }
  )

  /**
   * PDF from an SVG drawing.
   *
   * The detour through an invisible window is intentional: it produces a
   * real vector PDF -- shapes and text stay sharp and searchable instead of
   * being embedded as a bitmap.
   */
  ipcMain.handle(
    'files:pdf',
    async (
      event,
      request: { svg: string; width: number; height: number; defaultName: string; path?: string }
    ): Promise<FileResult> => {
      let target = request.path ?? testTarget(request.defaultName) ?? undefined
      if (!target) {
        const win = ownerWindow(event)
        const options = {
          defaultPath: request.defaultName,
          filters: [{ name: 'PDF', extensions: ['pdf'] }]
        }
        const result = win ? await dialog.showSaveDialog(win, options) : await dialog.showSaveDialog(options)
        if (result.canceled || !result.filePath) return { cancelled: true }
        target = result.filePath
      }

      const page = `<!doctype html><html><head><meta charset="utf-8"><style>
        @page { margin: 0; }
        html, body { margin: 0; padding: 0; background: #ffffff; }
        svg { display: block; }
      </style></head><body>${request.svg}</body></html>`

      const printer = new BrowserWindow({
        show: false,
        width: Math.max(1, Math.round(request.width)),
        height: Math.max(1, Math.round(request.height)),
        webPreferences: { offscreen: true, javascript: false }
      })

      try {
        await printer.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(page)}`)
        const pdf = await printer.webContents.printToPDF({
          printBackground: true,
          margins: { top: 0, bottom: 0, left: 0, right: 0 },
          // Electron expects inches; the drawing is in CSS pixels.
          pageSize: { width: request.width / 96, height: request.height / 96 }
        })
        await writeFile(target, pdf)
        return { cancelled: false, path: target, name: basename(target) }
      } finally {
        printer.destroy()
      }
    }
  )
}
