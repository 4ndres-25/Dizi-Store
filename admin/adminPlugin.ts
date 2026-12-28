import { createHash, randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto'
import { promises as fs } from 'node:fs'
import path from 'node:path'
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Plugin } from 'vite'
import { loadEnv } from 'vite'
import { AwsClient } from 'aws4fetch'
import type { Vestido } from '../src/types/Vestidos'
import type { PriceList, PricingConfig } from '../src/types/Precios'
import { createDefaultPricing, STANDARD_LIST_ID } from '../src/utils/precios'

/**
 * Panel de administración local.
 *
 * Este middleware SOLO existe mientras corre `npm run dev` en Vite.
 * La build de producción es estática y no contiene este servidor ni secretos.
 *
 * - Autenticación: usuario + hash scrypt en .env, sesión en memoria con cookie
 *   HttpOnly/SameSite=Strict.
 * - Catálogo: lectura/escritura atómica de src/data/vestidos.json.
 * - Imágenes: subida firmada (SigV4, aws4fetch) a Cloudflare R2 usando
 *   credenciales que nunca salen del proceso de Node.
 * - Acceso: solo conexiones loopback (localhost).
 */

const API_PREFIX = '/api/admin'
const SESSION_COOKIE = 'dizi_admin_session'
const SESSION_TTL_MS = 8 * 60 * 60 * 1000
const MAX_JSON_BYTES = 5 * 1024 * 1024
const MAX_UPLOAD_BYTES = 20 * 1024 * 1024
const LOGIN_WINDOW_MS = 15 * 60 * 1000
const MAX_LOGIN_ATTEMPTS = 5
const MIN_PLAIN_PASSWORD_LENGTH = 8
const CATALOG_RELATIVE_PATH = path.join('src', 'data', 'vestidos.json')
const PRICING_RELATIVE_PATH = path.join('src', 'data', 'precios.json')

const ALLOWED_IMAGES: Record<string, { ext: string }> = {
  'image/jpeg': { ext: 'jpg' },
  'image/png': { ext: 'png' },
  'image/webp': { ext: 'webp' },
  'image/gif': { ext: 'gif' },
}

type ServerEnv = {
  adminUser: string
  adminPasswordHash: string
  adminPassword: string
  r2AccountId: string
  r2Bucket: string
  r2AccessKeyId: string
  r2SecretAccessKey: string
  r2PublicUrl: string
  r2Prefix: string
}

type Session = {
  expiresAt: number
  user: string
}

type RateLimitEntry = {
  count: number
  resetAt: number
}

class HttpError extends Error {
  status: number

  constructor(status: number, message: string) {
    super(message)
    this.name = 'HttpError'
    this.status = status
  }
}

const sessions = new Map<string, Session>()
const loginAttempts = new Map<string, RateLimitEntry>()

function readServerEnv(root: string, mode: string): ServerEnv {
  const loaded = loadEnv(mode, root, '')
  const get = (key: string) => {
    const value = process.env[key] ?? loaded[key] ?? ''
    return value.trim()
  }

  return {
    adminUser: get('ADMIN_USER'),
    adminPasswordHash: get('ADMIN_PASSWORD_HASH'),
    adminPassword: get('ADMIN_PASSWORD'),
    r2AccountId: get('R2_ACCOUNT_ID'),
    r2Bucket: get('R2_BUCKET'),
    r2AccessKeyId: get('R2_ACCESS_KEY_ID'),
    r2SecretAccessKey: get('R2_SECRET_ACCESS_KEY'),
    r2PublicUrl: get('R2_PUBLIC_URL'),
    r2Prefix: get('R2_PREFIX'),
  }
}

function isLoopback(req: IncomingMessage): boolean {
  const address = req.socket.remoteAddress ?? ''
  return address === '127.0.0.1' || address === '::1' || address === '::ffff:127.0.0.1'
}

