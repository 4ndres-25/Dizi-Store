export type PriceList = {
  id: string
  name: string
  /**
   * Ajuste porcentual respecto al precio estándar de cada producto.
   * La lista estándar siempre tiene 0.
   */
  percent: number
  isStandard: boolean
  /** Precios editados manualmente por ID de producto (solo listas no estándar). */
  overrides: Record<string, number>
}

export type PricingConfig = {
  version: 1
  activeListId: string
  /** Si es false, la tienda pública no muestra ningún precio. */
  showPrices: boolean
  lists: PriceList[]
  /** Descuentos activos por ID de producto: porcentaje entre 1 y 99. */
  offers: Record<string, number>
}
