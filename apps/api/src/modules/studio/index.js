// Ingesta autenticada desde CREA-Studio (artículos web en content_proposals y revistas digitales en studio_magazines).
const express = require('express');
const pool = require('../../db/pool');
const config = require('../../config');
const { requireAuth, requireRole } = require('../../middleware/auth');
const { safeEqual } = require('../../lib/timing-safe-equal');
const { logActivity } = require('../../lib/ai-client');
const { extractBearerKey } = require('../../lib/signal-auth');
const { sendPushToRoles } = require('../../lib/push');
const { validateStudioPublishPayload, studioContentHash } = require('../../lib/studio-payload');

const router = express.Router();

// Montado en server.js antes del express.json(100kb) global: cada ruta con cuerpo pone su parser,
// siempre DESPUÉS de autenticar.
function authStudio(req, res, next) {
  const configured = config.studioPublishKey;
  if (!configured) {
    return res.status(503).json({ error: 'CREA_STUDIO_PUBLISH_KEY no configurada en crea-contenidos' });
  }
  const provided = extractBearerKey(req);
  if (!provided || !safeEqual(provided, configured)) {
    return res.status(401).json({ error: 'Credencial de publicación CREA-Studio inválida o faltante' });
  }
  next();
}

async function storeImage(client, parsed, proposalId = null) {
  if (!parsed) return null;
  const { rows } = await client.query(
    `INSERT INTO generated_images (proposal_id, prompt, mime_type, data)
     VALUES ($1, $2, $3, $4) RETURNING id`,
    [proposalId, parsed.prompt, parsed.mime, parsed.buffer]
  );
  return { id: rows[0].id, url: `/api/public/images/${rows[0].id}` };
}

