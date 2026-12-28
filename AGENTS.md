# AGENTS.md — Dizi Store

Guía para agentes de IA que trabajen en este repositorio. Leer esto antes de explorar o modificar el proyecto.

**Regla obligatoria:** al terminar cualquier tarea que cambie reglas, convenciones, arquitectura, flujos, tecnologías, comandos, estructura o variables de entorno (no ajustes menores como textos o estilos puntuales), actualiza este `AGENTS.md` en la misma tarea para reflejar el cambio, sin esperar a que el usuario lo pida. Este archivo debe seguir siendo la fuente de verdad para las próximas sesiones.

## 1. Qué es el proyecto

**Dizi Store** es un catálogo online estático de ropa y accesorios (vestidos, conjuntos, tops) dirigido a Bolivia. Es una SPA de React + TypeScript + Vite.

- **No** tiene backend, API, base de datos, carrito de compras ni pasarela de pago.
- Las ventas/consultas se hacen por **WhatsApp** (`https://wa.me/59172234794`) y redes sociales.
- Los precios están en bolivianos (`BOB`).
- Todo el catálogo vive en un JSON local (`src/data/vestidos.json`).
- El sitio está desplegado como SPA estática: el enlace de producto que genera el código apunta a `https://dizistore.pages.dev` (Cloudflare Pages). También existe `vercel.json` con rewrite SPA para Vercel.
- **La web pública sigue siendo 100 % estática** (sin backend ni secretos). Además existe un **panel de administración local** en `/admin` que solo vive mientras corre `npm run dev` (middleware del servidor de desarrollo de Vite): permite crear/editar/eliminar productos, gestionar listas de precios (porcentajes y precios individuales) y elegir cuál se muestra en la tienda, activar el modo «Sin precios», aplicar ofertas/descuentos por producto, dictar campos por voz, subir imágenes a Cloudflare R2 y guardar `src/data/vestidos.json` + `src/data/precios.json` con un solo botón. En producción `/admin` no tiene servidor detrás; ver secciones 7.1 y 7.2.

## 2. Tecnologías y versiones

Runtime local conocido: **Node v22.24.0**, **npm 10.9.9**, lockfile **v3**. No usar yarn/pnpm/bun (hay `package-lock.json` de npm).

Requisitos de engine: Vite 7 exige `node ^20.19.0 || >=22.12.0`; `react-router-dom` exige `node >=20.0.0`.

Dependencias directas (rango en `package.json` → versión instalada real en `node_modules` / `package-lock.json`):

| Paquete | package.json | Instalada |
|---|---|---|
| `react` | `^19.2.0` | `19.2.3` |
| `react-dom` | `^19.2.0` | `19.2.3` |
| `react-icons` | `^5.5.0` | `5.5.0` |
| `react-router-dom` | `^7.12.0` | `7.12.0` |
| `react-zoom-pan-pinch` | `^3.7.0` | `3.7.0` |
| `vite` | `^7.2.4` | `7.3.1` |
| `@vitejs/plugin-react` | `^5.1.1` | `5.1.2` |
| `typescript` | `~5.9.3` | `5.9.3` |
| `eslint` | `^9.39.1` | `9.39.2` |
| `@eslint/js` | `^9.39.1` | `9.39.2` |
| `typescript-eslint` | `^8.46.4` | `8.53.0` |
| `eslint-plugin-react-hooks` | `^7.0.1` | `7.0.1` |
| `eslint-plugin-react-refresh` | `^0.4.24` | `0.4.26` |
| `globals` | `^16.5.0` | `16.5.0` |
| `@types/node` | `^24.10.1` | `24.10.7` |
| `@types/react` | `^19.2.5` | `19.2.8` |
| `@types/react-dom` | `^19.2.3` | `19.2.3` |
| `aws4fetch` (devDependency) | `^1.0.20` | `1.0.20` |

Notas de configuración:

- **Vite**: `@vitejs/plugin-react` + plugin local `adminPlugin()` (`admin/adminPlugin.ts`). `server.allowedHosts: true`. Sin alias de paths ni proxy.
- **TypeScript**: `strict: true`, `target: ES2022`, `module: ESNext`, `moduleResolution: bundler`, `jsx: react-jsx`, `verbatimModuleSyntax: true`, `erasableSyntaxOnly: true`, `noEmit: true`. En `tsconfig.app.json` `noUnusedLocals`/`noUnusedParameters` están en `false`. `tsconfig.node.json` cubre `vite.config.ts` (y por import `admin/adminPlugin.ts`), target ES2023, types node, noUnused en true.
- **ESLint**: flat config (`eslint.config.js`), ignora `dist`, extiende `js.recommended`, `tseslint.recommended`, `react-hooks` flat recommended y `react-refresh` vite. `admin/**/*.ts` y `vite.config.ts` usan `globals.node`.
- **Estilos**: CSS Modules por componente/página (`*.module.css`) + `src/index.css` global. Sin Tailwind, sin librería de UI. El panel admin usa `src/pages/Admin/Admin.module.css`.
- **Fuentes**: `Poppins` (importada en `src/index.css`) y `Zalando Sans Expanded` (link en `index.html`).
- **Analytics**: script de Plausible en `index.html`.
- **Sin tests**: no hay framework ni script de test.
- **Sin backend desplegado**: la web pública no tiene API ni `fetch`; el único código de red es el panel admin local (`src/pages/Admin/api.ts` → `/api/admin/*`), servido por el middleware de `vite` en desarrollo. La subida a R2 se firma en el servidor local con `aws4fetch` (SigV4).

## 3. Estructura de carpetas