function isSensitivePath(pathname: string): boolean {
  let decoded: string
  try {
    decoded = decodeURIComponent(pathname)
  } catch {
    return true
  }

  return decoded.split('/').some((segment) => {
    if (segment === '.git') return true
    if (segment !== '.env' && !segment.startsWith('.env.')) return false
    return segment !== '.env.example'
  })
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  if (res.writableEnded) return
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.end(JSON.stringify(body))
}

function parseCookies(header: string | undefined): Record<string, string> {
  const cookies: Record<string, string> = {}
  if (!header) return cookies

  for (const part of header.split(';')) {
    const index = part.indexOf('=')
    if (index < 0) continue
    const key = part.slice(0, index).trim()
    const value = part.slice(index + 1).trim()
    if (!key) continue
    try {
      cookies[key] = decodeURIComponent(value)
    } catch {
      cookies[key] = value
    }
  }
  return cookies
}

function getSession(req: IncomingMessage): Session | null {
  const token = parseCookies(req.headers.cookie)[SESSION_COOKIE]
  if (!token) return null

  const session = sessions.get(token)
  if (!session) return null
  if (session.expiresAt <= Date.now()) {
    sessions.delete(token)
    return null
  }
  return session
}

function requireSession(req: IncomingMessage): Session {
  const session = getSession(req)
  if (!session) throw new HttpError(401, 'Sesión no válida o expirada. Inicia sesión de nuevo.')
  return session
}

function isSameOrigin(req: IncomingMessage): boolean {
  const origin = req.headers.origin
  if (!origin) return true
  try {
    return new URL(origin).host === req.headers.host
  } catch {
    return false
  }
}

function readBody(req: IncomingMessage, limit: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    let size = 0
    let tooLarge = false

    req.on('data', (chunk: Buffer | string) => {
      if (tooLarge) return
      const buffer = typeof chunk === 'string' ? Buffer.from(chunk) : chunk
      size += buffer.length
      if (size > limit) {
        tooLarge = true
        chunks.length = 0
        return
      }
      chunks.push(buffer)
    })
    req.on('end', () => {
      if (tooLarge) {
        reject(new HttpError(413, `El contenido supera el límite de ${Math.round(limit / (1024 * 1024))} MB.`))
        return
      }
      resolve(Buffer.concat(chunks))
    })
    req.on('error', (error) => reject(error))
  })
}

async function readJsonBody(req: IncomingMessage, limit: number): Promise<unknown> {
  const raw = await readBody(req, limit)
  if (raw.length === 0) throw new HttpError(400, 'El cuerpo de la petición está vacío.')
  try {
    return JSON.parse(raw.toString('utf8')) as unknown
  } catch {
    throw new HttpError(400, 'JSON inválido.')
  }
}

function constantTimeEqual(a: string, b: string): boolean {
  const hashA = createHash('sha256').update(a).digest()
  const hashB = createHash('sha256').update(b).digest()
  return timingSafeEqual(hashA, hashB)
}

function hasAdminCredentials(env: ServerEnv): boolean {
  return Boolean(
    env.adminUser &&
      (env.adminPasswordHash ||
        (env.adminPassword && env.adminPassword.length >= MIN_PLAIN_PASSWORD_LENGTH)),
  )
}

function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split('$')
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false

  try {
    const salt = Buffer.from(parts[1], 'base64url')
    const expected = Buffer.from(parts[2], 'base64url')
    if (salt.length === 0 || expected.length === 0) return false
    const actual = scryptSync(password, salt, expected.length)
    return actual.length === expected.length && timingSafeEqual(actual, expected)
  } catch {
    return false
  }
}

