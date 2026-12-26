// Synthetic name edits, including React commit and a synchronous layout.
// Batch the timings because WebKit's performance.now() can round to whole ms.
// This excludes keyboard input, compositing and the debounced disk write.
async function benchmark() {
  const name = document.querySelector('.scaled-sheet .rs-name [contenteditable]')
  name.click()
  name.focus()
  await new Promise((resolve) => setTimeout(resolve, 100))
  const times = []
  const batch = 10
  for (let round = 0; round < 13; round++) {
    const t = performance.now()
    for (let i = 0; i < batch; i++) {
      const value = '林知夏' + (i % 2 ? '甲' : '乙')
      name.textContent = value
      name.dispatchEvent(
        new InputEvent('input', { bubbles: true, inputType: 'insertText', data: value.slice(-1) }),
      )
      await Promise.resolve()
      if (document.querySelector('.inspector [aria-label=姓名]')?.value !== value)
        throw Error('React did not commit input before layout')
      void name.offsetHeight
    }
    if (round) times.push(performance.now() - t)
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
  name.blur()
  return {
    pages: document.querySelectorAll('.scaled-sheet').length,
    iterations: times.length * batch,
    mean: times.reduce((a, b) => a + b) / (times.length * batch),
  }
}