```text
Dizi_Store/
├─ admin/
│  └─ adminPlugin.ts                # middleware local de Vite: auth, sesión, catálogo y subida R2
├─ scripts/
│  └─ hash-password.mjs             # genera ADMIN_PASSWORD_HASH (scrypt)
├─ public/
│  └─ dizi.png                      # favicon (/dizi.png)
├─ src/
│  ├─ main.tsx                      # entry point (StrictMode + createRoot)
│  ├─ App.tsx                       # BrowserRouter, rutas y estado global de búsqueda
│  ├─ App.css                       # vacío (importado por App.tsx)
│  ├─ index.css                     # estilos globales + @import fuente Poppins
│  ├─ assets/
│  │  ├─ react.svg                  # sin uso
│  │  └─ Images/
│  │     ├─ dizi.jpg                # logo del Header
│  │     ├─ daisy.png               # flor decorativa en Home
│  │     ├─ bolsa-de-mano.png       # imagen de estado vacío en Favoritos
│  │     └─ bolsaDeMano.png         # sin uso
│  ├─ components/
│  │  ├─ Header/                    # barra superior + buscador desktop/móvil + link Favoritos + Menu
│  │  ├─ Menu/                      # drawer lateral de redes sociales
│  │  ├─ Footer/                    # enlaces legales + redes sociales
│  │  ├─ LayoutConHeader/           # Header + <Outlet /> para rutas internas
│  │  ├─ TarjetaHome/               # tarjeta de producto con corazón de favoritos
│  │  ├─ BotonSimple/               # botón de filtro de talla
│  │  ├─ NotificacionFavoritos/     # toast "añadido/eliminado de favoritos"
│  │  └─ Scroll/                    # ScrollToTop al cambiar de pathname
│  ├─ pages/
│  │  ├─ Home/Home.tsx              # catálogo: búsqueda, filtro talla, paginación, favoritos
│  │  ├─ ProductoSelecionado/       # detalle /producto/:slug (¡carpeta con typo "Selecionado"!)
│  │  ├─ Favoritos/                 # /favoritos
│  │  ├─ Contacto/                  # /contacto
│  │  ├─ SobreNosotros/             # /sobre-nosotros
│  │  ├─ PoliticaPrivacidad/        # /politica-de-privacidad
│  │  ├─ TerminosCondiciones/       # /terminos-y-condiciones
│  │  └─ Admin/                     # /admin: panel local (Index, ProductForm, PricingPanel, OffersPanel, ListField, VoiceButton,
│  │                                #   VoiceTextarea, api.ts, draftStorage.ts, draftUtils.ts, dictation.ts, listParsing.ts, useVoiceInput.ts, types.ts, CSS module)
│  ├─ data/
│  │  ├─ vestidos.json              # catálogo completo (244 productos; `price` = precio estándar/base)
│  │  └─ precios.json               # listas de precios, lista activa, visibilidad (`showPrices`) y ofertas por producto
│  ├─ types/
│  │  ├─ Vestidos.ts                # interface Vestido
│  │  └─ Precios.ts                 # PriceList / PricingConfig
│  └─ utils/
│     ├─ precios.ts                 # lógica pura: resolver precio de lista/oferta, redondeo, formato, lista activa
│     └─ precioCatalogo.ts          # info pública de precio (visibilidad, lista activa y oferta) según `src/data/precios.json`
├─ index.html                       # título "dizi-store", favicon, fuentes, Plausible
├─ opencode.json                    # permisos de OpenCode (deniega .env, .pem, .key)
├─ .env.example                     # plantilla documentada (sin secretos reales)
├─ .env                             # LOCAL Y SECRETO — PROHIBIDO LEERLO (ignorado por git)
├─ package.json / package-lock.json # npm, lockfile v3
├─ vite.config.ts                   # plugin react + allowedHosts
├─ vercel.json                      # rewrite /(.*) -> /index.html (fallback SPA)
├─ tsconfig.json / tsconfig.app.json / tsconfig.node.json
├─ eslint.config.js
├─ public/                          # solo favicon
└─ README.md                        # plantilla genérica de Vite (no describe el proyecto)
```

## 4. Rutas y funcionamiento

| Ruta | Página | Layout |
|---|---|---|
| `/` | `Home` | Dentro de `LayoutConHeader` (Header visible) |
| `/producto/:slug` | `ProductoSelecionado` | Dentro de `LayoutConHeader` |
| `/favoritos` | `Favoritos` | Dentro de `LayoutConHeader` (el Header la enlaza como `/Favoritos`; RR7 matchea sin distinguir mayúsculas) |
| `/politica-de-privacidad` | `PoliticaPrivacidad` | Standalone (sin Header/Footer propios) |
| `/terminos-y-condiciones` | `TerminosCondiciones` | Standalone |
| `/sobre-nosotros` | `SobreNosotros` | Standalone |
| `/contacto` | `Contacto` | Standalone |
| `/admin` (y `/admin/*`) | `Admin` (lazy chunk) | Standalone, solo en desarrollo local; login propio |

Comportamiento clave:

- **Home**:
  - `ITEMS_POR_PAGINA = 16`.
  - Query params: `search`, `page`, `reset`. `page` arranca en 1; `reset=true` limpia `reset`/`page`, resetea la talla y hace scroll arriba.
  - La búsqueda hace split por espacios en keywords y puntúa cada vestido según cuántos **tags** contienen cada keyword (orden descendente por coincidencias). **Solo busca en `tags`**, no en `name` ni `descripcion`.
  - Filtro por talla con botones fijos: `Todas las tallas`, `XXS`, `XS`, `S`, `M`, `L`, `XL`, `XXL`. (El JSON también tiene `1XL` y `2XL`, pero no aparecen como botones de filtro).
  - Favoritos: se leen/escriben en `localStorage` con clave **`"Favoritos"`**, valor JSON `number[]` de IDs.
  - El precio visible de cada tarjeta sale de `infoPrecioCatalogo(producto)` (visibilidad `showPrices`, lista activa y oferta del producto). Si hay oferta se muestra el precio anterior tachado (`precioAnterior`) y el precio rebajado en rojo (`precio`); si no, el precio de la lista activa en dorado; con «Sin precios» (`mostrar: false`) no se pasa precio a `TarjetaHome` y no se pinta nada. Formato `Bs ...`.
