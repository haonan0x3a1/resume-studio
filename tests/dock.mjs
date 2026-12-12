import { _electron as electron } from 'playwright'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, rename, rmdir } from 'node:fs/promises'
import { setTimeout as delay } from 'node:timers/promises'
import path from 'node:path'

if (process.platform !== 'darwin') process.exit(0)
const qa = path.resolve('output/playwright')
await mkdir(qa, { recursive: true })
const home = await mkdtemp(path.join(qa, 'dock-'))
const env = { ...process.env, STUDIO_TEST_HOME: home }
delete env.ELECTRON_RUN_AS_NODE
const errors = []
let client, page, original
const button = (name) => page.getByRole('button', { name, exact: true })
const nameField = () => page.locator('.scaled-sheet .rs-name [contenteditable]').first()
const library = async () => JSON.parse(await readFile(path.join(home, 'Library/library.json'), 'utf8'))
const savedName = async () => (await library()).resumes[0].doc.profile.name
async function info() {
  return client.evaluate(({ app, BrowserWindow }) => {
    const all = BrowserWindow.getAllWindows()
    const view = all[0]
    return {
      id: view?.id,
      count: all.length,
      visible: view?.isVisible(),
      mini: view?.isMinimized(),
      dock: app.dock.isVisible(),
      pid: process.pid,
    }
  })
}
async function expectWindow(visible) {
  let state
  for (let i = 0; i < 90; i++) {
    state = await info()
    if (state.visible === visible && !state.mini) break
    await delay(50)
  }
  assert.deepEqual(state, { ...original, visible, mini: false, count: 1, dock: true })
}
async function launch() {
  client = await electron.launch({ args: ['.'], env, timeout: 20000 })
  page = await client.firstWindow()
  page.on('pageerror', (e) => errors.push(e.message))
  page.setDefaultTimeout(5500)
  await page.locator('.workspace').waitFor()
  original = await info()
  await expectWindow(true)
}
async function closeWindow() {
  await client.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close())
  await expectWindow(false)
}
async function activate() {
  await client.evaluate(({ app }) => app.emit('activate'))
  await expectWindow(true)
}
async function nativeMenu(label) {
  await client.evaluate(({ Menu, BrowserWindow }, label) => {
    const flatten = (menu) => menu.items.flatMap((item) => (item.submenu ? flatten(item.submenu) : [item]))
    const found = flatten(Menu.getApplicationMenu()).find((item) => item.label === label)
    found.click(undefined, BrowserWindow.getFocusedWindow(), {})
  }, label)
}
async function edit(name) {
  await nameField().fill(name)
  await page.keyboard.press('Enter')
}
try {
  await launch()
  await button('打开示例简历').click()
  const sampleName = await nameField().innerText()
  await button('放大').click()
  const zoom = await button('缩放比例').innerText()
  await edit('待保存的姓名')
  await closeWindow()
  assert.equal(await savedName(), '待保存的姓名')
  await activate()
  assert.equal(await nameField().innerText(), '待保存的姓名')
  assert.equal(await button('缩放比例').innerText(), zoom)
  await button('撤销').click()
  assert.equal(await nameField().innerText(), sampleName)
  const offset = await page.locator('.canvas').evaluate((el) => {
    el.scrollTop = 145
    return el.scrollTop
  })
  assert(offset > 0)
  await closeWindow()
  await client.evaluate(({ app }) => app.emit('second-instance'))
  await expectWindow(true)
  assert.equal(await page.locator('.canvas').evaluate((el) => el.scrollTop), offset)
  assert.equal(await savedName(), sampleName)
  console.log('OK retained editor, undo, zoom, scroll, immediate write, Dock and second launch')
  // Trigger the standard macOS Close action that backs the menu's Cmd+W.
  await client.evaluate(({ Menu }) => Menu.sendActionToFirstResponder('performClose:'))
  await expectWindow(false)
  await nativeMenu('设置…')
  await expectWindow(true)
  await page.locator('dialog .appearance').waitFor()
  await closeWindow()
  await activate()
  await page.locator('dialog .appearance').waitFor()
  await page.keyboard.press('Escape')
  await client.evaluate(({ app, BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows()[0]
    w.close()
    app.emit('activate')
  })
  await delay(350)
  await expectWindow(true)
  console.log('OK macOS close, settings from menu and rapid reactivation')
  if (process.env.STUDIO_TEST_SPACES === '1') {
    // Opt in because macOS visibly switches Spaces during this check.
    for (const event of ['minimize', 'enter-full-screen']) {
      await client.evaluate(
        ({ BrowserWindow }, event) =>
          new Promise((resolve, reject) => {
            const window = BrowserWindow.getAllWindows()[0]
            const timer = setTimeout(() => reject(new Error('Timed out: ' + event)), 8000)
            window.once(event, () => {
              clearTimeout(timer)
              resolve()
            })
            if (event === 'minimize') window.minimize()
            else window.setFullScreen(true)
          }),
        event,
      )
      if (event === 'enter-full-screen') await closeWindow()
      await activate()
      await delay(450)
      await expectWindow(true)
      assert.equal(await nameField().innerText(), sampleName)
    }
    console.log('OK restore from minimized state, close from full screen')
  }
  // Stop atomic replacement of the previous file in this disposable workspace only.
  const previous = path.join(home, 'Library/library.previous.json')
  await rename(previous, previous + '.keep')
  await mkdir(previous)
  try {
    await edit('保留失败时的更改')
    await client.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close())
    await page.locator('.toast.error').waitFor()
    await expectWindow(true)
    assert.equal(await savedName(), sampleName)
    await client.evaluate(({ app }) => app.quit())
    await delay(350)
    await expectWindow(true)
    assert.equal(await nameField().innerText(), '保留失败时的更改')
  } finally {
    await rmdir(previous)
    await rename(previous + '.keep', previous)
  }
  await closeWindow()
  assert.equal(await savedName(), '保留失败时的更改')
  console.log('OK failed save cancels close and quit; retry writes the last edit')
  await client.close()
  client = undefined
  await launch()
  await button('打开示例 · 产品设计师').click()
  assert.equal(await nameField().innerText(), '保留失败时的更改')
  await edit('退出前的最后一次修改')
  await client.close()
  client = undefined
  assert.equal(await savedName(), '退出前的最后一次修改')
  assert.deepEqual(errors, [])
  console.log('OK quit from hidden and visible states, reopen and flush pending changes')
} finally {
  await client?.close().catch(() => {})
}
