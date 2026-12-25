# Auditoría visual QA: páginas públicas (Editorial y Estudio)

**Fecha:** 24-dic-2026 · **Alcance:** las 16 plantillas de `apps/web` · **Implementada el 24-dic-2026, sin publicar.**

**Método:** producción + entorno local con API simulada (48 notas, 3 revistas, 4 paquetes; textos largos, sin foto, fotos verticales y panorámicas), en el navegador de Orca a 375, 768 y 1280 px (y 1920 en portada, sección, nota y revistas). Checklists: `unslop-anything` y Web Interface Guidelines de Vercel.

## Estado de la implementación

Casillas marcadas = hecho y revisado en local con API simulada (375, 900 y 1280 px, con y sin notas). Lo que sigue abierto:

- **V2:** el sitio ya muestra solo el enlace cuando YouTube bloquea la inserción; falta activar "Permitir inserción" en YouTube Studio.
- **C2:** publicar un video exige título (el escrito o el del enlace). Los 48 de 50 publicados sin título siguen visibles: 10 de YouTube se rellenan solos si YouTube responde; los 34 de Facebook y los 4 de YouTube con inserción bloqueada se escriben a mano.
- **D6:** la foto principal tiene "Pie y crédito" en el editor y en la nota (migración `058_cover_caption.sql`).
- **C1** se resolvió sin dependencia nueva (`lib/markdown.ts`). Las imágenes del cuerpo solo pueden ser internas, por el aviso de privacidad.

Las consultas nuevas pasaron contra un Postgres 17 desechable. Sin probar: miniaturas y reproducción reales de YouTube, Drive y TikTok por las rutas nuevas.

## Resultado (antes de los cambios)

**12/24, necesita trabajo.** Ruta de tarea 1 · Veracidad 1 · Web nativa 3 · Estados 2 · Accesibilidad 3 · Identidad 2

La base es sana (marca propia, sin desbordes horizontales, contraste casi siempre correcto). El problema es que el sitio está hecho para **notas cortas de texto**: video, revistas y podcast no tienen un lugar equivalente, y varios elementos visibles son maqueta.

En producción hoy: 0 notas, 0 revistas, 0 paquetes comerciales y al menos 50 videos. La portada muestra solo dos promos.

## P0. Roto o falso

- [x] **V1. YouTube no reproduce (Error 153).** `referrer-policy: no-referrer` (Helmet, `apps/api/src/server.js:63`) impide que YouTube identifique el sitio. → Agregar `referrerpolicy="strict-origin-when-cross-origin"` al iframe (`apps/api/src/modules/social/index.js:175`). Comprobado en vivo: con ese atributo el mismo video reproduce. **S**
- [ ] **V2. 4 de los 14 videos de YouTube revisados tienen la inserción bloqueada** (ids 1842, 1836, 1833, 1813; oEmbed 401). → Activar "Permitir inserción" en YouTube Studio si son del canal; si no, mostrar solo el enlace. **S**
- [x] **V3. Los filtros "Hoy / Esta semana / Este mes" no filtran.** Solo cambian de color (`seccion/[seccion].astro:27`, `ChipGroup.astro`): 13 notas antes y después. → Quitarlos. **S**
- [x] **V4. La fecha se adelanta un día por la noche.** Producción decía "viernes 25" siendo jueves 24 en Perote. → `timeZone: 'America/Mexico_City'` en `lib/weather.ts:16` y `lib/format.ts:36`. **S**
- [x] **V5. Maquetas a la vista del público:** recuadro "espacio display" de todo el ancho y ~1,400 px de alto en secciones (`seccion/[seccion].astro:48`), "mapa del corredor" sin mapa (`comunidad.astro:54`), "foto: local" en notas sin imagen (`Cover.astro`). → Quitar los dos primeros; portada de respaldo con marca para el tercero. **S**
- [x] **V6. Estudio afirma cosas que no muestra:** "Marcas que ya confían en CREA" sin ninguna marca (`estudio/index.astro:21`), títulos de notas con estilo de testimonio (`:35`), "Descargar media kit" sin PDF (`:15`). → Ocultar el bloque si está vacío, quitar el estilo de cita, renombrar a "Solicitar media kit". **S**
- [x] **V7. Direcciones inexistentes:** cualquier URL equivocada muestra "Cannot GET" en inglés; `/seccion/loquesea` responde 200 con "Local" (`:11`). → `404.astro` con marca y 404 real en secciones. **S**
- [x] **V8. Texto legal con palabras pegadas a los enlaces** en `/terminos` y `/privacidad` ("crea-contenidos.comaceptas estos términos"). El salto de línea junto al `<a>` se pierde al compilar. → `{' '}` o dejar el enlace en la misma línea. **S**

## P1. Para que aguante cualquier contenido