- **ProductoSelecionado**:
  - Busca el vestido por `slug` en `vestidos.json`. Si no existe, muestra campos vacíos.
  - Galería con imagen principal, miniaturas y modal con zoom/pan (`react-zoom-pan-pinch`). Si `estado === "Agotado"`, sobre la esquina superior derecha de la imagen principal se muestra una cinta diagonal roja vino con texto dorado «AGOTADO» (`productoSeleccionado__agotadoRibbon`, elegante y discreta, sin bloquear la imagen); convive con el texto rojo AGOTADO de la fila de tallas.
  - Sin oferta y con precios visibles, muestra el precio debajo del título como una etiqueta colgante dorada con punta, agujero y rayas diagonales (solo el precio en texto oscuro), con un vaivén sutil anclado a la punta (se desactiva con `prefers-reduced-motion`), para que no se confunda con el título dorado. Con oferta muestra dos etiquetas colgantes superpuestas: la dorada con el precio anterior tachado y la roja con el precio rebajado en blanco. En modo «Sin precios» no se muestra ninguna etiqueta.
  - Botón de WhatsApp con mensaje prellenado que incluye nombre y `https://dizistore.pages.dev/producto/{slug}`.
  - Productos relacionados: mismo dataset excluyendo el actual, ordenados por cantidad de `tags` compartidos; sus tarjetas muestran la misma información de precio/oferta que en Home.
- **Favoritos**: muestra las tarjetas cuyos IDs están en `localStorage["Favoritos"]` (con el precio/oferta activos si están visibles); si está vacío, muestra imagen `bolsa-de-mano.png`.
- **Footer**: enlaces a las 4 páginas legales/informativas + WhatsApp, TikTok (`@dizistore.bol`) y Facebook.

## 5. Cómo instalar, correr, compilar y probar

Desde la raíz del repo (PowerShell en Windows):

```bash
# Instalar dependencias (reproducible, usa package-lock.json)
npm ci
# o, si se están cambiando dependencias:
npm install

# Desarrollo con HMR (Vite, por defecto http://localhost:5173)
npm run dev

# Build de producción: typecheck (tsc -b) + bundle Vite -> dist/
npm run build

# Servir el build localmente
npm run preview

# Lint
npm run lint

# Generar ADMIN_PASSWORD_HASH para .env (pide la contraseña de forma oculta; mínimo 8 caracteres)
npm run admin:hash-password
```

Para usar el panel admin: copia `.env.example` a `.env` (si aún no existe), completa `ADMIN_USER`, `ADMIN_PASSWORD_HASH` y las variables `R2_*`, ejecuta `npm run dev` y abre `http://localhost:5173/admin`. No hace falta configurar nada para que la web pública funcione; el panel solo se activa con `npm run dev`. Tras pulsar **Publicar cambios**, los cambios están en `src/data/vestidos.json` (y las imágenes ya en R2), pero para producción hay que hacer commit/push y redeploy.

Estado actual de verificación (línea base, ya existía antes de cambios de agentes):

- `npm run build`: **PASA** correctamente.
- `npm run lint`: **FALLA** con **44 errores y 1 warning** preexistentes (archivos nuevos del panel admin no añaden errores). Principales causas: `{}` en tipos/params dispara `@typescript-eslint/no-empty-object-type` y `no-empty-pattern`; imports/variables sin usar (`Header`, `datosDesdeHeader`, etc.); `prefer-const` y `no-explicit-any` en `Header/Index.tsx`; `react-hooks/set-state-in-effect` en `Header`, `Home` y `ProductoSelecionado`; warning de `exhaustive-deps` en `Header`. No asumir que el lint está limpio; al terminar una tarea comparar contra esta base y no hacer limpiezas masivas no solicitadas.
- **No hay tests automatizados** (`npm test` no existe). Verificación manual: `npm run build` + revisar en navegador las rutas afectadas (Home, búsqueda, paginación, tallas, favoritos, detalle con zoom y WhatsApp). Para el panel admin se probaron con servidor Vite temporal: login correcto/incorrecto, GET catálogo, PUT con catálogo sin cambios y con un producto extra, logout (401 posterior), bloqueo de `/.env` (404) y `/admin` sirviendo la SPA.

## 6. Catálogo: `src/data/vestidos.json` y tipo `Vestido`

Es un array de objetos con esta forma (ver `src/types/Vestidos.ts`):

```ts
interface Vestido {
  id: number;
  name: string;
  category: string;
  largo_del_producto: string;
  descripcion: string;
  color: string;
  tono: string;
  tipo_tela: string;
  tallas: string[];
  estado: string;          // "Disponible" | "Agotado"
  price: number;           // BOB
  currency: string;        // "BOB"
  tags: string[];
  image: string[];         // URLs absolutas; image[0] = miniatura de tarjeta
  stock: number;
  materiales: string[];
  mangas: string;
  corte: string;
  slug: string;            // usado en /producto/:slug y en el link de WhatsApp
}
```

Datos actuales: **244 productos** (IDs entre 3 y 323, no contiguos), todos los precios en `price` son el **precio estándar/base** en BOB (la lista activa se resuelve con `src/data/precios.json`, ver 7.2). Categorías vistas: `vestidos`, `Conjunto`, `top`. Tallas vistas: `S`, `M`, `L`, `XS`, `XL`, `XXS`, `XXL`, `1XL`, `2XL`. Las URLs de imagen son todas de Cloudflare R2 (`https://cdn.dizi-store.com/...`).

Reglas al editar/agregar productos:

