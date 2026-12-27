import { useRef, useState } from 'react'
import type { ChangeEvent, DragEvent } from 'react'
import { FaCloudUploadAlt, FaMagic, FaPlus, FaSave, FaStar, FaTimes, FaTrash } from 'react-icons/fa'
import type { DraftFields, DraftProduct, ImageItem, NoticeKind, ProductSuggestions } from './types'
import { makeImageId, normalizeEstado, slugify } from './draftUtils'
import ListField from './ListField'
import VoiceTextarea from './VoiceTextarea'
import styles from './Admin.module.css'

const MAX_FILE_MB = 20
const ALLOWED_MIME = ['image/jpeg', 'image/png', 'image/webp', 'image/gif']

type Props = {
  draft: DraftProduct
  suggestions: ProductSuggestions
  tagVocabulary: string[]
  materialVocabulary: string[]
  notify: (kind: NoticeKind, message: string) => void
  onChange: (patch: Partial<DraftFields>) => void
  onImagesChange: (images: ImageItem[]) => void
  onSaveAndNew: () => void
  onSaveDraft: () => void
  onDelete: () => void
  busy?: boolean
}

type SimpleTextField =
  | 'category'
  | 'largo_del_producto'
  | 'color'
  | 'tono'
  | 'tipo_tela'
  | 'mangas'
  | 'corte'

function normalizeTallas(values: string[]): string[] {
  const seen = new Set<string>()
  const result: string[] = []
  for (const raw of values) {
    const value = raw.trim().toUpperCase()
    if (!value || seen.has(value)) continue
    seen.add(value)
    result.push(value)
  }
  return result
}

function normalizeTags(values: string[]): string[] {
  const seen = new Set<string>()
  const result: string[] = []
  for (const raw of values) {
    const value = raw.trim().toLowerCase()
    if (!value || seen.has(value)) continue
    seen.add(value)
    result.push(value)
  }
  return result
}

function normalizeMateriales(values: string[]): string[] {
  const seen = new Set<string>()
  const result: string[] = []
  for (const raw of values) {
    const value = raw.trim()
    const key = value.toLowerCase()
    if (!value || seen.has(key)) continue
    seen.add(key)
    result.push(value)
  }
  return result
}

