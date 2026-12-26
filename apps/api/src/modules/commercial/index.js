const express = require('express');
const pool = require('../../db/pool');
const { requireAuth, requireRole } = require('../../middleware/auth');
const { AD_STATUS } = require('../../lib/ads');

const router = express.Router();

const PIPELINE_STAGES = ['identificado', 'contactado', 'propuesta_enviada', 'cerrado'];

// GET /api/commercial/clients?stage= — kanban de prospectos.
router.get('/clients', requireAuth, requireRole('comercial', 'director'), async (req, res, next) => {
  try {
    const params = [];
    let where = '';
    if (req.query.stage) {
      params.push(req.query.stage);
      where = `WHERE pipeline_stage = $${params.length}`;
    }
    const { rows } = await pool.query(
      `SELECT id, name, business_name, package, phone, email, active, pipeline_stage,
              interest, estimated_value, last_contact_at, owner_id, website_url, sponsor_copy, last_sponsored_at
       FROM clients ${where} ORDER BY last_contact_at DESC NULLS LAST`,
      params
    );
    res.json(rows);
  } catch (err) {
    next(err);
  }
});

// POST /api/commercial/clients — alta manual de prospecto.
router.post('/clients', requireAuth, requireRole('comercial', 'director'), async (req, res, next) => {
  try {
    const { name, business_name, package: pkg, phone, email, pipeline_stage } = req.body || {};
    if (typeof name !== 'string' || !name.trim()) {
      return res.status(400).json({ error: 'Datos inválidos', fields: { name: 'Requerido' } });
    }
    const stage = pipeline_stage && PIPELINE_STAGES.includes(pipeline_stage) ? pipeline_stage : 'identificado';
    const { rows } = await pool.query(
      `INSERT INTO clients (name, business_name, package, phone, email, pipeline_stage, owner_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING id, name, business_name, package, phone, email, active, pipeline_stage,
                 interest, estimated_value, last_contact_at, owner_id`,
      [name.trim(), business_name || null, pkg || null, phone || null, email || null, stage, req.user.id]
    );
    res.status(201).json(rows[0]);
  } catch (err) {
    next(err);
  }
});

// DELETE /api/commercial/clients/:id — solo director.
router.delete('/clients/:id', requireAuth, requireRole('director'), async (req, res, next) => {
  try {
    const { rows } = await pool.query('DELETE FROM clients WHERE id = $1 RETURNING id', [req.params.id]);
    if (!rows[0]) return res.status(404).json({ error: 'Cliente no encontrado' });
    res.status(204).end();
  } catch (err) {
    next(err);
  }
});

