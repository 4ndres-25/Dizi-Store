import { useRef, useState } from 'react'
import styles from './Admin.module.css'
import VoiceButton from './VoiceButton'
import { joinSpeech } from './dictation'
import {
  appendSpokenValue,
  formatItems,
  splitCommaText,
  splitWordsText,
} from './listParsing'
import type { ListMode } from './listParsing'

type Props = {
  label: string
  value: string[]
  onChange: (next: string[]) => void
  placeholder?: string
  helper?: string
  normalize?: (values: string[]) => string[]
  onError?: (message: string) => void
  inputId?: string
  mode?: ListMode
  vocabulary?: string[]
  enableVoice?: boolean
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
  mode = 'comma',
  vocabulary = [],
  enableVoice = false,
}: Props) {
  const [text, setText] = useState(() => formatItems(value, mode))
  const baseTextRef = useRef('')

  const commit = (nextText: string) => {
    setText(nextText)
    const mergedVocabulary = mode === 'words' ? [...vocabulary, ...value] : vocabulary
    const parsed =
      mode === 'comma' ? splitCommaText(nextText) : splitWordsText(nextText, mergedVocabulary)
    onChange(normalize ? normalize(parsed) : parsed)
  }

  const handleVoiceStart = () => {
    baseTextRef.current = text
  }

  const handleVoiceLive = (finalText: string, interimText: string) => {
    const speech = joinSpeech(finalText, interimText)
    commit(appendSpokenValue(baseTextRef.current, speech, mode))
  }

  const handleVoiceFinish = (finalText: string) => {
    commit(appendSpokenValue(baseTextRef.current, finalText, mode))
  }

  const removeItem = (index: number) => {
    const next = value.filter((_, itemIndex) => itemIndex !== index)
    setText(formatItems(next, mode))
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
        {enableVoice && (
          <VoiceButton
            onStart={handleVoiceStart}
            onLive={handleVoiceLive}
            onFinish={handleVoiceFinish}
            onError={onError}
            label={`Dictar ${label} por voz`}
          />
        )}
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
