import preciosData from '../data/precios.json'
import type { PricingConfig } from '../types/Precios'
import type { Vestido } from '../types/Vestidos'
import { getActivePriceList, resolveListPrice } from './precios'

const catalogoPricing = preciosData as unknown as PricingConfig

/** Precio del producto según la lista de precios activa en `src/data/precios.json`. */
export function precioDeCatalogo(producto: Pick<Vestido, 'id' | 'price'>): number {
  const listaActiva = getActivePriceList(catalogoPricing)
  return resolveListPrice(producto.price, listaActiva, producto.id)
}