// 32 MB: portadas y páginas en base64.
router.post('/publish', authStudio, express.json({ limit: '32mb' }), async (req, res, next) => {
  const checked = validateStudioPublishPayload(req.body);
  if (!checked.ok) {
    return res.status(400).json({ error: 'Payload de publicación CREA-Studio inválido', fields: checked.fields });
  }
  const v = checked.value;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    if (v.kind === 'article') {
      const current = await client.query(
        `SELECT * FROM content_proposals
         WHERE external_source = 'crea-studio' AND studio_publication_id = $1 FOR UPDATE`,
        [v.studioPublicationId]
      );
      const row = current.rows[0];
      // Sin hash (fila anterior a la migración 056) se trata como no editada.
      if (row && row.studio_content_hash && row.studio_content_hash !== studioContentHash(row)) {
        await client.query('ROLLBACK');
        return res.status(409).json({ error: 'Este artículo se editó en el portal. Corrígelo ahí.', code: 'PORTAL_EDITED' });
      }
      const clash = await client.query(
        `SELECT id, external_source, studio_publication_id FROM content_proposals WHERE slug = $1`,
        [v.slug]
      );
      if (
        clash.rows[0] &&
        !(clash.rows[0].external_source === 'crea-studio' && clash.rows[0].studio_publication_id === v.studioPublicationId)
      ) {
        await client.query('ROLLBACK');
        return res.status(409).json({ error: 'Ese slug ya pertenece a otro artículo publicado', code: 'SLUG_TAKEN' });
      }
      const cover = await storeImage(client, v.coverParsed, null);
      // Los artículos pasan por Aprobación. published_at lo asigna publishProposal() al aprobar;
      // en reenvíos se conserva, igual que al reabrir una nota desde el portal.
      const { rows } = await client.query(
        `INSERT INTO content_proposals
           (format, title, body, dek, section, slug, cover_image_url, author_name, is_sponsored, sponsor_name,
            editorial_directive, origin, status, external_source, studio_publication_id, updated_at)
         VALUES ('articulo', $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 'en_revision', 'crea-studio', $12, now())
         ON CONFLICT (external_source, studio_publication_id) WHERE studio_publication_id IS NOT NULL
         DO UPDATE SET
           title = EXCLUDED.title,
           body = EXCLUDED.body,
           dek = EXCLUDED.dek,
           section = EXCLUDED.section,
           slug = EXCLUDED.slug,
           cover_image_url = COALESCE(EXCLUDED.cover_image_url, content_proposals.cover_image_url),
           author_name = EXCLUDED.author_name,
           is_sponsored = EXCLUDED.is_sponsored,
           sponsor_name = EXCLUDED.sponsor_name,
           editorial_directive = EXCLUDED.editorial_directive,
           origin = EXCLUDED.origin,
           status = 'en_revision',
           updated_at = now()
         RETURNING *`,
        [
          v.title, v.body, v.dek, v.section, v.slug, cover ? cover.url : null,
          v.authorName, v.isSponsored, v.sponsorName, v.editorialDirective, v.origin, v.studioPublicationId,
        ]
      );
      await client.query(
        'UPDATE content_proposals SET studio_content_hash = $1 WHERE id = $2',
        [studioContentHash(rows[0]), rows[0].id]
      );
      if (cover) {
        await client.query('UPDATE generated_images SET proposal_id = $1 WHERE id = $2', [rows[0].id, cover.id]);
      }
      await client.query('COMMIT');
      // Sin await: el aviso no retrasa la respuesta (sendPushToRoles nunca rechaza).
      sendPushToRoles(['director'], { title: 'Pieza en revisión', body: v.title, url: '/admin/#aprobacion' });
      await logActivity(pool, 'studio_publish', `Artículo enviado a revisión desde CREA-Studio: ${v.title}`, null, 'exito', {
        kind: 'article', studio_publication_id: v.studioPublicationId, slug: rows[0].slug,
      }).catch(() => {});
      return res.status(200).json({
        ok: true,
        kind: 'article',
        remoteId: `article:${rows[0].id}`,
        slug: rows[0].slug,
        publicUrl: `/notas/${encodeURIComponent(rows[0].slug)}`,
        status: 'en_revision',
      });
    }

    const current = await client.query(
      `SELECT status, withdrawn_by FROM studio_magazines WHERE studio_publication_id = $1 FOR UPDATE`,
      [v.studioPublicationId]
    );
    if (current.rows[0] && current.rows[0].status === 'withdrawn' && current.rows[0].withdrawn_by === 'portal') {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: 'Esta edición se retiró desde el portal. Republícala desde ahí.', code: 'PORTAL_WITHDRAWN' });
    }

    const clash = await client.query(
      `SELECT id, studio_publication_id FROM studio_magazines WHERE slug = $1`,
      [v.slug]
    );
    if (clash.rows[0] && clash.rows[0].studio_publication_id !== v.studioPublicationId) {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: 'Ese slug ya pertenece a otra revista de CREA-Studio', code: 'SLUG_TAKEN' });
    }

    const storedPages = [];
    let firstImageId = null;
    for (const p of v.pages) {
      const stored = await storeImage(client, p.imageParsed, null);
      if (stored && !firstImageId) firstImageId = stored.id;
      storedPages.push({
        order: p.order,
        title: p.title,
        subtitle: p.subtitle,
        alt: p.alt,
        transcription: p.transcription,
        imageId: stored ? stored.id : null,
        imageUrl: stored ? stored.url : null,
      });
    }
    const cover = await storeImage(client, v.coverParsed, null);
    const coverImageId = cover ? cover.id : firstImageId;

    const { rows } = await client.query(
      `INSERT INTO studio_magazines
         (studio_publication_id, slug, title, summary, route, format, cover_image_id, pages, contains_simulated, status, published_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9, 'published', now(), now())
       ON CONFLICT (studio_publication_id)
       DO UPDATE SET
         slug = EXCLUDED.slug,
         title = EXCLUDED.title,
         summary = EXCLUDED.summary,
         route = EXCLUDED.route,
         format = EXCLUDED.format,
         cover_image_id = COALESCE(EXCLUDED.cover_image_id, studio_magazines.cover_image_id),
         pages = EXCLUDED.pages,
         contains_simulated = EXCLUDED.contains_simulated,
         status = 'published',
         withdrawn_by = NULL,
         updated_at = now()
       RETURNING id, slug`,
      [
        v.studioPublicationId, v.slug, v.title, v.summary, v.kind, v.format,
        coverImageId, JSON.stringify(storedPages), v.containsSimulated,
      ]
    );
    await client.query('COMMIT');
    await logActivity(pool, 'studio_publish', `Revista/pieza publicada desde CREA-Studio: ${v.title}`, null, 'exito', {
      kind: v.kind, studio_publication_id: v.studioPublicationId, slug: rows[0].slug, pages: storedPages.length,
    }).catch(() => {});
    return res.status(200).json({
      ok: true,
      kind: v.kind,
      remoteId: `magazine:${rows[0].id}`,
      slug: rows[0].slug,
      publicUrl: `/revistas/${encodeURIComponent(rows[0].slug)}`,
      status: 'published',
    });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    next(err);
  } finally {
    client.release();
  }
});

