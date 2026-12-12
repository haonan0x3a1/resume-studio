import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  Menu,
  nativeImage,
  nativeTheme,
  screen,
  session,
  shell,
  type MenuItemConstructorOptions as MenuItem,
} from 'electron'
import { join, basename, extname } from 'node:path'
import { pathToFileURL } from 'node:url'
import { existsSync } from 'node:fs'
import { PDFDocument } from 'pdf-lib'
import { improveSearch } from './pdf'
import { Vault, boundedRead, atomic, MB, imageURL, media } from './vault'
import {
  appearanceOptions,
  type Appearance,
  type AppearanceMode,
  type Command,
  type Initial,
  type PrintSpec,
} from '../src/api'
import { minimum, placeWindow, readBounds, readMode, storeBounds, writeMode } from './preferences'
import { type DB } from '../src/model'

const name = 'Resume Studio'
const html = join(__dirname, 'index.html')
app.setName(name)
const home = join(app.getPath('appData'), app.isPackaged ? name : name + ' Dev')
if (!app.isPackaged && process.env.STUDIO_TEST_HOME) app.setPath('userData', process.env.STUDIO_TEST_HOME)
else app.setPath('userData', home)
let win: BrowserWindow | null = null
let quitting = false
// A Dock click or a later close invalidates any outstanding save acknowledgement.
let hideRequest = 0
let vault: Vault
const userDir = app.getPath('userData')
const modes = Object.keys(appearanceOptions) as AppearanceMode[]
function appearance(): Appearance {
  const contrast = nativeTheme.shouldUseHighContrastColors
  return {
    mode: nativeTheme.themeSource,
    effective: nativeTheme.shouldUseDarkColors ? 'dark' : 'light',
    contrast,
    vibrancy: process.platform === 'darwin' && !nativeTheme.prefersReducedTransparency && !contrast,
  }
}
function backdrop(state: Appearance) {
  return state.vibrancy ? '#00000000' : state.effective === 'dark' ? '#202123' : '#fafbfb'
}
function refreshAppearance() {
  const state = appearance()
  const item = Menu.getApplicationMenu()?.getMenuItemById('appearance-' + state.mode)
  if (item && !item.checked) item.checked = true
  if (!win || win.isDestroyed()) return
  if (process.platform === 'darwin') win.setVibrancy(state.vibrancy ? 'sidebar' : null)
  win.setBackgroundColor(backdrop(state))
  win.webContents.send('appearance', state)
}
function setAppearance(mode: unknown) {
  nativeTheme.themeSource = writeMode(userDir, mode)
  // Switching from System to the same effective color need not emit 'updated'.
  refreshAppearance()
}
function appearanceMenu(): MenuItem[] {
  return modes.map((mode) => ({
    id: 'appearance-' + mode,
    label: appearanceOptions[mode],
    type: 'radio',
    checked: mode === nativeTheme.themeSource,
    click: () => {
      try {
        setAppearance(mode)
      } catch (e) {
        refreshAppearance()
        dialog.showErrorBox('未能保存外观', message(e))
      }
    },
  }))
}
const message = (e: unknown) => (e instanceof Error ? e.message : '操作失败')
const filename = (s: string) =>
  String(s)
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '-')
    .trim()
    .slice(0, 84) || '简历'
