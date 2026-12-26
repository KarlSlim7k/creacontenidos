# Auditoría y propuesta de rediseño: Estudio

**Fecha:** 25-dic-2026 · **Alcance:** `/estudio`, `/estudio/servicios`, `/estudio/media-kit`, `/estudio/contacto`, `/estudio/tercer-tiempo` y sus entradas desde Editorial y `/patrocinado` · **Estado:** propuesta, sin cambios en la aplicación.

**Maqueta:** [`maqueta-estudio/index.html`](maqueta-estudio/index.html) (portada, de 320 a 1920 px).

**Método:** producción en solo lectura; estados vacío, con error y con datos en local con API simulada; 320, 375, 640, 768, 1280 y 1920 px; teclado; Lighthouse; perfil de carga. El formulario solo se probó contra la API simulada.

## 1. Resumen

**Estado: grave.** No por la apariencia, que es sobria y no se rompe, sino porque **promete cosas que no puede mostrar y manda al cliente a un catálogo vacío**. La prueba real (el foro, un programa que va en el episodio 86, un patrocinador en pantalla) existe y Estudio casi no la enseña.

| Página | Ruta al contacto | Verdad | Web nativa | Estados | Accesibilidad | Identidad | Total /24 |
|---|---|---|---|---|---|---|---|
| `/estudio` | 2 | 1 | 3 | 3 | 2 | 1 | **12** |
| `/estudio/servicios` | 1 | 2 | 3 | 1 | 2 | 2 | **11** |
| `/estudio/media-kit` | 1 | 1 | 3 | 3 | 2 | 1 | **11** |
| `/estudio/contacto` | 2 | 2 | 2 | 2 | 2 | 2 | **12** |
| `/estudio/tercer-tiempo` | 2 | 1 | 3 | 1 | 3 | 3 | **13** |

Escala: 21-24 sano, 16-20 leve, 11-15 necesita trabajo, 0-10 crítico.

**Cómo lo vive cada persona**

- **Dueño de un negocio, en el celular:** toca «Anunciar con CREA» en el pie y llega a «Catálogo en actualización». En `/estudio` recorre 2,300 px sin ver una sola imagen. El formulario le exige cinco campos y no le pregunta su teléfono.
- **Agencia o marca regional:** no hay cifras, documento, precios ni portafolio. Ninguna página de Estudio enlaza a `/producciones`.
- **Persona con lector de pantalla:** puede navegar y enviar el mensaje, pero los títulos de sección no son encabezados y las opciones de interés no dicen a qué pregunta responden.

**Ya corregido y publicado (no se repite):** bloque de marcas oculto si no hay marcas, «Solicitar media kit», menú móvil con foco retenido, saltar al contenido, campos de 16 px, y las fases 1 a 3 de Producciones. Los documentos anteriores dicen «sin publicar», pero ya está en producción.

## 2. Hallazgos

### A. Roto o falso

