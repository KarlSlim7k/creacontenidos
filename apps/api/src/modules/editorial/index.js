const express = require('express');
const pool = require('../../db/pool');
const { requireAuth, requireRole } = require('../../middleware/auth');
const { SECTIONS } = require('../../lib/sections');
const { logActivity } = require('../../lib/ai-client');
const { publishProposal, returnProposal } = require('../../lib/editorial-review');
const { slugify } = require('../../lib/slug');
const { sendPushToRoles } = require('../../lib/push');
const { isValidReasonCode } = require('../../lib/editorial-reasons');
const { correctionRate } = require('../../lib/draft-correction');

// Motivo (taxonomía R2-05) + verification_status del topic origen, para la
// bitácora de /reject y /return (R2-06) — insumo de aprendizaje editorial
// (punto 16). crea_score se suma cuando exista la fase 04 (CREA Score).
async function reasonLogMetadata(proposalId, reasonCode) {
  const { rows } = await pool.query(
    `SELECT t.verification_status FROM content_proposals cp
     LEFT JOIN topics t ON t.id = cp.topic_id WHERE cp.id = $1`,
    [proposalId]
  );
  return {
    proposal_id: Number(proposalId),
    reason_code: reasonCode,
    verification_status: (rows[0] && rows[0].verification_status) || null,
  };
}

const router = express.Router();

// --- Bandeja de ideas ---

// GET /api/editorial/ideas — colaborador ve solo las suyas; director/producción ven todas (kanban).
router.get('/ideas', requireAuth, requireRole('director', 'produccion', 'colaborador'), async (req, res, next) => {
  try {
    const params = [];
    let where = '';
    if (req.user.role === 'colaborador') {
      params.push(req.user.id);
      where = 'WHERE si.collaborator_id = $1';
    }
    const { rows } = await pool.query(
      `SELECT si.id, si.title, si.category, si.description, si.score, si.column_status,
              u.id AS collaborator_id, u.name AS collaborator_name
       FROM story_ideas si LEFT JOIN users u ON u.id = si.collaborator_id
       ${where} ORDER BY si.created_at DESC`,
      params
    );
    res.json(rows);
  } catch (err) {
    next(err);
  }
});

// POST /api/editorial/ideas — roles con Bandeja de ideas proponen a su propio nombre.
router.post('/ideas', requireAuth, requireRole('director', 'produccion', 'colaborador'), async (req, res, next) => {
  try {
    const { title, category, description } = req.body || {};
    if (typeof title !== 'string' || !title.trim() || title.length > 300) {
      return res.status(400).json({ error: 'Datos inválidos', fields: { title: 'Requerido, máximo 300 caracteres' } });
    }
    const { rows } = await pool.query(
      `INSERT INTO story_ideas (title, category, description, collaborator_id, column_status)
       VALUES ($1, $2, $3, $4, 'nueva') RETURNING id, title, category, description, column_status`,
      [title.trim(), category || null, description || null, req.user.id]
    );
    res.status(201).json(rows[0]);
  } catch (err) {
    next(err);
  }
});