function setSessionCookie(res: ServerResponse, token: string, maxAgeSeconds: number): void {
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE}=${token}; Path=${API_PREFIX}; HttpOnly; SameSite=Strict; Max-Age=${maxAgeSeconds}`,
  )
}

function getRateLimitEntry(ip: string): RateLimitEntry {
  const now = Date.now()
  const existing = loginAttempts.get(ip)
  if (!existing || existing.resetAt <= now) {
    const fresh: RateLimitEntry = { count: 0, resetAt: now + LOGIN_WINDOW_MS }
    loginAttempts.set(ip, fresh)
    return fresh
  }
  return existing
}

function hasValidImageMagic(buffer: Buffer, mime: string): boolean {
  if (buffer.length < 12) return false

  switch (mime) {
    case 'image/jpeg':
      return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff
    case 'image/png':
      return buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
    case 'image/gif': {
      const header = buffer.subarray(0, 6).toString('ascii')
      return header === 'GIF87a' || header === 'GIF89a'
    }
    case 'image/webp':
      return buffer.subarray(0, 4).toString('ascii') === 'RIFF' && buffer.subarray(8, 12).toString('ascii') === 'WEBP'
    default:
      return false
  }
}

async function uploadToR2(
  env: ServerEnv,
  file: { buffer: Buffer; contentType: string },
): Promise<{ url: string; key: string }> {
  const missing: string[] = []
  if (!env.r2AccountId) missing.push('R2_ACCOUNT_ID')
  if (!env.r2Bucket) missing.push('R2_BUCKET')
  if (!env.r2AccessKeyId) missing.push('R2_ACCESS_KEY_ID')
  if (!env.r2SecretAccessKey) missing.push('R2_SECRET_ACCESS_KEY')
  if (!env.r2PublicUrl) missing.push('R2_PUBLIC_URL')

  if (missing.length > 0) {
    throw new HttpError(503, `Cloudflare R2 no está configurado. Faltan en .env: ${missing.join(', ')}.`)
  }

  if (!/^https?:\/\//i.test(env.r2PublicUrl)) {
    throw new HttpError(500, 'R2_PUBLIC_URL debe ser una URL http(s) válida, por ejemplo https://cdn.dizi-store.com.')
  }

  const imageInfo = ALLOWED_IMAGES[file.contentType]
  if (!imageInfo) throw new HttpError(415, 'Tipo de imagen no permitido. Usa JPG, PNG, WEBP o GIF.')
  if (!hasValidImageMagic(file.buffer, file.contentType)) {
    throw new HttpError(400, 'El archivo no parece ser una imagen válida del tipo indicado.')
  }

  const cleanPrefix = env.r2Prefix.replace(/^\/+|\/+$/g, '')
  const key = `${cleanPrefix ? `${cleanPrefix}/` : ''}${randomUUID()}.${imageInfo.ext}`
  const encodedKey = key.split('/').map((segment) => encodeURIComponent(segment)).join('/')
  const endpoint = `https://${env.r2AccountId}.r2.cloudflarestorage.com/${encodeURIComponent(env.r2Bucket)}/${encodedKey}`

  const client = new AwsClient({
    accessKeyId: env.r2AccessKeyId,
    secretAccessKey: env.r2SecretAccessKey,
    service: 's3',
    region: 'auto',
  })

  let response: Response
  try {
    response = await client.fetch(endpoint, {
      method: 'PUT',
      headers: { 'Content-Type': file.contentType },
      body: file.buffer as unknown as ArrayBuffer,
    })
  } catch (error) {
    const reason = error instanceof Error ? error.message : 'error de red'
    throw new HttpError(502, `No se pudo conectar con Cloudflare R2: ${reason}`)
  }

  if (!response.ok) {
    const details = await response.text().catch(() => '')
    throw new HttpError(502, `Cloudflare R2 rechazó la subida (HTTP ${response.status}). ${details.slice(0, 200)}`.trim())
  }

  const publicBase = env.r2PublicUrl.replace(/\/+$/, '')
  return { url: `${publicBase}/${encodedKey}`, key }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string')
}

