import { useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import {
  FaCheck,
  FaCheckCircle,
  FaEdit,
  FaExclamationTriangle,
  FaEye,
  FaEyeSlash,
  FaInfoCircle,
  FaPlus,
  FaSearch,
  FaTag,
  FaTrash,
  FaUndoAlt,
  FaTimes,
} from 'react-icons/fa'
import type { PriceList, PricingConfig } from '../../types/Precios'
import type { DraftProduct, Notice, NoticeKind } from './types'
import { firstImageSource } from './draftUtils'
import {
  describePriceList,
  formatPrice,
  getActivePriceList,
  parsePriceText,
  resolveListPrice,
  roundPrice,
  STANDARD_LIST_ID,
} from '../../utils/precios'
import styles from './Admin.module.css'

type Props = {
  drafts: DraftProduct[]
  pricing: PricingConfig
  onChangePricing: (next: PricingConfig) => void
  onStandardPriceChange: (draftKey: string, value: string) => void
  onClose: () => void
  onPublish: () => void
  publishing: boolean
  hasChanges: boolean
  notice: Notice | null
  notify: (kind: NoticeKind, message: string) => void
  onDismissNotice: () => void
  publishProgress: string
}

type Direction = 'up' | 'down'

function makeListId(): string {
  return `lista-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
}

function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
}

function parsePercentForm(value: string, direction: Direction): { percent: number; error: string } {
  const parsed = parsePriceText(value)
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return { percent: Number.NaN, error: 'Escribe un porcentaje mayor a 0.' }
  }
  if (parsed > 1000) {
    return { percent: Number.NaN, error: 'El porcentaje no puede superar 1000%.' }
  }
  if (direction === 'down' && parsed >= 100) {
    return { percent: Number.NaN, error: 'Para disminuir, usa un porcentaje menor a 100%.' }
  }
  return { percent: direction === 'down' ? -parsed : parsed, error: '' }
}

function PricingPanel({
  drafts,
  pricing,
  onChangePricing,
  onStandardPriceChange,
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
  const [editingListId, setEditingListId] = useState(activeList.id)
  const editingList = pricing.lists.find((list) => list.id === editingListId) ?? activeList

  const [search, setSearch] = useState('')
  const [inputOverrides, setInputOverrides] = useState<Record<string, string>>({})

  const [createOpen, setCreateOpen] = useState(false)
  const [newName, setNewName] = useState('')
  const [newDirection, setNewDirection] = useState<Direction>('up')
  const [newPercent, setNewPercent] = useState('5')
  const [createError, setCreateError] = useState('')

  const [metaEditId, setMetaEditId] = useState<string | null>(null)
  const [metaName, setMetaName] = useState('')
  const [metaDirection, setMetaDirection] = useState<Direction>('up')
  const [metaPercent, setMetaPercent] = useState('')
  const [metaError, setMetaError] = useState('')

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onClose])

  const filteredDrafts = useMemo(() => {
    const terms = normalizeText(search).split(/\s+/).filter(Boolean)
    if (terms.length === 0) return drafts
    return drafts.filter((draft) => {
      const haystack = normalizeText(
        `${draft.fields.id} ${draft.fields.name} ${draft.fields.slug}`,
      )
      return terms.every((term) => haystack.includes(term))
    })
  }, [drafts, search])

  const updateList = (listId: string, updater: (list: PriceList) => PriceList) => {
    onChangePricing({
      ...pricing,
      lists: pricing.lists.map((list) => (list.id === listId ? updater(list) : list)),
    })
  }

  const clearInputOverridesForList = (listId: string) => {
    setInputOverrides((previous) =>
      Object.fromEntries(
        Object.entries(previous).filter(([key]) => !key.startsWith(`${listId}:`)),
      ),
    )
  }

  const handleCreateList = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const name = newName.trim()
    if (!name) {
      setCreateError('Escribe un nombre para la lista de precios.')
      return
    }
    if (pricing.lists.some((list) => normalizeText(list.name.trim()) === normalizeText(name))) {
      setCreateError('Ya existe una lista de precios con ese nombre.')
      return
    }
    const { percent, error } = parsePercentForm(newPercent, newDirection)
    if (error) {
      setCreateError(error)
      return
    }

    const nextList: PriceList = {
      id: makeListId(),
      name,
      percent,
      isStandard: false,
      overrides: {},
    }
    onChangePricing({
      ...pricing,
      lists: [...pricing.lists, nextList],
    })
    setEditingListId(nextList.id)
    setCreateOpen(false)
    setNewName('')
    setNewDirection('up')
    setNewPercent('5')
    setCreateError('')
    notify(
      'info',
      `Lista "${name}" creada con un ajuste de ${percent > 0 ? '+' : ''}${percent}%. No se aplicó automáticamente al catálogo: revísala, pulsa "Aplicar" si quieres usarla y luego "Publicar cambios".`,
    )
  }

  const handleApplyList = (list: PriceList) => {
    if (list.id === pricing.activeListId && pricing.showPrices) return
    const wasHidden = !pricing.showPrices
    onChangePricing({ ...pricing, activeListId: list.id, showPrices: true })
    notify(
      'success',
      `Lista "${list.name}" seleccionada para el catálogo${wasHidden ? ' (se volverán a mostrar los precios)' : ''}. Pulsa "Publicar cambios" para aplicar los precios en la tienda.`,
    )
  }

  const handleSetShowPrices = (next: boolean) => {
    if (next === pricing.showPrices) return
    onChangePricing({ ...pricing, showPrices: next })
    notify(
      next ? 'success' : 'info',
      next
        ? `Se volverán a mostrar los precios de la lista «${activeList.name}» en la tienda. Pulsa "Publicar cambios" para aplicarlo.`
        : 'Modo «Sin precios» activado: la tienda pública no mostrará ningún precio (ni en tarjetas ni en el detalle). Pulsa "Publicar cambios" para aplicarlo.',
    )
  }

  const handleDeleteList = (list: PriceList) => {
    if (list.isStandard) return
    const isActive = pricing.activeListId === list.id
    const manualCount = Object.keys(list.overrides).length
    const message = [
      `¿Eliminar la lista de precios "${list.name}"?`,
      manualCount > 0 ? `Se perderán ${manualCount} precio(s) editado(s) manualmente en esa lista.` : '',
      isActive ? 'Como es la lista aplicada al catálogo, se volverá a usar "Estándar".' : '',
    ]
      .filter(Boolean)
      .join('\n\n')
    if (!window.confirm(message)) return

    const nextActiveId = isActive ? STANDARD_LIST_ID : pricing.activeListId
    onChangePricing({
      ...pricing,
      activeListId: nextActiveId,
      lists: pricing.lists.filter((item) => item.id !== list.id),
    })
    if (editingListId === list.id) setEditingListId(nextActiveId)
    if (metaEditId === list.id) setMetaEditId(null)
    clearInputOverridesForList(list.id)
    notify(
      'info',
      isActive
        ? `Lista "${list.name}" eliminada. El catálogo vuelve a usar los precios estándar; pulsa "Publicar cambios".`
        : `Lista "${list.name}" eliminada.`,
    )
  }

  const startEditMeta = (list: PriceList) => {
    if (list.isStandard) return
    setMetaEditId(list.id)
    setMetaName(list.name)
    setMetaDirection(list.percent < 0 ? 'down' : 'up')
    setMetaPercent(String(Math.abs(list.percent)))
    setMetaError('')
    setCreateOpen(false)
  }

  const handleSaveMeta = (event: FormEvent<HTMLFormElement>, list: PriceList) => {
    event.preventDefault()
    const name = metaName.trim()
    if (!name) {
      setMetaError('Escribe un nombre para la lista de precios.')
      return
    }
    if (
      pricing.lists.some(
        (item) =>
          item.id !== list.id && normalizeText(item.name.trim()) === normalizeText(name),
      )
    ) {
      setMetaError('Ya existe una lista de precios con ese nombre.')
      return
    }
    const { percent, error } = parsePercentForm(metaPercent, metaDirection)
    if (error) {
      setMetaError(error)
      return
    }

    const percentChanged = Math.abs(percent - list.percent) > 1e-9
    const manualCount = Object.keys(list.overrides).length
    if (
      percentChanged &&
      manualCount > 0 &&
      !window.confirm(
        `Cambiar el porcentaje de "${list.name}" restablecerá sus ${manualCount} precio(s) editado(s) manualmente. ¿Continuar?`,
      )
    ) {
      return
    }

    updateList(list.id, (current) => ({
      ...current,
      name,
      percent,
      overrides: percentChanged ? {} : current.overrides,
    }))
    if (percentChanged) clearInputOverridesForList(list.id)
    setMetaEditId(null)
    setMetaError('')
    notify(
      'success',
      percentChanged
        ? `Lista "${name}" actualizada con un ajuste de ${percent > 0 ? '+' : ''}${percent}%.`
        : `Lista renombrada a "${name}".`,
    )
  }

  const handleResetManualPrices = (list: PriceList) => {
    const manualCount = Object.keys(list.overrides).length
    if (list.isStandard || manualCount === 0) return
    if (
      !window.confirm(
        `¿Quitar los ${manualCount} precio(s) editados manualmente en "${list.name}" y volver al ajuste de ${list.percent > 0 ? '+' : ''}${list.percent}%?`,
      )
    ) {
      return
    }
    updateList(list.id, (current) => ({ ...current, overrides: {} }))
    clearInputOverridesForList(list.id)
    notify('info', `Precios manuales de "${list.name}" restablecidos.`)
  }

  const handleCustomPriceChange = (draft: DraftProduct, list: PriceList, raw: string) => {
    const inputKey = `${list.id}:${draft.key}`
    setInputOverrides((previous) => ({ ...previous, [inputKey]: raw }))
    const productId = draft.fields.id.trim()
    if (!/^\d+$/.test(productId)) return
    const parsed = parsePriceText(raw)
    if (raw.trim() === '' || !Number.isFinite(parsed) || parsed < 0) return
    updateList(list.id, (current) => ({
      ...current,
      overrides: { ...current.overrides, [productId]: roundPrice(parsed) },
    }))
  }

  const handleCustomPriceBlur = (draft: DraftProduct, list: PriceList) => {
    const inputKey = `${list.id}:${draft.key}`
    setInputOverrides((previous) => {
      if (!(inputKey in previous)) return previous
      const next = { ...previous }
      delete next[inputKey]
      return next
    })
  }

  const handleResetProductPrice = (draft: DraftProduct, list: PriceList) => {
    const productId = draft.fields.id.trim()
    if (!/^\d+$/.test(productId)) return
    updateList(list.id, (current) => {
      const overrides = { ...current.overrides }
      delete overrides[productId]
      return { ...current, overrides }
    })
    const inputKey = `${list.id}:${draft.key}`
    setInputOverrides((previous) => {
      if (!(inputKey in previous)) return previous
      const next = { ...previous }
      delete next[inputKey]
      return next
    })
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
        className={styles.pricingPanel}
        role="dialog"
        aria-modal="true"
        aria-labelledby="pricing-panel-title"
      >
        <header className={styles.pricingHeader}>
          <div className={styles.pricingHeaderText}>
            <p className={styles.formEyebrow}>Panel de precios</p>
            <h2 id="pricing-panel-title" className={styles.pricingTitle}>
              <FaTag aria-hidden="true" /> Precios del catálogo
            </h2>
            <p className={styles.pricingSubtitle}>
              Crea listas de precios por porcentaje, edita cualquier precio individualmente y elige
              cuál se muestra en la tienda. Los cambios quedan pendientes hasta pulsar{' '}
              <strong>Publicar cambios</strong>.
            </p>
          </div>
          <button
            type="button"
            className={styles.iconButton}
            onClick={onClose}
            title="Cerrar panel de precios"
            aria-label="Cerrar panel de precios"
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

        <div className={styles.pricingBody}>
          <aside className={styles.pricingSidebar}>
            <div className={styles.pricingSidebarHead}>
              <h3 className={styles.pricingSectionTitle}>Listas de precios</h3>
              <button
                type="button"
                className={styles.secondaryButton}
                onClick={() => {
                  setCreateOpen((previous) => !previous)
                  setCreateError('')
                  setMetaEditId(null)
                }}
                disabled={publishing}
              >
                <FaPlus aria-hidden="true" /> Crear precio
              </button>
            </div>

            {createOpen && (
              <form className={styles.pricingForm} onSubmit={handleCreateList}>
                <div className={styles.pricingFormField}>
                  <label htmlFor="pricing-new-name" className={styles.label}>
                    Nombre de la lista
                  </label>
                  <input
                    id="pricing-new-name"
                    className={styles.input}
                    type="text"
                    value={newName}
                    onChange={(event) => setNewName(event.target.value)}
                    placeholder="Fin de año"
                    autoComplete="off"
                  />
                </div>
                <div className={styles.pricingFormRow}>
                  <div className={styles.pricingFormField}>
                    <label htmlFor="pricing-new-direction" className={styles.label}>
                      Ajuste
                    </label>
                    <select
                      id="pricing-new-direction"
                      className={styles.bulkSelect}
                      value={newDirection}
                      onChange={(event) => setNewDirection(event.target.value as Direction)}
                    >
                      <option value="up">Aumentar (+)</option>
                      <option value="down">Disminuir (-)</option>
                    </select>
                  </div>
                  <div className={styles.pricingFormField}>
                    <label htmlFor="pricing-new-percent" className={styles.label}>
                      Porcentaje
                    </label>
                    <div className={styles.pricingPercentWrap}>
                      <input
                        id="pricing-new-percent"
                        className={styles.input}
                        type="text"
                        inputMode="decimal"
                        value={newPercent}
                        onChange={(event) => setNewPercent(event.target.value)}
                        placeholder="5"
                        autoComplete="off"
                      />
                      <span aria-hidden="true">%</span>
                    </div>
                  </div>
                </div>
                <small className={styles.hint}>
                  Se calcula sobre el precio estándar de todos los vestidos y se redondea a 2
                  decimales. La lista nueva no se aplica sola al catálogo.
                </small>
                {createError && (
                  <p className={styles.pricingFormError} role="alert">
                    {createError}
                  </p>
                )}
                <div className={styles.pricingFormActions}>
                  <button type="submit" className={styles.primaryButton} disabled={publishing}>
                    <FaCheck aria-hidden="true" /> Crear lista
                  </button>
                  <button
                    type="button"
                    className={styles.secondaryButton}
                    onClick={() => {
                      setCreateOpen(false)
                      setCreateError('')
                    }}
                  >
                    Cancelar
                  </button>
                </div>
              </form>
            )}

            <div className={styles.pricingListCards}>
              <div
                className={`${styles.pricingListCard} ${
                  !pricing.showPrices ? styles.pricingNoPricesCardActive : ''
                }`}
              >
                <div className={styles.pricingListTop}>
                  <div className={styles.pricingListText}>
                    <p className={styles.pricingListName}>Sin precios</p>
                    <p className={styles.pricingListMeta}>
                      No se muestra ningún precio en la tienda pública.
                    </p>
                  </div>
                  {!pricing.showPrices && (
                    <span className={styles.pricingBadgeActive}>En catálogo</span>
                  )}
                </div>
                <div className={styles.pricingListActions}>
                  {pricing.showPrices ? (
                    <button
                      type="button"
                      className={styles.pricingActionButton}
                      onClick={() => handleSetShowPrices(false)}
                      disabled={publishing}
                    >
                      <FaEyeSlash aria-hidden="true" /> Poner sin precios
                    </button>
                  ) : (
                    <button
                      type="button"
                      className={styles.pricingApplyButton}
                      onClick={() => handleSetShowPrices(true)}
                      disabled={publishing}
                    >
                      <FaEye aria-hidden="true" /> Volver a mostrar precios
                    </button>
                  )}
                </div>
              </div>

              {pricing.lists.map((list) => {
                const isEditing = list.id === editingList.id
                const isActive = list.id === pricing.activeListId
                const manualCount = Object.keys(list.overrides).length
                return (
                  <div
                    key={list.id}
                    className={`${styles.pricingListCard} ${
                      isEditing ? styles.pricingListCardEditing : ''
                    }`}
                  >
                    <div className={styles.pricingListTop}>
                      <div className={styles.pricingListText}>
                        <p className={styles.pricingListName}>{list.name}</p>
                        <p className={styles.pricingListMeta}>
                          {describePriceList(list)}
                          {manualCount > 0 ? ` · ${manualCount} precio(s) manual(es)` : ''}
                        </p>
                      </div>
                      {isActive && pricing.showPrices && (
                        <span className={styles.pricingBadgeActive}>En catálogo</span>
                      )}
                    </div>

                    {metaEditId === list.id ? (
                      <form
                        className={styles.pricingForm}
                        onSubmit={(event) => handleSaveMeta(event, list)}
                      >
                        <div className={styles.pricingFormField}>
                          <label htmlFor={`pricing-edit-name-${list.id}`} className={styles.label}>
                            Nombre
                          </label>
                          <input
                            id={`pricing-edit-name-${list.id}`}
                            className={styles.input}
                            type="text"
                            value={metaName}
                            onChange={(event) => setMetaName(event.target.value)}
                            autoComplete="off"
                          />
                        </div>
                        <div className={styles.pricingFormRow}>
                          <div className={styles.pricingFormField}>
                            <label
                              htmlFor={`pricing-edit-direction-${list.id}`}
                              className={styles.label}
                            >
                              Ajuste
                            </label>
                            <select
                              id={`pricing-edit-direction-${list.id}`}
                              className={styles.bulkSelect}
                              value={metaDirection}
                              onChange={(event) =>
                                setMetaDirection(event.target.value as Direction)
                              }
                            >
                              <option value="up">Aumentar (+)</option>
                              <option value="down">Disminuir (-)</option>
                            </select>
                          </div>
                          <div className={styles.pricingFormField}>
                            <label
                              htmlFor={`pricing-edit-percent-${list.id}`}
                              className={styles.label}
                            >
                              Porcentaje
                            </label>
                            <div className={styles.pricingPercentWrap}>
                              <input
                                id={`pricing-edit-percent-${list.id}`}
                                className={styles.input}
                                type="text"
                                inputMode="decimal"
                                value={metaPercent}
                                onChange={(event) => setMetaPercent(event.target.value)}
                                autoComplete="off"
                              />
                              <span aria-hidden="true">%</span>
                            </div>
                          </div>
                        </div>
                        {manualCount > 0 && (
                          <small className={styles.hint}>
                            Si cambias el porcentaje se quitarán los precios editados manualmente.
                          </small>
                        )}
                        {metaError && (
                          <p className={styles.pricingFormError} role="alert">
                            {metaError}
                          </p>
                        )}
                        <div className={styles.pricingFormActions}>
                          <button
                            type="submit"
                            className={styles.primaryButton}
                            disabled={publishing}
                          >
                            <FaCheck aria-hidden="true" /> Guardar
                          </button>
                          <button
                            type="button"
                            className={styles.secondaryButton}
                            onClick={() => {
                              setMetaEditId(null)
                              setMetaError('')
                            }}
                          >
                            Cancelar
                          </button>
                        </div>
                      </form>
                    ) : (
                      <div className={styles.pricingListActions}>
                        <button
                          type="button"
                          className={styles.pricingActionButton}
                          onClick={() => setEditingListId(list.id)}
                          disabled={isEditing}
                          title={
                            isEditing
                              ? 'Esta lista se está mostrando en la tabla'
                              : 'Ver y editar los precios de los productos en esta lista'
                          }
                        >
                          {isEditing ? 'Mostrando precios' : 'Editar precios'}
                        </button>
                        {!isActive || !pricing.showPrices ? (
                          <button
                            type="button"
                            className={styles.pricingApplyButton}
                            onClick={() => handleApplyList(list)}
                            disabled={publishing}
                          >
                            <FaCheck aria-hidden="true" /> Aplicar
                          </button>
                        ) : null}
                        {!list.isStandard && (
                          <>
                            <button
                              type="button"
                              className={styles.miniButton}
                              onClick={() => startEditMeta(list)}
                              title="Actualizar nombre o porcentaje de la lista"
                              aria-label={`Actualizar lista ${list.name}`}
                              disabled={publishing}
                            >
                              <FaEdit aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              className={`${styles.miniButton} ${styles.pricingDeleteButton}`}
                              onClick={() => handleDeleteList(list)}
                              title="Eliminar lista de precios"
                              aria-label={`Eliminar lista ${list.name}`}
                              disabled={publishing}
                            >
                              <FaTrash aria-hidden="true" />
                            </button>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          </aside>

          <section className={styles.pricingMain}>
            <div className={styles.pricingTableCard}>
              <div className={styles.pricingTableHeader}>
                <div className={styles.pricingTableTitleWrap}>
                  <h3 className={styles.pricingSectionTitle}>
                    Precios de «{editingList.name}»
                  </h3>
                  <p className={styles.pricingTableHint}>
                    {editingList.id === pricing.activeListId
                      ? pricing.showPrices
                        ? 'Esta es la lista seleccionada para mostrarse en la tienda.'
                        : 'Esta lista está seleccionada, pero el catálogo está en modo «Sin precios»: no se muestra ningún importe.'
                      : 'Esta lista no está aplicada al catálogo; puedes editarla o pulsar «Aplicar».'}
                    {editingList.isStandard
                      ? ' Editar aquí un precio cambia el precio estándar del producto.'
                      : ' Los precios editados a mano quedan marcados como «Manual».'}
                  </p>
                </div>
                <div className={styles.pricingTableTools}>
                  {!editingList.isStandard && Object.keys(editingList.overrides).length > 0 && (
                    <button
                      type="button"
                      className={styles.secondaryButton}
                      onClick={() => handleResetManualPrices(editingList)}
                      disabled={publishing}
                      title="Quitar todos los precios editados a mano de esta lista"
                    >
                      <FaUndoAlt aria-hidden="true" /> Restablecer manuales
                    </button>
                  )}
                  <div className={styles.searchWrap}>
                    <FaSearch className={styles.searchIcon} aria-hidden="true" />
                    <input
                      className={styles.searchInput}
                      type="search"
                      value={search}
                      onChange={(event) => setSearch(event.target.value)}
                      placeholder="Buscar vestido por título, ID o slug…"
                      aria-label="Buscar vestido en la tabla de precios"
                    />
                  </div>
                </div>
              </div>

              <div className={styles.pricingTableScroll}>
                {filteredDrafts.length === 0 ? (
                  <p className={styles.pricingEmpty}>
                    No hay productos que coincidan con la búsqueda.
                  </p>
                ) : (
                  <table className={styles.pricingTable}>
                    <thead>
                      <tr>
                        <th>Vestido</th>
                        {!editingList.isStandard && <th>Precio estándar</th>}
                        <th>
                          {editingList.isStandard
                            ? 'Precio estándar (editable)'
                            : `Precio en «${editingList.name}»`}
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredDrafts.map((draft) => {
                        const thumb = firstImageSource(draft.images)
                        const productId = draft.fields.id.trim()
                        const basePrice = parsePriceText(draft.fields.price)
                        const effectivePrice = editingList.isStandard
                          ? basePrice
                          : resolveListPrice(basePrice, editingList, productId)
                        const inputKey = `${editingList.id}:${draft.key}`
                        const localOverride = inputOverrides[inputKey]
                        const customValue =
                          localOverride ??
                          (Number.isFinite(effectivePrice) ? String(effectivePrice) : '')
                        const hasManualOverride =
                          !editingList.isStandard &&
                          Object.prototype.hasOwnProperty.call(editingList.overrides, productId)

                        return (
                          <tr key={draft.key} className={styles.pricingRow}>
                            <td className={styles.pricingProductTd}>
                              <div className={styles.pricingProductCell}>
                                <span className={styles.pricingThumb}>
                                  {thumb ? <img src={thumb} alt="" loading="lazy" /> : <span>—</span>}
                                </span>
                                <span className={styles.pricingProductText}>
                                  <span className={styles.pricingProductName}>
                                    {draft.fields.name.trim() || '(Sin nombre)'}
                                  </span>
                                  <span className={styles.pricingProductMeta}>
                                    #{productId || '?'}
                                    {draft.fields.slug.trim()
                                      ? ` · ${draft.fields.slug.trim()}`
                                      : ''}
                                  </span>
                                </span>
                              </div>
                            </td>
                            {!editingList.isStandard && (
                              <td className={styles.pricingBasePrice} data-label="Precio estándar">
                                {Number.isFinite(basePrice) ? formatPrice(basePrice) : '—'}
                              </td>
                            )}
                            <td
                              data-label={
                                editingList.isStandard
                                  ? 'Precio estándar editable'
                                  : `Precio en «${editingList.name}»`
                              }
                            >
                              <div className={styles.pricingPriceEditor}>
                                <span className={styles.pricingCurrency}>Bs</span>
                                <input
                                  className={styles.pricingPriceInput}
                                  type="text"
                                  inputMode="decimal"
                                  value={
                                    editingList.isStandard ? draft.fields.price : customValue
                                  }
                                  onChange={(event) => {
                                    if (editingList.isStandard) {
                                      onStandardPriceChange(draft.key, event.target.value)
                                    } else {
                                      handleCustomPriceChange(
                                        draft,
                                        editingList,
                                        event.target.value,
                                      )
                                    }
                                  }}
                                  onBlur={() => {
                                    if (!editingList.isStandard) {
                                      handleCustomPriceBlur(draft, editingList)
                                    }
                                  }}
                                  aria-label={`Precio de ${
                                    draft.fields.name.trim() || `producto ${productId || '?'}`
                                  } en la lista ${editingList.name}`}
                                  autoComplete="off"
                                />
                                {hasManualOverride && (
                                  <span className={styles.pricingManualTag}>Manual</span>
                                )}
                                {hasManualOverride && (
                                  <button
                                    type="button"
                                    className={styles.pricingResetButton}
                                    onClick={() => handleResetProductPrice(draft, editingList)}
                                    title="Volver al precio calculado por el porcentaje"
                                    aria-label={`Restablecer precio de ${
                                      draft.fields.name.trim() || `producto ${productId || '?'}`
                                    }`}
                                  >
                                    <FaUndoAlt aria-hidden="true" />
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          </section>
        </div>

        <footer className={styles.pricingFooter}>
          <p className={styles.pricingFooterInfo}>
            {publishing && publishProgress
              ? publishProgress
              : `${drafts.length} producto(s) · ${
                  pricing.showPrices
                    ? `Lista seleccionada para el catálogo: «${activeList.name}»`
                    : 'Catálogo sin precios (no se muestra ningún importe)'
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
              onClick={onPublish}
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

export default PricingPanel
