import { useCallback, useEffect, useRef, useState } from 'react'

interface SpeechAlternative {
  transcript: string
}

interface SpeechResult {
  isFinal: boolean
  length: number
  [index: number]: SpeechAlternative
}

interface SpeechResultList {
  length: number
  [index: number]: SpeechResult
}

interface SpeechResultEvent {
  results: SpeechResultList
}

interface SpeechErrorEvent {
  error: string
}

interface SpeechRecognitionLike {
  lang: string
  continuous: boolean
  interimResults: boolean
  maxAlternatives: number
  onresult: ((event: SpeechResultEvent) => void) | null
  onerror: ((event: SpeechErrorEvent) => void) | null
  onend: (() => void) | null
  start(): void
  stop(): void
  abort(): void
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike

let activeStop: { token: object; stop: () => void } | null = null

function getSpeechCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null
  const candidate = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor
    webkitSpeechRecognition?: SpeechRecognitionCtor
  }
  return candidate.SpeechRecognition ?? candidate.webkitSpeechRecognition ?? null
}

export function isVoiceSupported(): boolean {
  return Boolean(getSpeechCtor())
}

const ERROR_MESSAGES: Record<string, string> = {
  'not-allowed': 'Permiso de micrófono denegado. Habilítalo en el navegador para dictar.',
  'service-not-allowed': 'El navegador no permitió el servicio de dictado por voz.',
  'no-speech': 'No se detectó voz. Intenta hablar de nuevo.',
  'audio-capture': 'No se encontró un micrófono disponible.',
  network: 'Error de red del servicio de dictado por voz.',
}

type VoiceCallbacks = {
  /** Se llama al iniciar el dictado (para capturar el texto base del campo). */
  onStart?: () => void
  /**
   * Se llama en cada resultado del dictado, también con texto provisional:
   * `finalText` es lo ya confirmado y `interimText` lo que se está reconociendo.
   */
  onLive?: (finalText: string, interimText: string) => void
  /** Se llama al terminar/Detener el dictado con el texto final confirmado. */
  onFinish?: (finalText: string) => void
  onError?: (message: string) => void
  lang?: string
}

export function useVoiceInput(callbacks: VoiceCallbacks) {
  const [listening, setListening] = useState(false)
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null)
  // Siempre llamamos a la versión más reciente de los callbacks (el texto base puede cambiar
  // entre renderizados mientras el dictado sigue activo).
  const callbacksRef = useRef(callbacks)
  const tokenRef = useRef<object>({})
  const finishRef = useRef<(() => void) | null>(null)

  useEffect(() => {
    callbacksRef.current = callbacks
  })

  const stop = useCallback(() => {
    const recognition = recognitionRef.current
    if (!recognition) {
      finishRef.current = null
      setListening(false)
      return
    }

    const finish = finishRef.current
    finishRef.current = null
    recognitionRef.current = null
    recognition.onresult = null
    recognition.onerror = null
    recognition.onend = null
    try {
      recognition.stop()
    } catch {
      // El reconocimiento ya estaba detenido.
    }
    if (activeStop?.token === tokenRef.current) activeStop = null
    setListening(false)
    finish?.()
  }, [])

  const start = useCallback(() => {
    const Ctor = getSpeechCtor()
    if (!Ctor) {
      callbacksRef.current.onError?.(
        'Tu navegador no soporta dictado por voz. Usa Chrome o Edge.',
      )
      return
    }

    activeStop?.stop()

    const recognition = new Ctor()
    recognition.lang = callbacksRef.current.lang ?? 'es-ES'
    recognition.continuous = true
    recognition.interimResults = true
    recognition.maxAlternatives = 1

    recognitionRef.current = recognition
    activeStop = { token: tokenRef.current, stop }

    // Web Speech va acumulando resultados; guardamos los finales por índice y
    // juntamos los provisionales para mostrarlos en vivo mientras se habla.
    const finalParts: string[] = []
    let lastFinalText = ''
    let finished = false

    const finish = () => {
      if (finished) return
      finished = true
      callbacksRef.current.onFinish?.(lastFinalText)
    }
    finishRef.current = finish

    recognition.onresult = (event) => {
      const interimParts: string[] = []
      for (let i = 0; i < event.results.length; i += 1) {
        const result = event.results[i]
        if (!result) continue
        const clean = (result[0]?.transcript ?? '').trim()
        if (!clean) continue
        if (result.isFinal) finalParts[i] = clean
        else interimParts.push(clean)
      }
      lastFinalText = finalParts.filter(Boolean).join(' ')
      callbacksRef.current.onLive?.(lastFinalText, interimParts.join(' '))
    }

    recognition.onerror = (event) => {
      if (event.error === 'aborted') return
      callbacksRef.current.onError?.(
        ERROR_MESSAGES[event.error] ?? `Error de dictado: ${event.error}.`,
      )
    }

    recognition.onend = () => {
      if (recognitionRef.current !== recognition) return
      recognitionRef.current = null
      finishRef.current = null
      if (activeStop?.token === tokenRef.current) activeStop = null
      setListening(false)
      finish()
    }

    try {
      recognition.start()
      callbacksRef.current.onStart?.()
      setListening(true)
    } catch {
      recognitionRef.current = null
      finishRef.current = null
      if (activeStop?.token === tokenRef.current) activeStop = null
      callbacksRef.current.onError?.('No se pudo iniciar el micrófono. Inténtalo de nuevo.')
    }
  }, [stop])

  useEffect(() => {
    const token = tokenRef.current
    return () => {
      const recognition = recognitionRef.current
      finishRef.current = null
      if (!recognition) return
      recognitionRef.current = null
      recognition.onresult = null
      recognition.onerror = null
      recognition.onend = null
      try {
        recognition.abort()
      } catch {
        // Sin acción.
      }
      if (activeStop?.token === token) activeStop = null
    }
  }, [stop])

  return { supported: isVoiceSupported(), listening, start, stop }
}
