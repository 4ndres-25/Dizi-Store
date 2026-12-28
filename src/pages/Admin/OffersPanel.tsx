import { useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import {
  FaCheck,
  FaCheckCircle,
  FaExclamationTriangle,
  FaInfoCircle,
  FaPercent,
  FaSearch,
  FaTimes,
  FaUndoAlt,
} from 'react-icons/fa'
import type { PricingConfig } from '../../types/Precios'
import type { DraftProduct, Notice, NoticeKind } from './types'
import { draftMatchesQuery, firstImageSource, normalizeEstado } from './draftUtils'
import {
  formatPrice,
  getActivePriceList,
  getOfferPercent,
  parsePriceText,
  resolveListPrice,
  resolveOfferPrice,
  roundPrice,
} from '../../utils/precios'
import styles from './Admin.module.css'

type Props = {
  drafts: DraftProduct[]
  pricing: PricingConfig
  onChangePricing: (next: PricingConfig) => void
  onClose: () => void
  onPublish: () => void
  publishing: boolean
  hasChanges: boolean
  notice: Notice | null
  notify: (kind: NoticeKind, message: string) => void
  onDismissNotice: () => void
  publishProgress: string
}

function parseDiscountPercent(value: string): { percent: number; error: string } {
  const parsed = parsePriceText(value)
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return { percent: Number.NaN, error: 'Escribe un descuento mayor a 0%.' }
  }
  if (parsed >= 100) {
    return { percent: Number.NaN, error: 'El descuento debe ser menor que 100%.' }
  }
  const rounded = roundPrice(parsed)
  if (rounded <= 0 || rounded >= 100) {
    return { percent: Number.NaN, error: 'El descuento debe estar entre 0% y 100%.' }
  }
  return { percent: rounded, error: '' }
}

