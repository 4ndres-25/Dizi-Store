import type { DraftFields, DraftProduct } from './types'

/**
 * Borradores guardados sin publicar.
 *
 * Viven en IndexedDB (no en `vestidos.json`) porque pueden estar incompletos y
 * no cumplir el contrato `Vestido`. Ahí sí caben las imágenes pendientes
 * (File/Blob), así que un borrador guardado conserva sus fotos sin subirlas a R2.
 */

const DB_NAME = 'dizi-admin-drafts'
const DB_VERSION = 1
const STORE_NAME = 'drafts'

type StoredImage =
  | { kind: 'url'; url: string }
  | { kind: 'pending'; id: string; name: string; type: string; blob: Blob }

type StoredDraft = {
  key: string
  originalId: number | null
  fields: DraftFields
  images: StoredImage[]
  savedAt: number
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('Este navegador no permite guardar borradores localmente.'))
      return
    }

    const request = indexedDB.open(DB_NAME, DB_VERSION)

    request.onupgradeneeded = () => {
      const database = request.result
      if (!database.objectStoreNames.contains(STORE_NAME)) {
        database.createObjectStore(STORE_NAME, { keyPath: 'key' })
      }
    }

    request.onsuccess = () => resolve(request.result)
    request.onerror = () =>
      reject(request.error ?? new Error('No se pudo abrir el almacenamiento local del navegador.'))
  })
}

function cloneFields(fields: DraftFields): DraftFields {
  return {
    ...fields,
    tallas: [...fields.tallas],
    tags: [...fields.tags],
    materiales: [...fields.materiales],
  }
}

function toStoredDraft(draft: DraftProduct): StoredDraft {
  return {
    key: draft.key,
    originalId: draft.originalId,
    fields: cloneFields(draft.fields),
    images: draft.images.map((image) =>
      image.kind === 'url'
        ? { kind: 'url', url: image.url }
        : {
            kind: 'pending',
            id: image.id,
            name: image.file.name,
            type: image.file.type,
            blob: image.file,
          },
    ),
    savedAt: Date.now(),
  }
}

function fromStoredDraft(record: StoredDraft): DraftProduct {
  return {
    key: record.key,
    originalId: record.originalId,
    dirty: true,
    fields: cloneFields(record.fields),
    images: record.images.map((image) =>
      image.kind === 'url'
        ? { kind: 'url', url: image.url }
        : {
            kind: 'pending',
            id: image.id,
            file: new File([image.blob], image.name, { type: image.type }),
            previewUrl: URL.createObjectURL(image.blob),
          },
    ),
  }
}

export async function saveDraftToStorage(draft: DraftProduct): Promise<void> {
  const database = await openDatabase()
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, 'readwrite')
      transaction.objectStore(STORE_NAME).put(toStoredDraft(draft))
      transaction.oncomplete = () => resolve()
      transaction.onerror = () =>
        reject(transaction.error ?? new Error('No se pudo guardar el borrador.'))
      transaction.onabort = () =>
        reject(transaction.error ?? new Error('No se pudo guardar el borrador.'))
    })
  } finally {
    database.close()
  }
}

export async function listSavedDrafts(): Promise<DraftProduct[]> {
  const database = await openDatabase()
  try {
    const records = await new Promise<StoredDraft[]>((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, 'readonly')
      const request = transaction.objectStore(STORE_NAME).getAll()
      request.onsuccess = () => resolve((request.result ?? []) as StoredDraft[])
      request.onerror = () =>
        reject(request.error ?? new Error('No se pudieron leer los borradores guardados.'))
    })

    return records.sort((a, b) => b.savedAt - a.savedAt).map(fromStoredDraft)
  } finally {
    database.close()
  }
}

export async function deleteSavedDraft(key: string): Promise<void> {
  const database = await openDatabase()
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, 'readwrite')
      transaction.objectStore(STORE_NAME).delete(key)
      transaction.oncomplete = () => resolve()
      transaction.onerror = () =>
        reject(transaction.error ?? new Error('No se pudo eliminar el borrador guardado.'))
      transaction.onabort = () =>
        reject(transaction.error ?? new Error('No se pudo eliminar el borrador guardado.'))
    })
  } finally {
    database.close()
  }
}
