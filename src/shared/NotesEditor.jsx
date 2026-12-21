import { useRef } from 'react'
import './NotesEditor.css'

const FORMATS = [
  { label: 'Bullet list', symbol: '•', type: 'prefix', value: '• ' },
  { label: 'Numbered list', symbol: '1.', type: 'numbered' },
  { label: 'Checklist', symbol: '☐', type: 'checklist' },
  { label: 'Bold', symbol: 'B', type: 'wrap', before: '**', after: '**' },
  { label: 'Italic', symbol: 'I', type: 'wrap', before: '*', after: '*' },
  { label: 'Underline', symbol: 'U', type: 'wrap', before: '++', after: '++' },
  { label: 'Strikethrough', symbol: 'S', type: 'wrap', before: '~~', after: '~~' },
]

function formatInline(value) {
  const parts = value.split(/(\*\*[^*\n]+?\*\*|~~[^~\n]+?~~|\+\+[^+\n]+?\+\+|\*[^*\n]+?\*)/g)
  return parts.map((part, index) => {
    if (part.startsWith('**') && part.endsWith('**')) return <strong key={index}>{part.slice(2, -2)}</strong>
    if (part.startsWith('~~') && part.endsWith('~~')) return <del key={index}>{part.slice(2, -2)}</del>
    if (part.startsWith('++') && part.endsWith('++')) return <u key={index}>{part.slice(2, -2)}</u>
    if (part.startsWith('*') && part.endsWith('*')) return <em key={index}>{part.slice(1, -1)}</em>
    return part
  })
}

export function NoteContent({ value, className = '' }) {
  if (!value) return null

  return (
    <div className={`note-content ${className}`.trim()}>
      {value.split('\n').map((line, index) => {
        const checklist = line.match(/^(\s*)(☐|☑)\s*/)
        const bullet = line.match(/^(\s*)(?:•|-|\*)\s+/)
        const numbered = line.match(/^(\s*)\d+\.\s+/)
        const list = checklist || bullet || numbered
        const content = list ? line.slice(list[0].length) : line
        const depth = list ? Math.floor(list[1].length / 2) : 0

        if (checklist) {
          return (
            <span className="note-line note-checklist" key={index} style={{ marginInlineStart: `${depth * 14}px` }}>
              <input type="checkbox" checked={checklist[2] === '☑'} disabled aria-label={checklist[2] === '☑' ? 'Completed note item' : 'Incomplete note item'} />
              <span>{formatInline(content)}</span>
            </span>
          )
        }

        if (list) {
          const marker = numbered ? line.match(/^\s*(\d+)\./)?.[1] + '.' : '•'
          return (
            <span className="note-line note-list-item" key={index} style={{ marginInlineStart: `${depth * 14}px` }}>
              <span className="note-marker" aria-hidden="true">{marker}</span>
              <span>{formatInline(content)}</span>
            </span>
          )
        }

        return <span className="note-line" key={index}>{line ? formatInline(line) : <br />}</span>
      })}
    </div>
  )
}

export default function NotesEditor({
  value, onChange, maxLength, placeholder, className = '', textareaClassName = '', id, ariaLabel = 'Notes',
}) {
  const inputRef = useRef(null)

  function applyFormat(format) {
    const input = inputRef.current
    if (!input) return

    const start = input.selectionStart
    const end = input.selectionEnd

    if (format.type === 'wrap') {
      const selected = value.slice(start, end)
      const replacement = `${format.before}${selected}${format.after}`
      const updatedValue = value.slice(0, start) + replacement + value.slice(end)
      if (maxLength && updatedValue.length > maxLength) return
      onChange(updatedValue)
      requestAnimationFrame(() => {
        input.focus()
        input.setSelectionRange(start + format.before.length, start + format.before.length + selected.length)
      })
      return
    }

    const lineStart = value.lastIndexOf('\n', Math.max(0, start - 1)) + 1
    const foundLineEnd = value.indexOf('\n', end)
    const lineEnd = foundLineEnd === -1 ? value.length : foundLineEnd
    const block = value.slice(lineStart, lineEnd)
    const lines = block.split('\n')
    const updatedLines = lines.map((line, index) => {
      if (format.type === 'numbered') return `${index + 1}. ${line.replace(/^\d+\.\s*/, '')}`
      if (format.type === 'checklist') {
        if (line.startsWith('☐ ')) return `☑ ${line.slice(2)}`
        if (line.startsWith('☑ ')) return `☐ ${line.slice(2)}`
        return `☐ ${line}`
      }
      return line.startsWith(format.value)
        ? line.slice(format.value.length)
        : `${format.value}${line}`
    })
    const updatedBlock = updatedLines.join('\n')
    const updatedValue = value.slice(0, lineStart) + updatedBlock + value.slice(lineEnd)
    if (maxLength && updatedValue.length > maxLength) return
    onChange(updatedValue)
    requestAnimationFrame(() => {
      input.focus()
      const cursor = lineStart + updatedBlock.length
      input.setSelectionRange(cursor, cursor)
    })
  }

  return (
    <div className={`notes-editor ${className}`.trim()}>
      <div className="notes-toolbar" role="toolbar" aria-label="Note formatting">
        {FORMATS.map((format) => (
          <button type="button" key={format.label} title={format.label} aria-label={format.label} onClick={() => applyFormat(format)}>
            {format.symbol}
          </button>
        ))}
      </div>
      <textarea
        ref={inputRef}
        id={id}
        className={textareaClassName}
        value={value}
        maxLength={maxLength}
        placeholder={placeholder}
        aria-label={ariaLabel}
        onChange={(event) => onChange(event.target.value)}
      />
    </div>
  )
}
