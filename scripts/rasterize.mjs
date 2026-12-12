/**
 * Rasterises the app icon to PNG. electron-builder derives the platform
 * formats from it (.icns for macOS, .ico for Windows).
 *
 * Usage:  npx electron scripts/rasterize.mjs [target.png]
 */
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { app, BrowserWindow } from 'electron'
import { iconSvg } from './icon.mjs'

const SIZE = 1024
// Apple's icon grid: an 824 px shape with a 100 px margin. Without the margin
// the icon looks larger than every other icon in the Dock.
const SHAPE = 824
const MARGIN = (SIZE - SHAPE) / 2

app.whenReady().then(async () => {
  const target = process.argv[2] ?? 'build/icon.png'
  await mkdir(dirname(target), { recursive: true })

  const win = new BrowserWindow({
    show: false,
    width: SIZE,
    height: SIZE,
    useContentSize: true,
    transparent: true,
    backgroundColor: '#00000000',
    webPreferences: { javascript: false }
  })

  try {
    const page = `<!doctype html><html><head><meta charset="utf-8"><style>
      html,body{margin:0;padding:0;background:transparent}
      svg{display:block;width:${SHAPE}px;height:${SHAPE}px;margin:${MARGIN}px}
    </style></head><body>${iconSvg()}</body></html>`
    await win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(page)}`)
    await new Promise((r) => setTimeout(r, 400))
    const image = await win.webContents.capturePage()
    await writeFile(target, image.toPNG())
    console.log('written:', target, `${SIZE}x${SIZE}`)
  } catch (error) {
    console.error('Failed:', error)
    process.exitCode = 1
  } finally {
    win.destroy()
    app.quit()
  }
})