function validateProducts(input: unknown, legacyDuplicateSlugs: Set<string>): Vestido[] {
  if (!Array.isArray(input)) throw new HttpError(400, 'El catálogo debe ser una lista de productos.')
  if (input.length === 0) throw new HttpError(400, 'El catálogo no puede quedar vacío.')

  const products: Vestido[] = []
  const errors: string[] = []
  const seenIds = new Set<number>()
  const seenSlugs = new Set<string>()

  input.forEach((raw, index) => {
    const position = `Producto #${index + 1}`
    if (!isRecord(raw)) {
      errors.push(`${position}: debe ser un objeto.`)
      return
    }

    const stringFields = [
      'name',
      'category',
      'largo_del_producto',
      'descripcion',
      'color',
      'tono',
      'tipo_tela',
      'estado',
      'currency',
      'mangas',
      'corte',
      'slug',
    ] as const

    const fieldErrors: string[] = []
    for (const field of stringFields) {
      if (typeof raw[field] !== 'string') fieldErrors.push(`"${field}" debe ser texto.`)
    }

    const id = typeof raw.id === 'number' ? raw.id : Number.NaN
    const price = typeof raw.price === 'number' ? raw.price : Number.NaN
    const stock = typeof raw.stock === 'number' ? raw.stock : Number.NaN

    if (!Number.isInteger(id) || id < 1) fieldErrors.push('"id" debe ser un entero positivo.')
    if (!Number.isFinite(price) || price < 0) fieldErrors.push('"price" debe ser un número mayor o igual a 0.')
    if (!Number.isInteger(stock) || stock < 0) fieldErrors.push('"stock" debe ser un entero mayor o igual a 0.')

    const arrayFields = ['tallas', 'tags', 'image', 'materiales'] as const
    for (const field of arrayFields) {
      if (!isStringArray(raw[field])) fieldErrors.push(`"${field}" debe ser una lista de textos.`)
    }

    if (fieldErrors.length > 0) {
      errors.push(`${position}: ${fieldErrors.join(' ')}`)
      return
    }

    const name = (raw.name as string).trim()
    const category = (raw.category as string).trim()
    const slug = (raw.slug as string).trim()
    const estado = (raw.estado as string).trim()
    const currency = (raw.currency as string).trim()

    if (!name) fieldErrors.push('"name" no puede estar vacío.')
    if (!category) fieldErrors.push('"category" no puede estar vacío.')
    if (!slug) fieldErrors.push('"slug" no puede estar vacío.')
    if (!currency) fieldErrors.push('"currency" no puede estar vacío.')
    if (estado !== 'Disponible' && estado !== 'Agotado') {
      fieldErrors.push('"estado" debe ser "Disponible" o "Agotado".')
    }

    const tallas = (raw.tallas as string[]).map((item) => item.trim()).filter(Boolean)
    const tags = (raw.tags as string[]).map((item) => item.trim()).filter(Boolean)
    const materiales = (raw.materiales as string[]).map((item) => item.trim()).filter(Boolean)
    const image = (raw.image as string[]).map((item) => item.trim()).filter(Boolean)

    if (tallas.length === 0) fieldErrors.push('Debe tener al menos una talla.')
    if (tags.length === 0) fieldErrors.push('Debe tener al menos un tag de búsqueda.')
    if (image.length === 0) fieldErrors.push('Debe tener al menos una imagen.')
    for (const url of image) {
      try {
        const parsed = new URL(url)
        if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
          fieldErrors.push(`URL de imagen no válida: "${url}".`)
        }
      } catch {
        fieldErrors.push(`URL de imagen no válida: "${url}".`)
      }
    }

    if (seenIds.has(id)) fieldErrors.push(`El id ${id} está repetido.`)
    // El catálogo original ya tenía algunos slugs duplicados; se permiten mientras
    // no se introduzcan duplicados nuevos.
    if (seenSlugs.has(slug) && !legacyDuplicateSlugs.has(slug)) {
      fieldErrors.push(`El slug "${slug}" está repetido.`)
    }

    if (fieldErrors.length > 0) {
      errors.push(`${position}${name ? ` (${name})` : ''}: ${fieldErrors.join(' ')}`)
      return
    }

    seenIds.add(id)
    seenSlugs.add(slug)

    products.push({
      id,
      name,
      category,
      largo_del_producto: (raw.largo_del_producto as string).trim(),
      descripcion: (raw.descripcion as string).trim(),
      color: (raw.color as string).trim(),
      tono: (raw.tono as string).trim(),
      tipo_tela: (raw.tipo_tela as string).trim(),
      tallas,
      estado,
      price,
      currency,
      tags,
      image,
      stock,
      materiales,
      mangas: (raw.mangas as string).trim(),
      corte: (raw.corte as string).trim(),
      slug,
    })
  })

  if (errors.length > 0) {
    const visibleErrors = errors.slice(0, 12)
    const suffix = errors.length > visibleErrors.length ? `\n... y ${errors.length - visibleErrors.length} errores más.` : ''
    throw new HttpError(400, `No se guardó el catálogo por errores de validación:\n${visibleErrors.join('\n')}${suffix}`)
  }

  return products
}

