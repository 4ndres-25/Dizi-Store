export type DraftFields = {
  id: string
  name: string
  category: string
  largo_del_producto: string
  descripcion: string
  color: string
  tono: string
  tipo_tela: string
  tallas: string[]
  estado: string
  price: string
  currency: string
  tags: string[]
  stock: string
  materiales: string[]
  mangas: string
  corte: string
  slug: string
}

export type PendingImage = {
  kind: 'pending'
  id: string
  file: File
  previewUrl: string
}

export type UrlImage = {
  kind: 'url'
  url: string
}

export type ImageItem = PendingImage | UrlImage

export type DraftProduct = {
  key: string
  originalId: number | null
  fields: DraftFields
  images: ImageItem[]
  dirty: boolean
}

export type ProductSuggestions = {
  categories: string[]
  largos: string[]
  tiposTela: string[]
  mangas: string[]
  cortes: string[]
  colores: string[]
  tonos: string[]
  tagVocabulary: string[]
  materialVocabulary: string[]
}

export type NoticeKind = 'error' | 'info' | 'success'

export type Notice = {
  kind: NoticeKind
  message: string
}
