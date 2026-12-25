# Auditoría de interfaz del panel admin

**Fecha:** 24-dic-2026 · **Alcance:** `apps/admin` completo · **Herramientas:** `unslop-anything` 4.0.0 (diagnóstico) y `unslop` (dirección visual) · **Base:** commit `e33a8f7`

La carta del proyecto es local (`.unslop-anything/chart.md`) y no se sube. Inventario de acciones: `AUDITORIA-UNSLOP-ADMIN-2026-12-24-inventario.md`.

## Resumen

**Estado general: leve en lo visual, grave en uso.** El panel tiene marca propia, es sobrio y no se desborda. Lo que falla es el trabajo diario: hay texto que se pierde, botones que gastan o despublican sin avisar y datos que no se pueden leer en teléfono.

Puntaje sobre 24 (Ruta de tarea, Verdad, Web nativa, Estados, Acceso, Identidad; 0 a 4 cada una). Es un juicio con evidencia, no una medición.

| Pantalla | Puntaje | R·V·N·E·A·I | Tareas |
|---|---|---|---|
| Inicio | 19 | 4·3·3·3·3·3 | A07, B01, D05 |
| Login | 18 | 3·4·3·3·2·3 | A02, B01, B06 |
| Aprobación | 17 | 3·4·3·2·3·2 | A02, A07, D05 |
| Producciones | 17 | 3·4·3·3·2·2 | B01, B02, B05 |
| Ideas | 16 | 3·4·3·2·2·2 | A02, B02, B05 |
| Publicadas | 15 | 2·3·3·3·2·2 | A05, D05 |
| Propuestas IA | 15 | 3·3·3·3·1·2 | A02, B02, B04, D04 |
| Pipeline comercial | 15 | 3·3·3·2·2·2 | A02, B01, B05, D06 |
| Editor de nota | 14 | 2·3·3·2·2·2 | A05, A07, A10, A11, B02 |
| Configuración | 14 | 2·2·3·2·3·2 | A02, A05, B02, B03, D03 |
| Métricas | 14 | 3·1·3·3·2·2 | D01 |
| Estado del agente | 14 | 3·2·3·2·2·2 | D03 |
| Leads | 13 | 1·3·3·3·1·2 | A06, B01 |
| Buenos días, Perote | 11 | 1·2·3·1·2·2 | A02, A05, A07, A08, D03 |
| RADAR | 9 | 1·1·2·1·2·2 | A01, A03, A04, A07, A08, B07, D02 |

**Sano, no tocar:** reflujo a 320 y 720 px (equivale a zoom de 200 %, 14 pantallas, 0 desbordes), foco visible en los primeros 34 controles de RADAR, foco y Escape en modales, enlace para saltar al contenido, estados vacíos, frase de confirmación para borrados masivos.

## Qué se revisó

- 32 vistas con datos a 390 y 1440 px; vacío, error y cargando a 390 px. API simulada, sin red real.
- 27 comprobaciones de comportamiento en el navegador. Lo marcado **Comprobado** se reprodujo ahí.
- Detector: 81 hallazgos (42 notables, 39 menores), clasificados abajo.

**No se revisó, o quedó sin verificar**
- Modo oscuro: el panel no lo tiene. Se acordó auditar solo el claro.
- Vacío, error y cargando a 1440 px.
- La pantalla "denegado": no se llegó a ver en el navegador.
- Lector de pantalla real, iPhone real (el zoom automático de iOS se deduce del tamaño de letra) y rendimiento (sin perfilar).
- Producción: no se entró. El formato de fechas de la API (A08) se dedujo del código.

### Detector: qué es real

| Regla | Hallazgos | Veredicto |
|---|---|---|
| `placeholder-label` | 39 | Reales en parte: casi todos tienen un `<label>` visible, pero sin `for`. Ver B02 |
| `img-no-alt` | 2 | Falso positivo: el sondeo del DOM no encontró imágenes sin `alt` |
| `focus-removed` | 1 | Falso positivo: `panel.css:95` es el destino del enlace para saltar, no un control |
| `sparkle-icon` | 5 | Marca las acciones con IA de forma constante. Pregunta E5 |
| `em-dash`, `template-punctuation` | 18 | Menor. Se corrige solo al tocar cada texto en la fase D |
| `edge-stripe` | 1 | Real, `radar.ts:215`. Ver D02 |
| `emoji-icon` | 4 | Real, `radar.ts:432-436`. Ver D02 |
| `reduced-motion` | 1 | Real, menor. Ver B06 |
| `status-dot` | 4 | Uno real: la sensibilidad en Propuestas (B04). Los demás llevan texto al lado |
| `tracked-caps-label` | 6 | Real. Ver C02 |