- JSON válido; cada objeto debe cumplir la interfaz `Vestido`.
- `price` en `vestidos.json` es el precio de la lista «Estándar» (base para los ajustes porcentuales); no guarda el precio de la lista activa.
- `id` único. `slug` nuevo único, aunque el catálogo original ya traía **4 slugs duplicados** (2 apariciones cada uno): el panel y el servidor permiten conservar esos duplicados heredados sin tocarlos, pero rechazan introducir slugs duplicados nuevos. No "arregles" esos slugs en masa sin pedirlo (rompería URLs públicas existentes).
- `image` no debe estar vacío y todas las URLs deben ser absolutas (`https://...`); `image[0]` se usa en tarjetas. Todas las imágenes deben servirse desde Cloudflare R2 (`https://cdn.dizi-store.com/<archivo>.<ext>`, raíz del bucket o bajo `R2_PREFIX` si se define): no usar hosts externos (Imgur u otros) ni crear subcarpetas nuevas para imágenes.
- `tags` en minúsculas y con sinónimos relevantes: de ahí salen la búsqueda y los relacionados. Si agregas un producto que debe aparecer en búsquedas, agrega los términos a `tags`.
- `estado` debe ser `"Disponible"` o `"Agotado"` (la vista de detalle muestra DISPONIBLE/AGOTADO según `estado === "Disponible"`).
- `currency`: `"BOB"`, `price` numérico.
- El filtro de tallas de Home solo muestra `XXS`–`XXL`; si se necesita filtrar `1XL`/`2XL` habría que tocar `Home.tsx`.

## 7. Imágenes y Cloudflare R2 (respuesta importante)

- Las imágenes del catálogo son **URLs públicas absolutas** guardadas en `vestidos.json`, **todas** bajo el dominio `https://cdn.dizi-store.com/` (bucket R2 público con dominio personalizado). Ya no se usa Imgur ni ningún host externo: las referencias de `i.imgur.com` se migraron a R2 en la raíz del bucket, conservando el id original como nombre de archivo (p. ej. `https://cdn.dizi-store.com/q7bzkyD.png`, con extensión real `.png` o `.jpg`).
- Se renderizan directamente con `<img src={...}>` (en `TarjetaHome` y `ProductoSelecionado`, entre otros). El navegador hace un **GET anónimo** al dominio público.
- **Anti-hotlink del CDN (regla WAF)**: `cdn.dizi-store.com` responde **403** a peticiones sin un `Referer` permitido. Comprobado: `Referer: https://dizistore.pages.dev/`, `http://localhost:5173/` y `http://127.0.0.1:5173/` dan **200**; sin `Referer` o con `https://example.com/` da **403**. Los navegadores envían el Referer solos al cargar `<img src>` desde la web pública o el dev local; cualquier verificación o script HTTP contra el CDN debe mandar un `Referer` permitido (y cabeceras de navegador).
- **No se necesita ninguna clave secreta para pedir las imágenes y la web pública no envía ninguna**: el sitio renderiza URLs públicas con `<img src>`; no hay URLs firmadas ni headers `Authorization` en el navegador. Las variables de entorno no se exponen al bundle (sin prefijo `VITE_`).
- **Subida desde el panel admin local**: el navegador envía el archivo a `POST /api/admin/upload` (solo loopback + sesión autenticada); el middleware de Vite (`admin/adminPlugin.ts`) firma un `PUT` a `https://<R2_ACCOUNT_ID>.r2.cloudflarestorage.com/<R2_BUCKET>/<clave>` con `aws4fetch` usando `R2_ACCESS_KEY_ID`/`R2_SECRET_ACCESS_KEY` que solo existen en el proceso Node local. El navegador nunca ve esas credenciales. Luego devuelve la URL pública `${R2_PUBLIC_URL}/${clave}` y esa URL se guarda en `image[]` de `vestidos.json`. Acepta JPG/PNG/WEBP/GIF hasta 20 MB y valida el magic number del archivo.
- **Nunca** poner credenciales de R2 (Access Key ID / Secret Access Key) en el frontend, en `VITE_*`, en `vestidos.json` ni en `.env.example`. La única forma segura de subir sin backend desplegado es este servidor local; si algún día se necesita subir desde la web pública desplegada, haría falta un backend/Worker que guarde los secretos del lado servidor.
- Para que las imágenes sigan cargando, el bucket/dominio `cdn.dizi-store.com` debe permanecer con lectura pública. Si se hace privado, `<img src>` dejará de funcionar (haría falta firmar URLs desde servidor).

### 7.1 Panel de administración local (`/admin`)

Cómo funciona:

- **Dónde vive**: UI en `src/pages/Admin/` (cargada con `React.lazy` en `src/App.tsx`), API y lógica de servidor en `admin/adminPlugin.ts` (plugin de Vite activo solo con `apply: 'serve'`, es decir, `npm run dev`). El build estático (`npm run preview`/producción) no incluye el middleware; en producción `/admin` muestra un aviso de que solo funciona en local.
- **Configuración en `.env`** (ver `.env.example`; NUNCA leer `.env` desde el agente):
  - `ADMIN_USER` y una de estas dos opciones:
    - `ADMIN_PASSWORD`: contraseña en claro (mínimo 8 caracteres). Es la opción cómoda; `.env` no se versiona y solo la lee el servidor local.
    - `ADMIN_PASSWORD_HASH`: `scrypt$<salt>$<hash>` generado con `npm run admin:hash-password` (recomendada; el generador acepta cualquier contraseña de 8+ caracteres).
    - Si existen ambas, el servidor usa `ADMIN_PASSWORD_HASH`.
  - `R2_ACCOUNT_ID`, `R2_BUCKET`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_PUBLIC_URL` (ej. `https://cdn.dizi-store.com`), `R2_PREFIX` opcional (vacío = raíz del bucket).
  - Las variables NO llevan prefijo `VITE_` a propósito; `adminPlugin.ts` las lee en Node con `loadEnv(mode, root, '')` + `process.env`.
- **Seguridad**:
  - Solo acepta peticiones desde loopback (`127.0.0.1`/`::1`); si se accede por IP de red, responde 403.
  - Login con usuario y contraseña; la contraseña se verifica en el servidor (scrypt si hay `ADMIN_PASSWORD_HASH`, o comparación en tiempo constante si se usa `ADMIN_PASSWORD`), límite de 5 intentos fallidos por IP cada 15 min (429 con `Retry-After`).
  - Sesión en memoria del proceso Vite (se pierde al reiniciar el servidor), token aleatorio de 32 bytes en cookie `dizi_admin_session` con `HttpOnly; SameSite=Strict; Path=/api/admin; Max-Age=28800` (8 h). Logout borra la sesión y la cookie.
  - Las peticiones no-GET exigen `Origin` del mismo host (protección CSRF adicional a SameSite).
  - El middleware bloquea antes que nada cualquier ruta que contenga `.env`, `.env.*` (salvo `.env.example`), `.git`, `*.pem`, `*.key` (404), complementando los `server.fs.deny` de Vite.
  - Sesiones y rate-limit viven en memoria: suficiente para uso local de un solo administrador; reiniciar `npm run dev` cierra sesiones.