| # | Qué pasa | Dónde | Corrección |
|---|---|---|---|
| A1 | **El catálogo está vacío en producción** (`/api/public/services` responde `[]`), pero la página anuncia «Precios de referencia». Ahí llegan el pie de Editorial, `/patrocinado` (dos enlaces), las secciones, tres tarjetas de `/estudio` y «Ver catálogo completo». | `servicios.astro:16`, `FooterEditorial.astro:9`, `patrocinado.astro:21,31`, `[seccion].astro:62` | Los cuatro servicios se muestran siempre; el catálogo solo agrega paquetes y precios |
| A2 | **«Espacios medidos con reportes de desempeño»**: el sitio no tiene espacios de anuncio ni contador de impresiones. Solo se cuentan vistas de notas, y hay 0 notas. | `estudio/index.astro:53` | Quitar |
| A3 | **«Una audiencia que ya confía»**: sin respaldo. El canal de YouTube muestra 5 suscriptores. Si la audiencia está en Facebook, hacen falta esas cifras. | `estudio/index.astro:13` | Quitar hasta tener cifras |
| A4 | **«Resultados medibles cada mes»**: nada en el sistema los genera. | `estudio/index.astro:85` | Quitar, salvo que ya entregues ese reporte |
| A5 | **«Menos de 48 horas»**, en cinco lugares. No se registra cuándo se responde, así que no se puede comprobar. El aviso de un mensaje nuevo es solo una notificación del panel, sin correo. | `contacto.astro:10,16,25`, `index.astro:106`, `LeadForm.astro:84` | Quitar o poner el plazo que sí cumples |
| A6 | **Tercer Tiempo dice solo Facebook.** Confirmaste que es YouTube y Facebook. | `tercer-tiempo.astro:51,55,68`, `pages/index.astro:122,125`, `TercerTiempoEpisodes.astro:11` | Mencionar los dos; el botón va a YouTube |
| A7 | **Una falla se muestra como vacío:** si la API no responde, dice «Aún no hay programas cargados». Comprobado en local. | `TercerTiempoEpisodes.astro:6` | Distinguir error de vacío |
| A8 | **El media kit promete «cifras respaldadas» y «tarifas vigentes»**, pero solo abre un correo, y a `contacto@` en vez de `estudio@`. No verificado: que el documento exista. | `media-kit.astro:12,32,34` | Pedirlo por el formulario; decir solo lo que contiene |
| A9 | **«Ver paquetes»** lleva a una página sin paquetes ni precios. **«Ver el programa»**, en la portada, lleva a la página de ventas y no a los episodios. | `estudio/index.astro:100`, `pages/index.astro:124` | Que cada botón diga a dónde va |
| A10 | **Cifras de maqueta expuestas:** `/api/public/site-metrics` publica «42K» de alcance, «+1K» oyentes y edades. Son los valores por defecto de la migración 028, sin editar desde el 5 de julio. Ninguna página las muestra. | `028_create_site_metrics.sql`, `modules/public/index.js:119` | No usarlas; retirar la ruta pública |

### B. Lo que frena el contacto

| # | Qué pasa | Dónde | Corrección |
|---|---|---|---|
| B1 | **La prueba está escondida.** Picatrend aparece en 12 de las 15 miniaturas de Tercer Tiempo revisadas (9-oct a 4-dic) y no se menciona. No hay enlace a `/producciones`. | `estudio/index.astro` | Portada con un cuadro real del programa |
| B2 | **Cuatro ofertas con el mismo peso** y descripciones que sirven para cualquier agencia. | `estudio/index.astro:44-66` | Tu orden: campañas, producción, programas, sitio |
| B3 | **El formulario pide cinco datos y no el teléfono.** | `LeadForm.astro:16-30` | Tres obligatorios y teléfono opcional |
| B4 | **El interés se pierde.** Si el paquete trae un interés que no está en la lista (el panel acepta texto libre), llega vacío. Comprobado con «Producción audiovisual». | `contacto.astro:6`, `configuracion.ts:178` | Una sola lista en web y panel |
| B5 | **Un error del servidor culpa al usuario:** «Revisa los campos». Con datos inválidos muestra nombres internos como `(email)`. | `LeadForm.astro:96` | Mensaje según la causa, con el correo como salida |
| B6 | **Sin JavaScript, el mensaje no se envía, no avisa y los datos quedan en la dirección** (`?nombre=…&email=…`). | `LeadForm.astro:15` | `method="post"` y aviso `<noscript>` |
| B7 | **Tres nombres para lo mismo:** «Hablar con ventas», «Quiero hacer crecer mi negocio», «Escríbenos». | `estudio/index.astro` | Solo «Escríbenos» |
| B8 | **«Visitar Estudio» no dice qué es** a quien busca anunciarse. En el celular, fuera de la portada, solo está dentro del menú. | `MastheadEditorial.astro:25`, `HeaderSimple.astro:7`, `MobileMenu.astro` | «Anúnciate» |
| B9 | **Si falla el catálogo**, habla de «las notas» y no ofrece cómo escribir. | `servicios.astro:20` | Mensaje propio con botón |

### C. Accesibilidad y rendimiento