- [x] **C1. El cuerpo de la nota solo admite párrafos** (`notas/[slug].astro:48,86`). Subtítulos, negritas, enlaces, listas, citas y videos salen como texto crudo (`## Título`, `**…**`). → Markdown con HTML saneado, imágenes con pie y videos con `SocialEmbed`. Requiere aprobar una dependencia. **M**
- [x] **C2. Producciones es un muro de recuadros negros.** 24 tarjetas sin portada, casi todas "Producción CREA"; una muestra una URL de Facebook como autor y "C… See more" como título. → Portada con botón de play, título obligatorio en el admin, no mostrar autores que sean URL. YouTube ya ofrece título ("Tercer Tiempo 82 x 1") y miniatura. **M**
- [x] **C3. Tarjetas de video disparejas:** al mezclar vertical y horizontal quedan huecos blancos de media tarjeta. → Mismo marco 16:9 en la cuadrícula; el formato real al reproducir. **S**
- [x] **C4. Revistas es invisible:** ningún menú ni pie enlaza a `/revistas`, y no está en el sitemap. Producciones solo aparece en el menú de la portada. → Un solo menú en todo el sitio: Secciones · Producciones · Revistas · Comunidad. **S**
- [x] **C5. Portadas de revista recortadas** a una franja de 220 px (`revistas/index.astro:47`) aunque son verticales. → Proporción 3:4 completa; mostrar el formato (cómic, revista, especial), que ya existe en los datos. **S**
- [x] **C6. Lector de revista:** páginas apiladas, limitadas a 760 px de alto, sin ampliar ni índice. → Página a todo el ancho, navegación por página y tocar para ampliar. **M**
- [x] **C7. Sin paginación:** secciones muestran 20 notas, producciones 24, revistas 24; lo anterior es inalcanzable desde el listado. La portada pide 100 y la API entrega máximo 50, así que una sección poco activa puede desaparecer. → "Ver más" con `?pagina=2` y una petición por sección en portada. **M**
- [x] **C8. La portada ignora el video:** la vista previa solo busca TikTok (`index.astro:21`) y no hay ninguno. → Mostrar las últimas producciones de cualquier red. **S**

## P2. Jerarquía y lectura

- [x] **D1. La portada no tiene nota principal:** cuatro tarjetas iguales. → Una principal grande + tres secundarias. **S**
- [x] **D2. Títulos de sección a 11 px.** `.section-block .head a` (`legacy.css:295`) también afecta al enlace dentro del `h2`; deberían medir 20 px. → `.head > a`. **S**
- [x] **D3. Letra muy pequeña:** cerca del 70 % de los textos de portada miden menos de 13 px. → Mínimo 13 px en metadatos, 15 en resúmenes, 18-20 en títulos de tarjeta, 17-18 en el cuerpo. **M**
- [x] **D4. Portada móvil de ~15,000 px** con el sitio lleno. → En móvil, secciones como lista compacta: una con foto y tres solo con título. **M**
- [x] **D5. Titulares largos:** 11 renglones a 34 px en móvil. → `clamp(26px, 6vw, 38px)` y `text-wrap: balance`. **S**
- [x] **D6. La nota no muestra su resumen** bajo el título, ni pie o crédito de foto. **S**
- [x] **D7. Secciones en escritorio:** lista angosta con más de la mitad de la pantalla vacía y sin resumen. → Lista + columna lateral con "Lo más leído". **S**

## P3. Accesibilidad y formularios

- [x] **A1.** Botón de cerrar menú de 15×22 px y enlaces del pie de 17 px de alto. → 44 px en el menú, 24 como mínimo en el pie. **S**
- [x] **A2.** Campos de 13 px: iOS suele hacer zoom al tocarlos. → 16 px en móvil (`legacy.css:352`). **S**
- [x] **A3.** Números de "Lo más leído" con contraste 1.42:1 (`legacy.css:330`). **S**
- [x] **A4.** Reproductores de YouTube sin título y de Facebook sin atributo `title`. **S**
- [x] **A5.** El menú móvil no retiene el foco; no hay enlace "Saltar al contenido". → `<dialog>` nativo. **S**

## Propuesta de portada

1. Nota principal + 3 secundarias
2. **Producciones:** últimos 4 videos con portada
3. Secciones con notas (las vacías no aparecen)
4. **Revistas:** últimas portadas verticales
5. **Tercer Tiempo:** último episodio + horario
6. Aliados · Newsletter

Regla: cada bloque aparece solo si tiene contenido, y si no hay notas el primer lugar lo ocupa el contenido más reciente de cualquier tipo. Hoy abriría con video, en vez de un hueco.

Todos los tipos comparten una tarjeta: portada, etiqueta de tipo (Nota, Video, Revista, Podcast), título, resumen opcional y fecha.

## Conservar

Paleta Pine/Ochre/Paper, la silueta del Cofre de Perote, Roboto Slab en titulares, el contraste claro/oscuro entre Editorial y Estudio, la carga de video con consentimiento y los estados vacíos.

## Orden sugerido

1. **V1 a V8 + C8 + D2** (todas S)
2. **C2 a C5**, porque video es lo único publicado hoy
3. **C1 y D1 a D7**, antes de publicar notas con regularidad
4. **C6, C7 y A1 a A5**

## No verificado

- Rendimiento (sin perfilar), zoom al 200 %, lector de pantalla y teléfonos físicos.
- Envío real de formularios, para no crear registros en producción.
- TikTok e Instagram: no hay videos publicados. `frame-src` no incluye Instagram, así que probablemente quedaría bloqueado.
- Podcast: no hay página pública que revisar.