## Dirección visual aprobada

1. **Producto:** mesa de redacción que convierte señales de Perote en notas, con una persona que decide cada paso.
2. **Uso:** teléfono, una mano, varias veces al día. Las acciones quedan a la mano y nada escrito se pierde.
3. **Carácter:** directo, denso y sobrio, sin jerga técnica ni etiquetas en mayúsculas espaciadas.
4. **Color:** Ochre significa "espera tu decisión"; Pine, la acción principal y lo aprobado; rojo, riesgo.
5. **Firma:** el titular de cada nota o tema va en Roboto Slab.

## Backlog

Rutas relativas a `apps/admin/src/`. Las líneas son del commit base. **Verificación común a todas** (`V`): en `apps/admin`, `npx tsc --noEmit && npm test && npm run build`; con `npm run dev` abierto, `node e2e/smoke-render.mjs`. En `apps/api`, `node scripts/run-checks.js unit`.

### A. Rompe el trabajo

- [x] **A01 · Tocar un campo de Radar manual lanza una búsqueda de pago** · Crítica · S
  - **Dónde:** `screens/radar.ts:381`, `actions.ts:55`, `:231`, `:1415`. RADAR → Radar manual.
  - **Comprobado:** con un tema escrito, tocar "Fuentes específicas" envía `POST /api/listening/topics/detect` y borra el tema. Con el tema vacío sale un error al tocar cualquier campo. Enter no hace nada y el botón sigue activo durante la búsqueda.
  - **Causa:** el `<form>` lleva el mismo `data-action` que un handler de clic, y `closest('[data-action]')` lo encuentra desde cualquier campo.
  - **Cambio:** mover la lógica al caso `run-radar-manual` de `handleSubmit`, borrar el handler de clic y volver el botón `type="submit"`, deshabilitado mientras `radarBusy`. Conservar lo escrito al terminar (lo resuelve A02).
  - **No perder:** `run-radar-manual`, `apply-radar-preset`, `rm-topic`, `rm-zone`, `rm-category`, `rm-timeframe`, `rm-sources`, y el botón "Ficha" de los resultados.
  - **Listo cuando:** tocar campos no envía nada; botón y Enter envían una sola petición; hay un caso en `smoke-render.mjs`.
- [x] **A02 · Lo escrito se pierde cuando la pantalla se repinta** · Crítica · M
  - **Dónde:** `router.ts:99-113` (`render`). Afecta a boletín, login, ideas, clientes, usuarios, servicios, perfil, motivos de rechazo y devolución.
  - **Comprobado:** se borran el título del boletín al abrir la campana, al cambiar de pestaña y al fallar la vista previa; el correo del login tras una clave incorrecta; la idea si falla el envío; el cliente nuevo y el usuario nuevo si falla el alta; el comentario de devolución si falta el motivo.
  - **Cambio:** en `render()`, antes del `innerHTML`, guardar los campos con `id` cuyo valor difiere de su valor inicial (`defaultValue`, `defaultChecked`, opción `defaultSelected`), y restaurarlos después solo si el campo existe y su valor inicial no cambió. Si el valor inicial cambió, manda el dato nuevo. El cambio de pestaña del boletín necesita sincronizar el formulario antes de cambiar.
  - **Cuidado:** no debe revivir lo escrito tras un guardado correcto, un "Cancelar" o un cambio de registro, ni conservar contraseñas o códigos.
  - **No perder:** nada del inventario; editor y Producciones ya sincronizan por su cuenta.
  - **Listo cuando:** los casos de arriba conservan el texto, y un alta correcta deja el formulario limpio. Casos en `smoke-render.mjs`.
- [x] **A03 · "Seleccionar todos en esta página" marca 50 temas** · Crítica · S
  - **Dónde:** `actions.ts:170`. RADAR → Temas, escritorio.
  - **Comprobado:** se ven 10 y el lote envía 50 ids. La selección sigue activa aunque un filtro oculte los temas, y "Eliminar seleccionados" no se puede deshacer.
  - **Cambio:** marcar solo los temas visibles, y vaciar la selección al cambiar búsqueda, fuente, verificación, estado o confianza.
  - **No perder:** `toggle-radar-select-all`, `toggle-radar-topic-select`, `batch-approve-topics`, `batch-delete-topics`.
  - **Listo cuando:** el lote envía solo los ids visibles marcados.
