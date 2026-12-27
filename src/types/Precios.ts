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
  lists: PriceList[]
}