- **Endpoints** (`/api/admin/*`, JSON):
  - `GET /session` → `{ authenticated, configured }` (público, sin sesión).
  - `POST /login` `{ username, password }`; `POST /logout`.
  - `GET /catalog` → `{ products, pricing }` (requiere sesión).
  - `PUT /catalog` `{ products, pricing }` (requiere sesión): valida ambos (productos: campos, tipos, `id` único, `estado` permitido, `tallas`/`tags`/`image` no vacíos, URLs http(s), slugs duplicados heredados permitidos; precios: una única lista estándar `id: "estandar"`, ids únicos, `activeListId` existente, porcentajes en rango, `overrides` numéricos por ID de producto, `showPrices` booleano si viene, `offers` objeto por ID numérico de producto con descuento numérico > 0 y < 100) y escribe `src/data/vestidos.json` y `src/data/precios.json` de forma atómica (archivo temporal + rename). Si `pricing` falta, conserva el archivo actual; al guardar poda `overrides` y `offers` de productos eliminados.
  - `POST /upload` (requiere sesión): cuerpo binario de la imagen con `Content-Type` JPG/PNG/WEBP/GIF; devuelve `{ url, key }`.
- **Flujo de trabajo en la UI**:
  - Lista lateral con búsqueda por **cualquier dato del producto** (nombre, ID, slug, categoría, descripción, color, tono, tela, tallas, estado, precio, moneda, tags, stock, materiales, mangas, corte e imágenes; sin distinguir mayúsculas ni acentos y exigiendo todas las palabras de la consulta). La lista arranca **vacía** y solo muestra productos cuando hay texto en el buscador (así no renderiza las 257 tarjetas de golpe); sin búsqueda, "Seleccionar todos" está deshabilitado. Tiene casillas para marcar varios productos, botón **Nuevo** y botón **Descartar** (recarga el catálogo guardado). Con productos marcados aparecen las acciones en bloque **Cambiar estado** (Disponible ↔ Agotado) y **Eliminar marcados** (pide confirmación). Se pueden crear/editar varios productos en cola (los borradores activos viven en memoria; hay aviso `beforeunload` si hay cambios sin publicar).
  - **Modo «Últimos»** en la lista lateral: botón que muestra los productos ordenados por `id` numérico descendente (los más recientes primero). La cantidad se escribe a mano en un input numérico (1–9999, por defecto 10) y hay atajos 5/10/15; no está limitada a 15. Al pulsarlo o cambiar la cantidad se limpia el buscador. Si hay texto en el buscador, **manda la búsqueda** (precedencia); al vaciarlo vuelve a mostrarse el modo «Últimos» si sigue activo. Funciona con selección múltiple y «Seleccionar todos».
  - Panel derecho con dos secciones: **Nuevos en cola** (productos nuevos, `originalId === null`, con buscador por cualquier dato) y **Borradores guardados** (ver abajo).
  - Interfaz **solo tema oscuro** (no hay selector claro/oscuro); todo el panel usa la paleta oscura de `Admin.module.css` con `color-scheme: dark`.
  - Login con botón de ojo en la contraseña para mostrar/ocultar lo que se escribe.
  - Formulario de producto con todos los campos de `Vestido`. El dictado por voz (Web Speech API, `es-ES`, Chrome/Edge; requiere permiso de micrófono y conexión al servicio del navegador) está **solo** en **Descripción**, **Tags de búsqueda** y **Materiales**; el texto se muestra en el campo **mientras se dicta** (incluido el texto provisional; al detener/terminar queda solo lo confirmado) y se añade al final del campo. Rendimiento: el texto provisional se muestra en estado local del campo (`VoiceTextarea` para Descripción; `text` local en `ListField` para Tags/Materiales), las actualizaciones en vivo se limitan a ~130 ms en `useVoiceInput`, y el borrador (`onChange`) solo se actualiza cuando el navegador confirma una frase final o al detener el dictado. Si el reconocimiento se corta solo por pausa/silencio, `useVoiceInput` lo reinicia automáticamente conservando lo confirmado; los errores de permiso/micrófono/red sí detienen el dictado. `tallas` se separa por comas/punto y coma/salto de línea. `tags` y `materiales` se separan por **espacios**; las frases de varias palabras se guardan como un solo elemento usando `PHRASE_SYNONYMS` de `listParsing.ts` (canónicas como `cierre invisible`, `azul marino`, `espalda abierta` y sus sinónimos, p. ej. `espalda descubierta`, `azul navy`, `manga tres cuartos`, sin distinguir acentos). Una frase nueva o literal se escribe entre comillas (`"nuevo tag"`). `listParsing.ts` cachea el índice de frases por vocabulario (`WeakMap`) y precarga los sinónimos del diccionario. Tags y Materiales tienen sugerencias desplegables por palabra/frase según el texto que se está escribiendo/dictando (solo se muestra la sugerencia, sin repetir las palabras anteriores). El vocabulario se calcula desde los tags/materiales actuales de todos los borradores (catálogo + nuevos/ediciones en cola, con caché por referencias) en `AdminIndex`, sin acumular prefijos parciales; al elegir una sugerencia se reemplaza solo la palabra actual y se conserva el resto del texto. Se normalizan (tallas mayúsculas sin duplicados, tags minúsculas sin duplicados, materiales conservan capitalización). El slug se autogenera del nombre en productos nuevos mientras no se edite a mano (botón de varita para regenerarlo).
  - Imágenes: por selector de archivos o arrastrar y soltar (quedan "pendientes R2" con vista previa local), o por URL pública. La primera imagen es la portada; se puede mover cualquier imagen a portada o quitarla.
  - **Guardar en cola y crear otro** valida el borrador actual y añade uno nuevo; el anterior queda en el panel derecho **Nuevos en cola** para reabrirlo. **Publicar cambios** (un solo botón) valida todos los productos, sube secuencialmente todas las imágenes pendientes a R2, convierte el borrador a `Vestido[]`, hace `PUT /catalog`, recarga el catálogo guardado y muestra el resultado. Si falla una subida, se detiene y conserva lo ya subido como URLs y lo pendiente como pendiente para reintentar. Las imágenes originales existentes se conservan como URLs sin volver a subirse.
  - **Guardar borrador** (botón en el formulario, tanto en productos nuevos como editados): guarda el borrador **aunque esté incompleto** (sin nombre, precio, tags, imágenes, etc.) en **IndexedDB** (`dizi-admin-drafts`, módulo `draftStorage.ts`, conservando también las imágenes pendientes como `Blob`), lo saca de la lista activa y lo muestra en **Borradores guardados** del panel derecho. Si era la edición de un producto existente, en la lista activa se restaura el producto original sin cambios; así un borrador incompleto no bloquea ni invalida «Publicar cambios». Los borradores guardados sobreviven a recargas y reinicios del servidor (y al logout), no se escriben en `vestidos.json` ni se suben a R2. Al abrir uno desde **Borradores guardados** se elimina de IndexedDB y vuelve al editor como borrador activo (si ya hay cambios sin publicar en ese producto, pide confirmación antes de reemplazarlos); también se puede eliminar individualmente con la papelera (pide confirmación). Ojo: los borradores guardados **no** se validan al publicar porque no están en la lista activa; hay que abrirlos para completarlos y publicarlos.
  - Tras publicar en local, la tienda en `npm run dev` ya usa el JSON nuevo; para producción queda hacer commit/push del repo (y desplegar) porque las imágenes ya están en R2.
  - Botón **Precios** en la barra superior: abre el panel secundario `PricingPanel.tsx` (modal sobre el admin, ancho hasta 1480 px) con la tarjeta **Sin precios** (modo ocultar todos los precios del catálogo público) y las listas de precios, además de una tabla editable de todos los vestidos (título, ID/slug, miniatura grande del producto, precio estándar y precio en la lista que se está editando). «Poner sin precios» pone `showPrices: false` en el borrador; «Volver a mostrar precios» o pulsar **Aplicar** en una lista lo reactiva (`showPrices: true`). Los cambios de precios entran en `hasChanges`, activan el aviso `beforeunload` y se guardan junto con el catálogo al pulsar **Publicar cambios** (también hay botón dentro del panel). Responsive: en ≤1120 px las listas pasan encima de la tabla con scroll del cuerpo del modal; en ≤760 px las filas de la tabla se convierten en tarjetas con etiquetas, las listas son un carrusel horizontal y los campos usan 16 px para evitar zoom en iOS.
  - Botón **Ofertas** en la barra superior (muestra el número de ofertas activas): abre `OffersPanel.tsx` (modal tipo galería con el mismo tema oscuro; cabecera, buscador por cualquier dato, «Seleccionar todos»/«Limpiar», campo de descuento en % y botones «Aplicar descuento»/«Quitar descuento»). La galería muestra todos los borradores activos como tarjetas con imagen y título (grid responsive: ~7 columnas en escritorio, 2 en móvil) y permite marcar varios; cada tarjeta con oferta muestra su insignia `-X%` y el precio de la lista activa junto al rebajado. Aplicar guarda el porcentaje (1–99) en `pricing.offers[String(id)]` para los productos seleccionados; quitar lo elimina. Los cambios entran en `hasChanges` y se publican con **Publicar cambios** (el botón del pie del modal también publica). Si el catálogo está en modo «Sin precios» avisa de que las ofertas se guardan pero no se verán importes hasta reactivarlos.