// PATCH /api/commercial/clients/:id — mover de columna / actualizar seguimiento.
router.patch('/clients/:id', requireAuth, requireRole('comercial', 'director'), async (req, res, next) => {
  try {
    const { pipeline_stage, interest, estimated_value, website_url, sponsor_copy } = req.body || {};
    if (pipeline_stage !== undefined && !PIPELINE_STAGES.includes(pipeline_stage)) {
      return res.status(400).json({ error: 'Datos inválidos', fields: { pipeline_stage: 'Valor inválido' } });
    }
    const { rows } = await pool.query(
      `UPDATE clients SET
         pipeline_stage = COALESCE($1, pipeline_stage),
         interest = COALESCE($2, interest),
         estimated_value = COALESCE($3, estimated_value),
         website_url = COALESCE($4, website_url),
         sponsor_copy = COALESCE($5, sponsor_copy),
         last_contact_at = now()
       WHERE id = $6
       RETURNING id, name, business_name, pipeline_stage, interest, estimated_value, last_contact_at, website_url, sponsor_copy`,
      [pipeline_stage || null, interest || null, estimated_value || null, website_url || null, sponsor_copy || null, req.params.id]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Cliente no encontrado' });
    res.json(rows[0]);
  } catch (err) {
    next(err);
  }
});

// --- Leads del formulario de contacto (POST /api/public/leads los escribe) ---

const LEAD_STATUSES = ['nuevo', 'contactado', 'descartado'];
const LEAD_FIELDS = 'id, name, email, phone, company, service_interest, message, source_page, status, notes, created_at';

// GET /api/commercial/leads?status= — bandeja de mensajes del formulario.
router.get('/leads', requireAuth, requireRole('comercial', 'director'), async (req, res, next) => {
  try {
    const params = [];
    let where = '';
    if (req.query.status && LEAD_STATUSES.includes(req.query.status)) {
      params.push(req.query.status);
      where = `WHERE status = $${params.length}`;
    }
    const { rows } = await pool.query(
      `SELECT ${LEAD_FIELDS} FROM leads ${where} ORDER BY created_at DESC`,
      params
    );
    res.json(rows);
  } catch (err) {
    next(err);
  }
});

// PATCH /api/commercial/leads/:id — cambiar estado / anotar seguimiento.
router.patch('/leads/:id', requireAuth, requireRole('comercial', 'director'), async (req, res, next) => {
  try {
    const { status, notes } = req.body || {};
    if (status !== undefined && !LEAD_STATUSES.includes(status)) {
      return res.status(400).json({ error: 'Datos inválidos', fields: { status: 'Valor inválido' } });
    }
    if (status === undefined && notes === undefined) return res.status(400).json({ error: 'Nada que actualizar' });
    const { rows } = await pool.query(
      `UPDATE leads SET status = COALESCE($1, status), notes = COALESCE($2, notes)
       WHERE id = $3 RETURNING ${LEAD_FIELDS}`,
      [status || null, notes === undefined ? null : notes, req.params.id]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Lead no encontrado' });
    res.json(rows[0]);
  } catch (err) {
    next(err);
  }
});

// POST /api/commercial/leads/:id/convert — crea el prospecto en el pipeline
// (etapa 'identificado') y marca el lead como contactado.
router.post('/leads/:id/convert', requireAuth, requireRole('comercial', 'director'), async (req, res, next) => {
  try {
    const { rows: leads } = await pool.query(`SELECT ${LEAD_FIELDS} FROM leads WHERE id = $1`, [req.params.id]);
    const lead = leads[0];
    if (!lead) return res.status(404).json({ error: 'Lead no encontrado' });
    const { rows } = await pool.query(
      `INSERT INTO clients (name, business_name, email, phone, pipeline_stage, interest, owner_id, last_contact_at)
       VALUES ($1, $2, $3, $4, 'identificado', $5, $6, now())
       RETURNING id, name, business_name, package, phone, email, active, pipeline_stage,
                 interest, estimated_value, last_contact_at, owner_id`,
      [lead.name, lead.company || null, lead.email || null, lead.phone || null, lead.service_interest || null, req.user.id]
    );
    await pool.query(`UPDATE leads SET status = 'contactado' WHERE id = $1`, [lead.id]);
    res.status(201).json(rows[0]);
  } catch (err) {
    next(err);
  }
});

// DELETE /api/commercial/leads/:id — solo director.
router.delete('/leads/:id', requireAuth, requireRole('director'), async (req, res, next) => {
  try {
    const { rows } = await pool.query('DELETE FROM leads WHERE id = $1 RETURNING id', [req.params.id]);
    if (!rows[0]) return res.status(404).json({ error: 'Lead no encontrado' });
    res.status(204).end();
  } catch (err) {
    next(err);
  }
});

// --- Catálogo de servicios (servicios.html) — CRUD exclusivo de Director ---
// El sitio público lo lee vía GET /api/public/services (solo activos).

const SERVICE_FIELDS = 'id, name, price_label, description, features, cta_interest, sort_order, active';

function validateService(body, { partial } = {}) {
  const errors = {};
  const out = {};
  const str = (field, max, required) => {
    const raw = body[field];
    if (raw === undefined) { if (required && !partial) errors[field] = 'Requerido'; return; }
    if (typeof raw !== 'string' || !raw.trim()) { errors[field] = 'Requerido'; return; }
    if (raw.trim().length > max) { errors[field] = `Máximo ${max} caracteres`; return; }
    out[field] = raw.trim();
  };
  str('name', 200, true);
  str('price_label', 100, true);
  str('description', 1000, true);
  str('cta_interest', 100, false);
  if (body.features !== undefined) {
    if (!Array.isArray(body.features) || !body.features.every((f) => typeof f === 'string')) {
      errors.features = 'Debe ser una lista de texto';
    } else {
      out.features = body.features.map((f) => f.trim()).filter(Boolean);
    }
  }
  if (body.sort_order !== undefined) {
    const n = Number(body.sort_order);
    out.sort_order = Number.isFinite(n) ? n : 0;
  }
  if (body.active !== undefined) out.active = !!body.active;
  return Object.keys(errors).length ? { errors } : { data: out };
}

// GET /api/commercial/services — catálogo completo (activos e inactivos) para el panel.
router.get('/services', requireAuth, requireRole('director'), async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `SELECT ${SERVICE_FIELDS} FROM service_packages ORDER BY sort_order, id`
    );
    res.json(rows);
  } catch (err) {
    next(err);
  }
});

