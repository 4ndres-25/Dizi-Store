export type ListMode = 'comma' | 'words'

const MAX_PHRASE_WORDS = 5

/**
 * Diccionario de frases de varias palabras: cada entrada canónica acepta sus
 * sinónimos (incluidas variantes de género, acentos o formas de dictarlas).
 * Se usan para que al dictar o escribir sin comas una frase como
 * "espalda descubierta" se guarde como "espalda abierta" y no se parta en dos.
 */
export const PHRASE_SYNONYMS: Record<string, string[]> = {
  // Cierres y tiras
  'cierre invisible': [
    'cierre oculto',
    'cremallera invisible',
    'cremallera oculta',
    'cierre secreto',
    'zipper invisible',
    'zipper oculto',
  ],
  'cierre lateral': [
    'cremallera lateral',
    'cierre al costado',
    'cremallera al costado',
    'cierre de lado',
    'cierre en el costado',
  ],
  'cierre trasero': [
    'cremallera trasera',
    'cierre atras',
    'cremallera atras',
    'cierre en la espalda',
    'cremallera en la espalda',
  ],
  'tiras ajustables': [
    'tiras graduables',
    'tiras movibles',
    'tiras adaptables',
    'tiras con ajuste',
  ],
  'tiras regulables': ['tiras reguladoras', 'tiras con regulador', 'tiras de largo regulable'],
  'tiras no regulables': [
    'tiras fijas',
    'tiras no ajustables',
    'tiras sin regulador',
    'tiras sin ajuste',
  ],
  'nudo en cuello': [
    'nudo al cuello',
    'nudo en el cuello',
    'lazo en cuello',
    'lazo al cuello',
    'lazo en el cuello',
  ],
  // Mangas, escotes y espalda
  'sin mangas': ['sin manga'],
  'manga larga': ['mangas largas', 'manga extendida'],
  'manga corta': ['mangas cortas', 'manga cortita'],
  'manga 3/4': [
    'manga tres cuartos',
    'mangas tres cuartos',
    'manga 3 cuartos',
    'manga tres cuarto',
  ],
  'una manga': ['una sola manga', 'solo una manga', 'una manga sola', 'un solo hombro'],
  'escote en v': [
    'escote en ve',
    'escote en uve',
    'escote en pico',
    'escote pronunciado',
    'escote v',
  ],
  'escote recto': ['escote horizontal', 'escote recto al pecho'],
  'espalda abierta': [
    'espalda descubierta',
    'espalda al aire',
    'espalda libre',
    'espalda destapada',
  ],
  'espalda cerrada': ['espalda cubierta', 'espalda tapada', 'espalda completa'],
  'espalda transparente': [
    'espalda de encaje',
    'espalda con encaje',
    'espalda traslucida',
    'espalda translucida',
  ],
  'hombros descubiertos': [
    'hombros al aire',
    'hombros libres',
    'hombros destapados',
    'hombros fuera',
  ],
  // Aberturas y colas
  'cola de pato': ['cola pato', 'cola tipo pato'],
  'cola larga': ['cola extendida', 'cola posterior larga'],
  'doble abertura': ['doble apertura', 'dos aberturas', 'doble raja'],
  'sin abertura': ['sin apertura', 'sin raja'],
  'con abertura': ['con apertura', 'con raja'],
  // Colores y telas
  'azul marino': ['azul navy', 'azul marino oscuro', 'azul marino profundo'],
  'azul electrico': ['azul brillante', 'azul neon', 'azul chillon'],
  'azul petroleo': ['azul petrolero', 'azul pizarra', 'azul verde oscuro'],
  'verde botella': ['verde botella oscuro', 'verde oscuro botella'],
  'verde esmeralda': ['verde jade'],
  'verde claro': ['verde pastel', 'verde tierno', 'verde menta'],
  'verde oscuro': ['verde bosque', 'verde profundo'],
  'verde olivo': ['verde militar', 'verde aceituna'],
  'verde agua': ['verde aqua', 'verde acuamarina', 'verde turquesa claro'],
  'verde limon': ['verde lima', 'verde citrico'],
  'rojo vino': ['rojo borgona', 'rojo granate', 'rojo teja'],
  'rosa pastel': ['rosa suave', 'rosa claro', 'rosa bebe'],
  'palo de rosa': ['rosa viejo', 'rosa seco', 'rosa antiguo', 'palo rosa'],
  'celeste turqueza': ['celeste turquesa', 'celeste cielo', 'celeste claro', 'azul celeste'],
  'seda fria': ['efecto seda fria', 'seda helada', 'seda fresca'],
  'sastre licra': ['sastre lycra', 'licra sastre', 'tela sastre'],
  'push up': ['efecto push up', 'realce push up', 'push up realzador', 'copas push up'],
  'can can': ['saya can can', 'faldon can can', 'can can plisado'],
}

