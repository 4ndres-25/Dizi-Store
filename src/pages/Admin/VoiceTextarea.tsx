import { useRef, useState } from 'react'
import VoiceButton from './VoiceButton'
import { appendDictation, joinSpeech } from './dictation'
import styles from './Admin.module.css'

type Props = {
  id: string
  value: string
  onChange: (value: string) => void
  onError?: (message: string) => void
  label: string
  placeholder?: string
  rows?: number
}

/**
 * Textarea con dictado: el texto provisional se muestra solo en estado local
 * (sin re-renderizar todo el formulario) y el borrador se actualiza al
 * confirmarse una frase o al detener el dictado.
 */
function VoiceTextarea({ id, value, onChange, onError, label, placeholder, rows = 4 }: Props) {
  const [previewText, setPreviewText] = useState<string | null>(null)
  const baseRef = useRef('')
  const lastCommittedFinalRef = useRef('')
  const displayValue = previewText ?? value

  const handleChange = (next: string) => {
    setPreviewText(null)
    onChange(next)
  }

  const handleVoiceStart = () => {
    baseRef.current = displayValue
    lastCommittedFinalRef.current = ''
  }

  const handleVoiceLive = (finalText: string, interimText: string) => {
    const speech = joinSpeech(finalText, interimText)
    setPreviewText(appendDictation(baseRef.current, speech))
    if (finalText !== lastCommittedFinalRef.current) {
      lastCommittedFinalRef.current = finalText
      onChange(appendDictation(baseRef.current, finalText))
    }
  }

  const handleVoiceFinish = (finalText: string) => {
    const finalValue = appendDictation(baseRef.current, finalText)
    setPreviewText(finalValue)
    if (finalText !== lastCommittedFinalRef.current) {
      lastCommittedFinalRef.current = finalText
      onChange(finalValue)
    }
  }

  return (
    <div className={styles.inputWithVoice}>
      <textarea
        id={id}
        className={styles.textarea}
        rows={rows}
        value={displayValue}
        onChange={(event) => handleChange(event.target.value)}
        placeholder={placeholder}
      />
      <VoiceButton
        onStart={handleVoiceStart}
        onLive={handleVoiceLive}
        onFinish={handleVoiceFinish}
        onError={onError}
        label={label}
      />
    </div>
  )
}

export default VoiceTextarea
