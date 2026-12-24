# Editorial

Capa 3: bandeja de ideas (`story_ideas`) + pipeline de `content_proposals` (`propuesta → borrador → en_revision → published | rechazada`). Nada se publica sin aprobación humana (`PATCH /proposals/:id/publish`, solo rol `director`, exige `origin` y `slug`).

Los artículos de CREA-Studio (`POST /api/studio/publish`, `external_source = 'crea-studio'`) entran y se reenvían en `en_revision`, con aviso push a dirección: un artículo ya publicado deja de verse hasta que se apruebe de nuevo. Si el director lo devuelve sin editarlo, Studio puede reenviarlo; si se edita en el portal, el reenvío responde `409 PORTAL_EDITED`. Las revistas y piezas de Studio no pasan por esta cola.