- [x] **A04 · Tocar el selector de fuente borra el filtro** · Crítica · S
  - **Dónde:** `screens/radar.ts:798`, `actions.ts:164`. RADAR → Temas.
  - **Comprobado:** un toque pone la fuente en vacío, pide `?source=` y repinta con el menú abierto.
  - **Cambio:** quitar `data-action` del `<select>` y borrar el handler `set-radar-source`. `handleChange` ya hace el trabajo (`actions.ts:1505`).
  - **Listo cuando:** tocar no pide nada y elegir una fuente filtra una vez. `set-radar-source` sale del inventario a propósito.
- [x] **A05 · Acciones con consecuencias y sin confirmar** · Crítica · S
  - **Dónde:** `actions.ts` `reopen-published` (486), `generate-draft` (466), `regenerate-newsletter` (621), `delete-newsletter-event` (751), `revoke-trusted-device` (756).
  - **Comprobado:** "Editar" en Publicadas saca la nota del sitio con un toque; "Generar borrador con IA" reemplaza el texto sin guardar; los otros dos borran al instante. "Regenerar IA" se dedujo del código.
  - **Cambio:** `confirm()` nativo, el patrón que ya usa el panel, diciendo la consecuencia. En los dos casos de IA, solo si ya hay texto. El botón de Publicadas debe decir lo que hace: "Retirar y editar".
  - **Listo cuando:** cancelar no envía ninguna petición.
- [x] **A06 · En teléfono no se puede leer el mensaje de un lead** · Crítica · S
  - **Dónde:** `screens/comercial.ts:172-174`. Leads.
  - **Comprobado:** se corta a 140 caracteres y el resto solo está en `title`, que no existe en táctil. El correo no es enlace y se corta en escritorio.
  - **Cambio:** mensaje completo con `white-space:pre-line`; si es largo, `<details>` nativo. Correo como `mailto:` sin recorte.
  - **Listo cuando:** a 390 px se lee todo y el correo abre la app de correo.
- [x] **A07 · Los fallos parecen "no hay nada"** · Notable · M
  - **Dónde:** `store.ts:978`, `:1125`, `:1129`, `:1134-1135`, `:1192-1194`; `util.ts` `errorCard`.
  - **Comprobado:** si falla el análisis de un tema, la ficha dice "Sin análisis editorial todavía". Sin red, el error es "Failed to fetch". No hay "Reintentar" en ninguna tarjeta de error.
  - **Cambio:** distinguir fallo de vacío en esos cargadores; traducir el error de red una vez, en `adminApi`; agregar "Reintentar" a `errorCard` con la acción `refresh-screen` que ya existe.
  - **Listo cuando:** con cada endpoint en error, la pantalla dice que falló y permite reintentar.
- [x] **A08 · Fechas de eventos corridas o ilegibles** · Notable · S
  - **Dónde:** `screens/radar.ts:63`, `screens/hermes.ts:183`, `screens/configuracion.ts:152`.
  - **Evidencia:** con `2026-12-23` la ficha muestra "22 dic 2026" (comprobado). La API devuelve una columna `DATE` sin convertir, así que la agenda mostraría `2026-12-26T00:00:00.000Z` (deducido).
  - **Cambio:** un helper en `util.ts` que tome los primeros 10 caracteres y formatee sin zona horaria. Prueba en `util.test.ts`.
  - **Listo cuando:** `2026-12-23` y `2026-12-23T00:00:00.000Z` se muestran como 23 dic 2026.
- [x] **A09 · Navegar carga dos veces y deja una dirección falsa** · Notable · S
  - **Dónde:** `auth.ts:12`, `:151-166`; `actions.ts` `close-editor`; `router.ts:55-59`; `main.ts:51`.
  - **Comprobado:** ir a Leads pide la lista dos veces; "Volver" del editor deja `#editor/40`; Escape no cierra el menú del teléfono. Que el scroll se conserve al cambiar de pantalla se dedujo del código.
  - **Cambio:** ignorar el `hashchange` que provoca `goTo`; al cerrar el editor, dejar `#editor`; restaurar el scroll solo si la pantalla no cambió; Escape cierra el menú.
  - **Listo cuando:** una petición por navegación, y atrás/adelante siguen funcionando.
