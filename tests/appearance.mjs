import { _electron as electron } from 'playwright'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { PDFDocument } from 'pdf-lib'

const qa = path.resolve('output/playwright')
await mkdir(qa, { recursive: true })
const home = await mkdtemp(path.join(qa, 'appearance-'))
const env = { ...process.env, STUDIO_TEST_HOME: home }
delete env.ELECTRON_RUN_AS_NODE
const errors = []
let app, page
const btn = (name) => page.getByRole('button', { name, exact: true })
const click = (name) => btn(name).click()
const radio = (name) => page.getByRole('radio', { name, exact: true })
const library = () => readFile(path.join(home, 'Library/library.json'), 'utf8')
async function launch() {
  app = await electron.launch({ args: ['.'], env, timeout: 20000 })
  page = await app.firstWindow({ timeout: 15000 })
  page.on('pageerror', (e) => errors.push(e.message))
  page.setDefaultTimeout(5000)
  await page.locator('.workspace').waitFor()
}
async function resize(w, h) {
  await app.evaluate(
    ({ BrowserWindow }, [w, h]) => BrowserWindow.getAllWindows()[0].setContentSize(w, h),
    [w, h],
  )
  await page.waitForFunction(([width, height]) => innerWidth === width && innerHeight === height, [w, h])
}
async function check(mode) {
  const settings = await app.evaluate(({ nativeTheme, Menu }) => {
    const menu = Menu.getApplicationMenu()
    return {
      mode: nativeTheme.themeSource,
      effective: nativeTheme.shouldUseDarkColors ? 'dark' : 'light',
      checked: ['system', 'light', 'dark'].filter(
        (key) => menu.getMenuItemById('appearance-' + key).checked,
      ),
    }
  })
  assert.equal(settings.mode, mode)
  assert.deepEqual(settings.checked, [mode])
  if (mode !== 'system') assert.equal(settings.effective, mode)
  await page.waitForFunction(
    (value) =>
      document.documentElement.dataset.appearance === value &&
      getComputedStyle(document.body).colorScheme === value,
    settings.effective,
  )
  if (await page.locator('.look').count()) {
    assert.equal(await page.locator('.look input:checked').inputValue(), mode)
  }
  return settings.effective
}
async function choose(mode) {
  const option = { system: '跟随系统', light: '浅色', dark: '深色' }[mode]
  await radio(option).click()
  await page.locator('.look.' + mode + ' input:checked').waitFor()
  return check(mode)
}
async function menu(label) {
  await app.evaluate(({ Menu, BrowserWindow }, label) => {
    const find = (list) => list.items.flatMap((i) => (i.submenu ? find(i.submenu) : [i]))
    const item = find(Menu.getApplicationMenu()).find((i) => i.label === label)
    item.click(undefined, BrowserWindow.getFocusedWindow(), {})
  }, label)
}
async function shot(name, locator = page) {
  await page.mouse.move(0, 0)
  await page.waitForTimeout(220)
  await locator.screenshot({ path: path.join(qa, name + '.png'), scale: 'css', animations: 'disabled' })
}
async function exportPDF(mode, count = 1) {
  const target = path.join(qa, 'paper-' + mode + '.pdf')
  await app.evaluate(({ dialog }, file) => {
    dialog.showSaveDialog = async () => ({ filePath: file, canceled: false })
  }, target)
  await click('导出 PDF')
  await page.getByText('已导出 PDF，并在历史版本中归档', { exact: true }).waitFor({ timeout: 12000 })
  const file = await PDFDocument.load(await readFile(target))
  assert.equal(file.getPageCount(), count)
  assert.ok(Math.abs(file.getPage(0).getWidth() - (210 * 72) / 25.4) < 0.01)
  await click('关闭提示')
}
async function wholePage() {
  await page.waitForFunction(() => {
    const sheet = document.querySelector('.scaled-sheet').getBoundingClientRect()
    const bounds = document.querySelector('.canvas').getBoundingClientRect()
    return (
      sheet.top >= bounds.top &&
      sheet.bottom <= bounds.bottom &&
      sheet.left >= bounds.left &&
      sheet.right <= bounds.right
    )
  })
}
try {
  await launch()
  await resize(1360, 840)
  const effective = await check('system')
  // Simulate the native event within the disposable Electron process. Never change OS preferences.
  const reset = await app.evaluateHandle(({ nativeTheme }) => {
    const names = ['shouldUseDarkColors', 'prefersReducedTransparency', 'shouldUseHighContrastColors']
    const old = names.map((key) => [key, Object.getOwnPropertyDescriptor(nativeTheme, key)])
    Object.defineProperty(nativeTheme, 'shouldUseDarkColors', {
      value: !nativeTheme.shouldUseDarkColors,
      configurable: true,
    })
    Object.defineProperty(nativeTheme, 'prefersReducedTransparency', { value: true, configurable: true })
    Object.defineProperty(nativeTheme, 'shouldUseHighContrastColors', { value: true, configurable: true })
    nativeTheme.emit('updated')
    return () => {
      for (const [key, descriptor] of old) {
        if (descriptor) Object.defineProperty(nativeTheme, key, descriptor)
        else delete nativeTheme[key]
      }
      nativeTheme.emit('updated')
    }
  })
  assert.notEqual(await check('system'), effective)
  await page.locator('html[data-contrast]:not([data-vibrancy])').waitFor()
  await reset.evaluate((restore) => restore())
  await reset.dispose()
  assert.equal(await check('system'), effective)
  await click('设置')
  await choose('dark')
  await shot('appearance-dark', page.locator('.appearance'))
  await choose('light')
  await shot('appearance-light', page.locator('.appearance'))
  await radio('浅色').press('ArrowLeft')
  await page.locator('.system input:checked').waitFor()
  assert.equal(await check('system'), effective)
  await menu('深色')
  await page.locator('.dark input:checked').waitFor()
  await check('dark')
  await click('我的简历')
  await shot('home-dark')
  await menu('浅色')
  await check('light')
  await shot('home-light')
  await click('打开示例简历')
  const sheet = page.locator('.scaled-sheet .sheet').first()
  await sheet.waitFor()
  await page.getByText('已保存', { exact: true }).waitFor()
  const before = await library()
  const boxes = []
  for (const mode of ['light', 'dark']) {
    await menu(mode === 'light' ? '浅色' : '深色')
    await check(mode)
    const paper = await sheet.evaluate((el) => ({
      color: getComputedStyle(el).color,
      background: getComputedStyle(el).backgroundColor,
      scheme: getComputedStyle(el).colorScheme,
      width: el.clientWidth,
      height: el.clientHeight,
      text: el.innerText,
    }))
    assert.equal(paper.background, 'rgb(255, 255, 255)')
    assert.ok(paper.scheme.includes('light'))
    boxes.push(paper)
    await shot('editor-' + mode)
  }
  assert.deepEqual(boxes[0], boxes[1])
  assert.equal(await library(), before)
  await exportPDF('dark')
  await menu('浅色')
  await check('light')
  await exportPDF('light')
  console.log('OK native menu, system, keyboard, appearance isolation, white paper and PDF exports')
  const name = page.locator('.scaled-sheet .rs-name [contenteditable]').first()
  const original = await name.innerText()
  await name.fill('外观验证')
  await page.keyboard.press('Enter')
  await click('更多操作')
  await click('备份与设置')
  await choose('dark')
  await page.keyboard.press('Escape')
  await page.locator('dialog').waitFor({ state: 'detached' })
  await click('撤销')
  assert.equal(await name.innerText(), original)
  await menu('设置…')
  await page.locator('dialog .appearance').waitFor()
  await choose('light')
  await click('关闭')
  await click('放大')
  const ratio = await btn('缩放比例').innerText()
  await click('预览')
  await wholePage()
  await shot('preview-light')
  await page.keyboard.press('Escape')
  assert.equal(await btn('缩放比例').innerText(), ratio)
  await menu('适应整页')
  await wholePage()
  await resize(980, 650)
  await wholePage()
  await menu('切换简历结构')
  await page.locator('.outline').waitFor({ state: 'detached' })
  await menu('切换属性面板')
  await page.locator('.inspector').waitFor({ state: 'detached' })
  await wholePage()
  await menu('切换简历结构')
  await menu('切换属性面板')
  await page.locator('.inspector').waitFor()
  await menu('适应宽度')
  await menu('深色')
  await check('dark')
  await shot('compact-dark')
  await menu('设置…')
  await page.locator('dialog .appearance').waitFor()
  await shot('settings-compact', page.locator('.appearance'))
  await click('关闭')
  await page.getByText('已保存', { exact: true }).waitFor()
  const after = await library()
  await app.close()
  await launch()
  await check('dark')
  assert.equal(await library(), after)
  assert.deepEqual(await page.evaluate(() => [innerWidth, innerHeight]), [980, 650])
  await click('设置')
  await choose('system')
  await app.close()
  await writeFile(path.join(home, 'appearance.json'), '{broken')
  await launch()
  assert.equal(await check('system'), effective)
  assert.equal(await library(), after)
  await app.close()
  // Expand the fictional sample to cover multiple sheets and a long résumé.
  const pages = JSON.parse(after)
  const items = pages.resumes[0].doc.sections[0].items
  for (let i = 0; i < 9; i++) {
    const item = structuredClone(items[0])
    item.id = 'page-item-' + i
    item.title = '分页样例 ' + (i + 1)
    item.bullets.forEach((b, n) => (b.id = 'page-point-' + i + '-' + n))
    items.push(item)
  }
  await writeFile(path.join(home, 'Library/library.json'), JSON.stringify(pages))
  await launch()
  await click('打开示例 · 产品设计师')
  await click('预览')
  await wholePage()
  const count = await page.locator('.scaled-sheet').count()
  assert(count > 1)
  const at = (i) => page.getByText('A4 · 第 ' + i + ' / ' + count + ' 页', { exact: true }).waitFor()
  await click('下一页')
  await at(2)
  await page.keyboard.press('ArrowLeft')
  await at(1)
  await page.keyboard.press('PageDown')
  await at(2)
  await click('退出预览')
  await at(2)
  await click('放大')
  await at(2)
  await click('预览')
  await at(2)
  for (const mode of ['light', 'dark']) {
    await menu(mode === 'light' ? '浅色' : '深色')
    await check(mode)
    await exportPDF('multi-' + mode, count)
  }
  await click('退出预览')
  await page.getByLabel('纸张', { exact: true }).selectOption('long')
  await click('预览')
  await wholePage()
  assert.equal(await page.locator('.scaled-sheet').count(), 1)
  await exportPDF('long-dark')
  const long = await PDFDocument.load(await readFile(path.join(qa, 'paper-long-dark.pdf')))
  assert(long.getPage(0).getHeight() > (297 * 72) / 25.4)
  console.log('OK page controls, multipage print and long single page')
  assert.deepEqual(errors, [])
  console.log(
    'OK settings keeps undo, preview, fit, toggles, restore, invalid preferences, no data changes',
  )
} catch (e) {
  if (page && !page.isClosed()) await shot('failure-appearance').catch(() => {})
  throw e
} finally {
  if (app) await app.close().catch(() => {})
}