router.post('/withdraw', authStudio, express.json(), async (req, res, next) => {
  try {
    const studioPublicationId = String((req.body && req.body.studioPublicationId) || '').trim();
    if (!studioPublicationId) {
      return res.status(400).json({ error: 'studioPublicationId requerido' });
    }
    const art = await pool.query(
      `UPDATE content_proposals SET status = 'borrador', updated_at = now()
       WHERE external_source = 'crea-studio' AND studio_publication_id = $1
       RETURNING id, slug`,
      [studioPublicationId]
    );
    const mag = await pool.query(
      `UPDATE studio_magazines
       SET status = 'withdrawn',
           withdrawn_by = CASE WHEN status = 'withdrawn' THEN withdrawn_by ELSE 'studio' END,
           updated_at = now()
       WHERE studio_publication_id = $1
       RETURNING id, slug`,
      [studioPublicationId]
    );
    return res.json({ ok: true, withdrawn: art.rowCount + mag.rowCount });
  } catch (err) {
    next(err);
  }
});

// Estado actual en el portal de algo publicado desde Studio.
router.get('/publications/:studioPublicationId', authStudio, async (req, res, next) => {
  try {
    const id = req.params.studioPublicationId;
    const art = await pool.query(
      `SELECT status, slug, review_comment FROM content_proposals
       WHERE external_source = 'crea-studio' AND studio_publication_id = $1`,
      [id]
    );
    if (art.rows[0]) {
      const { status, slug, review_comment: reviewComment } = art.rows[0];
      return res.json({
        ok: true,
        // El contrato no conoce otros estados del pipeline: cualquiera no visible es 'borrador'.
        status: status === 'published' || status === 'en_revision' ? status : 'borrador',
        publicUrl: slug ? `/notas/${encodeURIComponent(slug)}` : null,
        reviewComment,
      });
    }
    const mag = await pool.query('SELECT status, slug FROM studio_magazines WHERE studio_publication_id = $1', [id]);
    const row = mag.rows[0];
    return res.json({
      ok: true,
      status: row ? row.status : 'not_found',
      publicUrl: row ? `/revistas/${encodeURIComponent(row.slug)}` : null,
      reviewComment: null,
    });
  } catch (err) {
    next(err);
  }
});

router.get('/admin/magazines', requireAuth, requireRole('director', 'produccion'), async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `SELECT id, studio_publication_id, slug, title, summary, route, format, cover_image_id,
              jsonb_array_length(pages) AS page_count, contains_simulated, status, published_at, updated_at
       FROM studio_magazines
       ORDER BY updated_at DESC
       LIMIT 100`
    );
    res.json(rows);
  } catch (err) {
    next(err);
  }
});

router.patch('/admin/magazines/:id/status', requireAuth, requireRole('director'), express.json(), async (req, res, next) => {
  try {
    const status = String((req.body && req.body.status) || '').trim();
    if (status !== 'published' && status !== 'withdrawn') {
      return res.status(400).json({ error: 'Estado inválido (published | withdrawn)' });
    }
    const { rows } = await pool.query(
      `UPDATE studio_magazines
       SET status = $1, withdrawn_by = CASE WHEN $1 = 'withdrawn' THEN 'portal' END, updated_at = now()
       WHERE id = $2
       RETURNING id, studio_publication_id, slug, title, summary, route, format, cover_image_id,
                 jsonb_array_length(pages) AS page_count, contains_simulated, status, published_at, updated_at`,
      [status, req.params.id]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Revista no encontrada' });
    res.json(rows[0]);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
module.exports.validateStudioPublishPayload = validateStudioPublishPayload;