/** Todas las frases canónicas del diccionario (claves de `PHRASE_SYNONYMS`). */
export const COMMON_PHRASES = Object.keys(PHRASE_SYNONYMS)

export function splitCommaText(text: string): string[] {
  return text
    .split(/[,;\n]+/)
    .map((item) => item.trim())
    .filter(Boolean)
}

function normalizeForMatch(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')
}

function phraseKey(text: string): string {
  const tokens = text.trim().split(/\s+/).filter(Boolean)
  if (tokens.length < 2) return ''
  return tokens.map(normalizeForMatch).join(' ')
}

const SYNONYM_ENTRIES: Array<[string, string]> = (() => {
  const entries: Array<[string, string]> = []
  for (const [canonical, aliases] of Object.entries(PHRASE_SYNONYMS)) {
    const canonicalKey = phraseKey(canonical)
    if (canonicalKey) entries.push([canonicalKey, canonical])
    for (const alias of aliases) {
      const aliasKey = phraseKey(alias)
      if (aliasKey) entries.push([aliasKey, canonical])
    }
  }
  return entries
})()

const phraseIndexCache = new WeakMap<readonly string[], Map<string, string>>()

function getPhraseIndex(vocabulary: string[]): Map<string, string> {
  const cached = phraseIndexCache.get(vocabulary)
  if (cached) return cached

  const phrases = new Map<string, string>()
  const add = (key: string, canonical: string) => {
    if (key && !phrases.has(key)) phrases.set(key, canonical)
  }

  // 1) Lo que ya existe en el catálogo o en el producto actual manda.
  for (const raw of vocabulary) {
    const key = phraseKey(raw)
    if (key) add(key, raw.trim())
  }

  // 2) Frases canónicas del diccionario y sus sinónimos.
  for (const [key, canonical] of SYNONYM_ENTRIES) {
    add(key, canonical)
  }

  phraseIndexCache.set(vocabulary, phrases)
  return phrases
}

/**
 * Separa por espacios, pero respeta las frases de varias palabras conocidas
 * (catálogo + diccionario de sinónimos). Las frases nuevas o literales de
 * varias palabras se pueden escribir entre comillas: "nuevo tag".
 */
const QUOTE_PLACEHOLDER = /^@@Q(\d+)@@$/

export function splitWordsText(text: string, vocabulary: string[]): string[] {
  const quoted: string[] = []
  const sanitized = text.replace(/["“]([^"”]+)["”]/g, (_match, phrase: string) => {
    const clean = phrase.trim()
    quoted.push(clean)
    return `@@Q${quoted.length - 1}@@`
  })

  const tokens = sanitized.split(/[\s,;]+/).map((token) => token.trim()).filter(Boolean)
  const phrases = getPhraseIndex(vocabulary)
  const result: string[] = []
  let index = 0

  while (index < tokens.length) {
    const token = tokens[index] ?? ''
    const placeholder = token.match(QUOTE_PLACEHOLDER)
    if (placeholder) {
      const value = quoted[Number(placeholder[1])]
      if (value) result.push(value)
      index += 1
      continue
    }

    let matched = false
    const maxLength = Math.min(MAX_PHRASE_WORDS, tokens.length - index)
    for (let length = maxLength; length >= 2; length -= 1) {
      const slice = tokens.slice(index, index + length)
      if (slice.some((part) => QUOTE_PLACEHOLDER.test(part))) continue
      const canonical = phrases.get(slice.map(normalizeForMatch).join(' '))
      if (canonical) {
        result.push(canonical)
        index += length
        matched = true
        break
      }
    }

    if (!matched) {
      result.push(token)
      index += 1
    }
  }

  return result
}

export function formatItems(items: string[], mode: ListMode): string {
  if (mode === 'comma') return items.join(', ')
  return items
    .map((item) => (/\s/.test(item.trim()) ? `"${item.trim()}"` : item.trim()))
    .join(' ')
}

export function appendSpokenValue(base: string, transcript: string, mode: ListMode): string {
  const spoken = transcript
    .replace(/\bpunto y coma\b/gi, ';')
    .replace(/\bcoma\b/gi, ',')
    .trim()
  if (!spoken) return base
  if (!base.trim()) return spoken
  if (mode === 'comma') {
    return base + (/[,;\n]\s*$/.test(base) ? ' ' : ', ') + spoken
  }
  return base + (/\s$/.test(base) ? '' : ' ') + spoken
}
