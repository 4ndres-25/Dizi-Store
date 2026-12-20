import { useState } from 'react'
import styles from './Admin.module.css'
import VoiceButton from './VoiceButton'

type Props = {
  label: string
  value: string[]
  onChange: (next: string[]) => void
  placeholder?: string
  helper?: string
  normalize?: (values: string[]) => string[]
  onError?: (message: string) => void
  inputId?: string
}

function splitListText(text: string): string[] {
  return text
    .split(/[,;\n]+/)
    .map((item) => item.trim())
    .filter(Boolean)
}

function appendSpokenValue(base: string, transcript: string): string {
  const spoken = transcript
    .replace(/\bpunto y coma\b/gi, ';')
    .replace(/\bcoma\b/gi, ',')
    .trim()
  if (!spoken) return base
  if (!base.trim()) return spoken
  const needsSeparator = !/[,;\n]\s*$/.test(base)
  return base + (needsSeparator ? ', ' : ' ') + spoken
}

function ListField({
  label,
  value,
  onChange,
  placeholder,
  helper,
  normalize,
  onError,
  inputId,
}: Props) {
  const [text, setText] = useState(() => value.join(', '))

  const commit = (nextText: string) => {
    setText(nextText)
    const parsed = splitListText(nextText)
    onChange(normalize ? normalize(parsed) : parsed)
  }

  const handleTranscript = (transcript: string) => {
    commit(appendSpokenValue(text, transcript))
  }

  const removeItem = (index: number) => {
    const next = value.filter((_, itemIndex) => itemIndex !== index)
    setText(next.join(', '))
    onChange(next)
  }

  return (
    <div className={styles.field}>
      <label htmlFor={inputId} className={styles.label}>
        {label}
      </label>
      <div className={styles.inputWithVoice}>
        <input
          id={inputId}
          type="text"
          className={styles.input}
          value={text}
          onChange={(event) => commit(event.target.value)}
          placeholder={placeholder}
          autoComplete="off"
        />
        <VoiceButton
          onTranscript={handleTranscript}
          onError={onError}
          label={`Dictar ${label} por voz`}
        />
      </div>
      {helper && <small className={styles.hint}>{helper}</small>}
      {value.length > 0 && (
        <div className={styles.chips}>
          {value.map((item, index) => (
            <span key={`${item}-${index}`} className={styles.chip}>
              {item}
              <button
                type="button"
                className={styles.chipRemove}
                aria-label={`Quitar ${item}`}
                onClick={() => removeItem(index)}
              >
                ×
              </button>
            </span>
          ))}
        </div>
      )}
    </div>
  )
}

export default ListField