### 7.2 Listas de precios (`src/data/precios.json`)

- **Modelo** (`src/types/Precios.ts`): `PricingConfig { version: 1, activeListId, showPrices, lists: PriceList[], offers: Record<string, number> }`; cada `PriceList` tiene `id`, `name`, `percent` (ajuste respecto al precio estándar), `isStandard` y `overrides: Record<string, number>` (precios editados manualmente por ID de producto, solo listas no estándar). `showPrices` (booleano, por defecto `true`) controla si la tienda pública muestra precios; `offers` guarda el porcentaje de descuento activo (1–99) por ID de producto.
- **Lista por defecto**: `id: "estandar"`, `name: "Estándar"`, `percent: 0`, `isStandard: true`, `overrides: {}`. Su precio para cada producto es `Vestido.price` en `vestidos.json`. No se puede eliminar ni editar su porcentaje; sí se pueden editar sus precios individuales desde la tabla del panel (eso modifica el borrador del producto en `vestidos.json`).
- **Cálculo del precio**: para una lista no estándar, si el producto tiene override manual se usa ese número; si no, `roundPrice(precioEstándar * (1 + percent / 100))` (redondeo a 2 decimales). La lista «Estándar» devuelve siempre `Vestido.price`. Si el producto tiene oferta (`getOfferPercent`), el precio público final es `resolveOfferPrice(precioLista, descuento)` = `roundPrice(precioLista * (1 - descuento / 100))` y `precioLista` queda como precio anterior tachado. Funciones puras en `src/utils/precios.ts`; lectura pública en `src/utils/precioCatalogo.ts` (`infoPrecioCatalogo(producto)` → `{ mostrar, precio, precioAnterior, descuento }`) usando el JSON importado en build.
- **Crear precio**: el panel pide nombre, dirección (aumentar/disminuir) y porcentaje (> 0; para disminuir, < 100%). Crea una lista nueva calculada sobre el precio estándar de todos los productos; **no** se aplica automáticamente al catálogo. Nombres de listas únicos (sin distinguir mayúsculas/acentos). Las listas no estándar se pueden renombrar o cambiar de porcentaje (si había precios manuales se pide confirmación y se restablecen) y eliminar (confirmación; si era la activa se vuelve a «Estándar»). La lista estándar no se elimina.
- **Seleccionar/aplicar y modo sin precios**: el botón **Aplicar** de una lista actualiza `activeListId` (y reactiva `showPrices: true`) en el borrador del panel; la tarjeta **Sin precios** permite poner `showPrices: false` (la lista activa se conserva) u ocultar/volver a mostrar. La tienda pública usa los cambios recién cuando se pulsa **Publicar cambios** (que escribe `precios.json` y `vestidos.json`). `Descartar` recarga ambos archivos guardados.
- **Precios individuales**: la tabla del panel muestra todos los productos y permite editar el precio de cada uno en la lista que se está viendo (en estándar cambia el precio base; en una lista no estándar crea/actualiza un override marcado como «Manual», con botón para restablecer al cálculo porcentual). En listas no estándar también se pueden restablecer todos los manuales. Un producto nuevo o eliminado no rompe las listas: los porcentajes se calculan al vuelo y los overrides y ofertas huérfanos se podan al publicar.
- **Ofertas**: se gestionan desde `OffersPanel.tsx` y se guardan en `pricing.offers` (clave = ID de producto como string, valor = % de descuento 1–99). La oferta se aplica sobre el precio de la lista activa (o el override manual) y solo se muestra si `showPrices !== false`. En tablas/tarjetas públicas el precio anterior aparece tachado en gris y el rebajado en rojo (`#D32F2F`); en el detalle, dos etiquetas colgantes (dorada tachada + roja).
- **Catálogo público**: `TarjetaHome`, `ProductoSelecionado` y `Favoritos` usan `infoPrecioCatalogo(producto)`: muestran el precio de la lista activa o, si hay oferta, el anterior tachado y el rebajado; si `showPrices` es `false` no muestran ningún importe. `vestidos.json` sigue guardando `price` base/estándar. Tras publicar en local la tienda se actualiza al instante; para producción hay que commit/push/deploy como siempre.

