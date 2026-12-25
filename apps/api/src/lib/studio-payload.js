// Validación pura del contrato de publicación desde CREA-Studio (sin dependencias de Express/DB).
const { createHash } = require('node:crypto');
const { SECTIONS } = require('./sections');
const { VALID_ORIGINS } = require('./editorial-review');

const SLUG_RE = /^[A-Za-z0-9_-]{1,120}$/;
const ALLOWED_MIME = new Set(['image/png', 'image/jpeg', 'image/webp']);
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const MAX_PAGES = 25;

function parseImageInput(raw, label) {
  if (!raw || typeof raw !== 'object') return null;
  const mime = String(raw.mimeType || raw.mime || '').trim().toLowerCase();
  const b64 = String(raw.dataBase64 || raw.base64 || '').trim();
  if (!ALLOWED_MIME.has(mime) || !b64) {
    return { error: `${label}: imagen inválida (requiere mimeType png/jpeg/webp y dataBase64)` };
  }
  const buf = Buffer.from(b64, 'base64');
  if (!buf.length || buf.length > MAX_IMAGE_BYTES) {
    return { error: `${label}: tamaño de imagen fuera de rango (máx. 5 MB)` };
  }
  return { mime, buffer: buf, prompt: String(raw.prompt || 'CREA-Studio asset').slice(0, 300) };
}

function validateStudioPublishPayload(payload) {
  const fields = {};
  if (!payload || typeof payload !== 'object') {
    return { ok: false, fields: { body: 'JSON requerido' } };
  }
  const kind = payload.kind;
  if (!['article', 'magazine', 'creative'].includes(kind)) {
    fields.kind = 'Debe ser article | magazine | creative';
  }
  const studioPublicationId = String(payload.studioPublicationId || '').trim();
  if (!studioPublicationId || studioPublicationId.length > 120) {
    fields.studioPublicationId = 'Requerido (máximo 120 caracteres)';
  }
  const slug = String(payload.slug || '').trim();
  if (!SLUG_RE.test(slug)) {
    fields.slug = 'Slug inválido (letras, números, - y _)';
  }
  const title = String(payload.title || '').trim();
  if (!title || title.length > 400) {
    fields.title = 'Requerido (máximo 400 caracteres)';
  }

  let coverParsed = null;
  if (payload.coverImage) {
    coverParsed = parseImageInput(payload.coverImage, 'coverImage');
    if (coverParsed && coverParsed.error) fields.coverImage = coverParsed.error;
  }

  if (kind === 'article') {
    const body = String(payload.body || '').trim();
    if (!body) fields.body = 'Requerido para artículos web';
    const section = payload.section ? String(payload.section).trim() : 'Local';
    if (!SECTIONS.includes(section)) {
      fields.section = `Debe ser una de: ${SECTIONS.join(', ')}`;
    }
    const origin = payload.origin ? String(payload.origin).trim() : 'Asistido por IA';
    if (!VALID_ORIGINS.includes(origin)) {
      fields.origin = `Debe ser uno de: ${VALID_ORIGINS.join(', ')}`;
    }
    if (Object.keys(fields).length) return { ok: false, fields };
    return {
      ok: true,
      value: {
        kind,
        studioPublicationId,
        slug,
        title,
        body,
        dek: String(payload.dek || '').trim().slice(0, 300),
        section,
        authorName: String(payload.authorName || 'Redacción CREA-Studio').trim().slice(0, 200),
        isSponsored: Boolean(payload.isSponsored),
        sponsorName: payload.isSponsored ? String(payload.sponsorName || '').trim().slice(0, 200) : null,
        editorialDirective: String(payload.editorialDirective || '').trim().slice(0, 2000) || null,
        origin,
        coverParsed,
        containsSimulated: Boolean(payload.containsSimulatedContent),
      },
    };
  }

  const rawPages = Array.isArray(payload.pages) ? payload.pages : [];
  if (!rawPages.length || rawPages.length > MAX_PAGES) {
    fields.pages = `Debe incluir entre 1 y ${MAX_PAGES} páginas`;
  }
  const pages = [];
  for (let i = 0; i < rawPages.length; i += 1) {
    const p = rawPages[i] || {};
    const imgParsed = p.image ? parseImageInput(p.image, `pages[${i}].image`) : null;
    if (imgParsed && imgParsed.error) {
      fields[`pages_${i}_image`] = imgParsed.error;
    }
    pages.push({
      order: Number.isInteger(p.order) ? p.order : i + 1,
      title: String(p.title || '').trim().slice(0, 200),
      subtitle: String(p.subtitle || '').trim().slice(0, 300),
      alt: String(p.alt || '').trim().slice(0, 300),
      transcription: String(p.transcription || '').trim().slice(0, 4000),
      imageParsed: imgParsed,
    });
  }
  if (Object.keys(fields).length) return { ok: false, fields };
  return {
    ok: true,
    value: {
      kind,
      studioPublicationId,
      slug,
      title,
      summary: String(payload.summary || '').trim().slice(0, 600),
      format: String(payload.format || 'comic').trim().slice(0, 20),
      coverParsed,
      pages,
      containsSimulated: Boolean(payload.containsSimulatedContent),
    },
  };
}

// Huella del contenido que escribe Studio en content_proposals: si la fila ya no coincide,
// alguien la editó en el portal. No incluye estado ni fechas (aprobar no es editar).
const HASH_FIELDS = [
  'title', 'body', 'dek', 'section', 'slug', 'cover_image_url', 'author_name',
  'is_sponsored', 'sponsor_name', 'editorial_directive',
];

function studioContentHash(row) {
  // El editor del panel guarda vacíos como null, recorta espacios y su textarea convierte CRLF en LF.
  const values = HASH_FIELDS.map((f) => (f === 'is_sponsored'
    ? Boolean(row[f])
    : String(row[f] ?? '').replace(/\r\n?/g, '\n').trim()));
  // Studio no manda pie de foto: si hay uno, se escribió en el portal. Vacío no entra, para
  // que sigan valiendo las huellas guardadas antes de que existiera la columna.
  if (row.cover_caption) values.push(row.cover_caption);
  return createHash('sha256').update(JSON.stringify(values)).digest('hex');
}

module.exports = { validateStudioPublishPayload, studioContentHash };
