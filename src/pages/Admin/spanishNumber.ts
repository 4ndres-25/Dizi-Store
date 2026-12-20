const UNITS: Record<string, number> = {
  cero: 0,
  un: 1,
  uno: 1,
  una: 1,
  dos: 2,
  tres: 3,
  cuatro: 4,
  cinco: 5,
  seis: 6,
  siete: 7,
  ocho: 8,
  nueve: 9,
  diez: 10,
  once: 11,
  doce: 12,
  trece: 13,
  catorce: 14,
  quince: 15,
  dieciseis: 16,
  diecisiete: 17,
  dieciocho: 18,
  diecinueve: 19,
  veinte: 20,
  veintiuno: 21,
  veintiun: 21,
  veintiuna: 21,
  veintidos: 22,
  veintitres: 23,
  veinticuatro: 24,
  veinticinco: 25,
  veintiseis: 26,
  veintisiete: 27,
  veintiocho: 28,
  veintinueve: 29,
  treinta: 30,
  cuarenta: 40,
  cincuenta: 50,
  sesenta: 60,
  setenta: 70,
  ochenta: 80,
  noventa: 90,
}

const HUNDREDS: Record<string, number> = {
  cien: 100,
  ciento: 100,
  doscientos: 200,
  doscientas: 200,
  trescientos: 300,
  trescientas: 300,
  cuatrocientos: 400,
  cuatrocientas: 400,
  quinientos: 500,
  quinientas: 500,
  seiscientos: 600,
  seiscientas: 600,
  setecientos: 700,
  setecientas: 700,
  ochocientos: 800,
  ochocientas: 800,
  novecientos: 900,
  novecientas: 900,
}

/**
 * Convierte una transcripción de voz en español a número.
 * Acepta dígitos ("230", "230,50") y palabras ("doscientos treinta").
 * Devuelve null si no encuentra ningún número.
 */
export function parseSpanishNumber(input: string): number | null {
  const normalized = input
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')

  const digitMatch = normalized.match(/\d+(?:[.,]\d+)?/)
  if (digitMatch) {
    const parsed = Number(digitMatch[0].replace(',', '.'))
    return Number.isFinite(parsed) ? parsed : null
  }

  const tokens = normalized.replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(Boolean)
  let total = 0
  let current = 0
  let matched = false

  for (const token of tokens) {
    if (token in UNITS) {
      current += UNITS[token]
      matched = true
    } else if (token in HUNDREDS) {
      current += HUNDREDS[token]
      matched = true
    } else if (token === 'mil') {
      current = (current || 1) * 1000
      total += current
      current = 0
      matched = true
    } else if (token === 'millon' || token === 'millones') {
      current = (current || 1) * 1_000_000
      total += current
      current = 0
      matched = true
    }
  }

  return matched ? total + current : null
}

export function appendDictation(base: string, transcript: string): string {
  const clean = transcript.trim()
  if (!clean) return base
  if (!base.trim()) return clean
  return /[\s\n]$/.test(base) ? `${base}${clean}` : `${base} ${clean}`
}

export function normalizeEstadoFromSpeech(transcript: string): string | null {
  const normalized = transcript
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
  if (normalized.includes('agotad')) return 'Agotado'
  if (normalized.includes('disponib')) return 'Disponible'
  return null
}