- [x] **A10 · El título de la nota se corta mientras se escribe** · Notable · S
  - **Dónde:** `screens/editor.ts` `#editor-title`. Editor, sobre todo a 390 px.
  - **Cambio:** `<textarea>` que crece (`field-sizing: content`, con 3 líneas de respaldo). Los saltos de línea se convierten en espacio al leerlo.
  - **No perder:** `editor-title` y su lectura en `readEditorForm`; el caso de foco y cursor de `smoke-render`.
- [x] **A11 · Guardar está a 1,800 px del texto en teléfono** · Notable · S
  - **Dónde:** barra de `submit-review` y `save-draft`, `screens/editor.ts`; `styles/panel.css`.
  - **Cambio:** solo CSS, `position: sticky; bottom: 0` en ≤640 px con `safe-area`. Mismo lugar en la página, mismos botones.
  - **Listo cuando:** a 390 px "Guardar borrador" se ve mientras se escribe y no tapa el campo.

### B. Accesibilidad

- [x] **B01 · Texto con contraste insuficiente** · Notable · S
  - **Dónde:** `styles/panel.css:12`, `:118`, `:122`, `:194`, `:209`; precio en `screens/comercial.ts`; nombres de red en `screens/producciones.ts`.
  - **Medido:** blanco sobre Ochre 3.28:1 (botones principales, contador); `--mute-2` 2.83:1 en blanco y 2.46:1 en gris (cabeceras, horas, "Descartado"); precios en Ochre 3.28:1; redes 3.47 a 3.91:1. El mínimo es 4.5:1.
  - **Cambio:** `.padmin-btn` pasa a Pine; `--mute-2` a un gris de 4.5:1 sobre `--bg-soft`; contador con `--accent-text`; precio y nombre de red en tinta, con el color solo en el icono.
  - **Listo cuando:** el sondeo del DOM no reporta fallos de contraste.
- [x] **B02 · Campos sin nombre accesible** · Notable · M
  - **Dónde:** los 39 `placeholder-label` del detector, en `aprobacion`, `comercial`, `configuracion`, `editor`, `hermes`, `producciones`, `propuestas`, `radar` y `shell`.
  - **Cambio:** `for` en cada `<label>` que ya existe; `aria-label` en buscadores, botones `×` y campos sin etiqueta visible.
  - **Listo cuando:** `noName` del sondeo queda en 0.
- [x] **B03 · La matriz de permisos no se entiende en teléfono** · Crítica · S
  - **Dónde:** `screens/configuracion.ts:99-104`. Configuración → Permisos.
  - **Comprobado:** a 390 px desaparecen los encabezados y quedan ✓ y — sin rol.
  - **Cambio:** `data-label` con el rol en cada celda, el patrón que ya usa RADAR, y texto accesible "Sí" o "No".
- [x] **B04 · La sensibilidad de una propuesta es solo un color** · Crítica · S
  - **Dónde:** `screens/propuestas.ts:40`.
  - **Cambio:** etiqueta con texto (`badge`): "Sensibilidad baja / media / alta". Si no hay dato, no mostrar nada.
- [x] **B05 · Controles muy pequeños y campos que hacen zoom en iPhone** · Notable · M
  - **Dónde:** cierre de la ficha (9×20 px), casillas de 13 px, botones de la campana y de cada cliente; letra de 10 a 13 px escrita en línea en `radar-search-input`, `radar-source-select`, `comercial-search-input`, `producciones-search-input`, `sponsor-*`, `move-idea`, `proposal-*`, `editor-image-prompt`, `edit-chat-input` y `nl-guion`.
  - **Cambio:** quitar el tamaño en línea y dejar que la regla táctil de `panel.css:441` lo lleve a 16 px; mínimo 24 px por control y 44 px en táctil para cerrar y borrar. Chips y pestañas se quedan en ~36 px (excepción aceptada).
- [x] **B06 · Falta decir dónde está la persona y qué pasó** · Notable · S
  - **Dónde:** `shell.ts` (`renderNav`), pestañas de `hermes.ts:59-61` y `radar.ts:307`, chips de `producciones.ts` y Competencia, `auth.ts`, `main.ts`, `panel.css`.
  - **Comprobado:** ningún `aria-current` en el menú, título de página fijo, error de login sin `role="alert"`.
  - **Cambio:** `aria-current="page"` en el menú; `aria-current` en pestañas; `aria-pressed` en chips; `document.title` por pantalla; `role="alert"` en login; `prefers-reduced-motion`.
