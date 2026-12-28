import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import {
  FaBoxOpen,
  FaCheckCircle,
  FaClock,
  FaCloudUploadAlt,
  FaExclamationTriangle,
  FaExchangeAlt,
  FaEye,
  FaEyeSlash,
  FaInfoCircle,
  FaLock,
  FaPercent,
  FaPlus,
  FaSearch,
  FaSignOutAlt,
  FaSyncAlt,
  FaTag,
  FaTimes,
  FaTrash,
} from 'react-icons/fa'
import type { PricingConfig } from '../../types/Precios'
import type { Vestido } from '../../types/Vestidos'
import type {
  DraftFields,
  DraftProduct,
  ImageItem,
  Notice,
  NoticeKind,
  ProductSuggestions,
} from './types'
import type { CatalogPayload } from './api'
import {
  ApiError,
  fetchCatalog,
  getSession,
  login,
  logout,
  saveCatalog,
  uploadImage,
} from './api'
import {
  buildSuggestions,
  collectDuplicateSlugs,
  createEmptyDraft,
  draftFromVestido,
  draftMatchesQuery,
  firstImageSource,
  nextProductId,
  normalizeEstado,
  revokePendingImages,
  toVestido,
  validateDraft,
} from './draftUtils'
import { deleteSavedDraft, listSavedDrafts, saveDraftToStorage } from './draftStorage'
import ProductForm from './ProductForm'
import PricingPanel from './PricingPanel'
import OffersPanel from './OffersPanel'
import { isVoiceSupported } from './useVoiceInput'
import { createDefaultPricing, getActivePriceList } from '../../utils/precios'
import styles from './Admin.module.css'

type AuthState = 'checking' | 'out' | 'in'

const EMPTY_SUGGESTIONS: ProductSuggestions = {
  categories: [],
  largos: [],
  tiposTela: [],
  mangas: [],
  cortes: [],
  colores: [],
  tonos: [],
}