// PATCH /api/editorial/ideas/:id — mover de columna (director/producción).
const IDEA_COLUMNS = ['nueva', 'en_analisis', 'aprobada', 'descartada'];
router.patch('/ideas/:id', requireAuth, requireRole('director', 'produccion'), async (req, res, next) => {
  try {
    const { column_status } = req.body || {};
    if (!IDEA_COLUMNS.includes(column_status)) {
      return res.status(400).json({ error: 'Datos inválidos', fields: { column_status: 'Valor inválido' } });
    }
    const { rows } = await pool.query(
      `UPDATE story_ideas SET column_status = $1, updated_at = now() WHERE id = $2
       RETURNING id, title, category, description, column_status`,
      [column_status, req.params.id]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Idea no encontrada' });
    res.json(rows[0]);
  } catch (err) {
    next(err);
  }
});

// DELETE /api/editorial/ideas/:id — solo director.
router.delete('/ideas/:id', requireAuth, requireRole('director'), async (req, res, next) => {
  try {
    const { rows } = await pool.query('DELETE FROM story_ideas WHERE id = $1 RETURNING id', [req.params.id]);
    if (!rows[0]) return res.status(404).json({ error: 'Idea no encontrada' });
    res.status(204).end();
  } catch (err) {
    next(err);
  }
});

// --- Propuestas / piezas (content_proposals) ---
// Pipeline: 'propuesta' → 'borrador' → 'en_revision' → 'published' (gate) | 'rechazada'.

// Toda la familia /proposals pertenece a Editor/Producción. La navegación del
// SPA no es una frontera de seguridad: la API necesita el mismo gate.
router.use('/proposals', requireAuth, requireRole('director', 'produccion'));

const PROPOSAL_FIELDS = `id, topic_id, format, title, body, dek, section, slug, cover_image_url, cover_caption,
  author_name, is_sponsored, sponsor_name, image_prompt, editorial_directive,
  angulo, sensibilidad, origin, status, author_id, review_comment, review_reason_code, published_at, created_at, updated_at, view_count, external_source`;

// GET /api/editorial/proposals?status=a,b&author_id=
router.get('/proposals', requireAuth, async (req, res, next) => {
  try {
    const params = [];
    const clauses = [];
    if (req.query.status) {
      const statuses = String(req.query.status).split(',').map((s) => s.trim()).filter(Boolean);
      params.push(statuses);
      clauses.push(`status = ANY($${params.length})`);
    }
    if (req.query.author_id) {
      params.push(req.query.author_id);
      clauses.push(`author_id = $${params.length}`);
    }
    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const { rows } = await pool.query(
      `SELECT ${PROPOSAL_FIELDS} FROM content_proposals ${where} ORDER BY updated_at DESC`,
      params
    );
    res.json(rows);
  } catch (err) {
    next(err);
  }
});

router.get('/proposals/:id', requireAuth, async (req, res, next) => {
  try {
    const { rows } = await pool.query(`SELECT ${PROPOSAL_FIELDS} FROM content_proposals WHERE id = $1`, [req.params.id]);
    if (!rows[0]) return res.status(404).json({ error: 'No encontrada' });
    res.json(rows[0]);
  } catch (err) {
    next(err);
  }
});

async function requireStatus(id, expected, res) {
  const allowed = Array.isArray(expected) ? expected : [expected];
  const { rows } = await pool.query('SELECT status FROM content_proposals WHERE id = $1', [id]);
  if (!rows[0]) {
    res.status(404).json({ error: 'No encontrada' });
    return false;
  }
  if (!allowed.includes(rows[0].status)) {
    res.status(409).json({ error: `Solo aplica cuando el estado es ${allowed.map((s) => `'${s}'`).join(' o ')} (actual: '${rows[0].status}')` });
    return false;
  }
  return true;
}

// Propuestas IA: aprobar → entra al editor como borrador.
router.patch('/proposals/:id/approve', requireAuth, requireRole('director', 'produccion'), async (req, res, next) => {
  try {
    if (!(await requireStatus(req.params.id, 'propuesta', res))) return;
    const { rows } = await pool.query(
      `UPDATE content_proposals SET status = 'borrador', author_id = COALESCE(author_id, $1), author_name = COALESCE(author_name, $2), updated_at = now()
       WHERE id = $3 RETURNING ${PROPOSAL_FIELDS}`,
      [req.user.id, req.user.name, req.params.id]
    );
    res.json(rows[0]);
  } catch (err) {
    next(err);
  }
});

// Propuestas IA: rechazar con motivo. El motivo libre (reason) sigue siendo
// obligatorio; reason_code (taxonomía R2-05) es un campo adicional, no un
// reemplazo — ver docs/implementaciones/radar2/01-feedback-editorial.md.
router.patch('/proposals/:id/reject', requireAuth, requireRole('director', 'produccion'), async (req, res, next) => {
  try {
    if (!(await requireStatus(req.params.id, 'propuesta', res))) return;
    const { reason, reason_code } = req.body || {};
    if (typeof reason !== 'string' || !reason.trim()) {
      return res.status(400).json({ error: 'Datos inválidos', fields: { reason: 'Motivo requerido' } });
    }
    if (!isValidReasonCode(reason_code)) {
      return res.status(400).json({ error: 'Datos inválidos', fields: { reason_code: 'Requerido, valor de la taxonomía de motivos' } });
    }
    const { rows } = await pool.query(
      `UPDATE content_proposals SET status = 'rechazada', review_comment = $1, review_reason_code = $2, updated_at = now()
       WHERE id = $3 RETURNING ${PROPOSAL_FIELDS}`,
      [reason.trim(), reason_code, req.params.id]
    );
    await logActivity(pool, 'proposal_reject', `Propuesta rechazada: ${rows[0].title}`, req.user.id, 'exito', await reasonLogMetadata(req.params.id, reason_code));
    res.json(rows[0]);
  } catch (err) {
    next(err);
  }
});

// Editor: guardar borrador (título, cuerpo, sección, SEO, imagen, autor, patrocinio...). Solo mientras está en 'borrador'.
const DRAFT_FIELDS = { title: 400, dek: 300, section: 40, slug: 200, cover_image_url: 500, cover_caption: 300, author_name: 200, sponsor_name: 200, editorial_directive: 2000 };
router.patch('/proposals/:id/draft', requireAuth, async (req, res, next) => {
  try {
    if (!(await requireStatus(req.params.id, 'borrador', res))) return;
    const sets = [];
    const params = [];
    for (const [field, max] of Object.entries(DRAFT_FIELDS)) {
      if (req.body[field] === undefined) continue;
      const value = String(req.body[field]).trim();
      if (value.length > max) return res.status(400).json({ error: 'Datos inválidos', fields: { [field]: `Máximo ${max} caracteres` } });
      if (field === 'section' && value && !SECTIONS.includes(value)) {
        return res.status(400).json({ error: 'Datos inválidos', fields: { section: `Debe ser una de: ${SECTIONS.join(', ')}` } });
      }
      params.push(value || null);
      sets.push(`${field} = $${params.length}`);
    }
    // Si el autor deja el campo vacío, el título produce un slug estable. Un slug
    // escrito manualmente siempre se conserva tal cual.
    if (req.body.slug !== undefined && !String(req.body.slug).trim()) {
      const title = req.body.title === undefined
        ? (await pool.query('SELECT title FROM content_proposals WHERE id = $1', [req.params.id])).rows[0].title
        : req.body.title;
      const base = slugify(title);
      if (!base) return res.status(400).json({ error: 'Datos inválidos', fields: { slug: 'Agrega un título para generar el slug' } });
      const { rows: clash } = await pool.query('SELECT 1 FROM content_proposals WHERE slug = $1 AND id <> $2', [base, req.params.id]);
      const slug = clash.length ? `${base}-${req.params.id}` : base;
      const slugIndex = sets.findIndex((set) => set.startsWith('slug = '));
      if (slugIndex >= 0) { params[slugIndex] = slug; } else { params.push(slug); sets.push(`slug = $${params.length}`); }
    }
    if (req.body.body !== undefined) {
      params.push(String(req.body.body));
      sets.push(`body = $${params.length}`);
    }
    if (req.body.is_sponsored !== undefined) {
      params.push(Boolean(req.body.is_sponsored));
      sets.push(`is_sponsored = $${params.length}`);
    }
    if (!sets.length) return res.status(400).json({ error: 'Nada que actualizar' });
    params.push(req.params.id);
    const { rows } = await pool.query(
      `UPDATE content_proposals SET ${sets.join(', ')}, updated_at = now() WHERE id = $${params.length}
       RETURNING ${PROPOSAL_FIELDS}`,
      params
    );
    // R2-59: cada "Guardar borrador" explícito deja una versión en el historial
    // del panel — best-effort, nunca tumba el guardado real. El autosave del
    // navegador (recarga accidental) es solo local y no pasa por aquí.
    if (req.body.body !== undefined) {
      // Se espera: el panel relee el historial en cuanto recibe la respuesta.
      await pool.query(
        'INSERT INTO content_proposal_versions (proposal_id, source, title, body, created_by) VALUES ($1, $2, $3, $4, $5)',
        [req.params.id, 'human_save', rows[0].title, rows[0].body, req.user.id]
      ).catch(() => {});
    }
    res.json(rows[0]);
  } catch (err) {
    next(err);
  }
});

// GET /api/editorial/proposals/:id/versions — historial (R2-59): últimos borradores
// de IA y guardados humanos, más recientes primero. Usado por el panel para
// mostrar/restaurar una versión anterior sin tocar la base de datos hasta que
// el editor decida guardar.
router.get('/proposals/:id/versions', requireAuth, async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `SELECT id, source, title, body, created_by, created_at FROM content_proposal_versions
       WHERE proposal_id = $1 ORDER BY created_at DESC LIMIT 20`,
      [req.params.id]
    );
    res.json(rows);
  } catch (err) {
    next(err);
  }
});

