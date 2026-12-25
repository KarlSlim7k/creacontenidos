const express = require('express');
const rateLimit = require('express-rate-limit');
const pool = require('../../db/pool');
const config = require('../../config');
const { requireAuth, requireRole } = require('../../middleware/auth');
const { generateProposal, generateDraft, editNoteChat, qaCheck, generateImage, logActivity } = require('../../lib/ai-client');
const { sendPushToRoles } = require('../../lib/push');
const { CHANNELS, isValidChannel, generateRender, listRenders } = require('../../lib/render-service');

const router = express.Router();

// R2-50 (backlog nuevo): snapshot del cuerpo tal cual lo escribió la IA, ANTES
// de que el equipo lo edite — es la línea base para medir "corrección
// humana" (ver GET /api/editorial/metrics). Best-effort: si falla, no debe
// tumbar la generación real.
async function snapshotAiVersion(proposalId, title, body, userId) {
  try {
    await pool.query(
      'INSERT INTO content_proposal_versions (proposal_id, source, title, body, created_by) VALUES ($1, $2, $3, $4, $5)',
      [proposalId, 'ai_generated', title || null, body || null, userId]
    );
  } catch {
    // No es crítico: perder un snapshot de métrica no debe romper la generación.
  }
}

// Todo este router consume IA o modifica contenido editorial. El menú oculto
// del frontend no impedía que comercial/colaborador llamaran estas URLs.
router.use(requireAuth, requireRole('director', 'produccion'));

// Cada endpoint pega a APIs de pago (OpenRouter/Claude/Perplexity). Tope por
// usuario para que una cuenta comprometida no queme el presupuesto. Va DESPUÉS
// de requireAuth en cada ruta, así req.user.id ya existe como clave.
const aiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: true, legacyHeaders: false,
  keyGenerator: (req) => req.user.id,
  message: { error: 'Demasiadas generaciones con IA. Espera unos minutos.' },
});