| # | Qué pasa | Dónde | Corrección |
|---|---|---|---|
| C1 | Títulos de sección que no son encabezados. Tercer Tiempo salta de H1 a H3. | Las 5 páginas | `h2` y `h3` reales |
| C2 | En `/estudio`, `<main>` termina tras el primer bloque. | `estudio/index.astro:18` | Cerrar `<main>` al final |
| C3 | Borde de los campos con contraste 1.69:1 (mínimo 3:1). | `legacy.css:360` | `#73857A` en Estudio (3.99:1) |
| C4 | «Tipo de interés» no está asociado a sus opciones. | `LeadForm.astro:27` | `fieldset` y `legend` |
| C5 | La página actual del menú solo se marca con color. | `EstudioHeader.astro:19` | `aria-current="page"` |
| C6 | El enlace al aviso de privacidad no se distingue del texto (1.15:1). | `LeadForm.astro:35` | Subrayarlo |
| C7 | `logo-tercer-tiempo.png` pesa 554 KB y se ve a 183 px. El favicon pesa 655 KB. | `public/assets/img/` | Versiones de menos de 40 KB |
| C8 | Al compartir, las cinco páginas muestran la misma imagen con el logo. Falta `twitter:card`. | `EstudioLayout.astro:29` | Imagen real por página |

**Rendimiento** (teléfono simulado, Slow 4G, CPU 4x, mediana de 3 cargas; laboratorio, sin datos de usuarios reales): sano salvo el logo.

| Página | Contenido principal (LCP) | Carga completa | Peso |
|---|---|---|---|
| `/estudio` | 1.6 s | 2.7 s | 147 KB |
| `/estudio/servicios` | 1.6 s | 2.7 s | 146 KB |
| `/estudio/contacto` | 1.6 s | 2.7 s | 151 KB |
| `/estudio/tercer-tiempo` | 1.7 s | **5.6 s** | **758 KB** |

Lighthouse accesibilidad: `/estudio` 100, contacto 96, Tercer Tiempo 98. No detecta C1 a C5 completos.

**Pasan:** sin scroll horizontal de 320 a 1920 px, zoom 200 % (equivalente a 640 px), foco visible en todos los controles, orden de tabulación, menú con Escape, contraste del texto, sin errores en consola.

### D. Estética

- **D1.** Plantilla genérica: todo en tarjetas iguales, cuadrito de color por tarjeta, mayúsculas espaciadas sobre cada sección, 01/02/03. Sin el logo, podría ser de cualquier agencia.
- **D2.** En escritorio, media portada vacía a la derecha.
- **D3.** Tercer Tiempo abre con dos logos sobre rayas diagonales, que se leen como imagen faltante.
- **D4.** El logo del programa se reemplaza por las letras «TT».

**Conservar:** Pine, Ochre y Paper, tema oscuro, Roboto Slab e Inter, logos, un solo color de acción y la carga ligera.

## 3. Propuesta de rediseño

### Dirección

- **Producto:** casa productora y medio de Perote que arma campañas para negocios y las saca en sus propios programas.
- **Carácter:** directo, local, en vivo.
- **Mundo:** el foro de Tercer Tiempo: mesa, micrófonos y gráficos en pantalla.
- **Momento:** un cuadro real del episodio 75 con el lugar del patrocinador señalado.
- **Firma:** el cintillo, el mismo recurso que el programa usa en pantalla. Solo en la portada.

### Portada de Estudio

| Bloque | Por qué |
|---|---|
| 1. «Tu campaña, hecha y transmitida desde Perote», botón «Escríbenos» y cuadro real con Picatrend | Explica la oferta y la prueba en la misma pantalla |
| 2. Los cuatro servicios, en tu orden, cada uno con su ejemplo | El primero pesa más; cada promesa lleva a algo que se puede ver |
| 3. «Lo que ya producimos»: especial, Wensis y Tercer Tiempo | Es el portafolio que ya existe en `/producciones` |
| 4. «Patrocina Tercer Tiempo» | Lo más fácil de vender hoy: horario, logo y formatos |
| 5. Formulario en la misma página | Un paso menos que ir a Contacto |

Tomé tus cuatro ofertas como orden de prioridad. Si van en otro orden, solo cambian los renglones.

### Las demás páginas

- **Servicios:** los cuatro servicios fijos, con qué incluye, ejemplo y botón. Los paquetes del panel aparecen dentro de su servicio, con precio. Sin paquetes, dice «Cotización según lo que necesites». Nunca queda vacía.
- **Tercer Tiempo:** cuadro real en lugar de las rayas; horario con YouTube y Facebook; los tres formatos; Picatrend como ejemplo; últimos episodios y «Ver todos».
- **Contacto:** el mismo formulario corto y el correo comercial. Sin plazo hasta que lo confirmes.
- **Media kit:** conserva su dirección, pero sale del menú y queda en el pie hasta que haya PDF. El botón abre el formulario.
- **Menú:** Servicios, Tercer Tiempo, Producciones, Portal de noticias y el botón «Escríbenos», también visible en el celular.
- **Desde Editorial:** «Anúnciate» en lugar de «Visitar Estudio».