// Editor: enviar a revisión.
router.patch('/proposals/:id/submit-review', requireAuth, async (req, res, next) => {
  try {
    if (!(await requireStatus(req.params.id, 'borrador', res))) return;
    const { rows } = await pool.query(
      `UPDATE content_proposals SET status = 'en_revision', updated_at = now() WHERE id = $1
       RETURNING ${PROPOSAL_FIELDS}`,
      [req.params.id]
    );
    res.json(rows[0]);
    sendPushToRoles(['director'], {
      title: 'Pieza en revisión',
      body: rows[0].title,
      url: '/admin/#aprobacion',
    });
  } catch (err) {
    next(err);
  }
});

// Aprobación (solo director): publica — exige origen del contenido (transparencia) y slug ya definido.
router.patch('/proposals/:id/publish', requireAuth, requireRole('director'), async (req, res, next) => {
  try {
    const { origin } = req.body || {};
    res.json(await publishProposal(pool, req.params.id, origin));
  } catch (err) {
    if (err.status === 400 && err.message === 'Origen del contenido requerido') return res.status(400).json({ error: 'Datos inválidos', fields: { origin: err.message } });
    if (err.status === 400 && err.message === 'Revisión documentada requerida para contenido sensible') {
      return res.status(400).json({ error: 'Datos inválidos', fields: { review_comment: err.message } });
    }
    next(err);
  }
});

