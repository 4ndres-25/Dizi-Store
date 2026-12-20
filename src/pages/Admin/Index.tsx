import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import {
  FaBoxOpen,
  FaCheckCircle,
  FaCloudUploadAlt,
  FaExclamationTriangle,
  FaInfoCircle,
  FaLock,
  FaPlus,
  FaSearch,
  FaSignOutAlt,
  FaSyncAlt,
} from 'react-icons/fa'
import type { Vestido } from '../../types/Vestidos'
import type {
  DraftFields,
  DraftProduct,
  ImageItem,
  Notice,
  NoticeKind,
  ProductSuggestions,
} from './types'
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
  firstImageSource,
  nextProductId,
  revokePendingImages,
  toVestido,
  validateDraft,
} from './draftUtils'
import ProductForm from './ProductForm'
import { isVoiceSupported } from './useVoiceInput'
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
  const [loginLoading, setLoginLoading] = useState(false)
  const [loginError, setLoginError] = useState('')

  const [drafts, setDrafts] = useState<DraftProduct[]>([])
  const [suggestions, setSuggestions] = useState<ProductSuggestions>(EMPTY_SUGGESTIONS)
  const [selectedKey, setSelectedKey] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [loadingCatalog, setLoadingCatalog] = useState(false)
  const [hasChanges, setHasChanges] = useState(false)
  const [publishing, setPublishing] = useState(false)
  const [publishProgress, setPublishProgress] = useState('')
  const [notice, setNotice] = useState<Notice | null>(null)

  const draftsRef = useRef<DraftProduct[]>([])
  draftsRef.current = drafts
  const legacyDuplicateSlugsRef = useRef<Set<string>>(new Set())

  const voiceSupported = isVoiceSupported()

  const notify = useCallback((kind: NoticeKind, message: string) => {
    setNotice({ kind, message })
  }, [])

  const expireSession = useCallback((message = 'Tu sesión expiró. Inicia sesión de nuevo.') => {
    revokePendingImages(draftsRef.current)
    setDrafts([])
    setSelectedKey(null)
    setHasChanges(false)
    setSuggestions(EMPTY_SUGGESTIONS)
    setAuthState('out')
    setLoginError(message)
    setNotice(null)
    setPublishProgress('')
  }, [])

  const applyCatalog = useCallback((products: Vestido[], selectId: number | null = null) => {
    legacyDuplicateSlugsRef.current = collectDuplicateSlugs(products)
    revokePendingImages(draftsRef.current)
    const nextDrafts = products.map(draftFromVestido)
    setDrafts(nextDrafts)
    setSuggestions(buildSuggestions(products))
    setSelectedKey(
      selectId !== null
        ? nextDrafts.find((draft) => Number(draft.fields.id) === selectId)?.key ?? null
        : null,
    )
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
        const products = await fetchCatalog()
        if (cancelled) return
        applyCatalog(products)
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
      const products = await fetchCatalog()
      applyCatalog(products)
      setPassword('')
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
    setHasChanges(false)
    setSuggestions(EMPTY_SUGGESTIONS)
    setNotice(null)
    setPassword('')
    setLoginError('')
    setAuthState('out')
  }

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
      message: 'Producto en la cola. Puedes añadir el siguiente; al final pulsa "Publicar cambios".',
    })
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
    setSelectedKey(null)
    setHasChanges(true)
    setNotice(null)
  }

  const handleDiscard = async () => {
    if (!hasChanges || publishing) return
    if (!window.confirm('¿Descartar todos los cambios sin publicar?')) return
    setLoadingCatalog(true)
    try {
      const products = await fetchCatalog()
      applyCatalog(products)
      setNotice({ kind: 'info', message: 'Cambios descartados. Se recargó el catálogo guardado.' })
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

      setPublishProgress('Guardando src/data/vestidos.json…')
      const products = working.map(toVestido)
      const saved = await saveCatalog(products)

      setPublishProgress('Recargando catálogo guardado…')
      const fresh = await fetchCatalog()
      const selectedNumericId =
        selectedIdRaw && /^\d+$/.test(selectedIdRaw.trim())
          ? Number.parseInt(selectedIdRaw.trim(), 10)
          : null
      applyCatalog(fresh, selectedNumericId)

      setNotice({
        kind: 'success',
        message: `Publicado: ${saved.count} productos guardados en vestidos.json${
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

  const filteredDrafts = useMemo(() => {
    const query = search.trim().toLowerCase()
    if (!query) return drafts
    return drafts.filter((draft) => {
      const f = draft.fields
      return [f.name, f.slug, f.id, f.category, f.tags.join(' ')].some((value) =>
        value.toLowerCase().includes(query),
      )
    })
  }, [drafts, search])

  const selectedDraft = selectedKey
    ? drafts.find((draft) => draft.key === selectedKey) ?? null
    : null

  const pendingImagesCount = drafts.reduce(
    (total, draft) => total + draft.images.filter((image) => image.kind === 'pending').length,
    0,
  )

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
            <input
              id="admin-login-password"
              className={styles.input}
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete="current-password"
              required
            />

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
            <FaLock aria-hidden="true" /> La contraseña se verifica en el servidor local con scrypt. Las
            claves de R2 nunca llegan al navegador.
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
              Catálogo local · {drafts.length} producto(s)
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
            micrófonos; el resto del panel funciona igual.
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
                placeholder="Buscar por nombre, ID, tag…"
                aria-label="Buscar producto en el catálogo"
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

          <div className={styles.productList}>
            {loadingCatalog && <p className={styles.emptyList}>Cargando catálogo…</p>}
            {!loadingCatalog && filteredDrafts.length === 0 && (
              <p className={styles.emptyList}>No hay productos que coincidan.</p>
            )}
            {!loadingCatalog &&
              filteredDrafts.map((draft) => {
                const active = draft.key === selectedKey
                const thumb = firstImageSource(draft.images)
                const hasPending = draft.images.some((image) => image.kind === 'pending')
                return (
                  <button
                    type="button"
                    key={draft.key}
                    className={`${styles.productRow} ${active ? styles.productRowActive : ''}`}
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
                        {draft.fields.price ? `Bs ${draft.fields.price}` : 'sin precio'}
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
              notify={notify}
              onChange={handleFieldsChange}
              onImagesChange={handleImagesChange}
              onSaveAndNew={handleSaveAndNew}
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
      </div>
    </div>
  )
}

export default AdminIndex