### Textos que cambian

| Hoy | Propuesta |
|---|---|
| Tu marca, contada con el alcance editorial de CREA | Tu campaña, hecha y transmitida desde Perote |
| …respaldados por una audiencia que ya confía en nuestra cobertura | Somos la casa productora de Tercer Tiempo y Los Cuentos de Wensis. Planeamos la campaña de tu negocio, grabamos el video y lo llevamos a nuestros programas y al portal. |
| Espacios medidos en crea-contenidos.com con reportes de desempeño | Notas patrocinadas en crea-contenidos.com, siempre señaladas como patrocinadas |
| Video, podcast y branded content producido por el equipo CREA | Grabamos tu anuncio o tu programa completo, con foro, cámaras y gráficos en pantalla |
| Hablar con ventas · Quiero hacer crecer mi negocio | Escríbenos |
| En vivo · Facebook | En vivo por YouTube y Facebook |

La maqueta se midió a 320, 375, 640, 768, 1280 y 1920 px: sin scroll horizontal, contraste correcto, 33 paradas de teclado con foco visible, y no envía nada.

## 4. Lo que necesito de ti

**Bloquea la publicación**

1. **Servicios y precios.** El catálogo inicial traía cinco paquetes de ejemplo ($800 a $8,000 MXN). ¿Alguno es real? Por cada paquete: nombre, precio o «desde», y qué incluye.
2. **Publicidad en el sitio.** ¿Qué se vende exactamente? Hoy no hay espacios ni notas publicadas.
3. **Permiso por escrito de Picatrend** para usar nombre y logo, y qué contrató. Me confirmaste que puede mostrarse; conviene tenerlo guardado.
4. **Permiso de los conductores** para usar su imagen en la portada comercial.
5. **Tiempo de respuesta** que sí cumples, y quién atiende.
6. **Que lleguen los mensajes:** ¿tienes activas las notificaciones del panel? ¿`estudio@` y `contacto@` se revisan?

**Mejora la propuesta**

7. Una campaña real para enseñar: cliente, qué se hizo, resultado y permiso.
8. Cifras de audiencia con fuente y periodo, sobre todo de Facebook.
9. Fotos del foro, cámaras y equipo trabajando. Las actuales son capturas del video.
10. Confirmar: lunes y viernes a las 8:00 pm; si el foro es físico o virtual; si cubren ligas de Xalapa y Puebla (en pantalla solo vi equipos de Perote y alrededores); si hacen podcast.
11. PDF del media kit. Todavía no existe; lo esperas en unas semanas.
12. Rey Birria Perote y Al Ángulo: no los marcaste, así que no se presentan como clientes. El logo de Al Ángulo sí se ve dentro del cuadro del programa. ¿Está bien?
13. Teléfono o WhatsApp comercial, si más adelante quieres publicarlo.

## 5. Backlog

**Para todas las tareas:** en `develop`, sin commit hasta el visto bueno. Al terminar cada una: `npm --prefix apps/web run check` (hoy pasa con 0 errores).

Para ver los estados en local (PowerShell; el formulario local no llega a producción):

- **Con datos reales:** `$env:INTERNAL_API_BASE='https://crea-contenidos.com'; npm --prefix apps/web run dev`
- **Con error:** `$env:INTERNAL_API_BASE='http://127.0.0.1:9'; npm --prefix apps/web run dev`

Abre `http://localhost:4000/estudio`.

### Respuestas del 25-dic-2026

- **Permisos:** hay permiso de los conductores y permiso por escrito de Picatrend.
- **Al Ángulo:** su logo se borró del cuadro de la portada y de Tercer Tiempo. Sigue dentro de los videos y sus miniaturas.
- **Publicidad en el sitio:** banner, cintillo, logo en pantalla y notas patrocinadas. Los tres primeros se administran en el panel, en Configuración → Publicidad (26-dic-2026).

### Respuestas del 26-dic-2026

