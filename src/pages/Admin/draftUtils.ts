import type { Vestido } from '../../types/Vestidos'
import type { DraftProduct, ImageItem, ProductSuggestions } from './types'

let keySequence = 0

function makeKey(prefix: string): string {
  keySequence += 1
  return `${prefix}-${Date.now()}-${keySequence}`
}

export function makeImageId(): string {
  return makeKey('img')
}

export function slugify(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase()
}

export function normalizeEstado(value: string): string {
  const normalized = value.trim().toLowerCase()
  if (normalized === 'disponible') return 'Disponible'
  if (normalized === 'agotado') return 'Agotado'
  return value
}

export function draftFromVestido(vestido: Vestido): DraftProduct {
  return {
    key: makeKey(`product-${vestido.id}`),
    originalId: vestido.id,
    dirty: false,
    fields: {
      id: String(vestido.id),
      name: vestido.name,
      category: vestido.category,
      largo_del_producto: vestido.largo_del_producto,
      descripcion: vestido.descripcion,
      color: vestido.color,
      tono: vestido.tono,
      tipo_tela: vestido.tipo_tela,
      tallas: [...vestido.tallas],
      estado: vestido.estado,
      price: String(vestido.price),
      currency: vestido.currency,
      tags: [...vestido.tags],
      stock: String(vestido.stock),
      materiales: [...vestido.materiales],
      mangas: vestido.mangas,
      corte: vestido.corte,
      slug: vestido.slug,
    },
    images: vestido.image.map((url) => ({ kind: 'url', url })),
  }
}

export function createEmptyDraft(nextId: number): DraftProduct {
  return {
    key: makeKey('nuevo'),
    originalId: null,
    dirty: true,
    fields: {
      id: String(nextId),
      name: '',
      category: 'vestidos',
      largo_del_producto: '',
      descripcion: '',
      color: '',
      tono: '',
      tipo_tela: '',
      tallas: [],
      estado: 'Disponible',
      price: '',
      currency: 'BOB',
      tags: [],
      stock: '1',
      materiales: [],
      mangas: '',
      corte: '',
      slug: '',
    },
    images: [],
  }
}

export function nextProductId(drafts: DraftProduct[]): number {
  let max = 0
  for (const draft of drafts) {
    const parsed = Number.parseInt(draft.fields.id.trim(), 10)
    if (Number.isFinite(parsed) && parsed > max) max = parsed
  }
  return max + 1
}

function parsePrice(value: string): number {
  return Number(value.trim().replace(',', '.'))
}

export function toVestido(draft: DraftProduct): Vestido {
  const f = draft.fields
  return {
    id: Number.parseInt(f.id.trim(), 10),
    name: f.name.trim(),
    category: f.category.trim(),
    largo_del_producto: f.largo_del_producto.trim(),
    descripcion: f.descripcion.trim(),
    color: f.color.trim(),
    tono: f.tono.trim(),
    tipo_tela: f.tipo_tela.trim(),
    tallas: f.tallas.map((item) => item.trim()).filter(Boolean),
    estado: normalizeEstado(f.estado),
    price: parsePrice(f.price),
    currency: f.currency.trim(),
    tags: f.tags.map((item) => item.trim()).filter(Boolean),
    image: draft.images
      .map((image) => (image.kind === 'url' ? image.url.trim() : ''))
      .filter(Boolean),
    stock: Number.parseInt(f.stock.trim(), 10),
    materiales: f.materiales.map((item) => item.trim()).filter(Boolean),
    mangas: f.mangas.trim(),
    corte: f.corte.trim(),
    slug: f.slug.trim(),
  }
}

export function revokePendingImages(products: DraftProduct[]): void {
  for (const product of products) {
    for (const image of product.images) {
      if (image.kind === 'pending') URL.revokeObjectURL(image.previewUrl)
    }
  }
}

export function collectDuplicateSlugs(products: Vestido[]): Set<string> {
  const seen = new Set<string>()
  const duplicates = new Set<string>()
  for (const product of products) {
    const slug = product.slug.trim()
    if (!slug) continue
    if (seen.has(slug)) duplicates.add(slug)
    else seen.add(slug)
  }
  return duplicates
}

