async function workflow(step, value) {
  // Executed by the test-only host in its own WKWebView. The release bundle
  // includes neither these scripts nor the native code that runs them.
  const $ = (s) => document.querySelector(s)
  const all = (s) => [...document.querySelectorAll(s)]
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  const check = (ok, msg) => {
    if (!ok) throw Error(msg)
  }
  const expect = async (condition, name, timeout = 6500) => {
    for (let i = 0; i < timeout / 25; i++) {
      if (condition()) return
      await wait(25)
    }
    throw Error('Timeout ' + name + ' ' + ($('.toast')?.innerText || ''))
  }
  const idle = () => expect(() => !$('.busy'), 'idle')
  const paint = async () => {
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
    await wait(35)
  }
  const click = async (name, root = document) => {
    const el = [...root.querySelectorAll('button')].find(
      (b) => (b.getAttribute('aria-label') || b.innerText.trim()) === name && !b.disabled,
    )
    check(!!el, 'Missing button ' + name)
    el.click()
    await paint()
  }
  const type = async (field, value) => {
    check(!!field, 'Missing input')
    field.focus()
    if (field.isContentEditable) {
      const sel = getSelection()
      sel.selectAllChildren(field)
      check(document.execCommand('insertText', false, value), 'edit failed')
    } else {
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), 'value').set.call(field, value)
      field.dispatchEvent(new Event('input', { bubbles: true }))
    }
    await paint()
    field.blur()
    await paint()
  }
  const send = async (cmd) => {
    await window.desktop.command(cmd)
    await paint()
  }
  const nameField = () => $('.scaled-sheet .rs-name [contenteditable]')
  const select = async (label, value) => {
    const menu = $('select[aria-label="' + label + '"]')
    menu.value = value
    menu.dispatchEvent(new Event('change', { bubbles: true }))
    await paint()
  }
  const layout = () => {
    const canvas = $('.canvas')
    check(
      canvas.scrollWidth <= canvas.clientWidth + 1,
      'horizontal overflow ' + canvas.scrollWidth + ' ' + canvas.clientWidth,
    )
    check(getComputedStyle($('.sheet')).backgroundColor === 'rgb(255, 255, 255)', 'paper color')
    const pages = all('.scaled-sheet .sheet')
    for (const page of pages) {
      const r = page.getBoundingClientRect()
      for (const el of page.querySelectorAll(
        '.rs-row,.rs-profile,.rs-section,.rs-point,.rs-note,.rs-citation',
      )) {
        const b = el.getBoundingClientRect()
        check(b.right <= r.right + 1 && b.bottom <= r.bottom + 1, 'content overflows')
      }
    }
    return pages.length
  }
  const exportDone = async () => {
    await expect(() => $('.toast')?.innerText.includes('已导出 PDF') || $('.toast.error'), 'PDF', 20000)
    check(!$('.toast.error'), 'PDF error ' + $('.toast')?.innerText)
    await idle()
    await click('关闭提示')
  }
  switch (step) {
    case 'start': {
      check(!document.querySelector('[src^="http"]'), 'offline')
      check(!!$('.workspace') && !$('.sidebar'), 'native sidebar')
      check(document.documentElement.dataset.appearance === value, 'appearance mismatch')
      break
    }
    case 'gallery': {
      const cards = all('.doc-card')
      check(cards.length === 60, 'failed to restore previous save')
      const shown = all('.doc-card .thumb .sheet').length
      const last = cards.at(-1)
      check(!last.querySelector('.sheet'), 'loaded distant thumbnail')
      last.scrollIntoView({ block: 'center' })
      await expect(() => !!last.querySelector('.sheet'), 'deferred thumbnail')
      await type($('.resume-search'), '岗位 59')
      await expect(() => all('.doc-card').length === 1 && !!$('.doc-card .sheet'), 'search')
      $('.doc-preview').click()
      await expect(() => !!nameField(), 'open filtered result')
      return shown
    }
    case 'sample':
      await click('打开示例简历')
      await expect(() => nameField()?.innerText === '林知夏', 'example')
      break
    case 'open':
      $('.doc-preview').click()
      await expect(() => !!nameField(), 'fixture')
      await paint()
      break
    case 'layout':
      return layout()
    case 'exported':
      await exportDone()
      break
    case 'theme': {
      await expect(() => document.documentElement.dataset.appearance === value, 'theme')
      check(getComputedStyle(document.body).colorScheme === value, 'color scheme')
      return layout()
    }
    case 'preview': {
      await expect(() => !!$('.is-preview'), 'preview')
      await paint()
      const r = $('.scaled-sheet').getBoundingClientRect()
      const box = $('.canvas').getBoundingClientRect()
      check(r.top >= box.top && r.bottom <= box.bottom && !nameField(), 'whole page')
      return layout()
    }
    case 'inline': {
      const field = $('.scaled-sheet .rs-point [data-rich]')
      field.focus()
      const range = new Range()
      range.setStart(field.firstChild, 0)
      range.setEnd(field.firstChild, 4)
      getSelection().removeAllRanges()
      getSelection().addRange(range)
      await expect(() => !!$('.formatbar'), 'selection')
      const bold = $('.formatbar [title=加粗]')
      check(!!bold, 'bold')
      bold.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }))
      bold.click()
      await paint()
      field.blur()
      await send('preview')
      check(
        $('.scaled-sheet .rs-point b, .scaled-sheet .rs-point strong')?.textContent === '负责团队',
        'bold text',
      )
      await send('preview')
      await type(all('.scaled-sheet .rs-row strong [contenteditable]')[0], '首份经历')
      await type(all('.scaled-sheet .rs-row strong [contenteditable]')[1], '第二份经历')
      check(all('.scaled-sheet .rs-row strong')[0].innerText === '首份经历', 'sibling overwrite')
      await type(nameField(), '林知夏测试')
      check($('[aria-label=姓名]')?.value === '林知夏测试', 'right pane binding')
      await click('选择照片')
      await expect(() => $('.scaled-sheet img')?.naturalWidth > 0, 'photo')
      await idle()
      break
    }
    case 'edit': {
      const field = nameField()
      field.focus()
      field.textContent = value
      field.dispatchEvent(
        new InputEvent('input', {
          bubbles: true,
          inputType: 'insertCompositionText',
          data: value,
          isComposing: true,
        }),
      )
      field.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Enter', isComposing: true }))
      check(document.activeElement === field, 'IME lost focus')
      break
    }
    case 'saved':
      return nameField().innerText
    case 'version':
      await expect(() => !!$('dialog[open] input'), 'version dialog')
      await click('保存版本', $('dialog[open]'))
      await expect(() => $('.toast')?.innerText.includes('已保存版本'), 'version')
      await idle()
      break
    case 'history':
      await expect(() => !!$('.version-row'), 'history')
      check(all('.version-row').length === value, 'history count')
      await click('查看版本', $('.version-row'))
      await expect(() => all('dialog[open]').length > 1, 'version details')
      await click('恢复此版本', all('dialog[open]').at(-1))
      await click('恢复', all('dialog[open]').at(-1))
      await idle()
      await expect(() => !$('dialog[open]'), 'close restored history')
      break
    case 'document':
      await expect(() => $('.toast')?.innerText.includes('已导出可编辑简历'), 'document export')
      await idle()
      break
    case 'backup':
      await click('导出备份')
      await expect(() => $('.toast')?.innerText.includes('已导出完整备份'), 'backup')
      await idle()
      break
    case 'restore':
      await click('恢复备份')
      await expect(() => $('.toast')?.innerText.includes('资料库已恢复'), 'restore')
      await idle()
      return all('.doc-card').length
    case 'templates':
      for (const label of ['简约青绿', '经典技术', '学术衬线', '现代双栏', '极简纯文本', '都市靛蓝']) {
        await click('切换')
        await click('使用' + label, $('dialog[open]'))
        await paint()
        layout()
      }
      break
    case 'photo':
      check($('.scaled-sheet img')?.naturalWidth > 0, 'imported photo')
      break
    case 'long':
      await select('纸张', 'long')
      check(layout() === 1 && parseFloat($('.scaled-sheet .sheet').style.height) > 297, 'long page')
      return parseFloat($('.scaled-sheet .sheet').style.height)
    case 'single':
      await select('纸张', 'single')
      check(!!$('.warn'), 'single-page overflow')
      break
    case 'auto':
      await select('纸张', 'a4')
      check(!$('.warn'), 'unexpected overflow')
      break
    case 'drop': {
      const data = new DataTransfer()
      data.items.add(
        new File(
          [JSON.stringify({ profile: { name: '拖入示例', contacts: [] }, sections: [] })],
          'resume.json',
        ),
      )
      const workspace = $('.workspace')
      for (const type of ['dragover', 'drop']) {
        const event = new Event(type, { bubbles: true, cancelable: true })
        Object.defineProperty(event, 'dataTransfer', { value: data })
        workspace.dispatchEvent(event)
        await paint()
      }
      await expect(() => nameField()?.innerText === '拖入示例', 'drop')
      await idle()
      break
    }
    case 'mode':
      $('.look.' + value + ' input').click()
      await expect(() => $('.look.' + value + ' input:checked'), 'persist appearance')
      break
    case 'selector':
      await expect(() => !!$(value), value)
      break
    default:
      throw Error('Unknown test ' + step)
  }
  return true
}