function validatePricing(input: unknown): PricingConfig {
  if (!isRecord(input)) throw new HttpError(400, 'La configuración de precios debe ser un objeto.')

  const errors: string[] = []
  const activeListId = typeof input.activeListId === 'string' ? input.activeListId.trim() : ''
  if (!activeListId) errors.push('"activeListId" debe ser el id de una lista de precios.')

  let showPrices = true
  if (input.showPrices !== undefined) {
    if (typeof input.showPrices !== 'boolean') {
      errors.push('"showPrices" debe ser booleano.')
    } else {
      showPrices = input.showPrices
    }
  }

  const offers: Record<string, number> = {}
  if (input.offers !== undefined) {
    if (!isRecord(input.offers)) {
      errors.push('"offers" debe ser un objeto por ID de producto.')
    } else {
      for (const [productId, value] of Object.entries(input.offers)) {
        if (!/^\d+$/.test(productId)) {
          errors.push(`ID de producto inválido en ofertas: "${productId}".`)
        } else if (
          typeof value !== 'number' ||
          !Number.isFinite(value) ||
          value <= 0 ||
          value >= 100
        ) {
          errors.push(
            `El descuento del producto ${productId} debe ser un porcentaje mayor que 0 y menor que 100.`,
          )
        } else {
          offers[productId] = value
        }
      }
    }
  }

  const lists: PriceList[] = []
  const seenIds = new Set<string>()

  if (!Array.isArray(input.lists) || input.lists.length === 0) {
    errors.push('"lists" debe ser una lista con al menos la lista estándar.')
  } else {
    input.lists.forEach((raw, index) => {
      const position = `Lista de precios #${index + 1}`
      if (!isRecord(raw)) {
        errors.push(`${position}: debe ser un objeto.`)
        return
      }

      const fieldErrors: string[] = []
      const id = typeof raw.id === 'string' ? raw.id.trim() : ''
      const name = typeof raw.name === 'string' ? raw.name.trim() : ''
      const percent = typeof raw.percent === 'number' ? raw.percent : Number.NaN
      const isStandard = typeof raw.isStandard === 'boolean' ? raw.isStandard : null

      if (!id) fieldErrors.push('"id" no puede estar vacío.')
      else if (!/^[A-Za-z0-9_-]+$/.test(id)) fieldErrors.push('"id" solo puede usar letras, números, guiones y guion bajo.')
      if (!name) fieldErrors.push('"name" no puede estar vacío.')
      if (isStandard === null) fieldErrors.push('"isStandard" debe ser booleano.')
      if (!Number.isFinite(percent)) fieldErrors.push('"percent" debe ser un número.')
      else if (isStandard && percent !== 0) fieldErrors.push('La lista estándar debe tener "percent" 0.')
      else if (!isStandard && (percent <= -100 || percent > 1000)) {
        fieldErrors.push('El ajuste porcentual debe ser mayor que -100% y menor o igual a 1000%.')
      }

      const overrides: Record<string, number> = {}
      if (!isRecord(raw.overrides)) {
        fieldErrors.push('"overrides" debe ser un objeto por ID de producto.')
      } else {
        for (const [productId, value] of Object.entries(raw.overrides)) {
          if (!/^\d+$/.test(productId)) {
            fieldErrors.push(`ID de producto inválido en precios manuales: "${productId}".`)
          } else if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
            fieldErrors.push(`El precio manual del producto ${productId} debe ser un número mayor o igual a 0.`)
          } else {
            overrides[productId] = value
          }
        }
        if (isStandard && Object.keys(raw.overrides).length > 0) {
          fieldErrors.push('La lista estándar no admite precios editados manualmente.')
        }
      }

      if (id) {
        if (seenIds.has(id)) fieldErrors.push(`El id de lista "${id}" está repetido.`)
        seenIds.add(id)
      }

      if (fieldErrors.length > 0) {
        errors.push(`${position}${name ? ` (${name})` : ''}: ${fieldErrors.join(' ')}`)
        return
      }

      lists.push({
        id,
        name,
        percent: isStandard ? 0 : percent,
        isStandard: Boolean(isStandard),
        overrides: isStandard ? {} : overrides,
      })
    })
  }

  const standardLists = lists.filter((list) => list.isStandard)
  if (lists.length > 0) {
    if (standardLists.length !== 1) {
      errors.push('Debe existir exactamente una lista de precios estándar.')
    } else if (standardLists[0]?.id !== STANDARD_LIST_ID) {
      errors.push(`La lista estándar debe tener id "${STANDARD_LIST_ID}".`)
    }
    if (activeListId && !lists.some((list) => list.id === activeListId)) {
      errors.push(`"activeListId" apunta a una lista inexistente: "${activeListId}".`)
    }
  }

  if (errors.length > 0) {
    const visibleErrors = errors.slice(0, 12)
    const suffix = errors.length > visibleErrors.length ? `\n... y ${errors.length - visibleErrors.length} errores más.` : ''
    throw new HttpError(400, `No se guardó la configuración de precios por errores de validación:\n${visibleErrors.join('\n')}${suffix}`)
  }

  return {
    version: 1,
    activeListId: activeListId || STANDARD_LIST_ID,
    showPrices,
    lists,
    offers,
  }
}