// POST /api/content/generate-proposal — genera una propuesta de contenido a partir de un topic de RADAR.
//
// Antes de gastar en IA:
//  0) verificación RADAR — topics con verification_status='risk' → 409 salvo {force:true}
//     (mismo override que canibalización). checking/signal se permiten con warning.
//  1) canibalización — nota PUBLICADA similar (pg_trgm) → 409 salvo force.
//  2) contexto de competencia — hasta 3 posts similares para ángulo distinto.
router.post('/generate-proposal', requireAuth, aiLimiter, requireRole('director', 'produccion'), async (req, res, next) => {
  try {
    const { topic_id, format, angle, force, editorial_directive } = req.body || {};
    if (!topic_id) return res.status(400).json({ error: 'Datos inválidos', fields: { topic_id: 'Requerido' } });
    const { rows: topics } = await pool.query('SELECT * FROM topics WHERE id = $1', [topic_id]);
    if (!topics[0]) return res.status(404).json({ error: 'Topic no encontrado' });

    const topic = topics[0];
    const vStatus = topic.verification_status || null;

    if (!force && vStatus === 'risk') {
      await logActivity(pool, 'generate_proposal', `Bloqueado por verificación risk: ${topic.title}`, req.user.id, 'fallo', {
        topic_id,
        verification_status: 'risk',
        confidence: topic.confidence,
        reason: 'verification_risk',
      });
      return res.status(409).json({
        error: 'Este tema está marcado como riesgo editorial (rumor, clickbait o fuente débil). No se genera propuesta automática. Manda "force": true para forzar de todas formas.',
        code: 'verification_risk',
        verification_status: 'risk',
        confidence: topic.confidence,
        editorial_decision: topic.editorial_decision || null,
        risk_flags: topic.risk_flags || [],
      });
    }

    if (!force) {
      const { rows: similar } = await pool.query(
        `SELECT id, title, slug, similarity(title, $1) AS score FROM content_proposals
         WHERE status = 'published' AND similarity(title, $1) > 0.35
         ORDER BY score DESC LIMIT 3`,
        [topic.title]
      );
      if (similar.length) {
        return res.status(409).json({
          error: 'Ya existe contenido publicado muy similar a este tema (posible canibalización). Manda "force": true en el body para generar de todas formas.',
          similar,
        });
      }
    }

    const { rows: competitorContext } = await pool.query(
      `SELECT source_account, post_text FROM competitor_posts
       WHERE post_text IS NOT NULL AND similarity(post_text, $1) > 0.15
       ORDER BY similarity(post_text, $1) DESC LIMIT 3`,
      [topic.title]
    );

    // Directriz por-nota (viaja desde el cliente) o, si no se manda, el default
    // global de editorial_settings — ambos opcionales, sin directriz = voz estándar.
    let directive = editorial_directive != null ? String(editorial_directive).trim() : '';
    if (!directive) {
      const { rows: settingsRows } = await pool.query('SELECT default_directive FROM editorial_settings WHERE id = 1');
      directive = (settingsRows[0] && settingsRows[0].default_directive) || '';
    }

    // R2-22: si el tema tiene un análisis del Motor Editorial (el más
    // reciente es el vigente), generateProposal() se alimenta de él. Sin
    // análisis, comportamiento idéntico a hoy — analysis queda null.
    const { rows: analysisRows } = await pool.query(
      'SELECT * FROM editorial_analyses WHERE topic_id = $1 ORDER BY created_at DESC LIMIT 1',
      [topic_id]
    );
    const analysis = analysisRows[0] || null;

    const { proposal, usage, requestedModel, model, provider, latencyMs, usedFallback, fallbackReason, attempts } = await generateProposal(topic, format || 'nota', angle, competitorContext, directive, analysis);
    const { rows } = await pool.query(
      `INSERT INTO content_proposals (topic_id, format, title, body, dek, section, angulo, sensibilidad, origin, status, editorial_directive)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'Generado con IA', 'propuesta', $9) RETURNING *`,
      [topic_id, format || 'nota', proposal.title, proposal.body, proposal.dek, proposal.section, proposal.angulo, proposal.sensibilidad, directive || null]
    );
    await snapshotAiVersion(rows[0].id, proposal.title, proposal.body, req.user.id);
    const warnings = [];
    if (vStatus === 'checking' || vStatus === 'signal') {
      warnings.push(
        vStatus === 'checking'
          ? 'El tema sigue en verificación: conviene corroborar fuentes antes de publicar.'
          : 'El tema es solo una señal: falta dato clave; la propuesta puede requerir más research.'
      );
    }
    if (force && vStatus === 'risk') {
      warnings.push('Propuesta forzada sobre un tema de riesgo editorial alto.');
    }
    await logActivity(pool, 'generate_proposal', `Propuesta creada: ${proposal.title}`, req.user.id, 'exito', {
      topic_id,
      format,
      provider,
      requested_model: requestedModel,
      model,
      latency_ms: latencyMs,
      used_fallback: usedFallback,
      fallback_reason: fallbackReason,
      failed_attempts: attempts,
      usage,
      competitor_matches: competitorContext.length,
      verification_status: vStatus,
      forced: Boolean(force),
      analysis_id: analysis ? analysis.id : null,
      analysis_level: analysis ? analysis.analysis_level : null,
    });
    const body = rows[0];
    if (warnings.length) body.warnings = warnings;
    res.status(201).json(body);
    sendPushToRoles(['director', 'produccion'], {
      title: 'Propuesta generada',
      body: proposal.title,
      url: '/admin/#propuestas',
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/content/ai-usage?days=30 — gasto real de IA agregado desde
// activity_log.metadata (tokens reportados por la API en cada llamada, NO
// estimados por caracteres). Cubre radar_detect(_auto) y generate_proposal —
// las únicas rutas donde ai-client.js hoy bubblea `usage` hacia arriba.
router.get('/ai-usage', requireAuth, requireRole('director'), async (req, res, next) => {
  try {
    const days = Math.min(Math.max(Number(req.query.days) || 30, 1), 90);
    const { rows } = await pool.query(
      `SELECT action, metadata->>'model' AS model, (metadata->'usage'->>'total_tokens')::int AS total_tokens
       FROM activity_log
       WHERE action IN ('radar_detect', 'radar_detect_auto', 'generate_proposal')
         AND (metadata->'usage'->>'total_tokens') IS NOT NULL
         AND created_at >= now() - ($1 || ' days')::interval`,
      [days]
    );
    const byAction = {};
    let totalTokens = 0;
    for (const row of rows) {
      totalTokens += row.total_tokens;
      byAction[row.action] = byAction[row.action] || { calls: 0, tokens: 0, model: row.model };
      byAction[row.action].calls += 1;
      byAction[row.action].tokens += row.total_tokens;
    }
    res.json({
      days, calls: rows.length, totalTokens, byAction,
      note: 'Tokens reportados por la API (no estimados). Multiplica totalTokens / 1e6 por tu tarifa real de Nous Portal / Perplexity para calcular el costo en $.',
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/content/generate-draft — genera el borrador extendido de una propuesta (solo en estado 'borrador').
router.post('/generate-draft', requireAuth, aiLimiter, async (req, res, next) => {
  try {
    const { proposal_id, instructions, editorial_directive } = req.body || {};
    if (!proposal_id) return res.status(400).json({ error: 'Datos inválidos', fields: { proposal_id: 'Requerido' } });
    const { rows } = await pool.query('SELECT * FROM content_proposals WHERE id = $1', [proposal_id]);
    if (!rows[0]) return res.status(404).json({ error: 'Propuesta no encontrada' });
    if (rows[0].status !== 'borrador') {
      return res.status(409).json({ error: `Solo se puede generar borrador cuando el estado es 'borrador' (actual: '${rows[0].status}')` });
    }
    // editorial_directive puede llegar del cliente (editor la cambió sin guardar
    // todavía) — si no llega, usa la ya persistida en la propuesta.
    const directive = editorial_directive !== undefined ? String(editorial_directive || '').trim() : (rows[0].editorial_directive || '');
    const body = await generateDraft(rows[0], instructions, directive);
    await pool.query('UPDATE content_proposals SET body = $1, editorial_directive = $2, updated_at = now() WHERE id = $3', [body, directive || null, proposal_id]);
    // R2-50: generate-draft es una reescritura completa por IA — reinicia la
    // línea base de "antes de la edición humana" (la anterior, si la hubo,
    // queda en el historial igual, solo deja de ser la más reciente).
    await snapshotAiVersion(proposal_id, rows[0].title, body, req.user.id);
    await logActivity(pool, 'generate_draft', `Borrador generado para propuesta ${proposal_id}`, req.user.id, 'exito', { proposal_id });
    res.json({ body });
  } catch (err) {
    next(err);
  }
});

// POST /api/content/generate-image — genera imagen de portada con IA para una propuesta
// en borrador. El prompt viaja desde el cliente (refleja el título/dek en pantalla aunque
// no estén guardados). La imagen queda en generated_images y cover_image_url apunta a
// /api/public/images/:id (ruta relativa: web y admin se sirven desde el mismo origen).
router.post('/generate-image', requireAuth, aiLimiter, async (req, res, next) => {
  try {
    const { proposal_id, prompt } = req.body || {};
    if (!proposal_id) return res.status(400).json({ error: 'Datos inválidos', fields: { proposal_id: 'Requerido' } });
    if (!prompt || !String(prompt).trim()) return res.status(400).json({ error: 'Datos inválidos', fields: { prompt: 'Requerido' } });
    const { rows } = await pool.query('SELECT id, status FROM content_proposals WHERE id = $1', [proposal_id]);
    if (!rows[0]) return res.status(404).json({ error: 'Propuesta no encontrada' });
    if (rows[0].status !== 'borrador') {
      return res.status(409).json({ error: `Solo se puede generar imagen cuando el estado es 'borrador' (actual: '${rows[0].status}')` });
    }
    const cleanPrompt = String(prompt).trim();
    const image = await generateImage(cleanPrompt);
    // Borrar portadas previas de esta propuesta: cover_image_url solo apunta a la
    // última, las anteriores quedaban huérfanas (BYTEA) acumulando espacio en cada regen.
    await pool.query('DELETE FROM generated_images WHERE proposal_id = $1', [proposal_id]);
    const { rows: imgRows } = await pool.query(
      'INSERT INTO generated_images (proposal_id, prompt, mime_type, data) VALUES ($1, $2, $3, $4) RETURNING id',
      [proposal_id, cleanPrompt, image.mimeType, image.buffer]
    );
    const coverUrl = `/api/public/images/${imgRows[0].id}`;
    // El pie anterior acreditaba otra foto. El editor puede cambiar este.
    const coverCaption = 'Imagen generada con IA';
    await pool.query(
      'UPDATE content_proposals SET cover_image_url = $1, image_prompt = $2, cover_caption = $3, updated_at = now() WHERE id = $4',
      [coverUrl, cleanPrompt, coverCaption, proposal_id]
    );
    await logActivity(pool, 'generate_image', `Imagen de portada generada para propuesta ${proposal_id}`, req.user.id, 'exito', { proposal_id, model: 'openrouter' });
    res.json({ cover_image_url: coverUrl, cover_caption: coverCaption });
  } catch (err) {
    next(err);
  }
});

// POST /api/content/qa-check — verifica calidad de texto (ortografía, símbolos, coherencia).
router.post('/qa-check', requireAuth, aiLimiter, async (req, res, next) => {
  try {
    const { proposal_id } = req.body || {};
    if (!proposal_id) return res.status(400).json({ error: 'Datos inválidos', fields: { proposal_id: 'Requerido' } });
    const { rows } = await pool.query('SELECT title, body FROM content_proposals WHERE id = $1', [proposal_id]);
    if (!rows[0]) return res.status(404).json({ error: 'Propuesta no encontrada' });
    if (!rows[0].body || !rows[0].body.trim()) {
      return res.status(400).json({ error: 'La propuesta no tiene cuerpo que verificar' });
    }
    const result = await qaCheck(rows[0].title, rows[0].body);
    await logActivity(pool, 'qa_check', `QA para propuesta ${proposal_id}`, req.user.id, 'exito', { score: result.score, issueCount: (result.issues || []).length });
    res.json(result);
  } catch (err) {
    next(err);
  }
});

// POST /api/content/edit-note — chat de edición asistida: instrucción en lenguaje
// natural → cambios propuestos por párrafo (diff parcial; el front decide aplicar o
// descartar cada uno). Tope propio de 10 usos/día por usuario (más estricto que
// aiLimiter, que es anti-ráfaga genérico) contado sobre activity_log — el mismo
// registro sirve de bitácora: qué pidió cada encargado y qué contestó la IA.
// body viaja desde el cliente (no se lee de la BD): refleja el texto sin guardar
// que el encargado tiene en el textarea, igual que /generate-image con el prompt.
const EDIT_NOTE_DAILY_LIMIT = 10;
router.post('/edit-note', requireAuth, aiLimiter, async (req, res, next) => {
  try {
    const { proposal_id, instruction, body, history } = req.body || {};
    if (!proposal_id) return res.status(400).json({ error: 'Datos inválidos', fields: { proposal_id: 'Requerido' } });
    if (typeof instruction !== 'string' || !instruction.trim()) {
      return res.status(400).json({ error: 'Datos inválidos', fields: { instruction: 'Requerido' } });
    }
    const { rows: [used] } = await pool.query(
      `SELECT count(*)::int AS count FROM activity_log
       WHERE action = 'edit_note_chat' AND user_id = $1 AND created_at >= CURRENT_DATE`,
      [req.user.id]
    );
    if (used.count >= EDIT_NOTE_DAILY_LIMIT) {
      return res.status(429).json({ error: `Límite diario de ${EDIT_NOTE_DAILY_LIMIT} usos del asistente de edición alcanzado. Vuelve mañana.` });
    }
    const { rows } = await pool.query('SELECT title, section, sensibilidad, status, body FROM content_proposals WHERE id = $1', [proposal_id]);
    if (!rows[0]) return res.status(404).json({ error: 'Propuesta no encontrada' });
    if (rows[0].status !== 'borrador') {
      return res.status(409).json({ error: `Solo se puede editar con IA cuando el estado es 'borrador' (actual: '${rows[0].status}')` });
    }
    const bodyText = String(body != null ? body : rows[0].body || '').trim();
    const paragraphs = bodyText.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
    if (!paragraphs.length) return res.status(400).json({ error: 'La nota no tiene párrafos que editar' });
    const historyTrimmed = Array.isArray(history) ? history.slice(-6) : [];
    const { result, model, provider, usedFallback } = await editNoteChat(rows[0], paragraphs, instruction.trim(), historyTrimmed);
    await logActivity(pool, 'edit_note_chat', `Chat de edición: ${instruction.trim().slice(0, 140)}`, req.user.id, 'exito', {
      proposal_id, model, provider, used_fallback: usedFallback, changes: (result.changes || []).length,
    });
    res.json({ changes: result.changes || [], note: result.note || '', model, provider, uses_left: EDIT_NOTE_DAILY_LIMIT - used.count - 1 });
  } catch (err) {
    next(err);
  }
});

function noteUrlFor(slug) {
  return slug ? config.publicSiteUrl.replace(/\/+$/, '') + '/notas/' + encodeURIComponent(slug) : null;
}

// GET /api/content/renders?proposal_id= — estado del render vigente de cada
// canal (web/whatsapp/audio/social) para una propuesta, con `stale` cuando el
// tema ya tiene un análisis más nuevo que el que se usó (R2-37, R2-38).
router.get('/renders', requireAuth, async (req, res, next) => {
  try {
    const proposalId = Number(req.query.proposal_id);
    if (!Number.isInteger(proposalId)) return res.status(400).json({ error: 'proposal_id es requerido' });
    const renders = await listRenders(proposalId);
    if (renders === null) return res.status(404).json({ error: 'Propuesta no encontrada' });
    res.json(renders);
  } catch (err) {
    next(err);
  }
});

// POST /api/content/renders { proposal_id, channel } — (re)genera el render de
// un canal (R2-36, R2-37). Siempre un clic humano explícito, nunca automático
// ni efecto secundario de otra acción (R2-38) — no lleva aiLimiter: no llama a
// ningún modelo de IA, es una función pura de lib/renders/ sobre datos ya en DB.
router.post('/renders', requireAuth, async (req, res, next) => {
  try {
    const { proposal_id, channel } = req.body || {};
    if (!proposal_id || !isValidChannel(channel)) {
      return res.status(400).json({ error: 'Datos inválidos', fields: { proposal_id: 'Requerido', channel: `uno de: ${CHANNELS.join(', ')}` } });
    }
    const { rows } = await pool.query('SELECT slug FROM content_proposals WHERE id = $1', [proposal_id]);
    if (!rows[0]) return res.status(404).json({ error: 'Propuesta no encontrada' });
    const render = await generateRender(Number(proposal_id), channel, req.user.id, noteUrlFor(rows[0].slug));
    res.status(201).json(render);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