## 8. Reglas clave (no romper)

1. **NUNCA leer `.env`** ni intentar acceder a su contenido por shell, `grep`, Node, scripts, ni saltar los permisos. `opencode.json` bloquea su lectura/edición. Tratar `.env` como secreto local inexistente para el agente. `.env.example` es la única plantilla válida y no contiene secretos reales.
2. **Nunca exponer secretos en el cliente** ni en archivos versionados. No commitear `.env` (ya está en `.gitignore`). No usar variables `VITE_` para credenciales privadas.
3. **No romper `npm run build`** (incluye `tsc -b` estricto). Verificar el build después de cambios de código o datos.
4. **No romper el contrato de datos**: `vestidos.json` debe seguir cumpliendo `Vestido`; `id` único; `slug` único para productos nuevos (los 4 slugs duplicados heredados se toleran sin crear duplicados nuevos); `image[0]` como portada; términos de búsqueda en `tags`. `precios.json` debe cumplir `PricingConfig` (exactamente una lista estándar `estandar`, `activeListId` existente, overrides no negativos, `showPrices` booleano, `offers` con IDs numéricos y porcentajes entre 1 y 99) y `vestidos.json.price` es siempre el precio estándar/base.
5. **No renombrar sin actualizar imports** carpetas/archivos existentes, en particular el typo `src/pages/ProductoSelecionado/Index.tsx` (la carpeta dice "Selecionado" y el CSS dice "Seleccionado"). Mantener el patrón `Index.tsx` + `*.module.css` en componentes/páginas.
6. **Idioma y negocio**: interfaz y textos en español; catálogo informativo sin pagos ni checkout; número de WhatsApp `+591 72234794` (`wa.me/59172234794`); precios en BOB; no inventar pasarelas de pago ni backend sin que lo pidan.
7. **Compatibilidad de favoritos**: mantener la clave de `localStorage` `"Favoritos"` con un array JSON de IDs numéricos.
8. **Estilos**: seguir con CSS Modules y variables/clases existentes; los estilos de cada componente/página viven en su `*.module.css`; fuente global Poppins, títulos Zalando Sans Expanded, color dorado `#C9A24D`; enfoque mobile-first (varios breakpoints en `@media (min-width: 1020px)`). No introducir Tailwind ni otra librería de estilos sin pedirlo.
9. **SPA**: cualquier hosting debe redirigir todas las rutas a `/index.html` (como `vercel.json`) para que `/producto/:slug` funcione al recargar. No eliminar `vercel.json`.
10. **Dependencias**: usar npm y mantener `package-lock.json` sincronizado. No actualizar versiones mayores ni mezclar gestores sin probar `npm run build` (combinación actual: React 19, React Router 7, Vite 7, TS 5.9).
11. **Lint**: es aceptable que el lint siga con la línea base de 44 errores/1 warning mientras no se pida limpiarla; no introducir errores nuevos ni hacer refactors masivos no relacionados.
12. **Analytics**: el script de Plausible en `index.html` es de producción; no quitarlo salvo que lo pidan.
13. **Imports de tipos**: por `verbatimModuleSyntax`, usar `import type { Vestido } from ...` para tipos.
14. **Panel admin**: no meter credenciales R2 en código del cliente ni en `VITE_*`; no quitar las comprobaciones de loopback, sesión, Origin, rate-limit ni el bloqueo de `.env` en `admin/adminPlugin.ts`. No hacer que `/admin` dependa de secretos para la web pública: el bundle público debe seguir funcionando sin `.env`. Los borradores activos viven en memoria del navegador; solo los **Borradores guardados** (botón «Guardar borrador») persisten en IndexedDB del navegador local (nunca en `vestidos.json` ni en el servidor). No prometer persistencia de los borradores activos entre recargas.
15. **Voz**: el dictado usa la Web Speech API nativa (`SpeechRecognition`/`webkitSpeechRecognition`) sin dependencias; solo funciona en navegadores compatibles (Chrome/Edge) con micrófono y red. Hay micrófono **solo** en Descripción, Tags de búsqueda y Materiales. `useVoiceInput`/`VoiceButton` entregan `onLive(finalText, interimText)` mientras se habla (con throttle de ~130 ms y reinicio automático tras cortes por pausa) y `onFinish(finalText)` al terminar; los campos capturan su texto base al iniciar (`onStart`) para escribir en vivo sin duplicar. Los campos muestran lo provisional en estado local y solo actualizan el borrador al confirmarse frases finales o al detener, para no re-renderizar el formulario en cada evento. Si se añaden campos nuevos al producto, actualizar `DraftFields`/`toVestido`/validaciones en `src/pages/Admin/` y `admin/adminPlugin.ts`; añadir `VoiceButton` únicamente si se pide. Para listas, usar `ListField` con `mode="words"` (tags/materiales) o `mode="comma"` (tallas) y ampliar `PHRASE_SYNONYMS` en `listParsing.ts` si hacen falta frases o sinónimos. Las sugerencias de Tags/Materiales se calculan en `AdminIndex` desde los tags/materiales actuales de todos los borradores (con caché por referencias, sin acumular prefijos parciales) y se pasan por `vocabulary` a `ListField`.
16. **Precios y ofertas**: las listas, la visibilidad (`showPrices`) y las ofertas (`offers`) viven en `src/data/precios.json` y se resuelven con `src/utils/precios.ts`; no duplicar precios activos dentro de `vestidos.json` (su `price` es el estándar). Cualquier cambio en el modelo de precios debe actualizar `PriceList`/`PricingConfig`, `validatePricing`/`prunePricing` de `admin/adminPlugin.ts`, los paneles `PricingPanel.tsx`/`OffersPanel.tsx` y la lectura pública `precioCatalogo.ts` (`infoPrecioCatalogo`). No eliminar la lista estándar ni permitir que `activeListId` apunte a una lista inexistente. Los precios del catálogo público deben salir siempre de `infoPrecioCatalogo` (no leer `producto.price` directo en la UI pública ni mostrar importes cuando `showPrices === false`).