- [x] **B07 · En teléfono, el primer tema de RADAR está a 1,300 px** · Notable · S
  - **Dónde:** `screens/radar.ts` `renderCalibration` y `renderRadarTemas`.
  - **Cambio:** mover Calibración debajo de la lista, dentro de `<details>` cerrado. Los filtros van aparte, en B09.
  - **No perder:** `set-radar-stats-days`, `retry-radar-stats`.

- [x] **B08 · Campana y Actualizar en la barra superior del teléfono** · Notable · S · decidido el 24-dic (E1)
  - **Dónde:** `shell.ts` (`renderSidebar`), `styles/panel.css` (≤1180 px).
  - **Hoy:** están dentro del menú, así que no se ve si hay avisos nuevos.
  - **Cambio:** mostrar los dos junto al botón de menú cuando la barra está arriba. En escritorio no cambia nada. Una sola campana en el DOM, no dos.
  - **No perder:** `toggle-notifications`, `clear-notifications`, `refresh-screen`, `toggle-sound`.
  - **Listo cuando:** a 390 px se ven con el menú cerrado, miden 44 px y el panel de avisos se lee completo.
- [x] **B09 · Filtros de RADAR plegados en teléfono** · Notable · S · decidido el 24-dic (E2)
  - **Dónde:** `screens/radar.ts` (`renderRadarTemas`), pestaña Temas.
  - **Cambio:** `<details>` cerrado a ≤640 px con el resumen "Filtros" y cuántos están activos. La búsqueda queda siempre visible. En escritorio, abiertos como hoy. Debe seguir abierto al tocar un filtro, aunque la pantalla se repinte.
  - **No perder:** `set-radar-verification`, `set-radar-status`, `set-radar-confidence`, `radar-source-select`.

### C. Componentes compartidos

- [x] **C01 · Dos comprobaciones fallan en la base** · Menor · S
  - `npx tsc --noEmit`: `screens/comercial.ts:3` importa `safeHttpUrl` y no lo usa. Quitarlo.
  - `e2e/smoke-render.mjs:250` (paso 13 de 13): espera que el token salga de `localStorage`, pero la sesión ya vive en una cookie. Es la prueba la que está vieja. Quitar esa afirmación y el `addInitScript` de la línea 45; conservar la del aviso "sesión expiró".
- [x] **C02 · Mayúsculas espaciadas en casi todas las etiquetas** · Notable · M
  - **Dónde:** `styles/panel.css:353`, `:360`, `:379`, `:381`, `:398`, `:507` y los demás `letter-spacing`; textos escritos en mayúsculas en las pantallas.
  - **Cambio:** quitar `text-transform` y `letter-spacing`; escribir "Tema", no "TEMA". Se conservan siglas: RADAR, CREA, IA, URL.
- [x] **C03 · Adornos y código sin uso** · Menor · S. Quitar los degradados del login (`panel.css:60-63`) y el handler `advance-client` (`actions.ts:419`), que ninguna pantalla usa.

### D. Textos y estética por pantalla

- [x] **D01 · Métricas con títulos que no corresponden** · Notable · S. `screens/metricas.ts:36`: "ALCANCE TOTAL" muestra piezas, aprobación y días → "Producción". `:46`: "Crecimiento por canal" muestra secciones y autores → "Secciones y autores". El eje de semanas dice "44, 45" → "Sem. 44".
- [x] **D02 · Jerga y adornos en RADAR** · Notable · M. `screens/radar.ts`: el filtro "SCORE" filtra confianza → "Confianza"; "WORKFLOW" → "Estado"; "Verified/Checking/Signal/Risk" → las etiquetas de `STATUS_LABEL`; frases de `:557`, `:538`, `:651`, `:690`, `:254` y `:232` en español claro; `:171` imprime JSON crudo → lista legible; quitar emojis (`:432-436`) y la franja lateral (`:215`). La plantilla "Servicios y Agua" usa la categoría `seguridad` → `general`.
- [x] **D03 · Textos que prometen otra cosa en el boletín y el agente** · Notable · S. `hermes.ts:20` "Skills generados desde tareas repetidas" → "Acciones más frecuentes (últimas 20)". `configuracion.ts:127` y su copia en `hermes.ts`: "Envío automático diario activo" contradice "Nunca se envía solo" → "Preparar el boletín cada día".
- [x] **D04 · Nombres internos a la vista** · Menor · S. Formatos como `guion_audio` y `post_facebook` en `propuestas.ts`; secciones en minúscula (`local`); "Renders por canal" en `editor.ts` → "Versiones por canal"; "Dek", "Slug" con explicación breve.
- [x] **D05 · Titulares en Roboto Slab** · Menor · S. Una clase en `panel.css` aplicada a los titulares de notas y temas en Inicio, RADAR, Propuestas, Editor, Aprobación y Publicadas. No a personas, clientes ni videos.
- [x] **D06 · Dinero sin formato** · Menor · S. `screens/comercial.ts`: `18500.00` → `$18,500` con `Intl.NumberFormat('es-MX')`.
- [x] **D07 · Guardados sin aviso** · Menor · S. Guardar el horario del boletín no dice nada (comprobado); tampoco el patrocinio ni los eventos (deducido). Usar `successMsg`. El mismo error no debe salir a la vez en el aviso flotante y en varias tarjetas.

