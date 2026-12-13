import { contextBridge, ipcRenderer, webUtils } from 'electron'

/** Must match `MenuAction` in the main process. */
export type MenuAction =
  | 'file.new'
  | 'file.open'
  | 'file.save'
  | 'file.saveAs'
  | 'file.importBpmn'
  | 'export.svg'
  | 'export.png'
  | 'export.pdf'
  | 'export.bpmn'
  | 'export.pnml'
  | 'export.epml'
  | 'export.sql'
  | 'transform.toPetri'
  | 'view.zoomFit'
  | 'file.importPnml'
  | 'file.importEpml'
  | 'tab.close'
  | 'edit.undo'
  | 'edit.redo'
  | 'edit.cut'
  | 'edit.copy'
  | 'edit.paste'
  | 'edit.duplicate'
  | 'edit.rename'
  | 'edit.delete'
  | 'edit.selectAll'
  | 'edit.toFront'
  | 'edit.toBack'
  | 'app.settings'
  | 'view.zoomIn'
  | 'view.zoomOut'
  | 'view.zoomReset'
  | 'view.toggleGrid'
  | 'view.aiPanel'

/**
 * The only bridge between UI and operating system.
 * Deliberately narrow: the UI never gets direct Node access.
 */
export interface FileFilter {
  name: string
  extensions: string[]
}

export interface McpStatus {
  state: 'starting' | 'running' | 'error'
  url: string
  message?: string
  lastActivity: number | null
}

export type McpResult = { ok: true; data: unknown } | { ok: false; message: string }

export interface FileResult {
  cancelled: boolean
  path?: string
  name?: string
  content?: string
}

const desktop = {
  platform: process.platform as NodeJS.Platform,

  /** Saves text or base64 data; asks for a path if none is known. */
  saveFile: (request: {
    defaultName: string
    filters: FileFilter[]
    content: string
    encoding: 'utf8' | 'base64'
    path?: string
  }): Promise<FileResult> => ipcRenderer.invoke('files:save', request),

  openFile: (filters: FileFilter[]): Promise<FileResult> =>
    ipcRenderer.invoke('files:open', { filters }),

  /** Renames a saved model file in place; resolves to the new path. */
  renameFile: (from: string, name: string): Promise<string> => ipcRenderer.invoke('files:rename', { from, name }),

  /** Path of a file dragged into the window (File.path no longer exists since Electron 32). */
  pathForFile: (file: File): string => webUtils.getPathForFile(file),

  /** Creates a vector PDF from an SVG drawing. */
  savePdf: (request: {
    svg: string
    width: number
    height: number
    defaultName: string
    path?: string
  }): Promise<FileResult> => ipcRenderer.invoke('files:pdf', request),

  /** Read and write settings. */
  readSettings: (): Promise<unknown> => ipcRenderer.invoke('settings:read'),
  writeSettings: (settings: unknown): Promise<unknown> => ipcRenderer.invoke('settings:write', settings),

  /** Put text into the system clipboard or read it from there. */
  clipboardWrite: (text: string): Promise<void> => ipcRenderer.invoke('clipboard:write', text),
  clipboardRead: (): Promise<string> => ipcRenderer.invoke('clipboard:read'),

  /**
   * Shows a native context menu and returns the id of the chosen item --
   * or null if it was cancelled.
   */
  contextMenu: (
    items: { id?: string; label?: string; type?: 'separator'; enabled?: boolean; accelerator?: string }[]
  ): Promise<string | null> => ipcRenderer.invoke('menu:context', items),

  /** Question with several answers; returns the index of the button. */
  confirm: (request: {
    message: string
    detail?: string
    buttons: string[]
    defaultId?: number
    cancelId?: number
  }): Promise<number> => ipcRenderer.invoke('app:confirm', request),

  /** Tells the main process how many models are unsaved. */
  reportDirtyCount: (count: number): void => ipcRenderer.send('app:dirty-count', count),

  /** Native info or error dialog. */
  message: (request: {
    type: 'info' | 'warning' | 'error'
    message: string
    detail?: string
  }): Promise<void> => ipcRenderer.invoke('app:message', request),

  /** Unsaved models for recovery after a crash. */
  readRecovery: (): Promise<{ path: string | null; content: string }[]> => ipcRenderer.invoke('recovery:read'),
  writeRecovery: (tabs: { path: string | null; content: string }[]): Promise<void> =>
    ipcRenderer.invoke('recovery:write', tabs),

  /** Interface for AI programs (MCP), see main/mcp.ts. */
  mcpStatus: (): Promise<McpStatus> => ipcRenderer.invoke('mcp:status'),
  onMcpStatus: (handler: (status: McpStatus) => void): (() => void) => {
    const listener = (_e: unknown, status: McpStatus) => handler(status)
    ipcRenderer.on('mcp:status', listener)
    return () => {
      ipcRenderer.off('mcp:status', listener)
    }
  },
  /** Answers tool calls from an AI program. Returns an unsubscribe function. */
  onMcpCall: (handler: (name: string, args: unknown) => Promise<McpResult>): (() => void) => {
    const listener = (_e: unknown, call: { id: string; name: string; args: unknown }) => {
      void Promise.resolve()
        .then(() => handler(call.name, call.args))
        .catch((error: unknown) => ({ ok: false as const, message: String(error) }))
        .then((result) => ipcRenderer.send('mcp:result', call.id, result))
    }
    ipcRenderer.on('mcp:call', listener)
    return () => {
      ipcRenderer.off('mcp:call', listener)
    }
  },

  getInfo: (): Promise<{ version: string; platform: string; electron: string }> =>
    ipcRenderer.invoke('app:info'),

  /** Reports menu commands. Returns an unsubscribe function. */
  onMenuAction: (handler: (action: MenuAction) => void): (() => void) => {
    const listener = (_e: unknown, action: MenuAction) => handler(action)
    ipcRenderer.on('menu:action', listener)
    return () => {
      ipcRenderer.off('menu:action', listener)
    }
  }
}

contextBridge.exposeInMainWorld('desktop', desktop)

export type DesktopApi = typeof desktop
