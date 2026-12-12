import { _electron as electron } from 'playwright'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile } from 'node:fs/promises'
import path from 'node:path'
import { PDFDocument } from 'pdf-lib'

const qa = path.resolve('output/playwright')
await mkdir(qa, { recursive: true })
const home = await mkdtemp(path.join(qa, 'flow-'))
const env = { ...process.env, STUDIO_TEST_HOME: home }
delete env.ELECTRON_RUN_AS_NODE
const errors = [],
  requests = []
let app, page
async function launch() {
  app = await electron.launch({ args: ['.'], env, timeout: 16000 })
  page = await app.firstWindow()
  page.setDefaultTimeout(5000)
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('request', (r) => {
    if (/^https?:/.test(r.url())) requests.push(r.url())
  })
  await page.locator('.workspace').waitFor()
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(1024, 690))
}
const btn = (name, root = page) => root.getByRole('button', { name, exact: true })
const click = (s, r) => btn(s, r).first().click()
const dialog = () => page.locator('dialog[open]').last()
const fill = (s, value) => page.getByLabel(s, { exact: true }).last().fill(value)
const wait = () => page.waitForTimeout(400)
const read = async () => JSON.parse(await readFile(path.join(home, 'Library/library.json')))
const screenshot = async (name) => {
  await page.mouse.move(5, 5)
  await page.screenshot({ scale: 'css', path: path.join(qa, name + '.png') })
}
async function choose(file) {
  await app.evaluate(({ dialog }, f) => {
    dialog.showSaveDialog = async () => ({ filePath: f, canceled: false })
    dialog.showOpenDialog = async () => ({ filePaths: [f], canceled: false })
    dialog.showMessageBox = async () => ({ response: 1 })
  }, file)
}
// Use real on-disk files so the preload can resolve a Finder drop without
// exposing the file's path to page JavaScript.
async function drop(files) {
  const input = await page.evaluateHandle(() => {
    const input = document.createElement('input')
    input.type = 'file'
    input.multiple = true
    input.hidden = true
    document.body.append(input)
    return input
  })
  await input.setInputFiles(files)
  const data = await input.evaluateHandle((el) => {
    const data = new DataTransfer()
    for (const file of el.files) data.items.add(file)
    el.remove()
    return data
  })
  const target = page.locator('.workspace')
  await target.dispatchEvent('dragover', { dataTransfer: data })
  await page.locator('.drop-curtain').waitFor()
  await target.dispatchEvent('drop', { dataTransfer: data })
  await page.locator('.drop-curtain').waitFor({ state: 'detached' })
  await data.dispose()
  await input.dispose()
}
async function checkLayout() {
  const data = await page.locator('.canvas').evaluate((c) => {
    const nodes = Array.from(c.querySelectorAll('.scaled-sheet .sheet'))
    const boxes = nodes.map((e) => e.getBoundingClientRect())
    return {
      width: c.clientWidth,
      scroll: c.scrollWidth,
      overflow: nodes.some((p, n) =>
        Array.from(
          p.querySelectorAll('.rs-row,.rs-point,.rs-profile,.rs-note,.rs-section,.rs-citation'),
        ).some((el) => {
          const b = el.getBoundingClientRect()
          return b.right > boxes[n].right || b.bottom > boxes[n].bottom
        }),
      ),
    }
  })
  assert.ok(!data.overflow && data.scroll <= data.width + 1, JSON.stringify(data))
}
try {
  console.log('QA', home)
  await launch()
  await click('新建简历')
  await fill('简历名称', '测试版')
  await click('使用经典技术', dialog())
  await click('创建简历', dialog())
  await fill('姓名', '张云')
  await fill('求职方向', '平台研发')
  await fill('邮箱', 'fake@example.com')
  await choose(path.resolve('dist/icon.png'))
  await click('选择照片')
  await page.locator('.scaled-sheet img').waitFor()
  await click('工作经历')
  await click('添加条目', page.locator('.inspector'))
  await fill('公司名称', '示例实验室')
  await fill('职位', '软件工程师')
  await fill('地点', '上海')
  await fill('时间', '2023.09 – 至今')
  await click('添加描述要点')
  await fill('要点标签 1', '方案：')
  await fill('要点内容 1', '将等待时间降低 32%，每周支持三十次批处理。')
  await click('添加描述要点')
  await fill('要点内容 2', '添加并测试 **中文强调** 和 [链接](https://example.com/)。')
  await click('上移要点 2')
  await wait()
  await screenshot('flow-content')
  assert.equal(await page.locator('.scaled-sheet .rs-point b').first().innerText(), '中文强调')
  assert.equal(
    await page.locator('.scaled-sheet .rs-point a').first().getAttribute('href'),
    'https://example.com/',
  )
  await click('保存到经历库')
  await click('保存', dialog())
  await click('复制条目')
  assert.equal(await page.locator('.scaled-sheet .rs-row:not(.rs-sub)').count(), 2)
  await click('隐藏条目')
  assert.equal(await page.locator('.scaled-sheet .rs-row:not(.rs-sub)').count(), 1)
  await click('撤销')
  assert.equal(await page.locator('.scaled-sheet .rs-row:not(.rs-sub)').count(), 2)
  await click('重做')
  assert.equal(await page.locator('.scaled-sheet .rs-row:not(.rs-sub)').count(), 1)
  await click('删除条目')
  await click('删除', dialog())
  await click('从经历库插入')
  await dialog().getByRole('checkbox').check()
  await dialog().getByText('插入所选经历', { exact: false }).click()
  assert.equal(await page.locator('.scaled-sheet .rs-row:not(.rs-sub)').count(), 2)
  await click('添加栏目')
  await dialog().getByLabel('栏目类型').selectOption('simple')
  await dialog().getByRole('textbox').first().fill('个人亮点')
  await click('添加栏目', dialog())
  await fill('标题', '主动协作')
  await fill('补充说明', '示例内容')
  await click('排版')
  await click('切换')
  await click('使用现代双栏', dialog())
  await click('存为模板')
  await click('保存', dialog())
  await wait()
  await screenshot('flow-modern')
  await checkLayout()
  const before = await page.locator('.scaled-sheet .sheet').first().innerText()
  await click('预览')
  await wait()
  await checkLayout()
  assert.equal((await page.locator('.scaled-sheet .sheet').first().innerText()).trim(), before.trim())
  await click('退出预览')
  await click('更多操作')
  await choose(path.join(home, 'one.resume'))
  await click('导出可编辑简历')
  await wait()
  const first = await read()
  assert.equal(first.resumes.length, 1)
  assert.equal(first.library.length, 1)
  assert.equal(first.templates.length, 1)
  assert.ok(first.resumes[0].doc.profile.photo)
  console.log('OK fields, photo, rich text, outline, history, template, 1024px fit')
  await click('返回简历库')
  await click('加入收藏')
  await click('我的收藏')
  assert.equal(await page.locator('.doc-card').count(), 1)
  await click('更多 · 测试版')
  await click('归档')
  await click('已归档')
  await click('更多 · 测试版')
  await click('移到回收站')
  await click('回收站')
  await click('恢复测试版')
  await click('设置')
  await choose(path.join(home, 'full.resumebackup'))
  await click('导出备份')
  await page.getByText('已导出完整备份').waitFor()
  await choose(path.join(home, 'one.resume'))
  await click('导入简历')
  await page.locator('.canvas').waitFor()
  await wait()
  assert.equal((await read()).resumes.length, 2)
  assert.deepEqual((await read()).resumes[1].doc, (await read()).resumes[0].doc)
  await click('返回简历库')
  await click('设置')
  await choose(path.join(home, 'full.resumebackup'))
  await click('恢复备份')
  await page.getByText('资料库已恢复').waitFor()
  assert.equal((await read()).resumes.length, 1)
  console.log('OK favorites, archive, trash, document exchange, backup, restore')
  await drop([path.join(home, 'full.resumebackup')])
  await page.getByText('完整备份请在「设置 → 从备份恢复」中打开。').waitFor()
  await drop([path.join(home, 'one.resume'), path.join(home, 'full.resumebackup')])
  await page.getByText('请一次拖入一份简历。').waitFor()
  assert.equal((await read()).resumes.length, 1)
  await drop([path.join(home, 'one.resume')])
  await page.locator('.canvas').waitFor()
  await page.getByText('已导入独立副本').waitFor()
  const copied = await read()
  assert.deepEqual(copied.resumes[0].doc, copied.resumes[1].doc)
  assert.notEqual(copied.resumes[0].id, copied.resumes[1].id)
  await click('返回简历库')
  console.log('OK single Finder file import, rejecting multi-file drops and backup drops')
  await click('打开测试版')
  await page.locator('.scaled-sheet .rs-name .field').fill('最后一刻保存')
  await app.close()
  await launch()
  await click('打开测试版')
  assert.equal(await page.locator('.scaled-sheet .rs-name').innerText(), '最后一刻保存')
  console.log('OK closing within autosave delay')
  await click('排版')
  for (const name of ['简约青绿', '经典技术', '学术衬线', '现代双栏', '极简纯文本', '都市靛蓝']) {
    await click('切换')
    await click('使用' + name, dialog())
    await wait()
    await checkLayout()
    const target = path.join(home, name + '.pdf')
    await choose(target)
    await click('导出 PDF')
    await page.waitForFunction(() => !document.querySelector('.busy'))
    const doc = await PDFDocument.load(await readFile(target))
    assert.equal(doc.getPageCount(), 1)
  }
  assert.deepEqual(errors, [])
  assert.deepEqual(requests, [])
  console.log('OK 6 templates, no JavaScript errors, no remote resources')
} catch (e) {
  if (page && !page.isClosed()) {
    await screenshot('flow-failure').catch(() => {})
    console.error(
      (
        await page
          .locator('body')
          .innerText({ timeout: 900 })
          .catch(() => '')
      ).slice(-410),
    )
  }
  console.error(errors)
  throw e
} finally {
  await app?.close().catch(() => {})
}