- **Avisos:** cada mensaje de los formularios llega por correo a `LEADS_EMAIL` (`pauta@crea-contenidos.com`).
- **Picatrend:** es un cómic propio de CREA, no un cliente. El de septiembre está en `/revistas/picatrend-sobreviviendo-a-septiembre`.
- **WhatsApp:** botón a la vista y deshabilitado hasta tener el número.
- **Paquetes con precio:** por ahora no; solo el botón de contacto.
- **Pendiente de recibir:** media kit en PDF, fotos propias del foro y número de WhatsApp.

### Fase 1. Dejar de prometer de más (se puede publicar sola)

> **Hecha el 25-dic-2026.** La 1.6 también cambió `notas/[slug].astro:97`. `check:api`, `check:leads`, `check:admin` y `check:admin-panel` pasan con un Postgres temporal.

| # | Archivo y cambio | Se acepta cuando | Verificación | Tamaño |
|---|---|---|---|---|
| 1.1 | `apps/web/src/pages/estudio/index.astro`: quitar «audiencia que ya confía», «Espacios medidos…», «Resultados medibles cada mes» y «podcast»; usar los textos de la sección 3 | Ninguna de esas frases aparece | `git grep -n -e "ya confía en nuestra" -e "Espacios medidos" -e "Resultados medibles" -e "podcast" -- apps/web/src/pages/estudio` sin resultados | S |
| 1.2 | Quitar «menos de 48 horas» en `estudio/contacto.astro` (3), `estudio/index.astro` y `components/LeadForm.astro`; o poner el plazo que confirmes | Un solo criterio en todo el sitio | `git grep -n "48 horas" -- apps/web/src` sin resultados | S |
| 1.3 | Tercer Tiempo en YouTube y Facebook: `estudio/tercer-tiempo.astro`, `pages/index.astro`, `components/TercerTiempoEpisodes.astro`. Botón principal a `https://www.youtube.com/@CreaContenidos2022`, Facebook como segundo enlace | Los tres lugares mencionan ambos | `git grep -n "Facebook" -- apps/web/src/pages/index.astro apps/web/src/pages/estudio apps/web/src/components/TercerTiempoEpisodes.astro`: cada línea con su par de YouTube | S |
| 1.4 | `components/TercerTiempoEpisodes.astro`: usar `creaApiOrFail` y mostrar un mensaje de error distinto del vacío, con enlace a YouTube | Con la API caída no dice «Aún no hay programas» | Modo con error en `/estudio/tercer-tiempo` | S |
| 1.5 | `estudio/servicios.astro`: sin paquetes o con error, mensaje propio de Estudio con botón a Contacto; quitar «Precios de referencia» si no hay paquetes | Ningún estado termina sin forma de escribir | Los dos modos en `/estudio/servicios` | S |
| 1.6 | Mientras el catálogo esté vacío, apuntar a `/estudio` los enlaces de `FooterEditorial.astro`, `patrocinado.astro` (2) y `seccion/[seccion].astro` | Nadie llega a un catálogo vacío desde Editorial | `git grep -n "estudio/servicios" -- apps/web/src/components/editorial apps/web/src/pages/patrocinado.astro "apps/web/src/pages/seccion"` sin resultados | S |
| 1.7 | `pages/index.astro`: «Ver el programa» pasa a «Ver episodios» y va a `/producciones/tercer-tiempo` | El botón abre la lista de episodios | Clic en local | S |
| 1.8 | `estudio/media-kit.astro`: botón a `/estudio/contacto?interes=Media%20kit`; quitar «cifras respaldadas» y «tarifas vigentes» hasta que exista el documento | No abre el correo ni promete cifras | `git grep -n -e "mailto" -e "respaldadas" -e "vigente" -- apps/web/src/pages/estudio/media-kit.astro` sin resultados | S |
| 1.9 | Retirar `GET /api/public/site-metrics` de `apps/api/src/modules/public/index.js`, `SiteMetrics` de `apps/web/src/lib/api.ts` y sus líneas en `check-public-api.js` y `check-admin-api.js`. El panel conserva su ruta | La ruta pública responde 404 y el panel sigue editando | `npm --prefix apps/api run check:api` y `check:admin` (requieren Postgres) | S |

### Fase 2. Que escribir sea fácil

