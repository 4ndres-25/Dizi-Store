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
  onTranscript: (transcript: string) => void
  onError?: (message: string) => void
  lang?: string
}

export function useVoiceInput(callbacks: VoiceCallbacks) {
  const [listening, setListening] = useState(false)
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null)
  // Siempre llamamos a la versión más reciente del callback (el texto base puede cambiar
  // entre renderizados mientras el dictado sigue activo).
  const callbacksRef = useRef(callbacks)
  const tokenRef = useRef<object>({})

  useEffect(() => {
    callbacksRef.current = callbacks
  })

  const stop = useCallback(() => {
    const recognition = recognitionRef.current
    if (!recognition) {
      setListening(false)
      return
    }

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

    // Web Speech va acumulando resultados; solo emitimos cada fragmento final una vez.
    let emittedFinals = 0

    recognition.onresult = (event) => {
      for (let i = emittedFinals; i < event.results.length; i += 1) {
        const result = event.results[i]
        if (!result || !result.isFinal) break
        emittedFinals = i + 1
        const clean = (result[0]?.transcript ?? '').trim()
        if (clean) callbacksRef.current.onTranscript(clean)
      }
    }

    recognition.onerror = (event) => {
      if (event.error === 'aborted') return
      callbacksRef.current.onError?.(
        ERROR_MESSAGES[event.error] ?? `Error de dictado: ${event.error}.`,
      )
    }

    recognition.onend = () => {
      if (recognitionRef.current === recognition) {
        recognitionRef.current = null
        setListening(false)
        if (activeStop?.token === tokenRef.current) activeStop = null
      }
    }

    try {
      recognition.start()
      setListening(true)
    } catch {
      recognitionRef.current = null
      if (activeStop?.token === tokenRef.current) activeStop = null
      callbacksRef.current.onError?.('No se pudo iniciar el micrófono. Inténtalo de nuevo.')
    }
  }, [stop])

  useEffect(() => {
    const token = tokenRef.current
    return () => {
      const recognition = recognitionRef.current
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
