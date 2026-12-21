import { FaMicrophone, FaMicrophoneSlash } from 'react-icons/fa'
import styles from './Admin.module.css'
import { useVoiceInput } from './useVoiceInput'

type Props = {
  onStart?: () => void
  onLive: (finalText: string, interimText: string) => void
  onFinish?: (finalText: string) => void
  onError?: (message: string) => void
  label?: string
}

function VoiceButton({
  onStart,
  onLive,
  onFinish,
  onError,
  label = 'Dictar con voz',
}: Props) {
  const { supported, listening, start, stop } = useVoiceInput({
    onStart,
    onLive,
    onFinish,
    onError,
  })

  const handleClick = () => {
    if (listening) {
      stop()
      return
    }
    start()
  }

  return (
    <button
      type="button"
      className={`${styles.voiceButton} ${listening ? styles.voiceButtonActive : ''}`}
      onClick={handleClick}
      disabled={!supported}
      title={
        supported
          ? listening
            ? 'Detener dictado'
            : label
          : 'Dictado por voz no disponible: usa Chrome o Edge'
      }
      aria-label={listening ? 'Detener dictado' : label}
      aria-pressed={listening}
    >
      {listening ? <FaMicrophoneSlash aria-hidden="true" /> : <FaMicrophone aria-hidden="true" />}
    </button>
  )
}

export default VoiceButton
