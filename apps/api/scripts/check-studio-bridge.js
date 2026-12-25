#!/usr/bin/env node
// Check ejecutable del puente CREA-Studio -> portal (/api/studio). Sin red ni APIs de pago.
// Cubre: artículos a Aprobación (con aviso a directores) y revistas directas, clave antes de
// leer el cuerpo, límite de 32 MB, bloqueo de reenvíos que pisarían ediciones (PORTAL_EDITED)
// o retiros (PORTAL_WITHDRAWN) del portal y GET /publications/:id.
// Uso: node scripts/check-studio-bridge.js   (requiere Postgres arriba)
const assert = require('node:assert');
const crypto = require('node:crypto');
const net = require('node:net');
const webpush = require('web-push');
const {
  sleep, runMigrate, runSeed, createPool, startApi, stopApi, waitForHealth,
  login, auth, patchJson,
} = require('./lib/check-helpers');

const PORT = Number(process.env.CHECK_PORT) || 3991;
const BASE = `http://localhost:${PORT}`;
const KEY = 'check-studio-publish-key';
const RUN = Date.now();
const ARTICLE_ID = `check-studio-art-${RUN}`;
const MAG_ID = `check-studio-mag-${RUN}`;
const BIG_ID = `check-studio-big-${RUN}`;
const IMAGE_PROMPT = 'check-studio-bridge'; // marca las imágenes creadas, para limpiarlas
const PUSH_PATH = 'check-studio-bridge-push';

// Receptor local de Web Push: cuenta conexiones y las corta (el envío falla a propósito).
function startPushSink() {
  const sink = { hits: 0 };
  sink.server = net.createServer((socket) => { sink.hits += 1; socket.destroy(); });
  return new Promise((resolve) => sink.server.listen(0, '127.0.0.1', () => resolve(sink)));
}

const image = (bytes = 64) => ({
  mimeType: 'image/png', dataBase64: Buffer.alloc(bytes, 7).toString('base64'), prompt: IMAGE_PROMPT,
});

const article = {
  kind: 'article',
  studioPublicationId: ARTICLE_ID,
  slug: ARTICLE_ID,
  title: '[check] Nota desde Studio',
  body: 'Párrafo uno.\r\n\r\nPárrafo dos.', // CRLF: el textarea del panel lo devuelve como LF
  section: 'Cultura',
  coverImage: image(),
};

const magazine = (id, pages = 2, bytes = 64) => ({
  kind: 'magazine',
  studioPublicationId: id,
  slug: id,
  title: '[check] Revista desde Studio',
  pages: Array.from({ length: pages }, (_, i) => ({ order: i + 1, title: `Página ${i + 1}`, image: image(bytes) })),
});

