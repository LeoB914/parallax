import { BrowserWindow, Menu, type MenuItemConstructorOptions, app } from 'electron'

/** Commands the menu sends to the UI. */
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

const isMac = process.platform === 'darwin'

/**
 * Builds the app menu.
 *
 * Labels are consistently written out instead of mixed in via Electron
 * roles -- otherwise the language of single entries depends on the system
 * language and the menu bar looks thrown together.
 *
 * The zoom shortcuts are deliberately NOT bound by the menu
 * (`registerAccelerator: false`): they are only shown as hints and handled
 * in the UI. That keeps menu and keyboard in one place and avoids the quirks
 * of the plus key on different layouts.
 */
export function buildMenu(win: BrowserWindow): void {
  const send = (action: MenuAction) => () => {
    const target = BrowserWindow.getFocusedWindow() ?? win
    target.webContents.send('menu:action', action)
  }

  const appMenu: MenuItemConstructorOptions[] = isMac
    ? [
        {
          label: app.name,
          submenu: [
            { label: `About ${app.name}`, role: 'about' },
            { type: 'separator' },
            { label: 'Settings…', accelerator: 'CmdOrCtrl+,', click: send('app.settings') },
            { type: 'separator' },
            { label: 'Services', role: 'services' },
            { type: 'separator' },
            { label: `Hide ${app.name}`, role: 'hide' },
            { label: 'Hide Others', role: 'hideOthers' },
            { label: 'Show All', role: 'unhide' },
            { type: 'separator' },
            { label: `Quit ${app.name}`, role: 'quit' }
          ]
        }
      ]
    : []

  const template: MenuItemConstructorOptions[] = [
    ...appMenu,
    {
      label: 'File',
      submenu: [
        { label: 'New Model', accelerator: 'CmdOrCtrl+N', click: send('file.new') },
        { label: 'Open…', accelerator: 'CmdOrCtrl+O', click: send('file.open') },
        { type: 'separator' },
        { label: 'Save', accelerator: 'CmdOrCtrl+S', click: send('file.save') },
        { label: 'Save As…', accelerator: 'Shift+CmdOrCtrl+S', click: send('file.saveAs') },
        { type: 'separator' },
        {
          label: 'Export',
          submenu: [
            { label: 'BPMN 2.0 (XML)…', click: send('export.bpmn') },
            { label: 'EPML (EPC)…', click: send('export.epml') },
            { label: 'PNML (Petri Net)…', click: send('export.pnml') },
            { label: 'SQL Schema (ERM)…', click: send('export.sql') },
            { type: 'separator' },
            { label: 'SVG…', click: send('export.svg') },
            { label: 'PNG…', click: send('export.png') },
            { label: 'PDF…', click: send('export.pdf') }
          ]
        },
        { label: 'Import BPMN 2.0…', click: send('file.importBpmn') },
        { label: 'Import EPML…', click: send('file.importEpml') },
        { label: 'Import PNML…', click: send('file.importPnml') },
        { type: 'separator' },
        { label: 'Convert EPC to Petri Net', click: send('transform.toPetri') },
        { type: 'separator' },
        { label: 'Close Tab', accelerator: 'CmdOrCtrl+W', click: send('tab.close') },
        { label: 'Close Window', accelerator: 'Shift+CmdOrCtrl+W', role: 'close' },
        ...(isMac
          ? []
          : ([
              { type: 'separator' },
              { label: 'Settings…', accelerator: 'CmdOrCtrl+,', click: send('app.settings') },
              { type: 'separator' },
              { label: 'Quit', role: 'quit' }
            ] as MenuItemConstructorOptions[]))
      ]
    },
    {
      label: 'Edit',
      // These commands act on the model, not on a text field. They therefore do
      // not bind their shortcuts themselves (`registerAccelerator: false`): the UI
      // decides whether an input field has focus -- there Ctrl+Z must still undo
      // the text.
      submenu: [
        { label: 'Undo', accelerator: 'CmdOrCtrl+Z', registerAccelerator: false, click: send('edit.undo') },
        { label: 'Redo', accelerator: 'Shift+CmdOrCtrl+Z', registerAccelerator: false, click: send('edit.redo') },
        { type: 'separator' },
        { label: 'Cut', accelerator: 'CmdOrCtrl+X', registerAccelerator: false, click: send('edit.cut') },
        { label: 'Copy', accelerator: 'CmdOrCtrl+C', registerAccelerator: false, click: send('edit.copy') },
        { label: 'Paste', accelerator: 'CmdOrCtrl+V', registerAccelerator: false, click: send('edit.paste') },
        { label: 'Duplicate', accelerator: 'CmdOrCtrl+D', registerAccelerator: false, click: send('edit.duplicate') },
        { type: 'separator' },
        { label: 'Rename', accelerator: 'F2', registerAccelerator: false, click: send('edit.rename') },
        { label: 'Delete', accelerator: 'Delete', registerAccelerator: false, click: send('edit.delete') },
        { label: 'Select All', accelerator: 'CmdOrCtrl+A', registerAccelerator: false, click: send('edit.selectAll') },
        { type: 'separator' },
        { label: 'Bring to Front', accelerator: 'Shift+CmdOrCtrl+Up', registerAccelerator: false, click: send('edit.toFront') },
        { label: 'Send to Back', accelerator: 'Shift+CmdOrCtrl+Down', registerAccelerator: false, click: send('edit.toBack') }
      ]
    },
    {
      label: 'View',
      submenu: [
        {
          label: 'Zoom In',
          accelerator: 'CmdOrCtrl+Plus',
          registerAccelerator: false,
          click: send('view.zoomIn')
        },
        {
          label: 'Zoom Out',
          accelerator: 'CmdOrCtrl+-',
          registerAccelerator: false,
          click: send('view.zoomOut')
        },
        {
          label: 'Actual Size',
          accelerator: 'CmdOrCtrl+0',
          registerAccelerator: false,
          click: send('view.zoomReset')
        },
        {
          label: 'Zoom to Fit',
          accelerator: 'Shift+CmdOrCtrl+0',
          registerAccelerator: false,
          click: send('view.zoomFit')
        },
        { type: 'separator' },
        {
          label: 'Grid',
          accelerator: 'Shift+CmdOrCtrl+G',
          registerAccelerator: false,
          click: send('view.toggleGrid')
        },
        { type: 'separator' },
        { label: 'AI Sidebar', accelerator: 'CmdOrCtrl+K', click: send('view.aiPanel') },
        { type: 'separator' },
        { label: 'Toggle Full Screen', role: 'togglefullscreen' },
        ...(app.isPackaged
          ? []
          : ([
              { type: 'separator' },
              { label: 'Reload', role: 'reload' },
              { label: 'Developer Tools', role: 'toggleDevTools' }
            ] as MenuItemConstructorOptions[]))
      ]
    },
    {
      label: 'Window',
      submenu: [
        { label: 'Minimize', role: 'minimize' },
        ...(isMac
          ? ([
              { label: 'Zoom', role: 'zoom' },
              { type: 'separator' },
              { label: 'Bring All to Front', role: 'front' }
            ] as MenuItemConstructorOptions[])
          : [])
      ]
    }
  ]

  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
}
