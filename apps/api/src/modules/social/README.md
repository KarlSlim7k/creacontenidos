# Social / Producciones CREA

Videos de `/producciones`. El editor pega un enlace en el panel: Google Drive, YouTube,
TikTok, Facebook o Instagram. El iframe se construye al pedirlo, no se guarda. No se
scrapea Facebook; lo único automático es el RSS del canal propio de YouTube
(`lib/social-youtube-cron.js`).

Google Drive: el archivo debe estar en "Cualquier persona con el enlace"; si no, el POST
lo rechaza con 400. El video se queda en Drive, no pasa por el VPS.

`is_tercer_tiempo` decide qué sale en el bloque Tercer Tiempo (portada y `/estudio/tercer-tiempo`).

Rutas:
- `GET  /api/public/social?network=tiktok&tercer_tiempo=1` (público, con rate limit)
- `GET  /api/public/social/:id/embed` (público, on-demand)
- `GET  /api/admin/social` (autenticado)
- `GET  /api/admin/social/:id/embed` (autenticado, incluye borradores)
- `POST /api/admin/social` (autenticado)
- `PATCH /api/admin/social/:id` (autenticado)
- `DELETE /api/admin/social/:id` (director)