async function call(pathname, { method = 'GET', key = KEY, body } = {}) {
  const res = await fetch(`${BASE}/api/studio${pathname}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...auth(key) },
    body: typeof body === 'string' || body === undefined ? body : JSON.stringify(body),
  });
  return { status: res.status, body: await res.json() };
}

const publish = (body) => call('/publish', { method: 'POST', body });
const withdraw = (studioPublicationId) => call('/withdraw', { method: 'POST', body: { studioPublicationId } });
const statusOf = async (id) => (await call(`/publications/${id}`)).body;

async function cleanup(pool) {
  const ids = [ARTICLE_ID, MAG_ID, BIG_ID];
  const proposals = 'SELECT id FROM content_proposals WHERE studio_publication_id = ANY($1)';
  await pool.query(
    `DELETE FROM activity_log WHERE metadata->>'studio_publication_id' = ANY($1)
       OR metadata->>'proposal_id' IN (SELECT id::text FROM content_proposals WHERE studio_publication_id = ANY($1))`,
    [ids]
  );
  await pool.query(`DELETE FROM content_proposal_versions WHERE proposal_id IN (${proposals})`, [ids]);
  await pool.query('DELETE FROM studio_magazines WHERE studio_publication_id = ANY($1)', [ids]);
  await pool.query('DELETE FROM content_proposals WHERE studio_publication_id = ANY($1)', [ids]);
  await pool.query('DELETE FROM generated_images WHERE prompt = $1', [IMAGE_PROMPT]);
  await pool.query('DELETE FROM push_subscriptions WHERE endpoint LIKE $1', [`%${PUSH_PATH}%`]);
}

async function main() {
  let n = 0;
  const ok = (cond, msg) => { assert.ok(cond, msg); n++; };
  const is = (actual, expected, msg) => { assert.deepStrictEqual(actual, expected, msg); n++; };

  runMigrate();
  runSeed();

  const pool = createPool();
  const sink = await startPushSink();
  const vapid = webpush.generateVAPIDKeys();
  const server = startApi({ port: PORT, env: {
    CREA_STUDIO_PUBLISH_KEY: KEY, VAPID_PUBLIC_KEY: vapid.publicKey, VAPID_PRIVATE_KEY: vapid.privateKey,
  } });
  const one = async (sql, params) => (await pool.query(sql, params)).rows[0];
  const proposalRow = () => one('SELECT * FROM content_proposals WHERE studio_publication_id = $1', [ARTICLE_ID]);
  const magRow = () => one('SELECT * FROM studio_magazines WHERE studio_publication_id = $1', [MAG_ID]);
  const imageCount = async () => (await one('SELECT count(*)::int AS c FROM generated_images WHERE prompt = $1', [IMAGE_PROMPT])).c;

  try {
    await waitForHealth(BASE);
    const director = await login(BASE, 'director@crearcontenidos.com');

    // --- Clave: se valida ANTES de leer el cuerpo (un JSON roto sin clave da 401, no 400) ---
    is((await call('/publish', { method: 'POST', key: null, body: '{roto' })).status, 401, 'publish sin clave → 401');
    is((await call('/publish', { method: 'POST', key: 'otra', body: '{roto' })).status, 401, 'publish con clave mala → 401');
    is((await call('/withdraw', { method: 'POST', key: null, body: '{roto' })).status, 401, 'withdraw sin clave → 401');
    is((await call(`/publications/${ARTICLE_ID}`, { key: null })).status, 401, 'estado sin clave → 401');
    is((await call('/publish', { method: 'POST', body: '{roto' })).status, 400, 'JSON roto con clave → 400');

    const missing = await call(`/publications/${ARTICLE_ID}`);
    is(missing.status, 200, 'not_found responde 200');
    is(missing.body, { ok: true, status: 'not_found', publicUrl: null, reviewComment: null });

    // Suscripción push del director, apuntando al receptor local.
    await pool.query(
      `INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth)
       SELECT id, $1, $2, $3 FROM users WHERE email = 'director@crearcontenidos.com'`,
      [
        `https://127.0.0.1:${sink.server.address().port}/${PUSH_PATH}-${RUN}`,
        crypto.createECDH('prime256v1').generateKeys().toString('base64url'),
        crypto.randomBytes(16).toString('base64url'),
      ]
    );
    const publicArticle = async () => (await fetch(`${BASE}/api/public/articles/${ARTICLE_ID}`)).status;

    // --- Artículo: entra a Aprobación ---
    const first = await publish(article);
    is(first.status, 200, `primer envío → 200 (${JSON.stringify(first.body)})`);
    is(first.body.status, 'en_revision');
    const publicUrl = `/notas/${ARTICLE_ID}`;
    is(first.body.publicUrl, publicUrl);
    is(await statusOf(ARTICLE_ID), { ok: true, status: 'en_revision', publicUrl, reviewComment: null });
    is(await publicArticle(), 404, 'en revisión no se ve en la API pública');
    is((await proposalRow()).published_at, null, 'alta sin published_at');
    for (let i = 0; i < 50 && !sink.hits; i += 1) await sleep(100);
    is(sink.hits, 1, 'avisa por push al director, y el fallo del envío no afecta la respuesta');
    is((await publish(article)).status, 200, 'reenvío sin ediciones → 200');
    // Sin portada se conserva la anterior: el hash debe salir de la fila real, no del payload.
    const { coverImage, ...noCover } = article;
    is((await publish(noCover)).status, 200, 'reenvío sin portada → 200');
    is((await publish(noCover)).status, 200, 'segundo reenvío sin portada → 200');

    // Retirado por Studio: queda en borrador y Studio puede volver a publicarlo.
    is((await withdraw(ARTICLE_ID)).body, { ok: true, withdrawn: 1 });
    is((await statusOf(ARTICLE_ID)).status, 'borrador');
    is((await publish(article)).body.status, 'en_revision', 'lo retirado por Studio se puede reenviar');

    // --- Flujo del portal (reopen → draft → revisión → publicar) ---
    const { id } = await proposalRow();
    const editorial = `/api/editorial/proposals/${id}`;
    const step = async (res, label) => {
      const r = await res;
      is(r.status, 200, `${label} → 200 (llegó ${r.status}: ${await r.clone().text()})`);
    };
    const reopen = () => step(patchJson(BASE, `${editorial}/reopen`, director, { reason_code: 'dato_incorrecto' }), 'reopen');
    // Igual que el panel: manda todo el formulario (vacíos como '', textarea con LF).
    const saveDraft = async (changes = {}) => {
      const p = await (await fetch(BASE + editorial, { headers: auth(director) })).json();
      const form = {
        title: p.title, body: p.body.replace(/\r\n/g, '\n'), section: p.section, dek: p.dek || '', slug: p.slug,
        cover_image_url: p.cover_image_url || '', author_name: p.author_name || '', is_sponsored: p.is_sponsored,
        sponsor_name: p.sponsor_name || '', editorial_directive: p.editorial_directive || '', ...changes,
      };
      await step(patchJson(BASE, `${editorial}/draft`, director, form), 'draft');
    };
    const submit = () => step(patchJson(BASE, `${editorial}/submit-review`, director), 'submit-review');
    const approve = () => step(patchJson(BASE, `${editorial}/publish`, director, { origin: 'Asistido por IA' }), 'publish');

    const queue = await (await fetch(`${BASE}/api/editorial/proposals?status=en_revision`, { headers: auth(director) })).json();
    is(queue.find((p) => p.id === id).external_source, 'crea-studio', 'Aprobación sabe que viene de Studio');
    await approve();
    is(await publicArticle(), 200, 'aprobado → visible');
    is(await statusOf(ARTICLE_ID), { ok: true, status: 'published', publicUrl, reviewComment: null });
    const { published_at: publishedAt } = await proposalRow();
    ok(publishedAt, 'aprobar asigna published_at');

    // Reenviar algo publicado sin editar: vuelve a la cola y deja de verse hasta aprobarlo.
    is((await publish(article)).body.status, 'en_revision', 'aprobar no cuenta como edición');
    is(await publicArticle(), 404, 'reenviado → deja de verse');
    is((await proposalRow()).published_at, publishedAt, 'el reenvío conserva published_at, como reopen');

    // Devuelto por el director sin editar: Studio puede reenviar.
    const giveBack = () => step(patchJson(BASE, `${editorial}/return`, director, { comment: 'Falta la fuente', reason_code: 'dato_incorrecto' }), 'return');
    await giveBack();
    is(await statusOf(ARTICLE_ID), { ok: true, status: 'borrador', publicUrl, reviewComment: 'Falta la fuente' });
    is((await publish(article)).body.status, 'en_revision', 'devuelto sin editar → reenvío');

    // Reabrir y pasar por el editor sin cambiar nada tampoco cuenta.
    await approve();
    await reopen();
    await saveDraft();
    await submit();
    await approve();
    is((await publish(article)).status, 200, 'reopen + guardar sin cambios + aprobar no cuenta como edición');
    await approve();

    // Edición real: se bloquea el reenvío y el contenido queda intacto.
    await reopen();
    await saveDraft({ title: '[check] Título corregido en el portal' });
    await saveDraft({ title: article.title, cover_caption: 'Mercado. Foto: Ana Ruiz' }); // solo queda editado el pie
    const edited = await proposalRow();
    const imagesBefore = await imageCount();
    const blocked = await publish(article);
    is(blocked.status, 409, 'reenvío tras editar → 409');
    is(blocked.body, { error: 'Este artículo se editó en el portal. Corrígelo ahí.', code: 'PORTAL_EDITED' });
    is(await proposalRow(), edited, 'la fila editada no cambió');
    is(await imageCount(), imagesBefore, 'el 409 no guarda imágenes');
    is((await statusOf(ARTICLE_ID)).status, 'borrador');

    await submit();
    await giveBack();
    is((await publish(article)).body.code, 'PORTAL_EDITED', 'editado y devuelto: sigue bloqueado');
    await submit();
    await approve();
    is((await publish(article)).body.code, 'PORTAL_EDITED', 'sigue bloqueado aunque ya esté publicado');
    is(await publicArticle(), 200, 'el 409 no saca la nota del sitio');
    is((await (await fetch(`${BASE}/api/public/articles/${ARTICLE_ID}`)).json()).cover_caption, 'Mercado. Foto: Ana Ruiz', 'el pie sale en la API pública');

    // Fila anterior a la migración (sin hash): se trata como no editada.
    await pool.query('UPDATE content_proposals SET studio_content_hash = NULL WHERE id = $1', [id]);
    is((await publish(article)).status, 200, 'fila sin hash → 200');
    ok((await proposalRow()).studio_content_hash, 'el reenvío guarda el hash');

    // --- Revista: quién la retiró decide si Studio puede republicar ---
    const mag = await publish(magazine(MAG_ID));
    is(mag.status, 200, `revista → 200 (${JSON.stringify(mag.body)})`);
    is(mag.body.status, 'published', 'las revistas siguen directas');
    const magUrl = `/revistas/${MAG_ID}`;
    is(await statusOf(MAG_ID), { ok: true, status: 'published', publicUrl: magUrl, reviewComment: null });
    const { id: magId } = await magRow();
    const portalStatus = async (status) => {
      await step(patchJson(BASE, `/api/studio/admin/magazines/${magId}/status`, director, { status }), `portal ${status}`);
    };

    is((await withdraw(MAG_ID)).body, { ok: true, withdrawn: 1 });
    is((await magRow()).withdrawn_by, 'studio');
    is(await statusOf(MAG_ID), { ok: true, status: 'withdrawn', publicUrl: magUrl, reviewComment: null });
    is((await publish(magazine(MAG_ID))).status, 200, 'retirada por Studio → republicable');
    is((await magRow()).withdrawn_by, null);

    await portalStatus('withdrawn');
    is((await magRow()).withdrawn_by, 'portal');
    const before = await magRow();
    const imagesBeforeMag = await imageCount();
    const refused = await publish(magazine(MAG_ID));
    is(refused.status, 409, 'retirada por el portal → 409');
    is(refused.body, { error: 'Esta edición se retiró desde el portal. Republícala desde ahí.', code: 'PORTAL_WITHDRAWN' });
    is(await magRow(), before, 'la revista retirada no cambió');
    is(await imageCount(), imagesBeforeMag, 'el 409 no guarda imágenes');
    is((await withdraw(MAG_ID)).body, { ok: true, withdrawn: 1 }, 'withdraw sigue siendo idempotente');
    is((await magRow()).withdrawn_by, 'portal', 'Studio no pisa el retiro del portal');

    await portalStatus('published');
    is((await magRow()).withdrawn_by, null);
    is((await publish(magazine(MAG_ID))).status, 200, 'republicada en el portal → Studio puede actualizar');

    // El portal retira algo que Studio ya había retirado: manda la decisión del portal.
    await withdraw(MAG_ID);
    await portalStatus('withdrawn');
    is((await publish(magazine(MAG_ID))).body.code, 'PORTAL_WITHDRAWN');

    // --- Tamaño del envío ---
    const MB = 1024 * 1024;
    const big = await publish(magazine(BIG_ID, 5, 4 * MB)); // 20 MB de imágenes (~27 MB en base64)
    is(big.status, 200, `20 MB de imágenes → 200 (llegó ${big.status}: ${JSON.stringify(big.body)})`);
    const stored = await one(
      'SELECT sum(length(data))::int AS bytes FROM generated_images WHERE id IN (SELECT (p->>\'imageId\')::uuid FROM studio_magazines m, jsonb_array_elements(m.pages) p WHERE m.studio_publication_id = $1)',
      [BIG_ID]
    );
    is(stored.bytes, 20 * MB, 'las 5 páginas quedaron completas');
    is((await publish(magazine(BIG_ID, 7, 4 * MB))).status, 413, 'más de 32 MB → 413');

    console.log(`\n✔ check-studio-bridge pasó (${n} asserts).`);
  } finally {
    await stopApi(server);
    sink.server.close();
    await cleanup(pool);
    await pool.end();
  }
}

main().catch((err) => {
  console.error('\n✘ check-studio-bridge falló:', err.message);
  process.exit(1);
});