## 9. Convenciones y rarezas conocidas

- Componentes de función con hooks; exports default; archivos `Index.tsx` dentro de cada carpeta de componente/página (excepto `Home/Home.tsx`). Imports relativos (no hay alias).
- Estado local con `useState`/`useMemo`; sin Redux/Zustand/Context. Favoritos vía `localStorage`.
- Iconos siempre desde `react-icons` (`fa`, `fa6`, `io`, `io5`, `gi`, `md`, `im`).
- `App.tsx` conserva estado global de búsqueda (`dataFiltered`, `noEncontro`, `searchClicked`) y props (`changeData`, `datosDesdeHeader`) que en gran parte son legado sin uso; `Header/Index.tsx` tiene variables muertas. Es código existente: no eliminarlo sin pedirlo.
- `index.html` tiene `lang="en"` aunque el contenido es en español.
- El texto de `PoliticaPrivacidad` menciona Google AdSense y Cloudflare Analytics, mientras que el script realmente cargado en `index.html` es Plausible. No asumir que uno corrige al otro sin pedirlo.
- Hay typos visibles en UI ("Favorios" en la notificación de favoritos, "Politica" sin tilde); no son requisitos, son deuda existente.

## 10. Permisos de OpenCode (`opencode.json`)

- `opencode.json` define `permission.read` y `permission.edit`: allow general y **deny** para `.env`, `*.env`, `.env.*`, `.env.`, `*.pem`, `*.key`; con excepción explícita `allow` para `.env.example` y `*.env.example` (así se puede crear/editar la plantilla sin abrir la puerta a secretos).
- `permission.bash` usa lista blanca: `allow` para comandos seguros de consulta/build (`ls`, `pwd`, `git status/diff/log/branch`, `npm run *`, `npm test*`, `npx tsc*`, `npx eslint*`, `echo *`) y `deny` para lecturas de `.env` o claves (`cat`, `head`, `tail`, `grep`, `less`, `type`, `Get-Content` sobre `.env`, `*.pem`, `*.key`); el resto de comandos pide confirmación (`ask`).
- **Nunca debilitar** las reglas que bloquean `.env`, `*.env`, `.env.*` (excepto `.env.example`), `*.pem` o `*.key`. Si se edita `opencode.json`, mantener JSON válido y esas protecciones.

## 11. Checklist al terminar una tarea

- [ ] `npm run build` pasa sin errores.
- [ ] Si se tocó UI/datos, verificar manualmente las rutas afectadas (`npm run dev`): Home, búsqueda/paginación/tallas, detalle y WhatsApp, favoritos.
- [ ] Si se agregó/editió un producto: JSON válido, tipo `Vestido` respetado, `id` único, `slug` único (salvo duplicados heredados), imágenes absolutas servidas desde R2 (`cdn.dizi-store.com`, sin hosts externos) y `tags` completos.
- [ ] Si se tocaron precios u ofertas: `precios.json` cumple `PricingConfig` (lista `estandar` presente, `activeListId` válido, `showPrices` booleano, `offers` con IDs existentes y % 1–99), el catálogo público muestra el precio/oferta o los oculta según corresponda y `vestidos.json.price` sigue siendo el precio estándar/base.
- [ ] Si se tocó el panel admin: `npm run build` pasa, `npx eslint admin scripts src/pages/Admin src/App.tsx` sin errores, y probar con `npm run dev` login, edición/creación en cola, dictado y publicación (sin dejar `vestidos.json` de prueba).
- [ ] No se leyó `.env` ni se filtraron secretos; `.env` sigue ignorado por git.
- [ ] Si la tarea cambió reglas, convenciones, arquitectura, flujos, stack, comandos, estructura o variables de entorno (aunque sea un ajuste pequeño), actualizar este `AGENTS.md` en la misma tarea sin que el usuario lo pida.
- [ ] Al reportar, indicar qué comandos se ejecutaron y su resultado (recordar que `npm run lint` ya falla en la línea base).