function state(db: DB): Initial {
  const photos = vault.images(db)
  return {
    db,
    photos,
    appearance: appearance(),
    warning: vault.warning,
    folder: vault.root.startsWith(app.getPath('home') + '/')
      ? '~' + vault.root.slice(app.getPath('home').length)
      : vault.root,
    version: app.getVersion(),
  }
}
function save(db: DB) {
  const saved = vault.save(db)
  try {
    vault.daily(saved)
  } catch {
    return '本地保存成功，但自动备份失败，请检查磁盘空间和附件。'
  }
  return ''
}
async function pick(title: string, extensions: string[]) {
  const result = await dialog.showOpenDialog(win!, {
    title,
    properties: ['openFile'],
    filters: [{ name: title, extensions }],
  })
  return result.canceled ? null : result.filePaths[0]
}
async function output(title: string, stem: string, ext: string) {
  const save = await dialog.showSaveDialog(win!, {
    title,
    defaultPath: filename(stem) + '.' + ext,
    properties: ['showOverwriteConfirmation', 'createDirectory'],
    filters: [{ name: ext.toUpperCase(), extensions: [ext] }],
  })
  if (save.canceled || !save.filePath) return null
  if (extname(save.filePath).toLowerCase() !== '.' + ext)
    throw new Error('请使用 .' + ext + ' 文件扩展名。')
  return save.filePath
}
async function choosePhoto() {
  const file = await pick('选择证件照', ['png', 'jpg', 'jpeg'])
  if (!file) return null
  const bytes = boundedRead(file)
  const image = nativeImage.createFromBuffer(bytes)
  if (image.isEmpty()) throw new Error('无法读取照片，请重新选择 PNG 或 JPEG 文件。')
  const { width, height } = image.getSize()
  const normalized = (
    Math.max(width, height) > 1600
      ? image.resize(width > height ? { width: 1600 } : { height: 1600 })
      : image
  ).toPNG()
  return { id: vault.put(normalized), data: imageURL(normalized) }
}
async function exportPDF(spec: PrintSpec) {
  if (
    !Number.isFinite(spec.height) ||
    spec.height < 40 ||
    spec.height > 4800 ||
    !Number.isInteger(spec.pages) ||
    spec.pages < 1 ||
    spec.pages > 300
  )
    throw new Error('页面过长，请选择 A4 自动分页或拆分简历。')
  const target = await output('导出 PDF', spec.title, 'pdf')
  if (!target) return null
  const pdf = await win!.webContents.printToPDF({
    printBackground: true,
    preferCSSPageSize: true,
    displayHeaderFooter: false,
    scale: 1,
    pageSize: { width: 210, height: spec.height },
    margins: { top: 0, bottom: 0, left: 0, right: 0 },
  })
  const file = await PDFDocument.load(pdf, { updateMetadata: false })
  if (file.getPageCount() !== spec.pages)
    throw new Error('导出页数与预览不一致，未覆盖文件。请检查页面内容和边距。')
  improveSearch(file)
  file.setTitle(filename(spec.title))
  file.setAuthor('')
  file.setCreator(name)
  file.setProducer(name)
  const mm = 72 / 25.4
  for (const page of file.getPages()) {
    const size = page.getSize()
    if (Math.abs(size.width - 210 * mm) > 4 || Math.abs(size.height - spec.height * mm) > 5)
      throw new Error('PDF 尺寸异常，未写入文件。')
    page.setSize(210 * mm, spec.height * mm)
  }
  const bytes = Buffer.from(await file.save())
  const id = vault.put(bytes)
  atomic(target, bytes)
  return { id, name: basename(target) }
}
function setupIPC() {
  function valid(event: Electron.IpcMainEvent | Electron.IpcMainInvokeEvent) {
    return (
      !!win &&
      event.senderFrame === win.webContents.mainFrame &&
      event.senderFrame?.url === pathToFileURL(html).href
    )
  }
  function handle<T extends unknown[]>(channel: string, action: (...args: T) => unknown) {
    ipcMain.handle(channel, (e, ...args) => {
      if (!valid(e)) throw new Error('请求来源无效。')
      return action(...(args as T))
    })
  }
  handle('init', () => {
    const db = vault.open()
    try {
      vault.daily(db)
    } catch {
      vault.warning = '自动备份失败，请检查磁盘空间。'
    }
    return state(db)
  })
  ipcMain.on('hideSavedWindow', (event, request: unknown) => {
    if (!valid(event) || !win || quitting || request !== hideRequest) return
    const view = win
    if (view.isFullScreen()) {
      view.once('leave-full-screen', () => {
        if (!quitting && request === hideRequest && !view.isDestroyed()) view.hide()
      })
      view.setFullScreen(false)
    } else view.hide()
  })
  handle('appearance', setAppearance)
  handle('save', save)
  ipcMain.on('saveNow', (event, db) => {
    try {
      if (!valid(event)) throw new Error('请求来源无效。')
      vault.save(db)
      event.returnValue = ''
    } catch (e) {
      event.returnValue = message(e)
    }
  })
  handle('photo', choosePhoto)
  handle('importResume', async (dropped?: unknown) => {
    if (dropped !== undefined && (typeof dropped !== 'string' || !/\.(resume|json)$/i.test(dropped))) {
      throw new Error('请从访达中拖入一份 .resume 或旧版 resume.json。')
    }
    const file = dropped ?? (await pick('导入可编辑简历或旧版 JSON', ['resume', 'json']))
    if (!file) return null
    let resume
    try {
      resume = vault.importOne(file)
    } catch {
      throw new Error('不能识别这个文件，请选用本应用导出的 .resume 或旧版 resume.json。')
    }
    if (extname(file).toLowerCase() === '.json') {
      const decision = await dialog.showMessageBox(win!, {
        type: 'question',
        message: '要一起导入证件照吗？',
        detail: '旧版 JSON 只保存了照片路径。你可以选择一张本地照片，也可以稍后在个人信息中添加。',
        buttons: ['选择照片', '暂不添加', '取消导入'],
        cancelId: 2,
      })
      if (decision.response === 2) return null
      if (decision.response === 0) resume.doc.profile.photo = (await choosePhoto())?.id
    }
    const photo = resume.doc.profile.photo
    return { resume, photos: photo ? { [photo]: imageURL(vault.get(photo)) } : {} }
  })
  handle('document', async (r: unknown) => {
    const bytes = vault.document(r)
    const file = await output('导出可编辑简历', (r as { title: string }).title, 'resume')
    if (!file) return false
    atomic(file, bytes)
    return true
  })
  handle('backup', async () => {
    const target = await output(
      '导出完整备份',
      '我的简历库-' + new Date().toLocaleDateString('sv-SE'),
      'resumebackup',
    )
    if (!target) return false
    atomic(target, vault.pack(vault.open()))
    return true
  })
  handle('restore', async () => {
    const file = await pick('恢复完整备份', ['resumebackup'])
    if (!file) return null
    const data = boundedRead(file, 250 * MB + 69)
    let db
    try {
      db = vault.unpack(data, 'library').db
    } catch {
      throw new Error('备份已损坏或与当前版本不兼容，现有资料未改变。')
    }
    const result = await dialog.showMessageBox(win!, {
      type: 'warning',
      buttons: ['取消', '恢复备份'],
      defaultId: 0,
      cancelId: 0,
      message: '用这份备份替换当前资料库？',
      detail: `备份包含 ${db.resumes.length} 份简历、${db.versions.length} 个历史版本和 ${db.library.length} 条经历。恢复前会在备份目录保留现有资料。`,
    })
    if (result.response !== 1) return null
    vault.warning = ''
    return state(vault.restore(data))
  })
  handle('folder', async (k: string) => {
    const err = await shell.openPath(k === 'root' ? vault.root : vault.backups)
    if (err) throw new Error(err)
  })
  handle('print', exportPDF)
  handle('copyPDF', async (id: string, title: string) => {
    const db = vault.open()
    if (!db.versions.some((v) => v.pdf === id)) throw new Error('找不到该版本的 PDF。')
    const bytes = vault.get(id)
    if (media(bytes) !== 'application/pdf') throw new Error('文件类型无效。')
    const file = await output('另存归档 PDF', title, 'pdf')
    if (!file) return false
    atomic(file, bytes)
    return true
  })
}
function showWindow(command?: Command) {
  if (quitting || !app.isReady()) return
  hideRequest++
  if (!win || win.isDestroyed()) {
    createWindow(command)
    return
  }
  if (win.isMinimized()) win.restore()
  if (!win.isVisible()) win.show()
  win.focus()
  if (command) win.webContents.send('command', command)
}
function createMenu() {
  const action = (label: string, accelerator: string, c: Command): MenuItem => ({
    label,
    accelerator,
    click: () => showWindow(c),
  })
  const edit = (label: string, role: MenuItem['role']): MenuItem => ({ label, role })
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      {
        label: name,
        submenu: [
          edit('关于 ' + name, 'about'),
          action('设置…', 'CmdOrCtrl+,', 'settings'),
          { type: 'separator' },
          edit('隐藏 ' + name, 'hide'),
          edit('隐藏其他', 'hideOthers'),
          edit('显示全部', 'unhide'),
          { type: 'separator' },
          edit('退出 ' + name, 'quit'),
        ],
      },
      {
        label: '文件',
        submenu: [
          action('新建简历', 'CmdOrCtrl+N', 'new'),
          action('导入简历…', 'CmdOrCtrl+O', 'choose'),
          action('返回简历库', 'CmdOrCtrl+Shift+H', 'home'),
          { type: 'separator' },
          action('保存', 'CmdOrCtrl+S', 'save'),
          action('保存版本…', 'CmdOrCtrl+Shift+S', 'version'),
          action('导出 PDF…', 'CmdOrCtrl+P', 'export'),
          { type: 'separator' },
          edit('关闭窗口', 'close'),
        ],
      },
      {
        label: '编辑',
        submenu: [
          action('撤销', 'CmdOrCtrl+Z', 'undo'),
          action('重做', 'CmdOrCtrl+Shift+Z', 'redo'),
          { type: 'separator' },
          edit('剪切', 'cut'),
          edit('复制', 'copy'),
          edit('粘贴', 'paste'),
          edit('粘贴并匹配样式', 'pasteAndMatchStyle'),
          edit('全选', 'selectAll'),
          action('搜索简历', 'CmdOrCtrl+F', 'search'),
        ],
      },
      {
        label: '显示',
        submenu: [
          { label: '外观', submenu: appearanceMenu() },
          { type: 'separator' },
          action('切换简历结构', 'CmdOrCtrl+Alt+1', 'toggleOutline'),
          action('切换属性面板', 'CmdOrCtrl+Alt+2', 'toggleInspector'),
          action('适应宽度', 'CmdOrCtrl+0', 'fitWidth'),
          action('适应整页', 'CmdOrCtrl+9', 'fitPage'),
          { type: 'separator' },
          action('预览简历', 'CmdOrCtrl+Shift+P', 'preview'),
          edit('切换全屏', 'togglefullscreen'),
        ],
      },
      { label: '窗口', role: 'windowMenu' },
    ]),
  )
}
function createWindow(command?: Command) {
  const bounds = readBounds(userDir)
  const display = bounds ? screen.getDisplayMatching(bounds) : screen.getPrimaryDisplay()
  const state = appearance()
  const view = (win = new BrowserWindow({
    title: name,
    ...placeWindow(bounds, display.workArea),
    minWidth: Math.min(minimum.width, display.workArea.width),
    minHeight: Math.min(minimum.height, display.workArea.height),
    show: false,
    titleBarStyle: 'hiddenInset',
    trafficLightPosition: { x: 18, y: 21 },
    backgroundColor: backdrop(state),
    vibrancy: state.vibrancy ? 'sidebar' : undefined,
    visualEffectState: 'followWindow',
    webPreferences: {
      preload: join(__dirname, 'preload.cjs'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      webSecurity: true,
      webviewTag: false,
      spellcheck: false,
    },
  }))
  view.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  view.webContents.on('will-navigate', (e) => e.preventDefault())
  view.webContents.on('will-redirect', (e) => e.preventDefault())
  view.once('ready-to-show', () => {
    if (quitting) return
    view.show()
    if (command) view.webContents.send('command', command)
  })
  view.webContents.on('will-prevent-unload', () => {
    // An unsuccessful final write cancelled Cmd+Q. Let the user retry.
    quitting = false
    showWindow()
  })
  view.on('close', (event) => {
    try {
      if (!view.isFullScreen()) storeBounds(userDir, view.getNormalBounds())
    } catch {
      // Window placement is optional. Never interrupt a pending document save.
    }
    if (process.platform !== 'darwin' || quitting || view.webContents.isCrashed()) return
    event.preventDefault()
    // Keep the live editor (selection, scroll position and undo stack) in the Dock.
    view.webContents.send('prepareToHide', ++hideRequest)
  })
  view.on('closed', () => {
    hideRequest++
    win = null
  })
  void view.loadFile(html)
}
if (!app.requestSingleInstanceLock()) app.quit()
else {
  app.on('before-quit', () => {
    quitting = true
    hideRequest++
  })
  app.on('second-instance', () => showWindow())
  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })
  app
    .whenReady()
    .then(() => {
      session.defaultSession.setPermissionRequestHandler((_c, _r, reply) => reply(false))
      session.defaultSession.setPermissionCheckHandler(() => false)
      session.defaultSession.webRequest.onBeforeRequest(
        { urls: ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*'] },
        (_, cb) => cb({ cancel: true }),
      )
      vault = new Vault(join(app.getPath('userData'), 'Library'))
      const icon = join(__dirname, 'icon.png')
      if (!app.isPackaged && existsSync(icon)) app.dock?.setIcon(icon)
      nativeTheme.themeSource = readMode(userDir)
      nativeTheme.on('updated', refreshAppearance)
      createMenu()
      setupIPC()
      createWindow()
      app.on('activate', () => showWindow())
    })
    .catch((e) => {
      dialog.showErrorBox('启动失败', message(e))
      app.quit()
    })
}
