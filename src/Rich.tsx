import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent } from 'react'
import { Bold, Italic, Underline, Link2, RemoveFormatting, Check, X } from 'lucide-react'
import { safeURL } from './model'

// The persisted format is text with a small Markdown subset. Never interpret user HTML.
const pattern = /(\*\*[^*\n]+\*\*|__[^_\n]+__|\*[^*\n]+\*|\[[^\]\n]+\]\([^\s)]*\))/g
function token(t: string) {
  if (t.startsWith('**') && t.endsWith('**') && t.length > 4) return { tag: 'b', text: t.slice(2, -2) }
  if (t.startsWith('__') && t.endsWith('__') && t.length > 4) return { tag: 'u', text: t.slice(2, -2) }
  if (t.startsWith('*') && t.endsWith('*') && t.length > 2) return { tag: 'i', text: t.slice(1, -1) }
  const link = /^\[([^\]]+)\]\(([^)]*)\)$/.exec(t)
  if (link && safeURL(link[2])) return { tag: 'a', text: link[1], href: safeURL(link[2]) }
  return { tag: '', text: t }
}
export function inlineText(text: string) {
  return text.split(pattern).map((s, n) => {
    const t = token(s)
    if (!t.tag) return s
    if (t.tag === 'a')
      return (
        <a key={n} href={t.href}>
          {t.text}
        </a>
      )
    const Tag = t.tag as 'b' | 'u' | 'i'
    return <Tag key={n}>{t.text}</Tag>
  })
}
function render(node: HTMLElement, value: string, rich: boolean) {
  node.replaceChildren()
  if (!rich) {
    node.textContent = value
    return
  }
  for (const s of value.split(pattern)) {
    const t = token(s)
    if (!t.tag) {
      node.append(t.text)
      continue
    }
    const elem = document.createElement(t.tag)
    elem.textContent = t.text
    if (t.href) elem.setAttribute('href', t.href)
    node.append(elem)
  }
}
function serialize(node: Node, rich: boolean): string {
  if (node.nodeType === Node.TEXT_NODE) return node.nodeValue || ''
  if (node.nodeName === 'BR') return '\n'
  const value = Array.from(node.childNodes, (n) => serialize(n, rich)).join('')
  if (!value) return ''
  if (rich) {
    if (node.nodeName === 'A') {
      const url = safeURL((node as Element).getAttribute('href') || '')
      if (url) return '[' + value + '](' + url + ')'
    }
    if (['B', 'STRONG'].includes(node.nodeName)) return '**' + value + '**'
    if (['I', 'EM'].includes(node.nodeName)) return '*' + value + '*'
    if (node.nodeName === 'U') return '__' + value + '__'
  }
  return value
}
export function Field({
  text,
  change,
  rich = false,
  label = '',
  cls = '',
}: {
  text: string
  change?: (v: string) => void
  rich?: boolean
  label?: string
  cls?: string
}) {
  const ref = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => {
    if (!ref.current || !change || document.activeElement === ref.current) return
    render(ref.current, text, rich)
  }, [text, !!change, rich])
  if (!change)
    return (
      <span key="read" className={cls}>
        {rich ? inlineText(text) : text}
      </span>
    )
  return (
    <span
      key="edit"
      className={'field ' + cls}
      ref={ref}
      contentEditable
      suppressContentEditableWarning
      role="textbox"
      data-rich={rich ? 'true' : undefined}
      aria-label={label || '编辑文字'}
      data-hint={label}
      onInput={(e) =>
        change(
          serialize(e.currentTarget, rich)
            .replace(/\u00a0/g, ' ')
            .replace(/\n$/, '')
            .slice(0, 32000),
        )
      }
      onBlur={(e) => {
        if (!text) e.currentTarget.replaceChildren()
      }}
      onPaste={(e) => {
        e.preventDefault()
        document.execCommand(
          'insertText',
          false,
          e.clipboardData.getData('text/plain').replace(/\r?\n/g, ' '),
        )
      }}
      onDrop={(e) => e.preventDefault()}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
          e.preventDefault()
          e.currentTarget.blur()
        }
        if (e.key === 'Escape') e.currentTarget.blur()
        if ((e.metaKey || e.ctrlKey) && ['b', 'i', 'u'].includes(e.key.toLowerCase()) && !rich)
          e.preventDefault()
      }}
    />
  )
}
export function FormatBar() {
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null)
  const [link, setLink] = useState(false)
  const [url, setURL] = useState('')
  const range = useRef<Range | null>(null)
  useEffect(() => {
    const reset = () => {
      if (!link) setPos(null)
    }
    const update = () => {
      if (link) return
      const sel = window.getSelection()
      if (!sel?.rangeCount || sel.isCollapsed) return reset()
      const r = sel.getRangeAt(0)
      const anchor =
        r.startContainer.nodeType === 3 ? r.startContainer.parentElement : (r.startContainer as Element)
      const field = anchor?.closest('[data-rich]')
      if (!field || !field.contains(r.endContainer)) return reset()
      range.current = r.cloneRange()
      const rect = r.getBoundingClientRect()
      setPos({
        x: Math.max(12, Math.min(innerWidth - 305, rect.left + rect.width / 2 - 102)),
        y: Math.max(7, rect.top - 49),
      })
    }
    document.addEventListener('selectionchange', update)
    window.addEventListener('scroll', reset, true)
    return () => {
      document.removeEventListener('selectionchange', update)
      window.removeEventListener('scroll', reset, true)
    }
  }, [link])
  function exec(cmd: string, v?: string) {
    const sel = window.getSelection()
    if (!range.current || !sel) return
    sel.removeAllRanges()
    sel.addRange(range.current)
    document.execCommand(cmd, false, v)
    sel.collapseToEnd()
    setLink(false)
    setPos(null)
    setURL('')
  }
  if (!pos) return null
  const start = (e: MouseEvent) => {
    if (!link) e.preventDefault()
  }
  return (
    <div className="formatbar" style={{ left: pos.x, top: pos.y }} onMouseDown={start}>
      {link ? (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            if (safeURL(url)) exec('createLink', safeURL(url))
          }}
        >
          <input
            autoFocus
            value={url}
            onChange={(e) => setURL(e.target.value)}
            placeholder="https://example.com"
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                setLink(false)
                setPos(null)
              }
            }}
          />
          <button disabled={!safeURL(url)} title="应用链接">
            <Check />
          </button>
          <button
            type="button"
            title="取消"
            onClick={() => {
              setLink(false)
              setPos(null)
            }}
          >
            <X />
          </button>
        </form>
      ) : (
        <>
          <button title="加粗" onClick={() => exec('bold')}>
            <Bold />
          </button>
          <button title="斜体" onClick={() => exec('italic')}>
            <Italic />
          </button>
          <button title="下划线" onClick={() => exec('underline')}>
            <Underline />
          </button>
          <button title="插入链接" onClick={() => setLink(true)}>
            <Link2 />
          </button>
          <button title="清除格式" onClick={() => exec('removeFormat')}>
            <RemoveFormatting />
          </button>
        </>
      )}
    </div>
  )
}
