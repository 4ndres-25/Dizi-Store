import { useMemo, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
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

function normalizeSuggestion(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase()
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
  const [suggestionsOpen, setSuggestionsOpen] = useState(false)
  const [activeSuggestion, setActiveSuggestion] = useState(-1)
  const baseTextRef = useRef('')
  const lastCommittedFinalRef = useRef('')
  const inputRef = useRef<HTMLInputElement>(null)

  const mergedVocabulary = useMemo(
    () => (mode === 'words' ? [...vocabulary, ...value] : vocabulary),
    [mode, vocabulary, value],
  )

  const showSuggestions = mode === 'words' && vocabulary.length > 0

  const suggestionOptions = useMemo(() => {
    if (!showSuggestions) return []
    const match = text.match(/([^\s,;]*)$/)
    const lastToken = match ? match[1] ?? '' : ''
    const tokenNorm = normalizeSuggestion(lastToken)
    const existing = new Set(value.map((item) => normalizeSuggestion(item)))
    const seen = new Set<string>()
    const options: string[] = []

    for (const raw of vocabulary) {
      const item = raw.trim()
      if (!item) continue
      const norm = normalizeSuggestion(item)
      if (existing.has(norm) || seen.has(norm)) continue
      if (tokenNorm && !norm.includes(tokenNorm)) continue
      seen.add(norm)
      options.push(item)
      if (options.length >= 80) break
    }
    return options
  }, [showSuggestions, text, value, vocabulary])

  const dropdownOpen = suggestionsOpen && suggestionOptions.length > 0

  const propagate = (nextText: string) => {
    const parsed =
      mode === 'comma' ? splitCommaText(nextText) : splitWordsText(nextText, mergedVocabulary)
    onChange(normalize ? normalize(parsed) : parsed)
  }

  const commit = (nextText: string) => {
    setText(nextText)
    propagate(nextText)
  }

  const applySuggestion = (item: string) => {
    const match = text.match(/([^\s,;]*)$/)
    const lastToken = match ? match[1] ?? '' : ''
    const prefix = text.slice(0, text.length - lastToken.length)
    commit(`${prefix}${item} `)
    setSuggestionsOpen(false)
    setActiveSuggestion(-1)
    inputRef.current?.focus()
  }

  const handleInputKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (!dropdownOpen) return
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setActiveSuggestion((previous) =>
        previous < suggestionOptions.length - 1 ? previous + 1 : 0,
      )
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActiveSuggestion((previous) =>
        previous > 0 ? previous - 1 : suggestionOptions.length - 1,
      )
    } else if (event.key === 'Enter' && activeSuggestion >= 0) {
      event.preventDefault()
      const item = suggestionOptions[activeSuggestion]
      if (item) applySuggestion(item)
    } else if (event.key === 'Escape') {
      setSuggestionsOpen(false)
      setActiveSuggestion(-1)
    }
  }

  const handleVoiceStart = () => {
    baseTextRef.current = text
    lastCommittedFinalRef.current = ''
  }

  const handleVoiceLive = (finalText: string, interimText: string) => {
    const speech = joinSpeech(finalText, interimText)
    setText(appendSpokenValue(baseTextRef.current, speech, mode))
    if (finalText !== lastCommittedFinalRef.current) {
      lastCommittedFinalRef.current = finalText
      propagate(appendSpokenValue(baseTextRef.current, finalText, mode))
    }
  }

  const handleVoiceFinish = (finalText: string) => {
    const finalValue = appendSpokenValue(baseTextRef.current, finalText, mode)
    setText(finalValue)
    if (finalText !== lastCommittedFinalRef.current) {
      lastCommittedFinalRef.current = finalText
      propagate(finalValue)
    }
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
        <div className={styles.inputSuggestWrap}>
          <input
            ref={inputRef}
            id={inputId}
            type="text"
            className={styles.input}
            value={text}
            onChange={(event) => {
              commit(event.target.value)
              setSuggestionsOpen(true)
              setActiveSuggestion(-1)
            }}
            onFocus={() => setSuggestionsOpen(true)}
            onBlur={() => {
              setSuggestionsOpen(false)
              setActiveSuggestion(-1)
            }}
            onKeyDown={handleInputKeyDown}
            placeholder={placeholder}
            autoComplete="off"
            role={showSuggestions ? 'combobox' : undefined}
            aria-autocomplete={showSuggestions ? 'list' : undefined}
            aria-expanded={showSuggestions ? dropdownOpen : undefined}
          />
          {dropdownOpen && (
            <div className={styles.suggestionList} role="listbox">
              {suggestionOptions.map((item, index) => (
                <button
                  key={item}
                  type="button"
                  role="option"
                  aria-selected={index === activeSuggestion}
                  className={`${styles.suggestionItem} ${
                    index === activeSuggestion ? styles.suggestionItemActive : ''
                  }`}
                  onMouseDown={(event) => event.preventDefault()}
                  onMouseEnter={() => setActiveSuggestion(index)}
                  onClick={() => applySuggestion(item)}
                >
                  {item}
                </button>
              ))}
            </div>
          )}
        </div>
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