// Aprobación (solo director): devolver con comentarios + motivo (R2-05/R2-06).
router.patch('/proposals/:id/return', requireAuth, requireRole('director'), async (req, res, next) => {
  try {
    const { comment, reason_code } = req.body || {};
    if (!isValidReasonCode(reason_code)) {
      return res.status(400).json({ error: 'Datos inválidos', fields: { reason_code: 'Requerido, valor de la taxonomía de motivos' } });
    }
    const proposal = await returnProposal(pool, req.params.id, comment, reason_code);
    await logActivity(pool, 'proposal_return', `Nota devuelta: ${proposal.title}`, req.user.id, 'exito', await reasonLogMetadata(req.params.id, reason_code));
    res.json(proposal);
  } catch (err) {
    if (err.status === 400 && err.message === 'Motivo requerido') return res.status(400).json({ error: 'Datos inválidos', fields: { comment: err.message } });
    next(err);
  }
});

// Nota ya publicada: reabrir para corregir. A diferencia de /return (director
// rechaza el trabajo de producción, exige motivo) esto no es un rechazo — director
// o producción detectan un error y la reabren; vuelve a pasar por borrador →
// en_revision → publish (gate completo, sin atajos) antes de verse otra vez en el sitio.
// R2-51 (backlog nuevo): reason_code obligatorio — mismo motivo que ya obliga
// /reject y /return. Antes de esto no había forma de distinguir "corregimos
// un error" (dato_incorrecto) de "actualizamos información" al reabrir una
// nota ya publicada; ahora queda en activity_log, agregable por motivo (ver
// GET /api/editorial/metrics → postPublishCorrections).
router.patch('/proposals/:id/reopen', requireAuth, requireRole('director', 'produccion'), async (req, res, next) => {
  try {
    if (!(await requireStatus(req.params.id, 'published', res))) return;
    const { reason_code } = req.body || {};
    if (!isValidReasonCode(reason_code)) {
      return res.status(400).json({ error: 'Datos inválidos', fields: { reason_code: 'Requerido, valor de la taxonomía de motivos' } });
    }
    const { rows } = await pool.query(
      `UPDATE content_proposals SET status = 'borrador', updated_at = now() WHERE id = $1
       RETURNING ${PROPOSAL_FIELDS}`,
      [req.params.id]
    );
    await logActivity(pool, 'proposal_reopen', `Nota reabierta: ${rows[0].title}`, req.user.id, 'exito', await reasonLogMetadata(req.params.id, reason_code));
    res.json(rows[0]);
  } catch (err) {
    next(err);
  }
});

