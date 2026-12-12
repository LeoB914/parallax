import { readFile, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { app, ipcMain } from 'electron'

/**
 * Recovery after a crash.
 *
 * The UI keeps sending the state of all unsaved models; it is stored here in
 * a single file. If that file is still there at the next launch, the app was
 * not quit properly -- and the models are reopened.
 *
 * Deliberately not written into the user's files: someone who does not save
 * may not want the file on disk changed right now.
 */

export interface RecoveredTab {
  /** Path of the matching file, if it was saved before. */
  path: string | null
  /** Content in our own file format -- it is validated like a file when read. */
  content: string
}

function file(): string {
  return join(app.getPath('userData'), 'recovery.json')
}

/** After "Quit anyway" the main process accepts no more states. */
let discarded = false

/**
 * All file accesses run one after another. Otherwise a write still in
 * flight could recreate the file after it was deleted -- and discarded
 * models would reappear at the next launch.
 */
let chain: Promise<unknown> = Promise.resolve()
function inSequence(step: () => Promise<unknown>): Promise<void> {
  const next = chain.then(step)
  // A failure must not block the following steps.
  chain = next.catch(() => undefined)
  return next.then(() => undefined)
}

export function discardRecovery(): Promise<void> {
  discarded = true
  return inSequence(() => rm(file(), { force: true }))
}

export function registerRecoveryHandlers(enabled: boolean): void {
  ipcMain.handle('recovery:read', async (): Promise<RecoveredTab[]> => {
    if (!enabled) return []
    // A new window (macOS: clicking the Dock) starts a new session.
    discarded = false
    try {
      const raw: unknown = JSON.parse(await readFile(file(), 'utf8'))
      return Array.isArray(raw) ? (raw as RecoveredTab[]) : []
    } catch {
      return []
    }
  })

  ipcMain.handle('recovery:write', (_event, tabs: RecoveredTab[]) =>
    inSequence(async () => {
      // Only check here: whatever was queued before discarding no longer runs afterwards.
      if (!enabled || discarded) return
      if (tabs.length === 0) {
        await rm(file(), { force: true })
        return
      }
      // Write next to it first, then rename: a crash in the middle of writing
      // must not destroy the backup of all things.
      const tmp = `${file()}.tmp`
      await writeFile(tmp, JSON.stringify(tabs), 'utf8')
      await rename(tmp, file())
    })
  )
}
