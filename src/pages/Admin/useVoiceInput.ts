import { useCallback, useEffect, useRef, useState } from 'react'
import { joinSpeech } from './dictation'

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

// Limita los re-renderizados del campo mientras llegan resultados provisionales.
const LIVE_THROTTLE_MS = 130
const RESTART_DELAY_MS = 200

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
   * Las actualizaciones se limitan para no saturar la interfaz en equipos lentos.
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
  const finalizeRef = useRef<(() => void) | null>(null)
  const abortRef = useRef<(() => void) | null>(null)

  useEffect(() => {
    callbacksRef.current = callbacks
  })

  const stop = useCallback(() => {
    const finalize = finalizeRef.current
    finalizeRef.current = null
    abortRef.current = null
    finalize?.()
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

    let active = true
    let finished = false
    let committedFinal = ''
    let sessionFinalParts: string[] = []
    let lastInterimText = ''
    let noSpeechNotified = false
    let liveTimer: ReturnType<typeof setTimeout> | null = null
    let restartTimer: ReturnType<typeof setTimeout> | null = null
    let pendingLive: { finalText: string; interimText: string } | null = null
    let currentRecognition: SpeechRecognitionLike | null = null

    const clearLiveTimer = () => {
      if (liveTimer !== null) {
        clearTimeout(liveTimer)
        liveTimer = null
      }
      pendingLive = null
    }

    const clearRestartTimer = () => {
      if (restartTimer !== null) {
        clearTimeout(restartTimer)
        restartTimer = null
      }
    }

    const confirmedText = () => {
      const sessionFinal = sessionFinalParts.filter(Boolean).join(' ')
      return [committedFinal, sessionFinal].filter(Boolean).join(' ')
    }

    const scheduleLive = (finalText: string, interimText: string) => {
      if (!active) return
      pendingLive = { finalText, interimText }
      if (liveTimer !== null) return
      liveTimer = setTimeout(() => {
        liveTimer = null
        const payload = pendingLive
        pendingLive = null
        if (!payload || !active) return
        callbacksRef.current.onLive?.(payload.finalText, payload.interimText)
      }, LIVE_THROTTLE_MS)
    }

    const detach = (recognition: SpeechRecognitionLike) => {
      recognition.onresult = null
      recognition.onerror = null
      recognition.onend = null
    }

    const clearGlobalSession = (recognition: SpeechRecognitionLike | null) => {
      if (recognition && recognitionRef.current === recognition) recognitionRef.current = null
      if (activeStop?.token === tokenRef.current) activeStop = null
    }

    const finalize = () => {
      if (finished) return
      finished = true
      active = false
      clearLiveTimer()
      clearRestartTimer()
      const recognition = currentRecognition
      currentRecognition = null
      if (recognition) {
        detach(recognition)
        try {
          recognition.stop()
        } catch {
          // El reconocimiento ya estaba detenido.
        }
      }
      clearGlobalSession(recognition)
      finalizeRef.current = null
      abortRef.current = null
      const finalText = joinSpeech(confirmedText(), lastInterimText)
      lastInterimText = ''
      setListening(false)
      callbacksRef.current.onFinish?.(finalText)
    }

    const abort = () => {
      if (finished) return
      finished = true
      active = false
      clearLiveTimer()
      clearRestartTimer()
      const recognition = currentRecognition
      currentRecognition = null
      if (recognition) {
        detach(recognition)
        try {
          recognition.abort()
        } catch {
          // Sin acción.
        }
      }
      clearGlobalSession(recognition)
      finalizeRef.current = null
      abortRef.current = null
    }

    const startSegment = () => {
      if (!active) return
      const recognition = new Ctor()
      currentRecognition = recognition
      recognitionRef.current = recognition
      recognition.lang = callbacksRef.current.lang ?? 'es-ES'
      recognition.continuous = true
      recognition.interimResults = true
      recognition.maxAlternatives = 1

      sessionFinalParts = []

      recognition.onresult = (event) => {
        if (!active || currentRecognition !== recognition) return
        const interimParts: string[] = []
        for (let i = 0; i < event.results.length; i += 1) {
          const result = event.results[i]
          if (!result) continue
          const clean = (result[0]?.transcript ?? '').trim()
          if (!clean) continue
          noSpeechNotified = false
          if (result.isFinal) sessionFinalParts[i] = clean
          else interimParts.push(clean)
        }
        lastInterimText = interimParts.join(' ')
        scheduleLive(confirmedText(), lastInterimText)
      }

      recognition.onerror = (event) => {
        if (!active || currentRecognition !== recognition) return
        if (event.error === 'aborted') {
          finalize()
          return
        }
        if (event.error === 'no-speech') {
          if (!noSpeechNotified) {
            noSpeechNotified = true
            callbacksRef.current.onError?.(
              ERROR_MESSAGES[event.error] ?? `Error de dictado: ${event.error}.`,
            )
          }
          return
        }
        callbacksRef.current.onError?.(
          ERROR_MESSAGES[event.error] ?? `Error de dictado: ${event.error}.`,
        )
        finalize()
      }

      recognition.onend = () => {
        if (currentRecognition !== recognition) return
        currentRecognition = null
        if (recognitionRef.current === recognition) recognitionRef.current = null
        if (!active) return
        // Conservamos lo confirmado y lo provisional pendiente antes de reiniciar.
        const flushed = joinSpeech(confirmedText(), lastInterimText)
        committedFinal = flushed
        lastInterimText = ''
        sessionFinalParts = []
        if (flushed) scheduleLive(flushed, '')
        clearRestartTimer()
        restartTimer = setTimeout(() => {
          restartTimer = null
          if (!active) return
          try {
            startSegment()
          } catch {
            callbacksRef.current.onError?.('No se pudo reiniciar el micrófono. Inténtalo de nuevo.')
            finalize()
          }
        }, RESTART_DELAY_MS)
      }

      try {
        recognition.start()
      } catch (error) {
        if (currentRecognition === recognition) currentRecognition = null
        if (recognitionRef.current === recognition) recognitionRef.current = null
        detach(recognition)
        throw error
      }
    }

    finalizeRef.current = finalize
    abortRef.current = abort
    activeStop = { token: tokenRef.current, stop }

    try {
      startSegment()
      callbacksRef.current.onStart?.()
      setListening(true)
    } catch {
      active = false
      finished = true
      currentRecognition = null
      clearGlobalSession(null)
      finalizeRef.current = null
      abortRef.current = null
      callbacksRef.current.onError?.('No se pudo iniciar el micrófono. Inténtalo de nuevo.')
    }
  }, [stop])

  useEffect(() => {
    return () => {
      abortRef.current?.()
    }
  }, [])

  return { supported: isVoiceSupported(), listening, start, stop }
}
