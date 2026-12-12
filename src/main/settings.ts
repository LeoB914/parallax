import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { BrowserWindow, app, ipcMain, nativeTheme } from 'electron'

/**
 * Settings.
 *
 * Stored as JSON in the app's user directory -- readable, backup-friendly
 * and repairable by hand if need be. The main process is the only place
 * that writes; the UI only sends the complete state.
 */

export type ThemeSetting = 'system' | 'light' | 'dark'

export interface Settings {
  version: number
  theme: ThemeSetting
  grid: { visible: boolean; snap: boolean; size: number }
  /** Width of the two sidebars in pixels. */
  panels: { palette: number; inspector: number }
  /** User-defined elements, per language. */
  customElements: unknown[]
  aiConnected: boolean
}

export const DEFAULT_SETTINGS: Settings = {
  version: 1,
  theme: 'system',
  grid: { visible: true, snap: true, size: 10 },
  panels: { palette: 232, inspector: 272 },
  customElements: [],
  aiConnected: false
}

function file(): string {
  return join(app.getPath('userData'), 'settings.json')
}

function merge(raw: unknown): Settings {
  if (typeof raw !== 'object' || raw === null) return DEFAULT_SETTINGS
  const partial = raw as Partial<Settings>
  return {
    version: DEFAULT_SETTINGS.version,
    theme: (['system', 'light', 'dark'] as const).includes(partial.theme as ThemeSetting)
      ? (partial.theme as ThemeSetting)
      : DEFAULT_SETTINGS.theme,
    grid: { ...DEFAULT_SETTINGS.grid, ...(partial.grid ?? {}) },
    panels: { ...DEFAULT_SETTINGS.panels, ...(partial.panels ?? {}) },
    customElements: Array.isArray(partial.customElements) ? partial.customElements : [],
    aiConnected: partial.aiConnected === true
  }
}

/**
 * Sets the appearance.
 *
 * Through `nativeTheme.themeSource` not only the UI follows, but also
 * everything the operating system contributes: menus, file dialogs, window
 * frames. A switch of our own in the UI would leave the system parts
 * untouched and stand out because of it.
 */
export function applyTheme(theme: ThemeSetting): void {
  nativeTheme.themeSource = theme
  const dark = nativeTheme.shouldUseDarkColors
  if (process.platform === 'win32') {
    for (const win of BrowserWindow.getAllWindows()) {
      win.setTitleBarOverlay({
        color: '#00000000',
        symbolColor: dark ? '#ffffff' : '#000000',
        height: 44
      })
    }
  }
}

export async function loadSettings(): Promise<Settings> {
  try {
    return merge(JSON.parse(await readFile(file(), 'utf8')))
  } catch {
    // If the file is missing or damaged, the defaults apply.
    return DEFAULT_SETTINGS
  }
}

export function registerSettingsHandlers(): void {
  ipcMain.handle('settings:read', () => loadSettings())

  ipcMain.handle('settings:write', async (_event, settings: Settings) => {
    const clean = merge(settings)
    applyTheme(clean.theme)
    await writeFile(file(), `${JSON.stringify(clean, null, 2)}\n`, 'utf8')
    return clean
  })
}
