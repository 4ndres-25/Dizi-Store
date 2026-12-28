import type { PriceList, PricingConfig } from '../types/Precios'

export const STANDARD_LIST_ID = 'estandar'

export function createDefaultPricing(): PricingConfig {
  return {
    version: 1,
    activeListId: STANDARD_LIST_ID,
    showPrices: true,
    lists: [
      {
        id: STANDARD_LIST_ID,
        name: 'Estándar',
        percent: 0,
        isStandard: true,
        overrides: {},
      },
    ],
    offers: {},
  }
}

/** Redondea a dos decimales para evitar errores de coma flotante en porcentajes. */
export function roundPrice(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100
}

/** Acepta punto o coma como separador decimal. Devuelve NaN si el texto no es un número. */
export function parsePriceText(value: string): number {
  const normalized = value.trim().replace(',', '.')
  if (!normalized) return Number.NaN
  const parsed = Number(normalized)
  return Number.isFinite(parsed) ? parsed : Number.NaN
}

export function resolveListPrice(basePrice: number, list: PriceList, productId: number | string): number {
  if (list.isStandard) return basePrice

  const override = list.overrides[String(productId)]
  if (typeof override === 'number' && Number.isFinite(override)) return override

  if (!Number.isFinite(basePrice)) return Number.NaN
  return roundPrice(basePrice * (1 + list.percent / 100))
}

export function getStandardList(pricing: PricingConfig): PriceList {
  return pricing.lists.find((list) => list.isStandard) ?? createDefaultPricing().lists[0]
}

export function getActivePriceList(pricing: PricingConfig): PriceList {
  const active = pricing.lists.find((list) => list.id === pricing.activeListId)
  if (active) return active
  return getStandardList(pricing)
}

/** Devuelve el porcentaje de descuento activo del producto, o null si no tiene oferta. */
export function getOfferPercent(pricing: PricingConfig, productId: number | string): number | null {
  const value = pricing.offers?.[String(productId)]
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0 || value >= 100) {
    return null
  }
  return value
}

/** Precio final tras aplicar un descuento porcentual (1–99). */
export function resolveOfferPrice(price: number, discountPercent: number): number {
  if (!Number.isFinite(price)) return Number.NaN
  return roundPrice(price * (1 - discountPercent / 100))
}

export function formatPrice(value: number): string {
  if (!Number.isFinite(value)) return 'Bs —'
  const text = Number.isInteger(value) ? String(value) : value.toFixed(2)
  return `Bs ${text}`
}

export function describePriceList(list: PriceList): string {
  if (list.isStandard) return 'Precios base del catálogo'
  if (list.percent > 0) return `+${list.percent}% sobre el precio estándar`
  if (list.percent < 0) return `${list.percent}% sobre el precio estándar`
  return 'Sin ajuste porcentual'
}