function prunePricing(pricing: PricingConfig, products: Vestido[]): PricingConfig {
  const productIds = new Set(products.map((product) => String(product.id)))
  return {
    ...pricing,
    lists: pricing.lists.map((list) =>
      list.isStandard
        ? { ...list, percent: 0, overrides: {} }
        : {
            ...list,
            overrides: Object.fromEntries(
              Object.entries(list.overrides).filter(([productId]) => productIds.has(productId)),
            ),
          },
    ),
    offers: Object.fromEntries(
      Object.entries(pricing.offers ?? {}).filter(([productId]) => productIds.has(productId)),
    ),
  }
}

async function readCatalog(root: string): Promise<Vestido[]> {
  const filePath = path.join(root, CATALOG_RELATIVE_PATH)
  const contents = await fs.readFile(filePath, 'utf8')
  const parsed = JSON.parse(contents) as unknown
  if (!Array.isArray(parsed)) throw new HttpError(500, 'vestidos.json no contiene una lista de productos.')
  return parsed as Vestido[]
}

async function readPricing(root: string): Promise<PricingConfig> {
  const filePath = path.join(root, PRICING_RELATIVE_PATH)
  let contents: string
  try {
    contents = await fs.readFile(filePath, 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return createDefaultPricing()
    throw error
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(contents) as unknown
  } catch {
    throw new HttpError(500, 'precios.json no contiene JSON válido.')
  }

  try {
    return validatePricing(parsed)
  } catch (error) {
    throw new HttpError(500, error instanceof Error ? error.message : 'precios.json no es válido.')
  }
}

async function writeJsonAtomic(filePath: string, data: unknown): Promise<void> {
  const tempPath = `${filePath}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`
  const contents = `${JSON.stringify(data, null, 2)}\n`

  await fs.writeFile(tempPath, contents, 'utf8')
  try {
    await fs.rename(tempPath, filePath)
  } catch {
    await fs.copyFile(tempPath, filePath)
    await fs.unlink(tempPath).catch(() => undefined)
  }
}

async function writeCatalog(root: string, products: Vestido[]): Promise<void> {
  await writeJsonAtomic(path.join(root, CATALOG_RELATIVE_PATH), products)
}

async function writePricing(root: string, pricing: PricingConfig): Promise<void> {
  await writeJsonAtomic(path.join(root, PRICING_RELATIVE_PATH), pricing)
}

async function handleAdminRequest(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
  root: string,
  mode: string,
): Promise<void> {
  const method = req.method ?? 'GET'
  const route = url.pathname.slice(API_PREFIX.length) || '/'
  const env = readServerEnv(root, mode)

  if (method !== 'GET' && method !== 'HEAD' && !isSameOrigin(req)) {
    throw new HttpError(403, 'Origen no permitido.')
  }

  if (route === '/session' && method === 'GET') {
    const session = getSession(req)
    sendJson(res, 200, {
      authenticated: Boolean(session),
      configured: hasAdminCredentials(env),
    })
    return
  }

  if (route === '/login' && method === 'POST') {
    if (!hasAdminCredentials(env)) {
      throw new HttpError(
        503,
        'El acceso admin no está configurado. Define ADMIN_USER y ADMIN_PASSWORD (mínimo 8 caracteres) o ADMIN_PASSWORD_HASH en .env (mira .env.example).',
      )
    }

    const ip = req.socket.remoteAddress ?? 'unknown'
    const attempt = getRateLimitEntry(ip)
    if (attempt.count >= MAX_LOGIN_ATTEMPTS) {
      const retryAfter = Math.max(1, Math.ceil((attempt.resetAt - Date.now()) / 1000))
      res.setHeader('Retry-After', String(retryAfter))
      throw new HttpError(429, `Demasiados intentos fallidos. Espera ${Math.ceil(retryAfter / 60)} minuto(s).`)
    }

    const body = await readJsonBody(req, 16 * 1024)
    if (!isRecord(body) || typeof body.username !== 'string' || typeof body.password !== 'string') {
      throw new HttpError(400, 'Debes enviar usuario y contraseña.')
    }
    if (body.username.length > 200 || body.password.length > 500) {
      throw new HttpError(400, 'Usuario o contraseña demasiado largos.')
    }

    const userOk = constantTimeEqual(body.username, env.adminUser)
    const passwordOk = env.adminPasswordHash
      ? verifyPassword(body.password, env.adminPasswordHash)
      : constantTimeEqual(body.password, env.adminPassword)

    if (!userOk || !passwordOk) {
      attempt.count += 1
      throw new HttpError(401, 'Usuario o contraseña incorrectos.')
    }

    loginAttempts.delete(ip)
    const token = randomBytes(32).toString('base64url')
    sessions.set(token, { expiresAt: Date.now() + SESSION_TTL_MS, user: env.adminUser })
    setSessionCookie(res, token, Math.floor(SESSION_TTL_MS / 1000))
    sendJson(res, 200, { authenticated: true })
    return
  }

  if (route === '/logout' && method === 'POST') {
    const token = parseCookies(req.headers.cookie)[SESSION_COOKIE]
    if (token) sessions.delete(token)
    setSessionCookie(res, '', 0)
    sendJson(res, 200, { authenticated: false })
    return
  }

  requireSession(req)

  if (route === '/catalog' && method === 'GET') {
    const [products, pricing] = await Promise.all([readCatalog(root), readPricing(root)])
    sendJson(res, 200, { products, pricing })
    return
  }

  if (route === '/catalog' && method === 'PUT') {
    const body = await readJsonBody(req, MAX_JSON_BYTES)
    if (!isRecord(body)) throw new HttpError(400, 'Formato inválido.')
    const legacyDuplicateSlugs = new Set<string>()
    try {
      const existing = await readCatalog(root)
      const seen = new Set<string>()
      for (const product of existing) {
        const slug = product.slug.trim()
        if (!slug) continue
        if (seen.has(slug)) legacyDuplicateSlugs.add(slug)
        else seen.add(slug)
      }
    } catch {
      // Si no se puede leer el catálogo actual, no se permiten slugs duplicados.
    }
    const products = validateProducts(body.products, legacyDuplicateSlugs)
    const pricing = prunePricing(
      body.pricing === undefined ? await readPricing(root) : validatePricing(body.pricing),
      products,
    )
    await writeCatalog(root, products)
    await writePricing(root, pricing)
    sendJson(res, 200, { ok: true, count: products.length, pricing })
    return
  }

  if (route === '/upload' && method === 'POST') {
    const contentType = (req.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase()
    if (!ALLOWED_IMAGES[contentType]) {
      throw new HttpError(415, 'Tipo de imagen no permitido. Usa JPG, PNG, WEBP o GIF.')
    }
    const declaredLength = Number(req.headers['content-length'] ?? '0')
    if (Number.isFinite(declaredLength) && declaredLength > MAX_UPLOAD_BYTES) {
      throw new HttpError(413, `La imagen supera el límite de ${MAX_UPLOAD_BYTES / (1024 * 1024)} MB.`)
    }
    const buffer = await readBody(req, MAX_UPLOAD_BYTES)
    if (buffer.length === 0) throw new HttpError(400, 'La imagen está vacía.')
    const uploaded = await uploadToR2(env, { buffer, contentType })
    sendJson(res, 200, uploaded)
    return
  }

  throw new HttpError(404, 'Ruta de administración no encontrada.')
}

export function adminPlugin(): Plugin {
  return {
    name: 'dizi-admin-local',
    apply: 'serve',
    configureServer(server) {
      const root = server.config.root
      const mode = server.config.mode

      server.middlewares.use((req, res, next) => {
        const rawUrl = req.url ?? '/'
        let url: URL
        try {
          url = new URL(rawUrl, 'http://localhost')
        } catch {
          next()
          return
        }

        if (isSensitivePath(url.pathname)) {
          res.statusCode = 404
          res.setHeader('X-Content-Type-Options', 'nosniff')
          res.end('Not found')
          return
        }

        const isAdminPage = url.pathname === '/admin' || url.pathname.startsWith('/admin/')
        const isAdminApi = url.pathname === API_PREFIX || url.pathname.startsWith(`${API_PREFIX}/`)

        if (!isAdminPage && !isAdminApi) {
          next()
          return
        }

        if (!isLoopback(req)) {
          if (isAdminApi) sendJson(res, 403, { error: 'El panel admin solo está disponible desde localhost.' })
          else {
            res.statusCode = 403
            res.setHeader('Content-Type', 'text/plain; charset=utf-8')
            res.end('El panel admin solo está disponible desde localhost.')
          }
          return
        }

        if (isAdminPage) {
          next()
          return
        }

        void handleAdminRequest(req, res, url, root, mode).catch((error: unknown) => {
          if (error instanceof HttpError) {
            sendJson(res, error.status, { error: error.message })
            return
          }
          console.error('[admin] Error interno:', error instanceof Error ? error.message : 'desconocido')
          sendJson(res, 500, { error: 'Error interno del panel admin.' })
        })
      })
    },
  }
}