function ProductForm({
  draft,
  suggestions,
  tagVocabulary,
  materialVocabulary,
  notify,
  onChange,
  onImagesChange,
  onSaveAndNew,
  onSaveDraft,
  onDelete,
  busy = false,
}: Props) {
  const isNew = draft.originalId === null
  const [autoSlug, setAutoSlug] = useState(isNew)
  const [urlInput, setUrlInput] = useState('')
  const [dragOver, setDragOver] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const notifyVoiceError = (message: string) => notify('error', message)

  const handleNameChange = (value: string) => {
    if (autoSlug) onChange({ name: value, slug: slugify(value) })
    else onChange({ name: value })
  }

  const handleSlugChange = (value: string) => {
    setAutoSlug(false)
    onChange({ slug: value })
  }

  const regenerateSlug = () => {
    setAutoSlug(true)
    onChange({ slug: slugify(draft.fields.name) })
  }

  const handleFiles = (files: FileList | File[]) => {
    const list = Array.from(files)
    if (list.length === 0) return

    const next = [...draft.images]
    let added = 0

    for (const file of list) {
      const mime = file.type.toLowerCase()
      if (!ALLOWED_MIME.includes(mime)) {
        notify('error', `"${file.name}": formato no permitido. Usa JPG, PNG, WEBP o GIF.`)
        continue
      }
      if (file.size > MAX_FILE_MB * 1024 * 1024) {
        notify('error', `"${file.name}" supera los ${MAX_FILE_MB} MB permitidos.`)
        continue
      }
      next.push({
        kind: 'pending',
        id: makeImageId(),
        file,
        previewUrl: URL.createObjectURL(file),
      })
      added += 1
    }

    if (added > 0) onImagesChange(next)
  }

  const handleFileInput = (event: ChangeEvent<HTMLInputElement>) => {
    if (event.target.files) handleFiles(event.target.files)
    event.target.value = ''
  }

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    setDragOver(false)
    if (event.dataTransfer.files.length > 0) handleFiles(event.dataTransfer.files)
  }

  const removeImage = (index: number) => {
    const target = draft.images[index]
    if (!target) return
    if (target.kind === 'pending') URL.revokeObjectURL(target.previewUrl)
    onImagesChange(draft.images.filter((_, itemIndex) => itemIndex !== index))
  }

  const makeCover = (index: number) => {
    if (index <= 0) return
    const next = [...draft.images]
    const [item] = next.splice(index, 1)
    if (!item) return
    next.unshift(item)
    onImagesChange(next)
  }

  const addUrlImage = () => {
    const raw = urlInput.trim()
    if (!raw) return
    try {
      const parsed = new URL(raw)
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') throw new Error('protocolo')
      onImagesChange([...draft.images, { kind: 'url', url: parsed.href }])
      setUrlInput('')
    } catch {
      notify('error', 'URL de imagen no válida. Debe empezar por http:// o https://.')
    }
  }

  const pendingCount = draft.images.filter((image) => image.kind === 'pending').length

  const renderSimpleText = (
    field: SimpleTextField,
    label: string,
    options?: { list?: string; placeholder?: string; hint?: string },
  ) => (
    <div className={styles.field}>
      <label htmlFor={`admin-${field}`} className={styles.label}>
        {label}
      </label>
      <input
        id={`admin-${field}`}
        className={styles.input}
        type="text"
        value={draft.fields[field]}
        onChange={(event) => onChange({ [field]: event.target.value } as Partial<DraftFields>)}
        placeholder={options?.placeholder}
        list={options?.list}
        autoComplete="off"
      />
      {options?.hint && <small className={styles.hint}>{options.hint}</small>}
    </div>
  )

  return (
    <div className={styles.formCard}>
      <datalist id="admin-categories">
        {suggestions.categories.map((value) => (
          <option key={value} value={value} />
        ))}
      </datalist>
      <datalist id="admin-largos">
        {suggestions.largos.map((value) => (
          <option key={value} value={value} />
        ))}
      </datalist>
      <datalist id="admin-telas">
        {suggestions.tiposTela.map((value) => (
          <option key={value} value={value} />
        ))}
      </datalist>
      <datalist id="admin-mangas">
        {suggestions.mangas.map((value) => (
          <option key={value} value={value} />
        ))}
      </datalist>
      <datalist id="admin-cortes">
        {suggestions.cortes.map((value) => (
          <option key={value} value={value} />
        ))}
      </datalist>
      <datalist id="admin-colores">
        {suggestions.colores.map((value) => (
          <option key={value} value={value} />
        ))}
      </datalist>
      <datalist id="admin-tonos">
        {suggestions.tonos.map((value) => (
          <option key={value} value={value} />
        ))}
      </datalist>
      <datalist id="admin-estados">
        <option value="Disponible" />
        <option value="Agotado" />
      </datalist>
      <datalist id="admin-currency">
        <option value="BOB" />
      </datalist>

      <div className={styles.formHeader}>
        <div>
          <p className={styles.formEyebrow}>
            {isNew ? 'Nuevo producto en cola' : `Producto original #${draft.originalId}`}
          </p>
          <h2 className={styles.formTitle}>{draft.fields.name.trim() || 'Sin nombre'}</h2>
        </div>
        <span
          className={`${styles.formBadge} ${
            isNew ? styles.formBadgeNew : draft.dirty ? styles.formBadgeDirty : styles.formBadgeClean
          }`}
        >
          {isNew ? 'Nuevo' : draft.dirty ? 'Cambios sin publicar' : 'Sin cambios'}
        </span>
      </div>

      <p className={styles.formIntro}>
        El micrófono está disponible solo en <strong>Descripción</strong>,{' '}
        <strong>Tags de búsqueda</strong> y <strong>Materiales</strong>. El texto se escribe en el
        campo mientras dictas (lo provisional se ajusta al confirmarse) y se añade al final; si
        quieres reemplazar el texto, bórralo antes de dictar. Los cambios recién se aplican al
        pulsar <strong>Publicar cambios</strong>. Si aún te faltan datos o imágenes, pulsa{' '}
        <strong>Guardar borrador</strong>: queda guardado en este navegador (sin publicar) para
        terminarlo después.
      </p>

      <section className={styles.section}>
        <h3 className={styles.sectionTitle}>Datos principales</h3>
        <div className={styles.formGrid}>
          <div className={styles.field}>
            <label htmlFor="admin-id" className={styles.label}>
              ID (número entero único)
            </label>
            <input
              id="admin-id"
              className={styles.input}
              type="text"
              inputMode="numeric"
              value={draft.fields.id}
              onChange={(event) => onChange({ id: event.target.value })}
              autoComplete="off"
            />
          </div>

          <div className={styles.field}>
            <label htmlFor="admin-name" className={styles.label}>
              Nombre *
            </label>
            <input
              id="admin-name"
              className={styles.input}
              type="text"
              value={draft.fields.name}
              onChange={(event) => handleNameChange(event.target.value)}
              placeholder="Vestido corto blanco en A con encaje"
              autoComplete="off"
            />
          </div>

          <div className={styles.field}>
            <label htmlFor="admin-slug" className={styles.label}>
              Slug (URL pública) *
            </label>
            <div className={styles.inputWithVoice}>
              <input
                id="admin-slug"
                className={styles.input}
                type="text"
                value={draft.fields.slug}
                onChange={(event) => handleSlugChange(event.target.value)}
                placeholder="vestido-corto-blanco-en-a-con-encaje"
                autoComplete="off"
              />
              <button
                type="button"
                className={styles.miniButton}
                onClick={regenerateSlug}
                title="Generar slug a partir del nombre"
                aria-label="Generar slug a partir del nombre"
              >
                <FaMagic aria-hidden="true" />
              </button>
            </div>
            <small className={styles.hint}>
              Se usa en <code>/producto/&lt;slug&gt;</code> y en el mensaje de WhatsApp. Debe ser único.
            </small>
          </div>

          <div className={styles.field}>
            <label htmlFor="admin-category" className={styles.label}>
              Categoría *
            </label>
            <input
              id="admin-category"
              className={styles.input}
              type="text"
              list="admin-categories"
              value={draft.fields.category}
              onChange={(event) => onChange({ category: event.target.value })}
              placeholder="vestidos"
              autoComplete="off"
            />
          </div>

          <div className={styles.field}>
            <label htmlFor="admin-estado" className={styles.label}>
              Estado *
            </label>
            <input
              id="admin-estado"
              className={styles.input}
              type="text"
              list="admin-estados"
              value={draft.fields.estado}
              onChange={(event) => onChange({ estado: event.target.value })}
              onBlur={(event) => {
                const normalized = normalizeEstado(event.target.value)
                if (normalized !== draft.fields.estado) onChange({ estado: normalized })
              }}
              autoComplete="off"
            />
            <small className={styles.hint}>Disponible o Agotado.</small>
          </div>

          <div className={styles.field}>
            <label htmlFor="admin-price" className={styles.label}>
              Precio estándar (BOB) *
            </label>
            <input
              id="admin-price"
              className={styles.input}
              type="text"
              inputMode="decimal"
              value={draft.fields.price}
              onChange={(event) => onChange({ price: event.target.value })}
              placeholder="230"
              autoComplete="off"
            />
            <small className={styles.hint}>
              Es el precio de la lista «Estándar»; las demás listas de precios se calculan desde
              aquí. Para editar precios en masa usa el botón «Precios» de la barra superior.
            </small>
          </div>

          <div className={styles.field}>
            <label htmlFor="admin-currency" className={styles.label}>
              Moneda *
            </label>
            <input
              id="admin-currency"
              className={styles.input}
              type="text"
              list="admin-currency"
              value={draft.fields.currency}
              onChange={(event) => onChange({ currency: event.target.value })}
              autoComplete="off"
            />
          </div>

          <div className={styles.field}>
            <label htmlFor="admin-stock" className={styles.label}>
              Stock *
            </label>
            <input
              id="admin-stock"
              className={styles.input}
              type="text"
              inputMode="numeric"
              value={draft.fields.stock}
              onChange={(event) => onChange({ stock: event.target.value })}
              autoComplete="off"
            />
          </div>
        </div>
      </section>

      <section className={styles.section}>
        <h3 className={styles.sectionTitle}>Características</h3>
        <div className={styles.formGrid}>
          {renderSimpleText('largo_del_producto', 'Largo del producto', {
            list: 'admin-largos',
            placeholder: 'Corto / Largo / 3/4…',
          })}
          {renderSimpleText('color', 'Color', { list: 'admin-colores', placeholder: 'Blanco' })}
          {renderSimpleText('tono', 'Tono', { list: 'admin-tonos', placeholder: 'Blanco' })}
          {renderSimpleText('tipo_tela', 'Tipo de tela', { list: 'admin-telas', placeholder: 'Encaje' })}
          {renderSimpleText('mangas', 'Mangas', { list: 'admin-mangas', placeholder: 'Sin mangas' })}
          {renderSimpleText('corte', 'Corte', { list: 'admin-cortes', placeholder: 'A / Recto / Sirena' })}
        </div>
        <div className={styles.field}>
          <label htmlFor="admin-descripcion" className={styles.label}>
            Descripción
          </label>
          <VoiceTextarea
            id="admin-descripcion"
            label="Dictar descripción por voz"
            value={draft.fields.descripcion}
            onChange={(descripcion) => onChange({ descripcion })}
            onError={notifyVoiceError}
            placeholder="Vestido corto blanco en A con encaje, con corset en toda la espalda."
          />
        </div>
      </section>

      <section className={styles.section}>
        <h3 className={styles.sectionTitle}>Tallas, búsqueda y materiales</h3>
        <div className={styles.formGrid}>
          <ListField
            label="Tallas *"
            inputId="admin-tallas"
            value={draft.fields.tallas}
            onChange={(tallas) => onChange({ tallas })}
            normalize={normalizeTallas}
            placeholder="S, M, L"
            helper="Separa las tallas con comas."
          />
          <ListField
            label="Tags de búsqueda *"
            inputId="admin-tags"
            value={draft.fields.tags}
            onChange={(tags) => onChange({ tags })}
            normalize={normalizeTags}
            mode="words"
            vocabulary={tagVocabulary}
            enableVoice
            onError={notifyVoiceError}
            placeholder="rojo noche corset largo"
            helper="Separa con espacios. Las frases de varias palabras y sus sinónimos se guardan en su forma conocida (ej. “espalda descubierta” → “espalda abierta”, “azul navy” → “azul marino”). Para una frase literal nueva usa comillas: “nuevo tag”."
          />
          <ListField
            label="Materiales"
            inputId="admin-materiales"
            value={draft.fields.materiales}
            onChange={(materiales) => onChange({ materiales })}
            normalize={normalizeMateriales}
            mode="words"
            vocabulary={materialVocabulary}
            enableVoice
            onError={notifyVoiceError}
            placeholder="Corset Encaje cierre invisible"
            helper="Separa con espacios. Los materiales de varias palabras y sus sinónimos se guardan en su forma conocida (ej. “tiras graduables” → “tiras ajustables”). Para uno nuevo usa comillas: “nuevo material”."
          />
        </div>
      </section>

      <section className={styles.section}>
        <div className={styles.sectionTitleRow}>
          <h3 className={styles.sectionTitle}>Imágenes *</h3>
          {pendingCount > 0 && (
            <span className={styles.pendingBadge}>{pendingCount} pendiente(s) de subir a R2</span>
          )}
        </div>

        <div
          className={`${styles.dropZone} ${dragOver ? styles.dropZoneActive : ''}`}
          onDragOver={(event) => {
            event.preventDefault()
            setDragOver(true)
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={handleDrop}
        >
          <FaCloudUploadAlt className={styles.dropIcon} aria-hidden="true" />
          <p>
            Arrastra imágenes aquí o{' '}
            <button
              type="button"
              className={styles.linkButton}
              onClick={() => fileInputRef.current?.click()}
            >
              selecciona archivos
            </button>
            .
          </p>
          <small>JPG, PNG, WEBP o GIF · máximo {MAX_FILE_MB} MB por imagen · se suben a Cloudflare R2 al publicar.</small>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif"
            multiple
            className={styles.hiddenInput}
            onChange={handleFileInput}
          />
        </div>

        <div className={styles.urlRow}>
          <label htmlFor="admin-image-url" className={styles.label}>
            O añadir imagen por URL
          </label>
          <div className={styles.inputWithVoice}>
            <input
              id="admin-image-url"
              className={styles.input}
              type="url"
              value={urlInput}
              onChange={(event) => setUrlInput(event.target.value)}
              placeholder="https://cdn.dizi-store.com/imagen.png"
              autoComplete="off"
            />
            <button type="button" className={styles.secondaryButton} onClick={addUrlImage}>
              <FaPlus aria-hidden="true" /> Agregar URL
            </button>
          </div>
        </div>

        {draft.images.length === 0 ? (
          <p className={styles.emptyImages}>Este producto todavía no tiene imágenes.</p>
        ) : (
          <div className={styles.imageGrid}>
            {draft.images.map((image, index) => {
              const src = image.kind === 'url' ? image.url : image.previewUrl
              return (
                <div key={image.kind === 'pending' ? image.id : `${image.url}-${index}`} className={styles.imageCard}>
                  <div className={styles.imagePreview}>
                    <img src={src} alt={`Imagen ${index + 1} del producto`} loading="lazy" />
                    {index === 0 && <span className={styles.coverBadge}>Portada</span>}
                    {image.kind === 'pending' && <span className={styles.pendingTag}>Pendiente R2</span>}
                  </div>
                  <div className={styles.imageActions}>
                    {index > 0 && (
                      <button
                        type="button"
                        className={styles.imageActionButton}
                        onClick={() => makeCover(index)}
                        title="Usar como portada"
                      >
                        <FaStar aria-hidden="true" /> Portada
                      </button>
                    )}
                    <button
                      type="button"
                      className={`${styles.imageActionButton} ${styles.imageActionDanger}`}
                      onClick={() => removeImage(index)}
                      title="Quitar imagen"
                    >
                      <FaTimes aria-hidden="true" /> Quitar
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </section>

      <div className={styles.formActions}>
        <div className={styles.formActionsGroup}>
          {isNew && (
            <button
              type="button"
              className={styles.primaryButton}
              onClick={onSaveAndNew}
              disabled={busy}
            >
              <FaPlus aria-hidden="true" /> Guardar en cola y crear otro
            </button>
          )}
          <button
            type="button"
            className={styles.secondaryButton}
            onClick={onSaveDraft}
            disabled={busy}
            title="Guarda este producto en este navegador aunque esté incompleto; no se publica todavía"
          >
            <FaSave aria-hidden="true" /> Guardar borrador
          </button>
        </div>
        <button type="button" className={styles.dangerButton} onClick={onDelete} disabled={busy}>
          <FaTrash aria-hidden="true" /> {isNew ? 'Quitar borrador' : 'Eliminar producto'}
        </button>
      </div>
    </div>
  )
}

export default ProductForm
