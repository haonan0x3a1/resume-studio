import { _electron as electron } from 'playwright'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile } from 'node:fs/promises'
import path from 'node:path'
import { PDFDocument } from 'pdf-lib'

const qa = path.resolve('output/playwright')
await mkdir(qa, { recursive: true })
const temp = await mkdtemp(path.join(qa, 'session-'))
const env = { ...process.env, STUDIO_TEST_HOME: temp }
delete env.ELECTRON_RUN_AS_NODE
const errors = []
let app, page
async function launch() {
  app = await electron.launch({ args: ['.'], env, timeout: 22000 })
  page = await app.firstWindow({ timeout: 15000 })
  page.on('pageerror', (err) => errors.push(err.message))
  page.on('console', (m) => {
    if (m.type() === 'error') console.error('renderer', m.text().slice(0, 300))
  })
  page.setDefaultTimeout(4500)
  await page.waitForLoadState('domcontentloaded')
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(1360, 840))
  await page.locator('.workspace').waitFor()
  console.log('ready', await page.title())
}
const button = (title, root = page) => root.getByRole('button', { name: title, exact: true })
const shot = async (name) => {
  await page.mouse.move(0, 0)
  await page.waitForTimeout(200)
  await page.screenshot({ path: path.join(qa, name + '.png'), scale: 'css' })
}
async function setTarget(file) {
  await app.evaluate(({ dialog }, file) => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath: file })
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] })
    dialog.showMessageBox = async () => ({ response: 1 })
  }, file)
}
async function exportPDF(name) {
  const target = path.join(temp, name + '.pdf')
  await setTarget(target)
  const n = await page.locator('.scaled-sheet').count()
  await button('导出 PDF').click()
  await page.getByText('已导出 PDF，并在历史版本中归档', { exact: true }).waitFor({ timeout: 10000 })
  const file = await PDFDocument.load(await readFile(target))
  assert.equal(file.getPageCount(), n)
  console.log('PDF', name, n, file.getPage(0).getSize())
  return file
}
try {
  console.log('QA', temp)
  await launch()
  await shot('01-home')
  await button('打开示例简历').click()
  await page.locator('.scaled-sheet .rs-section').first().waitFor()
  await shot('02-editor')
  await exportPDF('sample')
  const target = page.locator('.scaled-sheet .rs-name [contenteditable]').first()
  await target.fill('测试姓名')
  await page.keyboard.press('Enter')
  await button('内容').click()
  await shot('03-content')
  await button('保存版本').click()
  await page.locator('dialog input').fill('版本一')
  await button('保存版本', page.locator('dialog')).click()
  await button('返回简历库').click()
  await shot('04-docs')
  await button('新建简历').first().click()
  await shot('05-new')
  await button('取消', page.locator('dialog')).click()
  await button('设置').click()
  await shot('06-settings')
  await setTarget(path.join(temp, 'backup.resumebackup'))
  await button('导出备份').click()
  await page.getByText('已导出完整备份').waitFor()
  await app.close()
  await launch()
  await button('打开示例 · 产品设计师').click()
  assert.equal(await page.locator('.scaled-sheet .rs-name').first().innerText(), '测试姓名')
  console.log('reopened saved document')
  await button('历史版本').click()
  assert.equal(await page.locator('.version-row').count(), 2)
  await button('查看版本', page.locator('.version-row').last()).click()
  await shot('07-version')
  assert.deepEqual(errors, [])
} catch (e) {
  if (page && !page.isClosed()) {
    console.error(
      'document:',
      (
        await page
          .locator('body')
          .innerText({ timeout: 1500 })
          .catch(() => '')
      ).slice(0, 530),
    )
    await shot('failure').catch(() => {})
  }
  console.error(errors)
  throw e
} finally {
  if (app) await app.close().catch(() => {})
}
