import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { type BrowserWindow, nativeTheme } from 'electron'
import {
  DEMO_SCRIPT,
  TRANSFORM_CHECK_SCRIPT,
  UML_DEMO_SCRIPT,
  UML_SEQUENCE_DEMO_SCRIPT,
  UML_STATE_DEMO_SCRIPT,
  EPC_DEMO_SCRIPT,
  ERM_DEMO_SCRIPT,
  ERM_NOTATION_SCRIPT,
  PETRI_DEMO_SCRIPT,
  PETRI_RUN_SCRIPT
} from './demo'

/**
 * Developer tool: builds a sample model through real pointer events,
 * photographs the UI in several states and quits the app.
 *
 * That makes it an end-to-end test of the whole interaction chain and the
 * source of the screenshots in the documentation. Triggered by PX_CAPTURE;
 * never runs in the shipped app.
 */
export async function runCapture(win: BrowserWindow, outDir: string): Promise<void> {
  await mkdir(outDir, { recursive: true })

  const token = (text: string) => console.log('[capture]', text)

  const shoot = async (name: string) => {
    token('shooting ' + name)
    // Give it one frame so transitions have finished.
    await new Promise((r) => setTimeout(r, 450))
    const image = await win.webContents.capturePage()
    await writeFile(join(outDir, `${name}.png`), image.toPNG())
  }

  // The window is translucent on purpose. A still image needs an opaque
  // background, otherwise the background turns transparent.
  await win.webContents.executeJavaScript(
    `document.body.style.background = 'var(--surface-chrome-solid)'; true`
  )

  nativeTheme.themeSource = 'light'
  await shoot('01-start')

  await win.webContents.executeJavaScript(
    `document.querySelector('.welcome__card[data-ready="true"] .welcome__card-main')?.click(); true`
  )
  await new Promise((r) => setTimeout(r, 300))

  const built = await win.webContents.executeJavaScript(DEMO_SCRIPT)
  console.log('Sample model:', JSON.stringify(built))

  // Test mode: run the whole export chain once.
  const exportDir = process.env['PX_EXPORT_DIR']
  if (exportDir) {
    for (const action of ['file.save', 'export.bpmn', 'export.svg', 'export.png', 'export.pdf']) {
      win.webContents.send('menu:action', action)
      await new Promise((r) => setTimeout(r, 900))
    }
    console.log('Exports triggered into', exportDir)
  }

  await shoot('02-editor-light')

  // Event variant picker -- the way to all 63 event representations.
  await win.webContents.executeJavaScript(`(() => {
    const slot = [...document.querySelectorAll('.palette__slot')].find((s) => s.textContent.trim().startsWith('Boundary'));
    slot?.querySelector('.palette__more')?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 500, button: 0 }));
    return true;
  })()`)
  await shoot('05-variants')
  await win.webContents.executeJavaScript(`(() => {
    document.querySelector('.popover__scrim')?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 501, button: 0 }));
    return true;
  })()`)
  await new Promise((r) => setTimeout(r, 200))

  nativeTheme.themeSource = 'dark'
  await shoot('03-editor-dark')

  // Second language: the same UI, a different language pack.
  nativeTheme.themeSource = 'light'
  token('starting EPC demo')
  const epc = await win.webContents.executeJavaScript(EPC_DEMO_SCRIPT)
  token('EPC demo finished')
  console.log('EPC sample:', JSON.stringify(epc))
  await shoot('04-epc')

  // Third language -- and the only one that can fire.
  token('starting Petri demo')
  const petri = await win.webContents.executeJavaScript(PETRI_DEMO_SCRIPT)
  console.log('Petri sample:', JSON.stringify(petri))
  const run = await win.webContents.executeJavaScript(PETRI_RUN_SCRIPT)
  console.log('Simulation:', JSON.stringify(run))
  if (exportDir) {
    win.webContents.send('menu:action', 'export.pnml')
    await new Promise((r) => setTimeout(r, 900))
    token('PNML written')
  }

  await shoot('06-petri-simulation')

  // Fourth language -- the same model, three notations.
  token('starting ERM demo')
  const erm = await win.webContents.executeJavaScript(ERM_DEMO_SCRIPT)
  console.log('ERM sample:', JSON.stringify(erm))
  if (exportDir) {
    win.webContents.send('menu:action', 'export.sql')
    await new Promise((r) => setTimeout(r, 900))
    token('SQL written')
  }

  await shoot('07-erm-chen')

  const switched = await win.webContents.executeJavaScript(ERM_NOTATION_SCRIPT('crowsfoot'))
  console.log('Notation:', JSON.stringify(switched))
  await shoot('08-erm-crows-foot')

  // Fifth language: UML class diagram.
  token('starting UML demo')
  const uml = await win.webContents.executeJavaScript(UML_DEMO_SCRIPT)
  console.log('UML sample:', JSON.stringify(uml))
  await shoot('09-uml')

  // UML is a family: the same language, entirely different shapes.
  token('starting UML sequence demo')
  const sequence = await win.webContents.executeJavaScript(UML_SEQUENCE_DEMO_SCRIPT)
  console.log('UML sequence diagram:', JSON.stringify(sequence))
  await shoot('11-uml-sequence')

  token('starting UML state demo')
  const state = await win.webContents.executeJavaScript(UML_STATE_DEMO_SCRIPT)
  console.log('UML state diagram:', JSON.stringify(state))
  await shoot('12-uml-state')

  // And the transformation: turn the EPC from before into a Petri net.
  token('starting transformation')
  const epcAgain = await win.webContents.executeJavaScript(EPC_DEMO_SCRIPT)
  console.log('EPC again:', JSON.stringify(epcAgain).slice(0, 80))
  win.webContents.send('menu:action', 'transform.toPetri')
  await new Promise((r) => setTimeout(r, 1200))
  const converted = await win.webContents.executeJavaScript(TRANSFORM_CHECK_SCRIPT)
  console.log('Transformation:', JSON.stringify(converted))
  await shoot('10-transformation')

  nativeTheme.themeSource = 'system'
}