- [x] **D08 · Agenda y horario del boletín solo en Configuración** · Notable · M · decidido el 24-dic (E4)
  - **Dónde:** `screens/hermes.ts` (`renderPipelineAgenda`, `renderPipelineProgramacion`, pestañas), `screens/configuracion.ts` (`renderConfigNewsletter`, `renderConfigAgenda`, `renderConfiguracion`), `store.ts` (`loadScreenData`).
  - **Cambio:** quitar las pestañas Agenda y Horario de Buenos días, Perote y dejar un enlace a Configuración → Newsletter.
  - **Cuidado:** hoy producción puede agregar y borrar eventos (la API lo permite), pero en Configuración solo ve Integraciones y Perfil. Hay que abrirle la pestaña Newsletter solo con la Agenda; el horario sigue siendo del director. Los permisos no cambian.
  - **No perder:** `submit-newsletter-event`, `delete-newsletter-event`, `submit-newsletter-settings`, `ne-date`, `ne-title`, `nls-enabled`, `nls-hour`, `nls-minute`. `set-pipeline-tab` sale del inventario a propósito.

## Implementación (24-dic-2026)

Las 31 tareas del backlog están hechas. El puntaje y las líneas de este reporte son de **antes** de los cambios.

**Comprobado al final, con API simulada:** `tsc`, pruebas 13/13, build, `run-checks unit` 14/14 y `smoke-render` 23/23. En 16 vistas a 390 y 1440 px no hay fallos de contraste ni campos sin nombre, y ninguna se desborda. Con todos los datos en error, las 15 pantallas revisadas muestran una sola tarjeta con "Reintentar".

**Se hizo distinto o de más**
- D02: los avisos de calibración se reescribieron en la API (`modules/listening/index.js`), solo el texto. El de temas repetidos aconsejaba bajar el umbral de similitud; lo correcto es subirlo.
- D01: además se alinearon los puntos de la gráfica semanal con su semana en escritorio.
- D08: lo escrito en el boletín también se conserva al ir a otra pantalla.
- Los borrados por fila pasaron de rojo sólido a contorno.
- `set-radar-source`, `set-pipeline-tab` y `advance-client` salieron del inventario a propósito.

**Sin verificar**
- API y base reales, incluido el rechazo del horario del boletín a producción.
- iPhone y Android físicos: teclado, zona segura, barra fija del editor y zoom al enfocar.
- Lector de pantalla real y rendimiento.
- Contraste de las vistas de 2FA y de recuperar contraseña.

**Límites conocidos**
- Recargar o cerrar el navegador pierde el boletín sin guardar.
- "Reintentar" en los avisos recarga también la pantalla actual.

## Decisiones pendientes

No se implementan sin respuesta, porque mueven controles de uso diario o cambian cómo se trabaja.

- **E3.** El código 2FA para cambiar usuarios se pide con `prompt()`. ¿Se cambia por un formulario?
- **E5.** ¿Se conserva el icono de destellos en las acciones con IA?
- **E6.** ¿Se hace modo oscuro? Tamaño L.
- **E7.** Resuelta fuera de este reporte: el título ya es obligatorio para publicar un video (auditoría de páginas públicas, C2).

## Protocolo de implementación

1. Una tarea por commit, solo las aprobadas y solo cuando se pida hacer commit.
2. Releer la tarea y sus archivos. Aplicar el cambio más pequeño que cumpla: primero borrar, luego el elemento nativo, luego un token existente.
3. Comparar contra el inventario de acciones. Nada desaparece, salvo lo que la tarea diga.
4. Correr `tsc`, pruebas, build, `run-checks unit` y `smoke-render`.
5. Mostrar captura antes y después a 390 px, y a 1440 px si cambia.
6. Marcar la casilla y anotar lo que quedó sin verificar.
