import preciosData from '../data/precios.json'
import type { PricingConfig } from '../types/Precios'
import type { Vestido } from '../types/Vestidos'
import {
  getActivePriceList,
  getOfferPercent,
  resolveListPrice,
  resolveOfferPrice,
} from './precios'

const catalogoPricing = preciosData as unknown as PricingConfig

export type PrecioCatalogoInfo = {
  /** False cuando el administrador activó el modo «Sin precios». */
  mostrar: boolean
  /** Precio final a mostrar (con oferta aplicada si existe). */
  precio: number
  /** Precio de la lista activa antes de la oferta, solo si hay descuento. */
  precioAnterior: number | null
  /** Porcentaje de descuento activo, o null si no hay oferta. */
  descuento: number | null
}

/** Resuelve la información de precio pública de un producto según `precios.json`. */
export function infoPrecioCatalogo(producto: Pick<Vestido, 'id' | 'price'>): PrecioCatalogoInfo {
  const listaActiva = getActivePriceList(catalogoPricing)
  const precioLista = resolveListPrice(producto.price, listaActiva, producto.id)
  const descuento = getOfferPercent(catalogoPricing, producto.id)
  const mostrar = catalogoPricing.showPrices !== false

  if (descuento === null) {
    return { mostrar, precio: precioLista, precioAnterior: null, descuento: null }
  }

  return {
    mostrar,
    precio: resolveOfferPrice(precioLista, descuento),
    precioAnterior: precioLista,
    descuento,
  }
}
