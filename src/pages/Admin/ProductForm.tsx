import { useRef, useState } from 'react'
import type { ChangeEvent, DragEvent } from 'react'
import { FaCloudUploadAlt, FaMagic, FaPlus, FaStar, FaTimes, FaTrash } from 'react-icons/fa'
import type { DraftFields, DraftProduct, ImageItem, NoticeKind, ProductSuggestions } from './types'
import { makeImageId, normalizeEstado, slugify } from './draftUtils'
import { appendDictation, normalizeEstadoFromSpeech, parseSpanishNumber } from './spanishNumber'
import ListField from './ListField'
import VoiceButton from './VoiceButton'
import styles from './Admin.module.css'

const MAX_FILE_MB = 20
const ALLOWED_MIME = ['image/jpeg', 'image/png', 'image/webp', 'image/gif']

type Props = {
  draft: DraftProduct
  suggestions: ProductSuggestions
  notify: (kind: NoticeKind, message: string) => void
  onChange: (patch: Partial<DraftFields>) => void
  onImagesChange: (images: ImageItem[]) => void
  onSaveAndNew: () => void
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
  notify,
  onChange,
  onImagesChange,
  onSaveAndNew,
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

  const handleNameVoice = (transcript: string) => {
    const next = appendDictation(draft.fields.name, transcript)
    if (autoSlug) onChange({ name: next, slug: slugify(next) })
    else onChange({ name: next })
  }

  const handleSlugVoice = (transcript: string) => {
    setAutoSlug(false)
    onChange({ slug: slugify(transcript) })
  }

  const handleSimpleTextVoice = (field: SimpleTextField) => (transcript: string) => {
    const next = appendDictation(draft.fields[field], transcript)
    onChange({ [field]: next } as Partial<DraftFields>)
  }

  const handleDescriptionVoice = (transcript: string) => {
    const next = appendDictation(draft.fields.descripcion, transcript)
    onChange({ descripcion: next })
  }

  const handleNumberVoice = (field: 'id' | 'price' | 'stock') => (transcript: string) => {
    const parsed = parseSpanishNumber(transcript)
    if (parsed === null) return
    if (field === 'price') {
      onChange({ price: String(parsed) })
      return
    }
    onChange({ [field]: String(Math.trunc(parsed)) } as Partial<DraftFields>)
  }

  const handleEstadoVoice = (transcript: string) => {
    const estado = normalizeEstadoFromSpeech(transcript)
    if (estado) onChange({ estado })
  }

  const handleCurrencyVoice = (transcript: string) => {
    const cleaned = transcript.trim().toUpperCase().replace(/[^A-Z]/g, '').slice(0, 8)
    if (!cleaned) return
    onChange({ currency: cleaned === 'BOLIVIANOS' ? 'BOB' : cleaned })
  }

  const handleUrlVoice = (transcript: string) => {
    setUrlInput((previous) => appendDictation(previous, transcript).replace(/\s+/g, ''))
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
      <div className={styles.inputWithVoice}>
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
        <VoiceButton
          onTranscript={handleSimpleTextVoice(field)}
          onError={notifyVoiceError}
          label={`Dictar ${label} por voz`}
        />
      </div>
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
        Escribe o pulsa el micrófono para dictar. El dictado se añade al final del campo; si quieres reemplazar
        el texto, bórralo antes de dictar. Los cambios recién se aplican al pulsar <strong>Publicar cambios</strong>.
      </p>

      <section className={styles.section}>
        <h3 className={styles.sectionTitle}>Datos principales</h3>
        <div className={styles.formGrid}>
          <div className={styles.field}>
            <label htmlFor="admin-id" className={styles.label}>
              ID (número entero único)
            </label>
            <div className={styles.inputWithVoice}>
              <input
                id="admin-id"
                className={styles.input}
                type="text"
                inputMode="numeric"
                value={draft.fields.id}
                onChange={(event) => onChange({ id: event.target.value })}
                autoComplete="off"
              />
              <VoiceButton
                onTranscript={handleNumberVoice('id')}
                onError={notifyVoiceError}
                label="Dictar ID por voz"
              />
            </div>
          </div>

          <div className={styles.field}>
            <label htmlFor="admin-name" className={styles.label}>
              Nombre *
            </label>
            <div className={styles.inputWithVoice}>
              <input
                id="admin-name"
                className={styles.input}
                type="text"
                value={draft.fields.name}
                onChange={(event) => handleNameChange(event.target.value)}
                placeholder="Vestido corto blanco en A con encaje"
                autoComplete="off"
              />
              <VoiceButton onTranscript={handleNameVoice} onError={notifyVoiceError} label="Dictar nombre por voz" />
            </div>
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
              <VoiceButton onTranscript={handleSlugVoice} onError={notifyVoiceError} label="Dictar slug por voz" />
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
            <div className={styles.inputWithVoice}>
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
              <VoiceButton
                onTranscript={handleSimpleTextVoice('category')}
                onError={notifyVoiceError}
                label="Dictar categoría por voz"
              />
            </div>
          </div>

          <div className={styles.field}>
            <label htmlFor="admin-estado" className={styles.label}>
              Estado *
            </label>
            <div className={styles.inputWithVoice}>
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
              <VoiceButton
                onTranscript={handleEstadoVoice}
                onError={notifyVoiceError}
                label="Dictar estado por voz (Disponible o Agotado)"
              />
            </div>
            <small className={styles.hint}>Disponible o Agotado.</small>
          </div>

          <div className={styles.field}>
            <label htmlFor="admin-price" className={styles.label}>
              Precio (BOB) *
            </label>
            <div className={styles.inputWithVoice}>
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
              <VoiceButton
                onTranscript={handleNumberVoice('price')}
                onError={notifyVoiceError}
                label="Dictar precio por voz"
              />
            </div>
            <small className={styles.hint}>Puedes dictar “doscientos treinta” o escribir 230.</small>
          </div>

          <div className={styles.field}>
            <label htmlFor="admin-currency" className={styles.label}>
              Moneda *
            </label>
            <div className={styles.inputWithVoice}>
              <input
                id="admin-currency"
                className={styles.input}
                type="text"
                list="admin-currency"
                value={draft.fields.currency}
                onChange={(event) => onChange({ currency: event.target.value })}
                autoComplete="off"
              />
              <VoiceButton
                onTranscript={handleCurrencyVoice}
                onError={notifyVoiceError}
                label="Dictar moneda por voz"
              />
            </div>
          </div>

          <div className={styles.field}>
            <label htmlFor="admin-stock" className={styles.label}>
              Stock *
            </label>
            <div className={styles.inputWithVoice}>
              <input
                id="admin-stock"
                className={styles.input}
                type="text"
                inputMode="numeric"
                value={draft.fields.stock}
                onChange={(event) => onChange({ stock: event.target.value })}
                autoComplete="off"
              />
              <VoiceButton
                onTranscript={handleNumberVoice('stock')}
                onError={notifyVoiceError}
                label="Dictar stock por voz"
              />
            </div>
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
          <div className={styles.inputWithVoice}>
            <textarea
              id="admin-descripcion"
              className={styles.textarea}
              rows={4}
              value={draft.fields.descripcion}
              onChange={(event) => onChange({ descripcion: event.target.value })}
              placeholder="Vestido corto blanco en A con encaje, con corset en toda la espalda."
            />
            <VoiceButton
              onTranscript={handleDescriptionVoice}
              onError={notifyVoiceError}
              label="Dictar descripción por voz"
            />
          </div>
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
            onError={notifyVoiceError}
            placeholder="S, M, L"
            helper="Separa con comas. Dicta por voz “S, M, L” o usa el micrófono y edita."
          />
          <ListField
            label="Tags de búsqueda *"
            inputId="admin-tags"
            value={draft.fields.tags}
            onChange={(tags) => onChange({ tags })}
            normalize={normalizeTags}
            onError={notifyVoiceError}
            placeholder="rojo, noche, corset, largo"
            helper="La búsqueda de la web y los productos relacionados usan SOLO estos tags. Añade sinónimos en minúsculas separados por comas."
          />
          <ListField
            label="Materiales"
            inputId="admin-materiales"
            value={draft.fields.materiales}
            onChange={(materiales) => onChange({ materiales })}
            normalize={normalizeMateriales}
            onError={notifyVoiceError}
            placeholder="Corset, Encaje"
            helper="Sepáralos con comas."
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
            <VoiceButton onTranscript={handleUrlVoice} onError={notifyVoiceError} label="Dictar URL por voz" />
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
        <button type="button" className={styles.dangerButton} onClick={onDelete} disabled={busy}>
          <FaTrash aria-hidden="true" /> {isNew ? 'Quitar borrador' : 'Eliminar producto'}
        </button>
      </div>
    </div>
  )
}

export default ProductForm
