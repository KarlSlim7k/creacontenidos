# Producciones por secciones y página propia por video

Plan del 25-dic-2026. Fases 1, 2 y 3 implementadas en `develop`, sin publicar. Quedan la fase 0 y las comprobaciones en producción (depurador de Facebook y WhatsApp).

**Meta:** que `/producciones` se lea por programa y que cada video tenga una URL propia, en grande y con buena vista previa al compartirlo.

## Estado revisado (25-dic-2026)

- 82 videos publicados: 46 de Facebook, 35 de YouTube y 1 de Drive.
- Solo los de Facebook tienen `is_tercer_tiempo` (migración 057). Ocultarlos sin clasificar antes vacía Tercer Tiempo en la portada y en Estudio.
- De los 30 en vivo más recientes de `@CreaContenidos2022` (27 de Tercer Tiempo, 3 finales), 18 no permiten inserción.
- El 68 y el 78 están repetidos. No aparecen 57, 61, 66, 69, 79, 80 ni 84.
- La fecha que muestra el sitio es la de alta, no la de transmisión.
- El feed RSS que usa el cron respondió 503 desde una máquina local. No se revisó el servidor.
- `robots.txt` bloquea `/api/`, que es de donde salen las imágenes para compartir (también las de las notas).

## Fase 0: a mano, sin código

- [ ] YouTube Studio: activar "Permitir inserción" en los en vivo bloqueados y dejarlo activado para los siguientes.
- [ ] Confirmar la numeración real del 68 y el 78 repetidos.
- [ ] Panel o logs: ver el último resultado de `social_scrape_yt_own`.

No bloquea las demás fases.

## Fase 1: clasificar y ocultar Facebook

**Migración `060_social_posts_program.sql`** (corre sola al desplegar, en una transacción):

1. Columnas `program TEXT` (`tercer_tiempo`, `wensis`, `especiales`, `cuentame` o vacío) y `aired_at DATE`.
2. Para los 30 en vivo, por ID de YouTube: título si falta, programa, episodio y fecha de transmisión (hora de México).
3. Resto de YouTube y Drive: programa y episodio según el título.
4. `is_published = false` en todo lo de Facebook que hoy está publicado. No se borra nada.

**Código:**

- `apps/api/src/modules/social/index.js`: `program` y `aired_at` en lectura, alta y edición. El filtro `tercer_tiempo=1` pasa a significar `program = 'tercer_tiempo'`.
- `apps/api/src/lib/social-youtube-cron.js`: tomar el título del RSS y sacar de él programa y episodio (`Tercer Tiempo 86 x 1`, `Final de Campeón…`). Así funciona aunque el video no permita inserción.
- `apps/admin` (`screens/producciones.ts`, `actions.ts`, `store.ts`): el checkbox "Es Tercer Tiempo" pasa a selector de programa, más fecha de transmisión.

`is_tercer_tiempo` deja de usarse; la columna se elimina en una migración posterior.

Los videos nuevos del cron no traen fecha de transmisión: se captura en el panel y, mientras esté vacía, no se muestra fecha.

**Comprobación:** ampliar `scripts/check-social.js` (título a programa y episodio, filtro por programa).

## Fase 2: página por video, lista para compartir

- API: `GET /api/public/social/:id`, solo publicados, con anterior y siguiente del mismo programa.
- `pages/producciones/video/[id].astro`: reproductor grande, título, programa, episodio, fecha, `ShareButtons` (ya existe), anterior y siguiente, enlace al programa. 404 si no existe o está oculto.
- El video sigue cargando hasta que la persona le da clic. Si no permite inserción, sale "Abrir en YouTube" (ya existe).
- Vista previa: título "Tercer Tiempo · Ep. 86" e imagen `…/thumb?og=1` (JPEG de 1200x630).
- `robots.txt`: permitir `/api/public/images/` y `/api/public/social/*/thumb`.
- `server.js`: agregar videos y programas al `sitemap.xml`.

La URL usa el ID y no el número de episodio, porque hay números repetidos.

**Comprobación:** `check:public` para la página y el 404. Ya en producción, probar un enlace en el depurador de Facebook y en WhatsApp.

## Fase 3: rediseño por secciones

`/producciones`, en este orden y mostrando solo las secciones con videos:

1. Lo más reciente, en grande
2. Tercer Tiempo: 4 episodios y "Ver todos"
3. Cuentos de Wensis
4. Especiales
5. Cuéntame de Perote (aparece cuando tenga material)
6. Más videos (sin programa)

- `pages/producciones/[programa].astro`: descripción corta y lista paginada. Tercer Tiempo del más nuevo al más viejo; Wensis desde el episodio 1.
- Nombres, descripciones y orden en `apps/web/src/lib/programas.ts`. Sin tabla nueva.
- `VideoCard`: toda la tarjeta abre la página del video. Muestra episodio, título y fecha. Sin "Producción CREA" repetido y sin aviso de conexión, porque la tarjeta solo carga imagen propia.
- Esto también cambia las tarjetas de la portada y de `/estudio/tercer-tiempo`: ya no reproducen ahí mismo.
- Encabezado: solo "Producciones".
- Mismos colores y tipografías. Sin carruseles ni dependencias nuevas.

**Comprobación:** 375, 768 y 1280 px, teclado y `check:csp`.

## Entrega

Todo en `develop`. Dos PR a `main`: primero la fase 1, se revisa en producción y luego las fases 2 y 3.

## Pendiente de decidir

| Tema | Si no dices otra cosa |
|---|---|
| Videos "Emisión en directo de Crea Contenidos" | Quedan en "Más videos"; se ocultan desde el panel si eran pruebas |
| `/estudio/tercer-tiempo` | Se queda como página comercial y enlaza a la lista de episodios |

## Fuera de este plan

Importar Facebook (manual o por MCP), descripciones por episodio y contenido de Cuéntame de Perote.
