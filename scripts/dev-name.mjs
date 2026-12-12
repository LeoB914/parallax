/**
 * Names the development Electron.app "Parallax". In `npm run dev` the Dock and the
 * menu bar take the name from that bundle's Info.plist, not from the app itself;
 * the packaged app gets its name from productName and does not need this.
 */
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'

if (process.platform === 'darwin') {
  const require = createRequire(import.meta.url)
  const electron = dirname(require.resolve('electron/package.json'))
  const app = join(electron, 'dist', 'Electron.app')
  const plist = join(app, 'Contents', 'Info.plist')
  const name = 'Parallax'
  const current = execFileSync('plutil', ['-extract', 'CFBundleName', 'raw', plist]).toString().trim()
  if (current !== name) {
    for (const key of ['CFBundleName', 'CFBundleDisplayName']) {
      execFileSync('plutil', ['-replace', key, '-string', name, plist])
    }
    // Editing Info.plist breaks the bundle's signature; re-sign it ad hoc.
    execFileSync('codesign', ['--force', '--deep', '--sign', '-', app])
    // Launch Services caches bundle names; re-register so the Dock picks up the change.
    execFileSync('/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister', ['-f', app])
  }
}
