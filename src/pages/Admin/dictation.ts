export function appendDictation(base: string, transcript: string): string {
  const clean = transcript.trim()
  if (!clean) return base
  if (!base.trim()) return clean
  return /[\s\n]$/.test(base) ? `${base}${clean}` : `${base} ${clean}`
}

/** Une el texto ya confirmado con el texto provisional que aún se está dictando. */
export function joinSpeech(finalText: string, interimText: string): string {
  return [finalText.trim(), interimText.trim()].filter(Boolean).join(' ')
}