// DELETE /api/editorial/proposals/:id — solo director; rechazadas, borradores y
// publicadas (limpieza rápida desde el picker del editor, o retirar una nota viva
// del sitio). En_revision nunca: el gate editorial exige devolverla primero.
router.delete('/proposals/:id', requireAuth, requireRole('director'), async (req, res, next) => {
  try {
    if (!(await requireStatus(req.params.id, ['rechazada', 'borrador', 'published'], res))) return;
    const { rows } = await pool.query('SELECT title, status FROM content_proposals WHERE id = $1', [req.params.id]);
    // Sin esto las imágenes IA quedarían huérfanas (FK es ON DELETE SET NULL).
    await pool.query('DELETE FROM generated_images WHERE proposal_id = $1', [req.params.id]);
    // published_content (bitácora de distribución) referencia esta fila SIN ON DELETE:
    // borrar una publicada con push previo a un canal fallaría por violación de FK.
    await pool.query('DELETE FROM published_content WHERE proposal_id = $1', [req.params.id]);
    // content_renders (R2-37, fase 6) referencia esta fila SIN ON DELETE — mismo motivo.
    await pool.query('DELETE FROM content_renders WHERE proposal_id = $1', [req.params.id]);
    // content_proposal_versions (R2-50/R2-59) — mismo motivo.
    await pool.query('DELETE FROM content_proposal_versions WHERE proposal_id = $1', [req.params.id]);
    await pool.query('DELETE FROM content_proposals WHERE id = $1', [req.params.id]);
    // Único borrado editorial que puede quitar una nota viva del sitio — se audita, a diferencia
    // de otros deletes del módulo, para poder responder "quién y cuándo" ante un borrado accidental.
    await logActivity(pool, 'proposal_delete', `Nota eliminada (${rows[0].status}): ${rows[0].title}`, req.user.id, 'exito', {
      proposal_id: Number(req.params.id),
      status: rows[0].status,
    });
    res.status(204).end();
  } catch (err) {
    next(err);
  }
});

// GET /api/editorial/pipeline — estado real del boletín "Buenos días, Perote" del día,
// derivado de newsletter_editions (generación/envío) + activity_log (audio) + topics
// (listening). Antes 3 de los 6 pasos quedaban fijos en "pendiente" sin consultar nada;
// ahora sí reflejan lo que de verdad pasó hoy.
router.get('/pipeline', requireAuth, requireRole('director', 'produccion'), async (req, res, next) => {
  try {
    const [topicsResult, editionResult, audioResult] = await Promise.all([
      pool.query(`SELECT max(detected_at) AS at FROM topics WHERE detected_at >= now() - interval '48 hours'`),
      pool.query(`SELECT content, status, generated_at, sent_at FROM newsletter_editions WHERE edition_date = CURRENT_DATE`),
      pool.query(
        `SELECT created_at FROM activity_log
         WHERE action = 'newsletter_audio' AND status = 'exito' AND created_at >= CURRENT_DATE
         ORDER BY created_at DESC LIMIT 1`
      ),
    ]);
    const topicsAt = topicsResult.rows[0] && topicsResult.rows[0].at;
    const edition = editionResult.rows[0];
    const clima = edition && edition.content && edition.content.clima;
    const audio = audioResult.rows[0];

    const steps = [
      { label: 'Social listening', status: topicsAt ? 'completado' : 'pendiente', at: topicsAt || null },
      { label: 'Borrador generado', status: edition ? 'completado' : 'pendiente', at: edition ? edition.generated_at : null },
      { label: 'Clima agregado', status: clima ? 'completado' : 'pendiente', at: clima ? edition.generated_at : null },
      {
        label: 'Aprobación / envío manual',
        status: edition && edition.status === 'enviado' ? 'completado' : (edition && edition.status === 'pendiente' ? 'esperando' : 'pendiente'),
        at: edition && edition.status === 'enviado' ? edition.sent_at : null,
      },
      { label: 'Audio generado', status: audio ? 'completado' : 'pendiente', at: audio ? audio.created_at : null },
      { label: 'Envío', status: edition && edition.sent_at ? 'completado' : 'pendiente', at: edition ? edition.sent_at : null },
    ];
    res.json(steps);
  } catch (err) {
    next(err);
  }
});

// --- Métricas ---
// Crecimiento por canal / alcance total agregado no tienen fuente real (sin integración de
// analytics) — se devuelven vacíos a propósito; el frontend los pinta como "sin datos aún"
// en vez de simular números.
const WEEKLY_GOAL = 10;

