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

const LIST_PREFIX = /^(\s*)(?:(☐|☑)\s*|(\d+)\.\s+|(•|-)\s+)/

// Ticks or unticks the checklist item on one line of a note.
export function toggleChecklistLine(value, lineIndex) {
  const lines = value.split('\n')
  lines[lineIndex] = lines[lineIndex].replace(/^(\s*)(☐|☑)/, (match, space, box) => `${space}${box === '☐' ? '☑' : '☐'}`)
  return lines.join('\n')
}

// Enter on a list item starts the next one; Enter on an empty item ends the list.
// Works from the changed text, because phone keyboards don't reliably report the Enter key.
function continueList(previous, next, caret) {
  if (next.length !== previous.length + 1 || next[caret - 1] !== '\n') return null
  const lineStart = next.lastIndexOf('\n', caret - 2) + 1
  const line = next.slice(lineStart, caret - 1)
  const match = line.match(LIST_PREFIX)
  if (!match) return null
  if (!line.slice(match[0].length).trim()) {
    return { value: next.slice(0, lineStart) + next.slice(caret), caret: lineStart }
  }
  const [, space, box, number, bullet] = match
  const prefix = `${space}${box ? '☐' : number ? `${Number(number) + 1}.` : bullet} `
  return { value: next.slice(0, caret) + prefix + next.slice(caret), caret: caret + prefix.length }
}

export function NoteContent({ value, className = '', onToggle, disabled = false }) {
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
            <label className={`note-line note-checklist${checklist[2] === '☑' ? ' checked' : ''}${onToggle ? ' tappable' : ''}`} key={index} style={{ marginInlineStart: `${depth * 14}px` }}>
              <input type="checkbox" checked={checklist[2] === '☑'} disabled={!onToggle || disabled} onChange={() => onToggle(index)} />
              <span>{formatInline(content)}</span>
            </label>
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
      // The button adds or removes boxes. Ticking is done by tapping the box itself.
      if (format.type === 'checklist') {
        if (/^\s*(☐|☑)/.test(line)) return line.replace(/^(\s*)(☐|☑)\s*/, '$1')
        return `☐ ${line.replace(LIST_PREFIX, '')}`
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

  function handleChange(event) {
    const input = event.target
    const result = continueList(value, input.value, input.selectionStart)
    if (!result || (maxLength && result.value.length > maxLength)) {
      onChange(input.value)
      return
    }
    onChange(result.value)
    requestAnimationFrame(() => input.setSelectionRange(result.caret, result.caret))
  }

  function tapBox(event) {
    const input = event.target
    const caret = input.selectionStart
    if (caret !== input.selectionEnd) return
    const lineStart = value.lastIndexOf('\n', caret - 1) + 1
    const start = caret === 0 ? 0 : lineStart
    if (caret - start > 1 || !/^(☐|☑)/.test(value.slice(start))) return
    onChange(toggleChecklistLine(value, value.slice(0, start).split('\n').length - 1))
    requestAnimationFrame(() => input.setSelectionRange(start + 2, start + 2))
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
        onChange={handleChange}
        onClick={tapBox}
      />
    </div>
  )
}