> **Hecha el 25-dic-2026.** Pasan `check:leads`, `check:api`, `check:admin`, `check:admin-panel` y `check:csp`. En la 2.5, sin JavaScript el botón queda deshabilitado y se muestra el correo, porque Astro rechaza el envío nativo con 403.

| # | Archivo y cambio | Se acepta cuando | Verificación | Tamaño |
|---|---|---|---|---|
| 2.1 | **Teléfono opcional.** Migración `061_leads_phone.sql` (`ALTER TABLE leads ADD COLUMN IF NOT EXISTS phone TEXT`); `phone: [false, 30]` en `LEAD_FIELDS` y en el INSERT de `modules/public/index.js`; `LEAD_FIELDS` y la conversión a cliente en `modules/commercial/index.js` (`clients.phone` ya existe); mostrarlo con `tel:` en `apps/admin/src/screens/comercial.ts`; agregarlo a `privacidad.astro:28` | Se guarda, se ve en Leads, pasa al cliente y sigue siendo opcional | Ampliar `check-leads.js` con y sin teléfono; `npm --prefix apps/api run check:leads` (requiere Postgres) | M |
| 2.2 | **Formulario corto**, solo la variante Estudio de `LeadForm.astro`: nombre, correo, teléfono opcional, interés y «¿Qué negocio tienes y qué necesitas?». Se quita «Negocio o marca» (la API ya lo acepta vacío). `autocomplete="name"` y `"tel"` | Tres campos obligatorios; Comunidad no cambia | Enviar en local con la API local | S |
| 2.3 | **Interés con una sola lista:** Campaña digital, Video, Patrocinar un programa, Publicidad en el sitio, Aún no sé. (Media kit se agrega cuando exista.) En `LeadForm.astro`, radios en `fieldset` con `legend`; en `configuracion.ts:178` del panel, `select` con los mismos valores; sin valor o con uno desconocido se marca «Aún no sé» | Cada botón «Cotizar» llega con su opción marcada y el lector anuncia la pregunta | Abrir `/estudio/contacto?interes=Video` y `?interes=xyz`; `npm --prefix apps/api run check:admin-panel` | M |
| 2.4 | **Errores claros** en `LeadForm.astro`: 400 dice qué campo corregir, en español; 500 y sin conexión dicen que falló el envío y muestran `estudio@crea-contenidos.com`. El texto escrito se conserva | Un 500 no pide revisar los campos | Con la API local apagada, enviar en `/estudio/contacto` | S |
| 2.5 | **Sin JavaScript:** `method="post"` en el formulario y `<noscript>` con el correo | Los datos nunca aparecen en la dirección | Desactivar JavaScript, enviar y revisar la URL | S |
| 2.6 | **Media kit en preparación** (confirmado el 25-dic-2026: todavía no existe). `estudio/media-kit.astro` lo dice y manda al formulario; se quitan el botón «Solicitar media kit» de `estudio/index.astro` y «Ver media kit» de `estudio/contacto.astro`. Cuando haya PDF: enlazarlo en esa página, devolver el botón y agregar «Media kit» a los intereses | Nadie puede pedir un documento que no existe | `git grep -n -i "solicitar media kit" -- apps/web/src` sin resultados | S |

### Fase 3. Rediseño (referencia: la maqueta)

> **Hecha y aprobada el 25-dic-2026.** Accesibilidad 100 en las cinco páginas y LCP de la portada de 2.3 s. Los enlaces de la 1.6 se quedan en `/estudio`: la portada ya explica los servicios y trae el formulario.

