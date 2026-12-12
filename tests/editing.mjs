import { _electron as electron } from 'playwright'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile } from 'node:fs/promises'
import path from 'node:path'

const qa = path.resolve('output/playwright')
await mkdir(qa, { recursive: true })
const home = await mkdtemp(path.join(qa, 'edit-'))
const env = { ...process.env, STUDIO_TEST_HOME: home }
delete env.ELECTRON_RUN_AS_NODE
const app = await electron.launch({ args: ['.'], env })
const page = await app.firstWindow()
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
page.setDefaultTimeout(4500)
const click = (name, root = page) => root.getByRole('button', { name, exact: true }).first().click()
const saved = async () => JSON.parse(await readFile(path.join(home, 'Library/library.json')))
const wait = () => page.waitForTimeout(370)
try {
  await click('打开示例简历')
  await page.locator('.scaled-sheet .rs-name').waitFor()
  await page.mouse.move(0, 0)
  const fields = page.locator('.scaled-sheet [data-rich]')
  const first = fields.first()
  await first.click()
  await first.evaluate((e) => {
    const node = e.firstChild
    const range = document.createRange()
    range.setStart(node, 0)
    range.setEnd(node, 4)
    window.getSelection().removeAllRanges()
    window.getSelection().addRange(range)
  })
  await click('加粗')
  await wait()
  const text = (await saved()).resumes[0].doc.sections[0].items[0].bullets[0].text
  assert.equal(text.startsWith('**负责团队**'), true)
  await click('预览')
  assert.equal(await page.locator('.scaled-sheet .rs-point b').first().innerText(), '负责团队')
  await click('退出预览')
  const before = await first.innerText()
  await first.fill('用中文校验本地文字编辑与版本回退')
  await page.keyboard.press('Enter')
  await wait()
  await click('保存版本')
  await click('保存版本', page.locator('dialog'))
  await first.fill('修改后的第二段话')
  await page.keyboard.press('Enter')
  await click('历史版本')
  await click('查看版本', page.locator('dialog'))
  await click('恢复此版本', page.locator('dialog').last())
  await click('恢复', page.locator('dialog').last())
  await wait()
  assert.equal(await first.innerText(), '用中文校验本地文字编辑与版本回退')
  assert.notEqual(before, await first.innerText())
  const order = page.locator('.outline-row .handle')
  await order.first().dragTo(order.nth(1))
  await wait()
  let db = await saved()
  assert.equal(db.resumes[0].doc.sections[0].kind, 'projects')
  assert.equal(db.versions.length, 2)
  await click('返回简历库')
  await click('更多 · 示例 · 产品设计师')
  await click('收录到经历库')
  await click('确认收录')
  await wait()
  db = await saved()
  assert.equal(db.library.length, 7)
  await click('更多 · 示例 · 产品设计师')
  await click('收录到经历库')
  await page.getByText('没有新的可见经历可以收录').waitFor()
  assert.deepEqual(errors, [])
  console.log('OK formatting, on-paper edits, version restore, drag, de-duplicated bulk collection')
} catch (e) {
  await page.screenshot({ path: path.join(qa, 'editing-failure.png'), scale: 'css' })
  console.error(errors)
  throw e
} finally {
  await app.close()
}