function AdminIndex() {
  const [authState, setAuthState] = useState<AuthState>('checking')
  const [configured, setConfigured] = useState(true)
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [loginLoading, setLoginLoading] = useState(false)
  const [loginError, setLoginError] = useState('')

  const [drafts, setDrafts] = useState<DraftProduct[]>([])
  const [savedDrafts, setSavedDrafts] = useState<DraftProduct[]>([])
  const [suggestions, setSuggestions] = useState<ProductSuggestions>(EMPTY_SUGGESTIONS)
  const [selectedKey, setSelectedKey] = useState<string | null>(null)
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(() => new Set())
  const [bulkEstado, setBulkEstado] = useState('Disponible')
  const [search, setSearch] = useState('')
  const [listMode, setListMode] = useState<'search' | 'latest'>('search')
  const [latestCount, setLatestCount] = useState('10')
  const [queueSearch, setQueueSearch] = useState('')
  const [loadingCatalog, setLoadingCatalog] = useState(false)
  const [hasChanges, setHasChanges] = useState(false)
  const [publishing, setPublishing] = useState(false)
  const [publishProgress, setPublishProgress] = useState('')
  const [notice, setNotice] = useState<Notice | null>(null)
  const [pricing, setPricing] = useState<PricingConfig>(() => createDefaultPricing())
  const [pricingOpen, setPricingOpen] = useState(false)
  const [offersOpen, setOffersOpen] = useState(false)

  const draftsRef = useRef<DraftProduct[]>([])
  draftsRef.current = drafts
  const savedDraftsRef = useRef<DraftProduct[]>([])
  savedDraftsRef.current = savedDrafts
  const pricingRef = useRef<PricingConfig>(pricing)
  pricingRef.current = pricing
  const catalogRef = useRef<Vestido[]>([])
  const legacyDuplicateSlugsRef = useRef<Set<string>>(new Set())
  const selectAllRef = useRef<HTMLInputElement>(null)
  const vocabularyCacheRef = useRef<{
    length: number
    tags: string[][]
    materials: string[][]
    tagVocabulary: string[]
    materialVocabulary: string[]
  } | null>(null)

  const voiceSupported = isVoiceSupported()

  const notify = useCallback((kind: NoticeKind, message: string) => {
    setNotice({ kind, message })
  }, [])

  const clearSelection = useCallback(() => {
    setSelectedKeys(new Set())
  }, [])

  const expireSession = useCallback((message = 'Tu sesión expiró. Inicia sesión de nuevo.') => {
    revokePendingImages(draftsRef.current)
    setDrafts([])
    setSelectedKey(null)
    setSelectedKeys(new Set())
    setHasChanges(false)
    setSuggestions(EMPTY_SUGGESTIONS)
    setAuthState('out')
    setLoginError(message)
    setNotice(null)
    setPublishProgress('')
    setPricingOpen(false)
    setOffersOpen(false)
    const defaultPricing = createDefaultPricing()
    pricingRef.current = defaultPricing
    setPricing(defaultPricing)
  }, [])

  const applyCatalog = useCallback((data: CatalogPayload, selectId: number | null = null) => {
    const { products, pricing: nextPricing } = data
    catalogRef.current = products
    legacyDuplicateSlugsRef.current = collectDuplicateSlugs(products)
    pricingRef.current = nextPricing
    setPricing(nextPricing)
    revokePendingImages(draftsRef.current)
    const nextDrafts = products.map(draftFromVestido)
    setDrafts(nextDrafts)
    setSuggestions(buildSuggestions(products))
    setSelectedKey(
      selectId !== null
        ? nextDrafts.find((draft) => Number(draft.fields.id) === selectId)?.key ?? null
        : null,
    )
    setSelectedKeys(new Set())
    setHasChanges(false)
  }, [])

  useEffect(() => {
    let cancelled = false

    const boot = async () => {
      try {
        const session = await getSession()
        if (cancelled) return
        setConfigured(session.configured)
        if (!session.authenticated) {
          setAuthState('out')
          return
        }
        const catalog = await fetchCatalog()
        if (cancelled) return
        applyCatalog(catalog)
        setAuthState('in')
      } catch (error) {
        if (cancelled) return
        setAuthState('out')
        setLoginError(
          error instanceof Error && error.message
            ? error.message
            : 'No se pudo conectar con el servidor local del panel. Ejecuta npm run dev.',
        )
      }
    }

    void boot()
    return () => {
      cancelled = true
    }
  }, [applyCatalog])

  useEffect(() => {
    return () => {
      revokePendingImages(draftsRef.current)
      revokePendingImages(savedDraftsRef.current)
    }
  }, [])

  useEffect(() => {
    let cancelled = false

    void listSavedDrafts()
      .then((items) => {
        if (cancelled) return
        setSavedDrafts((previous) => {
          // Si el usuario ya guardó algo mientras se leía IndexedDB, no lo pisamos.
          if (previous.length > 0) return previous
          return items
        })
      })
      .catch(() => {
        // Sin IndexedDB el panel funciona igual; solo no hay borradores persistentes.
      })

    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    if (!hasChanges) return
    const handler = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', handler)
    return () => window.removeEventListener('beforeunload', handler)
  }, [hasChanges])

  const handleLogin = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (loginLoading) return
    setLoginLoading(true)
    setLoginError('')
    try {
      await login(username, password)
      const catalog = await fetchCatalog()
      applyCatalog(catalog)
      setPassword('')
      setShowPassword(false)
      setAuthState('in')
      setNotice(null)
    } catch (error) {
      if (error instanceof ApiError && error.status === 503) setConfigured(false)
      setLoginError(error instanceof Error ? error.message : 'No se pudo iniciar sesión.')
    } finally {
      setLoginLoading(false)
    }
  }

  const handleLogout = async () => {
    try {
      await logout()
    } catch {
      // Si la sesión ya no existe, igual limpiamos el estado local.
    }
    revokePendingImages(draftsRef.current)
    setDrafts([])
    setSelectedKey(null)
    setSelectedKeys(new Set())
    setHasChanges(false)
    setSuggestions(EMPTY_SUGGESTIONS)
    setNotice(null)
    setPassword('')
    setShowPassword(false)
    setLoginError('')
    setAuthState('out')
    setPricingOpen(false)
    setOffersOpen(false)
    const defaultPricing = createDefaultPricing()
    pricingRef.current = defaultPricing
    setPricing(defaultPricing)
  }

  const handlePricingChange = useCallback((next: PricingConfig) => {
    pricingRef.current = next
    setPricing(next)
    setHasChanges(true)
  }, [])

  const handleStandardPriceChange = useCallback((draftKey: string, value: string) => {
    setDrafts((previous) =>
      previous.map((draft) =>
        draft.key === draftKey
          ? { ...draft, fields: { ...draft.fields, price: value }, dirty: true }
          : draft,
      ),
    )
    setHasChanges(true)
  }, [])

  const handleNewProduct = () => {
    const draft = createEmptyDraft(nextProductId(draftsRef.current))
    setDrafts((previous) => [...previous, draft])
    setSelectedKey(draft.key)
    setHasChanges(true)
    setNotice(null)
  }

  const handleFieldsChange = (patch: Partial<DraftFields>) => {
    if (!selectedKey) return
    setDrafts((previous) =>
      previous.map((draft) =>
        draft.key === selectedKey
          ? { ...draft, fields: { ...draft.fields, ...patch }, dirty: true }
          : draft,
      ),
    )
    setHasChanges(true)
  }

  const handleImagesChange = (images: ImageItem[]) => {
    if (!selectedKey) return
    setDrafts((previous) =>
      previous.map((draft) =>
        draft.key === selectedKey ? { ...draft, images, dirty: true } : draft,
      ),
    )
    setHasChanges(true)
  }

  const handleSaveAndNew = () => {
    const current = draftsRef.current.find((draft) => draft.key === selectedKey)
    if (current) {
      const errors = validateDraft(current, draftsRef.current, legacyDuplicateSlugsRef.current)
      if (errors.length > 0) {
        setNotice({
          kind: 'error',
          message: `Completa el producto antes de crear el siguiente:\n${errors.join('\n')}`,
        })
        return
      }
    }
    const draft = createEmptyDraft(nextProductId(draftsRef.current))
    setDrafts((previous) => [...previous, draft])
    setSelectedKey(draft.key)
    setHasChanges(true)
    setNotice({
      kind: 'info',
      message:
        'Producto en la cola. Puedes añadir el siguiente; el anterior queda en la lista "Nuevos en cola" de la derecha para volver a editarlo. Al final pulsa "Publicar cambios".',
    })
  }

  const handleSaveDraft = async () => {
    if (publishing) return
    const current = draftsRef.current.find((draft) => draft.key === selectedKey)
    if (!current) return

    try {
      await saveDraftToStorage(current)
    } catch (error) {
      setNotice({
        kind: 'error',
        message: error instanceof Error ? error.message : 'No se pudo guardar el borrador.',
      })
      return
    }

    const original =
      current.originalId !== null
        ? catalogRef.current.find((product) => product.id === current.originalId)
        : undefined
    const restored = original ? draftFromVestido(original) : null
    const remaining = draftsRef.current.filter((draft) => draft.key !== current.key)
    const nextDrafts = restored ? [...remaining, restored] : remaining

    setDrafts(nextDrafts)
    setSavedDrafts((previous) => [
      { ...current, dirty: true },
      ...previous.filter((draft) => draft.key !== current.key),
    ])
    setSelectedKeys((previous) => {
      const next = new Set(previous)
      next.delete(current.key)
      return next
    })
    setSelectedKey(restored ? restored.key : null)
    setHasChanges(nextDrafts.some((draft) => draft.originalId === null || draft.dirty))
    setNotice({
      kind: 'success',
      message:
        'Borrador guardado en este navegador aunque esté incompleto. Está en «Borradores guardados» y sobrevive a recargas; ábrelo cuando quieras terminarlo y publicarlo.',
    })
  }

  const handleOpenSavedDraft = (key: string) => {
    const saved = savedDraftsRef.current.find((draft) => draft.key === key)
    if (!saved) return

    const existing =
      saved.originalId !== null
        ? draftsRef.current.find((draft) => draft.originalId === saved.originalId)
        : draftsRef.current.find((draft) => draft.key === saved.key)

    if (
      existing &&
      existing.dirty &&
      !window.confirm(
        'Ya tienes cambios sin publicar en este producto. ¿Reemplazarlos con el borrador guardado?',
      )
    ) {
      return
    }

    const reopened: DraftProduct = { ...saved, dirty: true }
    const nextDrafts = existing
      ? draftsRef.current.map((draft) => (draft.key === existing.key ? reopened : draft))
      : [...draftsRef.current, reopened]

    if (existing) revokePendingImages([existing])

    setDrafts(nextDrafts)
    setSavedDrafts((previous) => previous.filter((draft) => draft.key !== key))
    setSelectedKey(reopened.key)
    setHasChanges(true)
    setNotice({
      kind: 'info',
      message:
        'Borrador abierto en el editor. Revisa los datos y pulsa «Publicar cambios» cuando esté listo.',
    })
    void deleteSavedDraft(key).catch(() => {
      // Si no se pudo borrar del almacenamiento, reaparecerá al recargar; no bloquea la edición.
    })
  }

  const handleDeleteSavedDraft = (key: string) => {
    const target = savedDraftsRef.current.find((draft) => draft.key === key)
    if (!target) return
    const name = target.fields.name.trim() || 'este borrador'
    if (!window.confirm(`¿Eliminar el borrador guardado "${name}"?`)) return

    revokePendingImages([target])
    setSavedDrafts((previous) => previous.filter((draft) => draft.key !== key))
    setNotice({ kind: 'info', message: 'Borrador guardado eliminado.' })
    void deleteSavedDraft(key).catch((error) => {
      setNotice({
        kind: 'error',
        message:
          error instanceof Error
            ? error.message
            : 'No se pudo eliminar el borrador guardado del navegador.',
      })
    })
  }

  const handleToggleLatest = () => {
    if (listMode === 'latest' && !search.trim()) {
      setListMode('search')
      return
    }
    setSearch('')
    setListMode('latest')
  }

  const handleLatestCountChange = (value: string) => {
    setLatestCount(value)
    if (value.trim()) {
      setSearch('')
      setListMode('latest')
    }
  }

  const handleLatestPreset = (value: number) => {
    setLatestCount(String(value))
    setSearch('')
    setListMode('latest')
  }

  const handleDelete = () => {
    const draft = draftsRef.current.find((item) => item.key === selectedKey)
    if (!draft) return
    const name = draft.fields.name.trim() || 'este producto'
    const message =
      draft.originalId === null
        ? `¿Quitar el borrador "${name}"?`
        : `¿Eliminar "${name}" del catálogo? El cambio se aplicará cuando pulses "Publicar cambios".`
    if (!window.confirm(message)) return
    revokePendingImages([draft])
    setDrafts((previous) => previous.filter((item) => item.key !== draft.key))
    setSelectedKeys((previous) => {
      const next = new Set(previous)
      next.delete(draft.key)
      return next
    })
    setSelectedKey(null)
    setHasChanges(true)
    setNotice(null)
  }

  const toggleSelected = (key: string) => {
    setSelectedKeys((previous) => {
      const next = new Set(previous)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  const toggleSelectAllVisible = () => {
    const visibleKeys = filteredDrafts.map((draft) => draft.key)
    const allSelected =
      visibleKeys.length > 0 && visibleKeys.every((key) => selectedKeys.has(key))
    setSelectedKeys((previous) => {
      const next = new Set(previous)
      if (allSelected) visibleKeys.forEach((key) => next.delete(key))
      else visibleKeys.forEach((key) => next.add(key))
      return next
    })
  }

  const handleBulkDelete = () => {
    const targets = draftsRef.current.filter((draft) => selectedKeys.has(draft.key))
    if (targets.length === 0) return

    const newDrafts = targets.filter((draft) => draft.originalId === null).length
    const existing = targets.length - newDrafts
    const details = [
      existing > 0 ? `${existing} del catálogo se eliminarán al publicar.` : '',
      newDrafts > 0 ? `${newDrafts} borrador(es) nuevos se quitarán de la cola.` : '',
    ]
      .filter(Boolean)
      .join('\n')

    if (
      !window.confirm(
        `¿Eliminar ${targets.length} producto(s) marcados?${details ? `\n\n${details}` : ''}`,
      )
    ) {
      return
    }

    revokePendingImages(targets)
    const keys = new Set(targets.map((draft) => draft.key))
    setDrafts((previous) => previous.filter((draft) => !keys.has(draft.key)))
    if (selectedKey && keys.has(selectedKey)) setSelectedKey(null)
    clearSelection()
    setHasChanges(true)
    setNotice({
      kind: 'info',
      message: `${targets.length} producto(s) marcados para eliminar. Pulsa "Publicar cambios" para guardar el catálogo.`,
    })
  }

  const handleBulkEstado = () => {
    const targets = draftsRef.current.filter((draft) => selectedKeys.has(draft.key))
    if (targets.length === 0) return

    const changed = targets.filter(
      (draft) => normalizeEstado(draft.fields.estado) !== bulkEstado,
    ).length

    if (changed === 0) {
      setNotice({
        kind: 'info',
        message: `Los productos marcados ya están en estado "${bulkEstado}".`,
      })
      clearSelection()
      return
    }

    setDrafts((previous) =>
      previous.map((draft) =>
        selectedKeys.has(draft.key)
          ? {
              ...draft,
              fields: { ...draft.fields, estado: bulkEstado },
              dirty: true,
            }
          : draft,
      ),
    )
    setHasChanges(true)
    clearSelection()
    setNotice({
      kind: 'success',
      message: `${changed} producto(s) marcados como "${bulkEstado}". Pulsa "Publicar cambios" para guardar.`,
    })
  }

  const handleDiscard = async () => {
    if (!hasChanges || publishing) return
    if (!window.confirm('¿Descartar todos los cambios sin publicar?')) return
    setLoadingCatalog(true)
    try {
      const catalog = await fetchCatalog()
      applyCatalog(catalog)
      setNotice({
        kind: 'info',
        message: 'Cambios descartados. Se recargaron el catálogo y los precios guardados.',
      })
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        expireSession()
        return
      }
      setNotice({
        kind: 'error',
        message: error instanceof Error ? error.message : 'No se pudo recargar el catálogo.',
      })
    } finally {
      setLoadingCatalog(false)
    }
  }

  const handlePublish = async () => {
    if (publishing || !hasChanges) return
    const all = draftsRef.current

    if (all.length === 0) {
      setNotice({ kind: 'error', message: 'El catálogo no puede quedar vacío.' })
      return
    }

    const validationErrors: string[] = []
    all.forEach((draft, index) => {
      const errors = validateDraft(draft, all, legacyDuplicateSlugsRef.current)
      if (errors.length > 0) {
        const label = draft.fields.name.trim() || `Producto #${index + 1}`
        validationErrors.push(`${label}: ${errors.join(' ')}`)
      }
    })

    if (validationErrors.length > 0) {
      const visible = validationErrors.slice(0, 8)
      const extra =
        validationErrors.length > visible.length
          ? `\n... y ${validationErrors.length - visible.length} producto(s) más.`
          : ''
      setNotice({
        kind: 'error',
        message: `Corrige antes de publicar:\n${visible.join('\n')}${extra}`,
      })
      return
    }

    const totalPending = all.reduce(
      (total, draft) => total + draft.images.filter((image) => image.kind === 'pending').length,
      0,
    )
    const selectedIdRaw = selectedKey
      ? all.find((draft) => draft.key === selectedKey)?.fields.id
      : null

    setPublishing(true)
    setNotice(null)
    setPublishProgress(
      totalPending > 0
        ? `Preparando subida de ${totalPending} imagen(es) a Cloudflare R2…`
        : 'Guardando catálogo…',
    )

    const working: DraftProduct[] = all.map((draft) => ({
      ...draft,
      fields: { ...draft.fields },
      images: [...draft.images],
    }))
    let uploaded = 0

    try {
      for (let draftIndex = 0; draftIndex < working.length; draftIndex += 1) {
        const draft = working[draftIndex]
        if (!draft) continue

        for (let imageIndex = 0; imageIndex < draft.images.length; imageIndex += 1) {
          const image = working[draftIndex]?.images[imageIndex]
          if (!image || image.kind !== 'pending') continue

          setPublishProgress(
            `Subiendo imagen ${uploaded + 1}/${totalPending} a Cloudflare R2: ${image.file.name}`,
          )
          const result = await uploadImage(image.file)
          uploaded += 1
          URL.revokeObjectURL(image.previewUrl)

          const uploadedItem: ImageItem = { kind: 'url', url: result.url }
          const draftKey = working[draftIndex]?.key ?? ''
          const pendingId = image.id

          const current = working[draftIndex]
          if (current) {
            working[draftIndex] = {
              ...current,
              images: current.images.map((item, index) =>
                index === imageIndex ? uploadedItem : item,
              ),
            }
          }

          setDrafts((previous) =>
            previous.map((item) =>
              item.key === draftKey
                ? {
                    ...item,
                    images: item.images.map((candidate) =>
                      candidate.kind === 'pending' && candidate.id === pendingId
                        ? uploadedItem
                        : candidate,
                    ),
                  }
                : item,
            ),
          )
        }
      }

      setPublishProgress('Guardando catálogo y precios…')
      const products = working.map(toVestido)
      const activeListName = getActivePriceList(pricingRef.current).name
      const offersCount = Object.keys(pricingRef.current.offers ?? {}).length
      const pricingSummary =
        pricingRef.current.showPrices !== false
          ? `con la lista de precios «${activeListName}»`
          : 'en modo «Sin precios» (sin importes visibles)'
      const saved = await saveCatalog(products, pricingRef.current)

      setPublishProgress('Recargando catálogo guardado…')
      const fresh = await fetchCatalog()
      const selectedNumericId =
        selectedIdRaw && /^\d+$/.test(selectedIdRaw.trim())
          ? Number.parseInt(selectedIdRaw.trim(), 10)
          : null
      applyCatalog(fresh, selectedNumericId)

      setNotice({
        kind: 'success',
        message: `Publicado: ${saved.count} productos guardados en vestidos.json ${pricingSummary}${
          offersCount > 0 ? ` con ${offersCount} oferta(s)` : ''
        }${
          uploaded > 0 ? ` y ${uploaded} imagen(es) subidas a Cloudflare R2` : ''
        }. En desarrollo la tienda se actualiza al instante; para producción haz commit y push/deploy.`,
      })
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        expireSession('Sesión expirada. Inicia sesión de nuevo; las imágenes ya subidas se conservan.')
      } else {
        setNotice({
          kind: 'error',
          message: error instanceof Error ? error.message : 'No se pudo publicar.',
        })
      }
    } finally {
      setPublishing(false)
      setPublishProgress('')
    }
  }

  const trimmedSearch = search.trim()
  const { tagVocabulary, materialVocabulary } = useMemo(() => {
    const previous = vocabularyCacheRef.current
    if (
      previous &&
      previous.length === drafts.length &&
      drafts.every(
        (draft, index) =>
          previous.tags[index] === draft.fields.tags &&
          previous.materials[index] === draft.fields.materiales,
      )
    ) {
      return {
        tagVocabulary: previous.tagVocabulary,
        materialVocabulary: previous.materialVocabulary,
      }
    }

    const tags = new Set<string>()
    const materials = new Set<string>()
    for (const draft of drafts) {
      for (const tag of draft.fields.tags) {
        const value = tag.trim().toLowerCase()
        if (value) tags.add(value)
      }
      for (const material of draft.fields.materiales) {
        const value = material.trim()
        if (value) materials.add(value)
      }
    }

    const next = {
      tagVocabulary: [...tags].sort((a, b) => a.localeCompare(b, 'es')),
      materialVocabulary: [...materials].sort((a, b) => a.localeCompare(b, 'es')),
    }
    vocabularyCacheRef.current = {
      length: drafts.length,
      tags: drafts.map((draft) => draft.fields.tags),
      materials: drafts.map((draft) => draft.fields.materiales),
      ...next,
    }
    return next
  }, [drafts])

  const latestLimit = useMemo(() => {
    const parsed = Number.parseInt(latestCount, 10)
    if (!Number.isFinite(parsed) || parsed < 1) return 10
    return Math.min(parsed, 9999)
  }, [latestCount])

  const latestDrafts = useMemo(() => {
    const sorted = [...drafts].sort((a, b) => {
      const idA = Number.parseInt(a.fields.id.trim(), 10)
      const idB = Number.parseInt(b.fields.id.trim(), 10)
      const validA = Number.isFinite(idA)
      const validB = Number.isFinite(idB)
      if (validA && validB) return idB - idA
      if (validA) return -1
      if (validB) return 1
      return 0
    })
    return sorted.slice(0, latestLimit)
  }, [drafts, latestLimit])

  const showingLatest = listMode === 'latest' && !trimmedSearch

  const filteredDrafts = useMemo(() => {
    if (trimmedSearch) return drafts.filter((draft) => draftMatchesQuery(draft, search))
    if (listMode === 'latest') return latestDrafts
    return []
  }, [drafts, search, trimmedSearch, listMode, latestDrafts])

  const visibleKeys = useMemo(
    () => filteredDrafts.map((draft) => draft.key),
    [filteredDrafts],
  )
  const selectedVisibleCount = useMemo(
    () => visibleKeys.filter((key) => selectedKeys.has(key)).length,
    [visibleKeys, selectedKeys],
  )
  const allVisibleSelected =
    visibleKeys.length > 0 && selectedVisibleCount === visibleKeys.length

  useEffect(() => {
    if (selectAllRef.current) {
      selectAllRef.current.indeterminate =
        selectedVisibleCount > 0 && selectedVisibleCount < visibleKeys.length
    }
  }, [selectedVisibleCount, visibleKeys.length])

  const selectedDraft = selectedKey
    ? drafts.find((draft) => draft.key === selectedKey) ?? null
    : null

  const queuedDrafts = useMemo(
    () => drafts.filter((draft) => draft.originalId === null),
    [drafts],
  )
  const filteredQueuedDrafts = useMemo(
    () => queuedDrafts.filter((draft) => draftMatchesQuery(draft, queueSearch)),
    [queuedDrafts, queueSearch],
  )

  const pendingImagesCount = drafts.reduce(
    (total, draft) => total + draft.images.filter((image) => image.kind === 'pending').length,
    0,
  )
  const activePriceList = getActivePriceList(pricing)
  const pricingLabel = pricing.showPrices !== false ? activePriceList.name : 'Sin precios'
  const offersCount = Object.keys(pricing.offers ?? {}).length

  if (authState === 'checking') {
    return (
      <div className={styles.loginPage}>
        <div className={styles.loginCard}>
          <div className={styles.loginLogo}>Dizi Store</div>
          <p className={styles.loginSubtitle}>Cargando panel de administración…</p>
        </div>
      </div>
    )
  }

  if (authState === 'out') {
    return (
      <div className={styles.loginPage}>
        <div className={styles.loginCard}>
          <div className={styles.loginLogo}>Dizi Store</div>
          <h1 className={styles.loginTitle}>Panel de administración</h1>
          <p className={styles.loginSubtitle}>
            Acceso local y privado. Solo funciona con <code>npm run dev</code> activo en este equipo.
          </p>

          {!configured && (
            <div className={`${styles.notice} ${styles.noticeError}`}>
              <FaExclamationTriangle aria-hidden="true" />
              <div>
                Falta configurar el acceso en tu <code>.env</code>: define{' '}
                <code>ADMIN_USER</code> y una de estas dos opciones:
                <br />
                <code>ADMIN_PASSWORD</code> (tu contraseña en claro, mínimo 8 caracteres) o{' '}
                <code>ADMIN_PASSWORD_HASH</code> (generado con{' '}
                <code>npm run admin:hash-password</code>). Revisa <code>.env.example</code>.
              </div>
            </div>
          )}

          <form className={styles.loginForm} onSubmit={(event) => void handleLogin(event)}>
            <label htmlFor="admin-login-user" className={styles.label}>
              Usuario
            </label>
            <input
              id="admin-login-user"
              className={styles.input}
              type="text"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              autoComplete="username"
              required
              autoFocus
            />

            <label htmlFor="admin-login-password" className={styles.label}>
              Contraseña
            </label>
            <div className={styles.passwordWrap}>
              <input
                id="admin-login-password"
                className={styles.input}
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                autoComplete="current-password"
                required
              />
              <button
                type="button"
                className={styles.passwordToggle}
                onClick={() => setShowPassword((previous) => !previous)}
                aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                title={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                aria-pressed={showPassword}
                disabled={loginLoading}
              >
                {showPassword ? (
                  <FaEyeSlash aria-hidden="true" />
                ) : (
                  <FaEye aria-hidden="true" />
                )}
              </button>
            </div>

            {loginError && (
              <p className={styles.loginError} role="alert">
                {loginError}
              </p>
            )}

            <button
              type="submit"
              className={`${styles.primaryButton} ${styles.loginSubmit}`}
              disabled={loginLoading}
            >
              {loginLoading ? 'Verificando…' : 'Entrar'}
            </button>
          </form>

          <p className={styles.loginFoot}>
            <FaLock aria-hidden="true" /> La contraseña se verifica en el servidor local. Las claves de
            R2 nunca llegan al navegador.
          </p>
          <a href="/" className={styles.backLink}>
            ← Volver a la tienda
          </a>
        </div>
      </div>
    )
  }

  const noticeClass =
    notice?.kind === 'error'
      ? styles.noticeError
      : notice?.kind === 'success'
        ? styles.noticeSuccess
        : styles.noticeInfo

  return (
    <div className={styles.adminPage}>
      <header className={styles.topbar}>
        <div className={styles.topbarBrand}>
          <span className={styles.topbarLogo}>Dizi</span>
          <div>
            <h1 className={styles.topbarTitle}>Panel de administración</h1>
            <p className={styles.topbarSubtitle}>
              Catálogo local · {drafts.length} producto(s) · {queuedDrafts.length} en cola
              {savedDrafts.length > 0 ? ` · ${savedDrafts.length} borrador(es) guardado(s)` : ''}
              {` · Precios: ${pricingLabel}`}
              {offersCount > 0 ? ` · ${offersCount} oferta(s)` : ''}
              {hasChanges ? ' · cambios sin publicar' : ''}
            </p>
          </div>
        </div>

        <div className={styles.topbarActions}>
          {pendingImagesCount > 0 && (
            <span className={styles.pendingBadge}>{pendingImagesCount} imagen(es) pendiente(s)</span>
          )}
          <button
            type="button"
            className={styles.secondaryButton}
            onClick={() => setPricingOpen(true)}
            disabled={publishing}
            title="Gestionar listas de precios y editar precios por producto"
          >
            <FaTag aria-hidden="true" /> Precios
          </button>
          <button
            type="button"
            className={styles.secondaryButton}
            onClick={() => setOffersOpen(true)}
            disabled={publishing}
            title="Seleccionar vestidos y aplicarles un descuento"
          >
            <FaPercent aria-hidden="true" /> Ofertas
            {offersCount > 0 ? ` (${offersCount})` : ''}
          </button>
          <button
            type="button"
            className={styles.secondaryButton}
            onClick={handleNewProduct}
            disabled={publishing}
          >
            <FaPlus aria-hidden="true" /> Nuevo
          </button>
          <button
            type="button"
            className={styles.primaryButton}
            onClick={() => void handlePublish()}
            disabled={!hasChanges || publishing}
          >
            <FaCloudUploadAlt aria-hidden="true" />
            {publishing ? 'Publicando…' : hasChanges ? 'Publicar cambios' : 'Sin cambios'}
          </button>
          <button
            type="button"
            className={styles.iconButton}
            onClick={() => void handleLogout()}
            title="Cerrar sesión"
            aria-label="Cerrar sesión"
            disabled={publishing}
          >
            <FaSignOutAlt aria-hidden="true" />
          </button>
        </div>
      </header>

      {publishing && publishProgress && (
        <div className={styles.progressBar} role="status" aria-live="polite">
          {publishProgress}
        </div>
      )}

      {notice && (
        <div className={`${styles.notice} ${noticeClass}`} role="status" aria-live="polite">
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
            onClick={() => setNotice(null)}
            aria-label="Cerrar aviso"
          >
            ×
          </button>
        </div>
      )}

      {!voiceSupported && (
        <div className={`${styles.notice} ${styles.noticeInfo}`}>
          <FaInfoCircle aria-hidden="true" />
          <div>
            El dictado por voz no está disponible en este navegador. Usa Chrome o Edge para los
            micrófonos de Descripción, Tags y Materiales; el resto del panel funciona igual.
          </div>
        </div>
      )}

      <div className={styles.layout}>
        <aside className={styles.sidebar}>
          <div className={styles.sidebarTools}>
            <div className={styles.searchWrap}>
              <FaSearch className={styles.searchIcon} aria-hidden="true" />
              <input
                className={styles.searchInput}
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Buscar por nombre, tag, color, ID…"
                aria-label="Buscar producto en el catálogo por cualquiera de sus datos"
              />
            </div>
            <button
              type="button"
              className={styles.discardButton}
              onClick={() => void handleDiscard()}
              disabled={!hasChanges || publishing}
              title="Descartar cambios sin publicar"
            >
              <FaSyncAlt aria-hidden="true" /> Descartar
            </button>
          </div>

          <div className={styles.latestBar}>
            <button
              type="button"
              className={`${styles.latestButton} ${
                showingLatest ? styles.latestButtonActive : ''
              }`}
              onClick={handleToggleLatest}
              aria-pressed={showingLatest}
              title="Mostrar los productos más recientes según el ID (de mayor a menor)"
            >
              <FaClock aria-hidden="true" /> Últimos
            </button>
            <label className={styles.latestCountLabel}>
              Cantidad
              <input
                className={styles.latestCount}
                type="number"
                min={1}
                max={9999}
                inputMode="numeric"
                value={latestCount}
                onChange={(event) => handleLatestCountChange(event.target.value)}
                onBlur={() => {
                  if (latestCount.trim() !== String(latestLimit)) {
                    setLatestCount(String(latestLimit))
                  }
                }}
                aria-label="Cantidad de últimos productos a mostrar"
              />
            </label>
            <div className={styles.latestPresets}>
              {[5, 10, 15].map((value) => (
                <button
                  key={value}
                  type="button"
                  className={`${styles.latestPreset} ${
                    latestLimit === value ? styles.latestPresetActive : ''
                  }`}
                  onClick={() => handleLatestPreset(value)}
                  aria-pressed={latestLimit === value}
                >
                  {value}
                </button>
              ))}
            </div>
          </div>

          <div className={styles.selectAllRow}>
            <label className={styles.selectAllLabel}>
              <input
                ref={selectAllRef}
                type="checkbox"
                className={styles.rowCheckbox}
                checked={allVisibleSelected}
                onChange={toggleSelectAllVisible}
                disabled={filteredDrafts.length === 0}
                title={
                  filteredDrafts.length === 0
                    ? 'Busca o pulsa «Últimos» para poder seleccionar productos'
                    : undefined
                }
              />
              Seleccionar todos
            </label>
            <span className={styles.selectionCount}>
              {selectedKeys.size > 0
                ? `${selectedKeys.size} marcado(s)`
                : showingLatest
                  ? `Últimos ${filteredDrafts.length}`
                  : ''}
            </span>
          </div>

          {selectedKeys.size > 0 && (
            <div className={styles.bulkBar}>
              <div className={styles.bulkEstadoRow}>
                <select
                  className={styles.bulkSelect}
                  value={bulkEstado}
                  onChange={(event) => setBulkEstado(event.target.value)}
                  aria-label="Nuevo estado para los productos marcados"
                >
                  <option value="Disponible">Disponible</option>
                  <option value="Agotado">Agotado</option>
                </select>
                <button
                  type="button"
                  className={styles.bulkStateButton}
                  onClick={handleBulkEstado}
                  disabled={publishing}
                >
                  <FaExchangeAlt aria-hidden="true" /> Cambiar estado
                </button>
              </div>
              <div className={styles.bulkActions}>
                <button
                  type="button"
                  className={styles.bulkDangerButton}
                  onClick={handleBulkDelete}
                  disabled={publishing}
                >
                  <FaTrash aria-hidden="true" /> Eliminar marcados
                </button>
                <button
                  type="button"
                  className={styles.bulkClearButton}
                  onClick={clearSelection}
                  disabled={publishing}
                >
                  <FaTimes aria-hidden="true" /> Limpiar
                </button>
              </div>
            </div>
          )}

          <div className={styles.productList}>
            {loadingCatalog && <p className={styles.emptyList}>Cargando catálogo…</p>}
            {!loadingCatalog && filteredDrafts.length === 0 && (
              <p className={styles.emptyList}>
                {trimmedSearch
                  ? 'No hay productos que coincidan.'
                  : listMode === 'latest'
                    ? 'El catálogo está vacío.'
                    : 'Escribe en el buscador para ver productos del catálogo, o pulsa «Últimos».'}
              </p>
            )}
            {!loadingCatalog &&
              filteredDrafts.map((draft) => {
                const active = draft.key === selectedKey
                const thumb = firstImageSource(draft.images)
                const hasPending = draft.images.some((image) => image.kind === 'pending')
                return (
                  <div
                    key={draft.key}
                    className={`${styles.productRow} ${active ? styles.productRowActive : ''}`}
                  >
                    <input
                      type="checkbox"
                      className={styles.rowCheckbox}
                      checked={selectedKeys.has(draft.key)}
                      onChange={() => toggleSelected(draft.key)}
                      aria-label={`Marcar ${draft.fields.name.trim() || 'producto'}`}
                    />
                    <button
                      type="button"
                      className={styles.productRowButton}
                      onClick={() => setSelectedKey(draft.key)}
                    >
                      <span className={styles.thumb}>
                        {thumb ? <img src={thumb} alt="" loading="lazy" /> : <span>—</span>}
                      </span>
                      <span className={styles.productRowText}>
                        <span className={styles.productRowName}>
                          {draft.fields.name.trim() || '(Sin nombre)'}
                        </span>
                        <span className={styles.productRowMeta}>
                          #{draft.fields.id || '?'} · {draft.fields.category || 'sin categoría'} ·{' '}
                          {draft.fields.price ? `Bs ${draft.fields.price}` : 'sin precio'} ·{' '}
                          {normalizeEstado(draft.fields.estado) || 'sin estado'}
                        </span>
                      </span>
                      <span className={styles.rowBadges}>
                        {draft.originalId === null && <span className={styles.badgeNew}>Nuevo</span>}
                        {draft.originalId !== null && draft.dirty && (
                          <span className={styles.badgeEdited}>Editado</span>
                        )}
                        {hasPending && (
                          <span className={styles.badgePending} title="Imágenes pendientes de subir a R2">
                            IMG
                          </span>
                        )}
                      </span>
                    </button>
                  </div>
                )
              })}
          </div>
        </aside>

        <main className={styles.mainPanel}>
          {selectedDraft ? (
            <ProductForm
              key={selectedDraft.key}
              draft={selectedDraft}
              suggestions={suggestions}
              tagVocabulary={tagVocabulary}
              materialVocabulary={materialVocabulary}
              notify={notify}
              onChange={handleFieldsChange}
              onImagesChange={handleImagesChange}
              onSaveAndNew={handleSaveAndNew}
              onSaveDraft={() => void handleSaveDraft()}
              onDelete={handleDelete}
              busy={publishing}
            />
          ) : (
            <div className={styles.emptyState}>
              <FaBoxOpen className={styles.emptyStateIcon} aria-hidden="true" />
              <h2>Selecciona un producto o crea uno nuevo</h2>
              <p>
                Añade varios productos a la cola y publícalos todos juntos con un solo botón: las
                imágenes se suben a Cloudflare R2 y los datos se guardan en{' '}
                <code>src/data/vestidos.json</code>.
              </p>
              <button
                type="button"
                className={styles.primaryButton}
                onClick={handleNewProduct}
                disabled={publishing}
              >
                <FaPlus aria-hidden="true" /> Nuevo producto
              </button>
            </div>
          )}
        </main>

        <aside className={styles.queuePanel}>
          <div className={styles.queueHeader}>
            <h2 className={styles.queueTitle}>Nuevos en cola</h2>
            <span className={styles.queueCount}>{queuedDrafts.length}</span>
          </div>
          <p className={styles.queueHint}>
            Aquí quedan los productos nuevos guardados en cola. Haz clic en uno para volver a
            editarlo.
          </p>
          <div className={styles.queueSearch}>
            <div className={styles.searchWrap}>
              <FaSearch className={styles.searchIcon} aria-hidden="true" />
              <input
                className={styles.searchInput}
                type="search"
                value={queueSearch}
                onChange={(event) => setQueueSearch(event.target.value)}
                placeholder="Buscar en cola…"
                aria-label="Buscar producto nuevo en cola por cualquiera de sus datos"
              />
            </div>
          </div>
          <div className={styles.queueList}>
            {queuedDrafts.length === 0 ? (
              <p className={styles.queueEmpty}>
                Todavía no hay productos nuevos en cola. Usa <strong>Nuevo</strong> o{' '}
                <strong>Guardar en cola y crear otro</strong>.
              </p>
            ) : filteredQueuedDrafts.length === 0 ? (
              <p className={styles.queueEmpty}>No hay productos nuevos que coincidan.</p>
            ) : (
              filteredQueuedDrafts.map((draft) => {
                const active = draft.key === selectedKey
                const thumb = firstImageSource(draft.images)
                const hasPending = draft.images.some((image) => image.kind === 'pending')
                return (
                  <button
                    type="button"
                    key={draft.key}
                    className={`${styles.queueRow} ${active ? styles.queueRowActive : ''}`}
                    onClick={() => setSelectedKey(draft.key)}
                  >
                    <span className={styles.thumb}>
                      {thumb ? <img src={thumb} alt="" loading="lazy" /> : <span>—</span>}
                    </span>
                    <span className={styles.productRowText}>
                      <span className={styles.productRowName}>
                        {draft.fields.name.trim() || '(Sin nombre)'}
                      </span>
                      <span className={styles.productRowMeta}>
                        #{draft.fields.id || '?'} ·{' '}
                        {draft.fields.price ? `Bs ${draft.fields.price}` : 'sin precio'}
                      </span>
                    </span>
                    {hasPending && <span className={styles.badgePending}>IMG</span>}
                  </button>
                )
              })
            )}
          </div>

          <div className={styles.savedHeader}>
            <h2 className={styles.queueTitle}>Borradores guardados</h2>
            <span className={styles.queueCount}>{savedDrafts.length}</span>
          </div>
          <p className={styles.savedHint}>
            Productos incompletos guardados en este navegador (sobreviven a recargas). Haz clic para
            abrirlos en el editor.
          </p>
          <div className={styles.savedList}>
            {savedDrafts.length === 0 ? (
              <p className={styles.queueEmpty}>
                Usa <strong>Guardar borrador</strong> en el formulario para guardar un producto
                incompleto y terminarlo después.
              </p>
            ) : (
              savedDrafts.map((draft) => {
                const thumb = firstImageSource(draft.images)
                const hasPending = draft.images.some((image) => image.kind === 'pending')
                return (
                  <div key={draft.key} className={styles.savedRowWrap}>
                    <button
                      type="button"
                      className={styles.queueRow}
                      onClick={() => handleOpenSavedDraft(draft.key)}
                      title="Abrir en el editor"
                    >
                      <span className={styles.thumb}>
                        {thumb ? <img src={thumb} alt="" loading="lazy" /> : <span>—</span>}
                      </span>
                      <span className={styles.productRowText}>
                        <span className={styles.productRowName}>
                          {draft.fields.name.trim() || '(Sin nombre)'}
                        </span>
                        <span className={styles.productRowMeta}>
                          #{draft.fields.id || '?'} ·{' '}
                          {draft.fields.price ? `Bs ${draft.fields.price}` : 'sin precio'}
                        </span>
                      </span>
                      {hasPending && <span className={styles.badgePending}>IMG</span>}
                    </button>
                    <button
                      type="button"
                      className={styles.savedDelete}
                      onClick={() => handleDeleteSavedDraft(draft.key)}
                      title="Eliminar borrador guardado"
                      aria-label={`Eliminar borrador guardado ${
                        draft.fields.name.trim() || 'sin nombre'
                      }`}
                    >
                      <FaTrash aria-hidden="true" />
                    </button>
                  </div>
                )
              })
            )}
          </div>
        </aside>
      </div>

      {pricingOpen && (
        <PricingPanel
          drafts={drafts}
          pricing={pricing}
          onChangePricing={handlePricingChange}
          onStandardPriceChange={handleStandardPriceChange}
          onClose={() => setPricingOpen(false)}
          onPublish={() => void handlePublish()}
          publishing={publishing}
          hasChanges={hasChanges}
          notice={notice}
          notify={notify}
          onDismissNotice={() => setNotice(null)}
          publishProgress={publishProgress}
        />
      )}

      {offersOpen && (
        <OffersPanel
          drafts={drafts}
          pricing={pricing}
          onChangePricing={handlePricingChange}
          onClose={() => setOffersOpen(false)}
          onPublish={() => void handlePublish()}
          publishing={publishing}
          hasChanges={hasChanges}
          notice={notice}
          notify={notify}
          onDismissNotice={() => setNotice(null)}
          publishProgress={publishProgress}
        />
      )}
    </div>
  )
}

export default AdminIndex