export function validateDraft(
  draft: DraftProduct,
  allDrafts: DraftProduct[],
  legacyDuplicateSlugs: Set<string> = new Set(),
): string[] {
  const errors: string[] = []
  const f = draft.fields
  const idText = f.id.trim()
  const priceText = f.price.trim()
  const stockText = f.stock.trim()

  if (!/^\d+$/.test(idText) || Number.parseInt(idText, 10) < 1) {
    errors.push('El ID debe ser un número entero positivo.')
  } else {
    const repeatedId = allDrafts.some(
      (other) => other.key !== draft.key && other.fields.id.trim() === idText,
    )
    if (repeatedId) errors.push(`El ID ${idText} está repetido.`)
  }

  if (!f.name.trim()) errors.push('El nombre es obligatorio.')
  if (!f.slug.trim()) errors.push('El slug es obligatorio.')
  if (!f.category.trim()) errors.push('La categoría es obligatoria.')
  if (!f.currency.trim()) errors.push('La moneda es obligatoria (BOB).')
  if (normalizeEstado(f.estado) !== 'Disponible' && normalizeEstado(f.estado) !== 'Agotado') {
    errors.push('El estado debe ser "Disponible" o "Agotado".')
  }

  if (!priceText) {
    errors.push('El precio es obligatorio.')
  } else {
    const price = parsePrice(priceText)
    if (!Number.isFinite(price) || price < 0) {
      errors.push('El precio debe ser un número mayor o igual a 0.')
    }
  }

  if (!/^\d+$/.test(stockText)) {
    errors.push('El stock debe ser un número entero mayor o igual a 0.')
  }

  if (f.tallas.length === 0) errors.push('Agrega al menos una talla.')
  if (f.tags.length === 0) errors.push('Agrega al menos un tag de búsqueda.')

  if (draft.images.length === 0) {
    errors.push('Agrega al menos una imagen.')
  }

  for (const image of draft.images) {
    if (image.kind !== 'url') continue
    try {
      const parsed = new URL(image.url)
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        errors.push(`URL de imagen no válida: ${image.url}`)
      }
    } catch {
      errors.push(`URL de imagen no válida: ${image.url}`)
    }
  }

  if (f.slug.trim() && !legacyDuplicateSlugs.has(f.slug.trim())) {
    const repeatedSlug = allDrafts.some(
      (other) => other.key !== draft.key && other.fields.slug.trim() === f.slug.trim(),
    )
    if (repeatedSlug) errors.push(`El slug "${f.slug.trim()}" está repetido.`)
  }

  return errors
}

function uniqueSorted(values: string[]): string[] {
  return [...new Set(values.map((value) => value.trim()).filter(Boolean))].sort((a, b) =>
    a.localeCompare(b, 'es'),
  )
}

export function buildSuggestions(products: Vestido[]): ProductSuggestions {
  return {
    categories: uniqueSorted(products.map((p) => p.category)),
    largos: uniqueSorted(products.map((p) => p.largo_del_producto)),
    tiposTela: uniqueSorted(products.map((p) => p.tipo_tela)),
    mangas: uniqueSorted(products.map((p) => p.mangas)),
    cortes: uniqueSorted(products.map((p) => p.corte)),
    colores: uniqueSorted(products.map((p) => p.color)),
    tonos: uniqueSorted(products.map((p) => p.tono)),
    tagVocabulary: uniqueSorted(products.flatMap((p) => p.tags)),
    materialVocabulary: uniqueSorted(products.flatMap((p) => p.materiales)),
  }
}

function normalizeSearchText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
}

/**
 * Busca en todos los datos del producto (nombre, tags, ID, categoría, color,
 * descripción, tallas, materiales, estado, precio, stock, slug, imágenes…).
 * Ignora acentos y mayúsculas; si la consulta tiene varias palabras, todas
 * deben aparecer en algún campo.
 */
export function draftMatchesQuery(draft: DraftProduct, query: string): boolean {
  const terms = normalizeSearchText(query).split(/\s+/).filter(Boolean)
  if (terms.length === 0) return true
  const f = draft.fields
  const imageText = draft.images
    .map((image) => (image.kind === 'url' ? image.url : image.file.name))
    .join(' ')
  const haystack = normalizeSearchText(
    [
      f.id,
      f.name,
      f.category,
      f.largo_del_producto,
      f.descripcion,
      f.color,
      f.tono,
      f.tipo_tela,
      f.tallas.join(' '),
      f.estado,
      f.price,
      f.currency,
      f.tags.join(' '),
      f.stock,
      f.materiales.join(' '),
      f.mangas,
      f.corte,
      f.slug,
      imageText,
    ].join(' '),
  )
  return terms.every((term) => haystack.includes(term))
}

export function firstImageSource(images: ImageItem[]): string | null {
  const first = images[0]
  if (!first) return null
  return first.kind === 'url' ? first.url : first.previewUrl
}