function OffersPanel({
  drafts,
  pricing,
  onChangePricing,
  onClose,
  onPublish,
  publishing,
  hasChanges,
  notice,
  notify,
  onDismissNotice,
  publishProgress,
}: Props) {
  const activeList = getActivePriceList(pricing)
  const [search, setSearch] = useState('')
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(() => new Set())
  const [discountInput, setDiscountInput] = useState('10')
  const [discountError, setDiscountError] = useState('')

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onClose])

  const filteredDrafts = useMemo(() => {
    if (!search.trim()) return drafts
    return drafts.filter((draft) => draftMatchesQuery(draft, search))
  }, [drafts, search])

  const visibleKeys = useMemo(() => filteredDrafts.map((draft) => draft.key), [filteredDrafts])
  const selectedVisibleCount = useMemo(
    () => visibleKeys.filter((key) => selectedKeys.has(key)).length,
    [visibleKeys, selectedKeys],
  )
  const allVisibleSelected =
    visibleKeys.length > 0 && selectedVisibleCount === visibleKeys.length
  const selectedDrafts = useMemo(
    () => drafts.filter((draft) => selectedKeys.has(draft.key)),
    [drafts, selectedKeys],
  )
  const offerCount = Object.keys(pricing.offers ?? {}).length

  const toggleSelected = (key: string) => {
    setSelectedKeys((previous) => {
      const next = new Set(previous)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  const toggleSelectAllVisible = () => {
    setSelectedKeys((previous) => {
      const next = new Set(previous)
      if (allVisibleSelected) visibleKeys.forEach((key) => next.delete(key))
      else visibleKeys.forEach((key) => next.add(key))
      return next
    })
  }

  const selectedProductIds = () =>
    selectedDrafts
      .map((draft) => draft.fields.id.trim())
      .filter((id) => /^\d+$/.test(id))

  const handleApplyDiscount = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const { percent, error } = parseDiscountPercent(discountInput)
    if (error) {
      setDiscountError(error)
      return
    }
    const targetIds = selectedProductIds()
    if (targetIds.length === 0) {
      setDiscountError('Selecciona al menos un vestido en la galería para aplicar el descuento.')
      return
    }
    const offers = { ...(pricing.offers ?? {}) }
    targetIds.forEach((productId) => {
      offers[productId] = percent
    })
    onChangePricing({ ...pricing, offers })
    setDiscountError('')
    notify(
      'success',
      `Descuento del ${percent}% aplicado a ${targetIds.length} producto(s). Pulsa "Publicar cambios" para que se vea en la tienda.`,
    )
  }

  const handleRemoveDiscount = () => {
    const targetIds = selectedProductIds()
    if (targetIds.length === 0) {
      setDiscountError('Selecciona al menos un vestido en la galería para quitar el descuento.')
      return
    }
    const offers = { ...(pricing.offers ?? {}) }
    let removed = 0
    targetIds.forEach((productId) => {
      if (Object.prototype.hasOwnProperty.call(offers, productId)) {
        delete offers[productId]
        removed += 1
      }
    })
    setDiscountError('')
    if (removed === 0) {
      notify('info', 'Los productos seleccionados no tenían ningún descuento.')
      return
    }
    onChangePricing({ ...pricing, offers })
    notify(
      'info',
      `Descuento quitado de ${removed} producto(s). Pulsa "Publicar cambios" para guardar los cambios.`,
    )
  }

  const noticeClass =
    notice?.kind === 'error'
      ? styles.noticeError
      : notice?.kind === 'success'
        ? styles.noticeSuccess
        : styles.noticeInfo

  return (
    <div
      className={styles.pricingOverlay}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div
        className={`${styles.pricingPanel} ${styles.offersPanel}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="offers-panel-title"
      >
        <header className={styles.pricingHeader}>
          <div className={styles.pricingHeaderText}>
            <p className={styles.formEyebrow}>Panel de ofertas</p>
            <h2 id="offers-panel-title" className={styles.pricingTitle}>
              <FaPercent aria-hidden="true" /> Ofertas del catálogo
            </h2>
            <p className={styles.pricingSubtitle}>
              Selecciona uno o varios vestidos de la galería y aplícales un descuento en porcentaje.
              En la tienda se mostrará el precio anterior tachado y el rebajado en rojo. Los cambios
              quedan pendientes hasta pulsar <strong>Publicar cambios</strong>.
            </p>
          </div>
          <button
            type="button"
            className={styles.iconButton}
            onClick={onClose}
            title="Cerrar panel de ofertas"
            aria-label="Cerrar panel de ofertas"
          >
            <FaTimes aria-hidden="true" />
          </button>
        </header>

        {notice && (
          <div
            className={`${styles.notice} ${noticeClass} ${styles.pricingNotice}`}
            role="status"
            aria-live="polite"
          >
            {notice.kind === 'error' ? (
              <FaExclamationTriangle aria-hidden="true" />
            ) : notice.kind === 'success' ? (
              <FaCheckCircle aria-hidden="true" />
            ) : (
              <FaInfoCircle aria-hidden="true" />
            )}
            <div className={styles.noticeText}>{notice.message}</div>
            <button
              type="button"
              className={styles.noticeClose}
              onClick={onDismissNotice}
              aria-label="Cerrar aviso"
            >
              ×
            </button>
          </div>
        )}

        {!pricing.showPrices && (
          <div className={`${styles.notice} ${styles.noticeInfo} ${styles.pricingNotice}`}>
            <FaInfoCircle aria-hidden="true" />
            <div className={styles.noticeText}>
              El catálogo está en modo «Sin precios»: las ofertas se guardan, pero la tienda no
              mostrará importes hasta que vuelvas a mostrar los precios en el panel de Precios.
            </div>
          </div>
        )}

        <div className={styles.offersBody}>
          <div className={styles.offersToolbar}>
            <div className={styles.offersToolbarTop}>
              <div className={styles.offersSearch}>
                <div className={styles.searchWrap}>
                  <FaSearch className={styles.searchIcon} aria-hidden="true" />
                  <input
                    className={styles.searchInput}
                    type="search"
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    placeholder="Buscar vestido por nombre, ID, slug…"
                    aria-label="Buscar vestido en la galería de ofertas"
                  />
                </div>
              </div>
              <div className={styles.offersSelectActions}>
                <button
                  type="button"
                  className={styles.secondaryButton}
                  onClick={toggleSelectAllVisible}
                  disabled={filteredDrafts.length === 0 || publishing}
                >
                  {allVisibleSelected ? 'Quitar selección' : 'Seleccionar todos'}
                </button>
                <button
                  type="button"
                  className={styles.secondaryButton}
                  onClick={() => setSelectedKeys(new Set())}
                  disabled={selectedDrafts.length === 0 || publishing}
                >
                  Limpiar
                </button>
              </div>
            </div>

            <form className={styles.offersDiscountBar} onSubmit={handleApplyDiscount}>
              <span className={styles.offersSelectionInfo}>
                {selectedDrafts.length > 0
                  ? `${selectedDrafts.length} producto(s) seleccionado(s)`
                  : 'Toca los vestidos de la galería para marcarlos'}
              </span>
              <div className={styles.offersDiscountControls}>
                <label htmlFor="offers-discount-percent" className={styles.label}>
                  Descuento
                </label>
                <div className={styles.offersPercentWrap}>
                  <input
                    id="offers-discount-percent"
                    className={styles.input}
                    type="text"
                    inputMode="decimal"
                    value={discountInput}
                    onChange={(event) => setDiscountInput(event.target.value)}
                    placeholder="20"
                    autoComplete="off"
                  />
                  <span aria-hidden="true">%</span>
                </div>
                <button
                  type="submit"
                  className={styles.primaryButton}
                  disabled={selectedDrafts.length === 0 || publishing}
                >
                  <FaPercent aria-hidden="true" /> Aplicar descuento
                </button>
                <button
                  type="button"
                  className={styles.secondaryButton}
                  onClick={handleRemoveDiscount}
                  disabled={selectedDrafts.length === 0 || publishing}
                >
                  <FaUndoAlt aria-hidden="true" /> Quitar descuento
                </button>
              </div>
              {discountError && (
                <p className={styles.pricingFormError} role="alert">
                  {discountError}
                </p>
              )}
            </form>
          </div>

          <div className={styles.offersGallery}>
            {filteredDrafts.length === 0 ? (
              <p className={styles.pricingEmpty}>No hay productos que coincidan con la búsqueda.</p>
            ) : (
              filteredDrafts.map((draft) => {
                const productId = draft.fields.id.trim()
                const thumb = firstImageSource(draft.images)
                const selected = selectedKeys.has(draft.key)
                const offerPercent = /^\d+$/.test(productId)
                  ? getOfferPercent(pricing, productId)
                  : null
                const basePrice = parsePriceText(draft.fields.price)
                const listPrice = Number.isFinite(basePrice)
                  ? resolveListPrice(basePrice, activeList, productId)
                  : Number.NaN
                const finalPrice =
                  offerPercent !== null && Number.isFinite(listPrice)
                    ? resolveOfferPrice(listPrice, offerPercent)
                    : listPrice
                const soldOut = normalizeEstado(draft.fields.estado) === 'Agotado'

                return (
                  <button
                    key={draft.key}
                    type="button"
                    className={`${styles.offerCard} ${selected ? styles.offerCardSelected : ''}`}
                    onClick={() => toggleSelected(draft.key)}
                    aria-pressed={selected}
                    aria-label={`${selected ? 'Quitar de la selección' : 'Seleccionar'} ${
                      draft.fields.name.trim() || `producto ${productId || ''}`
                    }`}
                  >
                    <span className={styles.offerImageWrap}>
                      {thumb ? (
                        <img src={thumb} alt="" loading="lazy" />
                      ) : (
                        <span className={styles.offerImageEmpty}>—</span>
                      )}
                      <span className={styles.offerCheck} aria-hidden="true">
                        {selected && <FaCheck />}
                      </span>
                      {offerPercent !== null && (
                        <span className={styles.offerBadge}>-{offerPercent}%</span>
                      )}
                    </span>
                    <span className={styles.offerInfo}>
                      <span className={styles.offerName}>
                        {draft.fields.name.trim() || '(Sin nombre)'}
                      </span>
                      <span className={styles.offerMeta}>
                        #{productId || '?'}
                        {soldOut ? ' · Agotado' : ''}
                      </span>
                      {Number.isFinite(listPrice) && (
                        <span className={styles.offerPriceRow}>
                          {offerPercent !== null && Number.isFinite(finalPrice) ? (
                            <>
                              <span className={styles.offerPriceOld}>
                                {formatPrice(listPrice)}
                              </span>
                              <span className={styles.offerPriceNew}>
                                {formatPrice(finalPrice)}
                              </span>
                            </>
                          ) : (
                            <span className={styles.offerPrice}>{formatPrice(listPrice)}</span>
                          )}
                        </span>
                      )}
                    </span>
                  </button>
                )
              })
            )}
          </div>
        </div>

        <footer className={styles.pricingFooter}>
          <p className={styles.pricingFooterInfo}>
            {publishing && publishProgress
              ? publishProgress
              : `${drafts.length} producto(s) · ${offerCount} con oferta · ${
                  pricing.showPrices
                    ? `precios con la lista «${activeList.name}»`
                    : 'catálogo sin precios'
                }`}
          </p>
          <div className={styles.pricingFooterActions}>
            <button
              type="button"
              className={styles.secondaryButton}
              onClick={onClose}
              disabled={publishing}
            >
              Cerrar
            </button>
            <button
              type="button"
              className={styles.primaryButton}
              onClick={() => {
                setSelectedKeys(new Set())
                onPublish()
              }}
              disabled={!hasChanges || publishing}
            >
              <FaCheck aria-hidden="true" />
              {publishing ? 'Publicando…' : hasChanges ? 'Publicar cambios' : 'Sin cambios'}
            </button>
          </div>
        </footer>
      </div>
    </div>
  )
}

export default OffersPanel