// POST /api/commercial/services — nuevo paquete.
router.post('/services', requireAuth, requireRole('director'), async (req, res, next) => {
  try {
    const { errors, data } = validateService(req.body || {});
    if (errors) return res.status(400).json({ error: 'Datos inválidos', fields: errors });
    const { rows } = await pool.query(
      `INSERT INTO service_packages (name, price_label, description, features, cta_interest, sort_order, active)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING ${SERVICE_FIELDS}`,
      [data.name, data.price_label, data.description, JSON.stringify(data.features || []),
       data.cta_interest || 'Otro', data.sort_order || 0, data.active !== undefined ? data.active : true]
    );
    res.status(201).json(rows[0]);
  } catch (err) {
    next(err);
  }
});

// PATCH /api/commercial/services/:id — editar campos / activar-desactivar.
router.patch('/services/:id', requireAuth, requireRole('director'), async (req, res, next) => {
  try {
    const { errors, data } = validateService(req.body || {}, { partial: true });
    if (errors) return res.status(400).json({ error: 'Datos inválidos', fields: errors });
    const { rows } = await pool.query(
      `UPDATE service_packages SET
         name = COALESCE($1, name),
         price_label = COALESCE($2, price_label),
         description = COALESCE($3, description),
         features = COALESCE($4, features),
         cta_interest = COALESCE($5, cta_interest),
         sort_order = COALESCE($6, sort_order),
         active = COALESCE($7, active),
         updated_at = now()
       WHERE id = $8
       RETURNING ${SERVICE_FIELDS}`,
      [data.name || null, data.price_label || null, data.description || null,
       data.features ? JSON.stringify(data.features) : null, data.cta_interest || null,
       data.sort_order !== undefined ? data.sort_order : null,
       data.active !== undefined ? data.active : null, req.params.id]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Servicio no encontrado' });
    res.json(rows[0]);
  } catch (err) {
    next(err);
  }
});

// DELETE /api/commercial/services/:id
router.delete('/services/:id', requireAuth, requireRole('director'), async (req, res, next) => {
  try {
    const { rows } = await pool.query('DELETE FROM service_packages WHERE id = $1 RETURNING id', [req.params.id]);
    if (!rows[0]) return res.status(404).json({ error: 'Servicio no encontrado' });
    res.status(204).end();
  } catch (err) {
    next(err);
  }
});

// --- Espacios de publicidad del portal (banner, cintillo, logo) — solo Director ---
// La imagen se sube antes con POST /api/admin/social/thumbnail/upload.
// ponytail: al borrar o cambiar un anuncio su imagen se queda en generated_images;
// si llegan a pesar, limpiarlas como cleanupOrphanLocalThumb en el módulo social.

const AD_FIELDS = `id, slot, advertiser, message, link_url, image_url, active,
  to_char(starts_on, 'YYYY-MM-DD') AS starts_on, to_char(ends_on, 'YYYY-MM-DD') AS ends_on, ${AD_STATUS} AS status`;
const AD_IMAGE_RE = /^\/api\/public\/images\/[0-9a-f-]{36}$/i;

function isWebUrl(value) {
  try {
    return ['http:', 'https:'].includes(new URL(value).protocol);
  } catch {
    return false;
  }
}

function isDate(value) {
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function validateAd(body) {
  const errors = {};
  const text = (field, max) => {
    const value = typeof body[field] === 'string' ? body[field].trim() : '';
    if (value.length > max) errors[field] = `Máximo ${max} caracteres`;
    return value || null;
  };
  const ad = {
    slot: body.slot,
    advertiser: text('advertiser', 120),
    message: text('message', 140),
    link_url: text('link_url', 500),
    image_url: text('image_url', 200),
    starts_on: text('starts_on', 10),
    ends_on: text('ends_on', 10),
    active: body.active === true,
  };
  if (!['banner', 'cintillo', 'logo'].includes(ad.slot)) errors.slot = 'Elige banner, cintillo o logo';
  if (!ad.advertiser) errors.advertiser = 'Escribe el nombre del anunciante';
  if (ad.slot === 'cintillo') {
    ad.image_url = null;
    if (!ad.message) errors.message = 'Escribe el texto del cintillo';
  } else if (!ad.image_url || !AD_IMAGE_RE.test(ad.image_url)) {
    errors.image_url = 'Sube la imagen del anuncio';
  }
  if (ad.link_url && !isWebUrl(ad.link_url)) errors.link_url = 'El enlace debe empezar con https://';
  for (const field of ['starts_on', 'ends_on']) {
    if (ad[field] && !isDate(ad[field])) errors[field] = 'Fecha inválida';
  }
  if (ad.starts_on && ad.ends_on && ad.ends_on < ad.starts_on) errors.ends_on = 'La fecha final es anterior a la inicial';
  return Object.keys(errors).length ? { errors } : { values: Object.values(ad) };
}

router.get('/ads', requireAuth, requireRole('director'), async (req, res, next) => {
  try {
    const { rows } = await pool.query(`SELECT ${AD_FIELDS} FROM ads ORDER BY id DESC`);
    res.json(rows);
  } catch (err) {
    next(err);
  }
});

router.post('/ads', requireAuth, requireRole('director'), async (req, res, next) => {
  try {
    const { errors, values } = validateAd(req.body || {});
    if (errors) return res.status(400).json({ error: 'Datos inválidos', fields: errors });
    const { rows } = await pool.query(
      `INSERT INTO ads (slot, advertiser, message, link_url, image_url, starts_on, ends_on, active)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING ${AD_FIELDS}`,
      values
    );
    res.status(201).json(rows[0]);
  } catch (err) {
    next(err);
  }
});

// PUT: el formulario manda el anuncio completo, así una fecha o un enlace se pueden vaciar.
router.put('/ads/:id', requireAuth, requireRole('director'), async (req, res, next) => {
  try {
    const { errors, values } = validateAd(req.body || {});
    if (errors) return res.status(400).json({ error: 'Datos inválidos', fields: errors });
    const { rows } = await pool.query(
      `UPDATE ads SET slot = $1, advertiser = $2, message = $3, link_url = $4, image_url = $5,
         starts_on = $6, ends_on = $7, active = $8, updated_at = now()
       WHERE id = $9 RETURNING ${AD_FIELDS}`,
      [...values, req.params.id]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Anuncio no encontrado' });
    res.json(rows[0]);
  } catch (err) {
    next(err);
  }
});

router.delete('/ads/:id', requireAuth, requireRole('director'), async (req, res, next) => {
  try {
    const { rows } = await pool.query('DELETE FROM ads WHERE id = $1 RETURNING id', [req.params.id]);
    if (!rows[0]) return res.status(404).json({ error: 'Anuncio no encontrado' });
    res.status(204).end();
  } catch (err) {
    next(err);
  }
});

module.exports = router;