router.get('/metrics', requireAuth, requireRole('director', 'produccion'), async (req, res, next) => {
  try {
    // Las 9 consultas son independientes entre sí (ningún filtro depende del
    // resultado de otra) — en paralelo, mismo patrón que /pipeline arriba.
    const [
      countResult, weeklyPiecesResult, totalResult, rejectedResult, avgDaysResult,
      topSectionsResult, authorsResult, aiVsFinalResult, reopenReasonsResult,
    ] = await Promise.all([
      pool.query(
        `SELECT count(*)::int AS count FROM content_proposals
         WHERE status = 'published' AND published_at >= date_trunc('week', now())`
      ),
      pool.query(
        `SELECT to_char(date_trunc('week', published_at), 'YYYY-MM-DD') AS week, count(*)::int AS count
         FROM content_proposals
         WHERE status = 'published' AND published_at >= now() - interval '6 weeks'
         GROUP BY 1 ORDER BY 1`
      ),
      pool.query(`SELECT count(*)::int AS total FROM content_proposals WHERE status = 'published'`),
      pool.query(`SELECT count(*)::int AS rejected FROM content_proposals WHERE status = 'rechazada'`),
      pool.query(
        `SELECT avg(extract(epoch FROM (published_at - created_at)) / 86400) AS avg_days
         FROM content_proposals WHERE status = 'published' AND published_at >= created_at`
      ),
      pool.query(
        `SELECT section, count(*)::int AS count FROM content_proposals
         WHERE status = 'published' AND section IS NOT NULL
         GROUP BY section ORDER BY count DESC LIMIT 5`
      ),
      pool.query(
        `SELECT u.name, count(*)::int AS published FROM content_proposals cp
         JOIN users u ON u.id = cp.author_id
         WHERE cp.status = 'published'
         GROUP BY u.name ORDER BY published DESC`
      ),
      // R2-50: "corrección humana" — % de palabras que cambiaron entre el último
      // borrador de IA y el cuerpo publicado. Solo sobre piezas que sí tienen un
      // snapshot de IA (generate-proposal/generate-draft) — sin eso no hay línea
      // base y no cuenta como "0% de corrección".
      pool.query(
        `SELECT cp.body AS final_body, v.body AS ai_body
         FROM content_proposals cp
         JOIN LATERAL (
           SELECT body FROM content_proposal_versions
           WHERE proposal_id = cp.id AND source = 'ai_generated'
           ORDER BY created_at DESC LIMIT 1
         ) v ON true
         WHERE cp.status = 'published'`
      ),
      // R2-51: motivos de reapertura de una nota ya publicada — distingue
      // "corregimos un error" (dato_incorrecto) de una actualización rutinaria.
      pool.query(
        `SELECT metadata->>'reason_code' AS reason_code, count(*)::int AS count
         FROM activity_log WHERE action = 'proposal_reopen' AND metadata->>'reason_code' IS NOT NULL
         GROUP BY 1 ORDER BY count DESC`
      ),
    ]);
    const { count } = countResult.rows[0];
    const weeklyPieces = weeklyPiecesResult.rows;
    const { total } = totalResult.rows[0];
    const { rejected } = rejectedResult.rows[0];
    const { avg_days } = avgDaysResult.rows[0];
    const topSections = topSectionsResult.rows;
    const authors = authorsResult.rows;

    const rates = aiVsFinalResult.rows
      .map((r) => correctionRate(r.ai_body, r.final_body))
      .filter((r) => r != null);
    const avgCorrectionRate = rates.length ? Math.round((rates.reduce((a, b) => a + b, 0) / rates.length) * 10) / 10 : null;

    const reopenReasons = reopenReasonsResult.rows;

    res.json({
      piecesPublished: count,
      weeklyGoal: WEEKLY_GOAL,
      weeklyPieces,
      socialChannels: [], // sin integración de analytics todavía
      totalReach: null, // sin integración de analytics todavía
      totalPieces: total,
      approvalRate: (total + rejected) > 0 ? Math.round((total / (total + rejected)) * 10000) / 100 : null,
      avgDraftDays: avg_days != null ? Math.round(Number(avg_days) * 10) / 10 : null,
      topSections,
      authors,
      avgCorrectionRate,
      postPublishCorrections: {
        total: reopenReasons.reduce((a, r) => a + r.count, 0),
        reasonCounts: Object.fromEntries(reopenReasons.map((r) => [r.reason_code, r.count])),
      },
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
