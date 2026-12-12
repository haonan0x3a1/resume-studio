import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type ButtonHTMLAttributes,
  type ComponentType,
} from 'react'
import { X, Check, ChevronDown, ChevronUp, Minus, Plus, GripVertical } from 'lucide-react'

export type IconType = ComponentType<{ size?: number; className?: string }>
export function Icon({
  title,
  children,
  className = '',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { title: string }) {
  return (
    <button type="button" className={'icon ' + className} aria-label={title} title={title} {...props}>
      {children}
    </button>
  )
}
export function Mark({ size = 30 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      className="brand-mark"
      viewBox="0 0 40 40"
      fill="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="leaf" x1="5" y1="1" x2="33" y2="39" gradientUnits="userSpaceOnUse">
          <stop stopColor="#2C9F82" />
          <stop offset="1" stopColor="#076453" />
        </linearGradient>
      </defs>
      <rect width="40" height="40" rx="11.5" fill="url(#leaf)" />
      <path
        d="M11 8h13.5L31 14v15a3 3 0 0 1-3 3H11a2.5 2.5 0 0 1-2.5-2.5v-19A2.5 2.5 0 0 1 11 8"
        fill="#F7FFFC"
      />
      <path d="M24 8v5a2 2 0 0 0 2 2h5" fill="#ACDBCE" />
      <path d="M13 15h6m-6 5h12m-12 5h8" stroke="#166F59" strokeWidth="2.15" strokeLinecap="round" />
      <path
        d="m21 32 1.1-4.8 10.5-10.5 3.6 3.6-10.5 10.5Z"
        fill="#FFCE71"
        stroke="#116651"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
    </svg>
  )
}
export function Modal({
  title,
  subtitle,
  close,
  children,
  wide = false,
  small = false,
}: {
  title: string
  subtitle?: string
  close: () => void
  children: ReactNode
  wide?: boolean
  small?: boolean
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const d = dialog.current!
    d.showModal()
    const start = d.querySelector<HTMLInputElement>('input[data-first]')
    if (start) {
      start.focus()
      start.select()
    }
    return () => d.close()
  }, [])
  return (
    <dialog
      ref={dialog}
      className={wide ? 'wide' : small ? 'small' : ''}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onMouseDown={(e) => {
        if (e.target === dialog.current) close()
      }}
    >
      <div className="dialog-inner">
        <header className="modal-head">
          <div>
            <h2>{title}</h2>
            {subtitle && <p>{subtitle}</p>}
          </div>
          <Icon title="关闭" onClick={close}>
            <X />
          </Icon>
        </header>
        {children}
      </div>
    </dialog>
  )
}
export function Prompt({ title, value, hint, cta, resolve, danger }: PromptData) {
  const [text, setText] = useState(value || '')
  const cancel = () => resolve(null)
  return (
    <Modal title={title} subtitle={hint} close={cancel} small>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          resolve(value === undefined ? 'ok' : text.trim())
        }}
      >
        {value !== undefined && (
          <input
            aria-label={title}
            data-first
            required
            value={text}
            maxLength={130}
            onChange={(e) => setText(e.target.value)}
          />
        )}
        <footer>
          <button className="btn" type="button" onClick={cancel}>
            取消
          </button>
          <button
            className={danger ? 'btn danger' : 'btn primary'}
            disabled={value !== undefined && !text.trim()}
          >
            {cta || '确定'}
          </button>
        </footer>
      </form>
    </Modal>
  )
}
export type PromptData = {
  title: string
  value?: string
  hint?: string
  cta?: string
  danger?: boolean
  resolve: (v: string | null) => void
}
export function Empty({
  icon: Symbol,
  title,
  detail,
  children,
}: {
  icon: IconType
  title: string
  detail: string
  children?: ReactNode
}) {
  return (
    <div className="empty">
      <div className="empty-symbol">
        <Symbol size={27} />
      </div>
      <h3>{title}</h3>
      <p>{detail}</p>
      <div className="row">{children}</div>
    </div>
  )
}
export function Switch({
  value,
  onChange,
  label,
}: {
  value: boolean
  onChange: (v: boolean) => void
  label: string
}) {
  return (
    <button
      type="button"
      className={'switch ' + (value ? 'on' : '')}
      aria-checked={value}
      role="switch"
      aria-label={label}
      onClick={() => onChange(!value)}
    >
      <span />
    </button>
  )
}
export function Select<T extends string>({
  options,
  value,
  onChange,
  label,
}: {
  options: Record<T, string>
  value: T
  onChange: (v: T) => void
  label: string
}) {
  return (
    <span className="select">
      <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value as T)}>
        {Object.entries(options).map(([key, value]) => (
          <option key={key} value={key}>
            {String(value)}
          </option>
        ))}
      </select>
      <ChevronDown />
    </span>
  )
}
export function Stepper({
  label,
  min,
  max,
  step = 1,
  value,
  unit = '',
  set,
}: {
  label: string
  value: number
  min: number
  max: number
  step?: number
  unit?: string
  set: (n: number) => void
}) {
  const [v, setV] = useState(String(value))
  useEffect(() => setV(String(value)), [value])
  function apply(n: number) {
    n = Number.isFinite(n) ? Number(Math.min(max, Math.max(min, n)).toFixed(2)) : value
    setV(String(n))
    if (n !== value) set(n)
  }
  return (
    <div className="stepper">
      <label>{label}</label>
      <div>
        <Icon title={'减小' + label} onClick={() => apply(value - step)} disabled={value <= min}>
          <Minus />
        </Icon>
        <input
          aria-label={label}
          value={v}
          inputMode="decimal"
          onChange={(e) => setV(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur()
          }}
          onBlur={() => apply(v ? Number(v) : value)}
        />
        {unit && <small>{unit}</small>}
        <Icon title={'增大' + label} onClick={() => apply(value + step)} disabled={value >= max}>
          <Plus />
        </Icon>
      </div>
    </div>
  )
}
export function Sort({
  index,
  count,
  change,
  label,
}: {
  index: number
  count: number
  change: (to: number) => void
  label: string
}) {
  return (
    <div className="row tight sort">
      <Icon title={'上移' + label} onClick={() => change(index - 1)} disabled={!index}>
        <ChevronUp />
      </Icon>
      <Icon title={'下移' + label} onClick={() => change(index + 1)} disabled={index >= count - 1}>
        <ChevronDown />
      </Icon>
    </div>
  )
}
export function Handle({
  group,
  index,
  drop,
}: {
  group: string
  index: number
  drop: (from: number, to: number) => void
}) {
  return (
    <span
      title="拖动排序"
      className="handle"
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData('application/x-studio-' + group, String(index))
        e.dataTransfer.effectAllowed = 'move'
      }}
      onClick={(e) => e.stopPropagation()}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.currentTarget.parentElement?.classList.remove('drag-over')
        const v = e.dataTransfer.getData('application/x-studio-' + group)
        if (v !== '') {
          e.stopPropagation()
          drop(Number(v), index)
        }
      }}
    >
      <GripVertical />
    </span>
  )
}
export function dropTarget(group: string, to: number, drop: (from: number, to: number) => void) {
  const name = 'application/x-studio-' + group
  return {
    onDragOver: (e: React.DragEvent) => {
      if (e.dataTransfer.types.includes(name)) {
        e.preventDefault()
        e.currentTarget.classList.add('drag-over')
      }
    },
    onDragLeave: (e: React.DragEvent) => e.currentTarget.classList.remove('drag-over'),
    onDrop: (e: React.DragEvent) => {
      e.currentTarget.classList.remove('drag-over')
      const v = e.dataTransfer.getData(name)
      if (v !== '') {
        e.preventDefault()
        e.stopPropagation()
        drop(Number(v), to)
      }
    },
  }
}
export function Colors({ label, value, set }: { label: string; value: string; set: (v: string) => void }) {
  return (
    <div className="option">
      <span>{label}</span>
      <label className="swatch">
        <input type="color" aria-label={label} value={value} onChange={(e) => set(e.target.value)} />
        {value.toUpperCase()}
      </label>
    </div>
  )
}
export function Palette({ value, set }: { value: string; set: (v: string) => void }) {
  return (
    <div className="palette">
      {['#126F61', '#0070C0', '#405690', '#754C91', '#984429', '#A6752C', '#252D33'].map((c) => (
        <button
          key={c}
          title={c}
          className={c === value.toUpperCase() ? 'picked' : ''}
          style={{ backgroundColor: c }}
          onClick={() => set(c)}
        >
          {c === value.toUpperCase() && <Check />}
        </button>
      ))}
    </div>
  )
}
export function dateTime(v: number) {
  const date = new Date(v)
  return (
    date.toLocaleDateString('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit' }) +
    ' ' +
    date.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false })
  )
}