| # | Archivo y cambio | Se acepta cuando | Verificación | Tamaño |
|---|---|---|---|---|
| 3.1 | **Encabezado y pie:** `EstudioHeader.astro`, `EstudioMobileMenu.astro`, `FooterEstudio.astro`. Menú y botón «Escríbenos» de la sección 3, `aria-current="page"`, media kit y redes en el pie | A 375 px el botón y el menú caben sin encimarse; la página actual se anuncia | 320, 375 y 1280 px con teclado | S |
| 3.2 | **Portada:** reescribir `estudio/index.astro` según la maqueta. Todo dentro de `<main>`, `h2`/`h3` reales, imagen del episodio 75 en `public/assets/img/` (WebP, menos de 80 KB, con `width`, `height` y `fetchpriority="high"`). Los tres trabajos salen de `/api/public/social?program=…&limit=1` y usan `VideoCard`, sin componente nuevo. `LeadForm` al final con `source_page` configurable. Conservar el bloque de marcas para cuando haya notas patrocinadas. Sin recuadros «Falta»: lo pendiente se omite | Igual a la maqueta en 375 y 1280; si la API falla, solo desaparece el bloque de trabajos; LCP menor a 2.5 s | Los dos modos; Lighthouse accesibilidad 100 | L |
| 3.3 | **Servicios:** cuatro bloques fijos y paquetes del panel agrupados por `cta_interest`; los que no coincidan van en «Otros paquetes» | Con 0, 1 y 5 paquetes se ve completa | Los dos modos y uno con paquetes en la API local | M |
| 3.4 | **Tercer Tiempo:** cuadro real en lugar de `.tt-stage` y su animación, horario, formatos, ejemplo de Picatrend, «Ver todos los episodios», `h2` por sección | Sin rayas ni salto H1 a H3 | Lighthouse sin `heading-order` | M |
| 3.5 | **Contacto y Media kit** con el mismo estilo y encabezados | Una sola voz en las cinco páginas | 375 y 1280 px | S |
| 3.6 | **Desde Editorial:** «Anúnciate» en `MastheadEditorial.astro`, `HeaderSimple.astro` y `MobileMenu.astro` | La etiqueta se entiende sin conocer «Estudio» | `git grep -n "Visitar Estudio" -- apps/web/src` sin resultados | S |

### Fase 4. Detalles

> **Hecha el 25-dic-2026.** Borde de campos 4.53:1. Favicon de 655 a 13 KB. Todas las páginas de Estudio comparten `og-estudio.jpg`. Salto al cargar de 0.000 en Contacto (era 0.107); la causa era el cambio de fuente. LCP con celular simulado: portada 2.2 s, Contacto 1.7 s, Tercer Tiempo 1.9 s. Falta ver en un teléfono Android real y probar la vista previa en Facebook y WhatsApp ya publicado.

| # | Archivo y cambio | Se acepta cuando | Verificación | Tamaño |
|---|---|---|---|---|
| 4.1 | `tokens.css` y `legacy.css`: variable `--field: #73857A` en `body.theme-estudio` y `border-color: var(--field, var(--line))` en campos y opciones | Borde con 3:1 o más; Editorial no cambia | Medir el borde | S |
| 4.2 | `public/assets/img/`: favicon de 192 px con menos de 40 KB (hoy 655 KB). El logo de Tercer Tiempo ya se cambió en la fase 3 | Tercer Tiempo pesa menos de 250 KB | Pestaña Red del navegador en `/estudio/tercer-tiempo` | S |
| 4.3 | `EstudioLayout.astro`: `ogImage` opcional y `twitter:card`, como en `EditorialLayout.astro`. Imagen de 1200x630 con el foro para portada y Tercer Tiempo | Cada página comparte su imagen | Ver el HTML; ya publicado, depurador de Facebook y WhatsApp | S |
| 4.4 | **Salto al cargar:** Contacto mide CLS 0.107 (antes 0.022) y Servicios 0.072. Causa probable, sin confirmar: el cambio de fuente. Ajustar las fuentes de respaldo con `size-adjust` | CLS menor a 0.05 en las cinco páginas | Lighthouse con el sitio construido | S |
| 4.5 | Revisión final a 320, 375, 768, 1280 y 1920 px, teclado y zoom 200 % | Sin scroll horizontal ni errores en consola | `npm --prefix apps/web run build` y `npm --prefix apps/api run check:csp` (requiere Postgres) | S |

**Orden sugerido:** la fase 1 ya, porque corrige lo que hoy es falso. Después la 2 y la 3 juntas.

## No verificado

- Lector de pantalla real (se revisó la estructura que recibe), teléfonos físicos y zoom del navegador (se simuló con 640 px).
- Que alguien reciba las notificaciones de mensajes nuevos o revise los correos. El dominio sí tiene correo configurado.
- Vistas previas en WhatsApp y Facebook: se revisaron etiquetas e imagen, no el resultado.
- Audiencia de Facebook y horario de las 8:00 pm. Las fechas publicadas sí son lunes y viernes, con huecos (del 5 al 17 de diciembre no hay episodios publicados).
