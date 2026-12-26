#!/usr/bin/env node
// Check ejecutable de Producciones CREA (social_posts + oEmbed).
// Uso: node scripts/check-social.js   (requiere Postgres arriba)
// Verifica: GET /api/public/social devuelve posts seed; POST /api/admin/social con
// URL inválida → 400; POST con URL TikTok real → 201 + fila; el endpoint on-demand
// de embed responde (no exige 200 de TikTok, sólo que el endpoint no truene).
// Limpia las filas creadas por el check para dejar el estado como estaba.
const assert = require('node:assert');
const { runMigrate, runSeed, createPool, startApi, stopApi, waitForHealth, login: loginAt } = require('./lib/check-helpers');

const PORT = Number(process.env.CHECK_PORT) || 3999;
const BASE = `http://localhost:${PORT}`;
const SAMPLE_URL = 'https://www.tiktok.com/@scout2015/video/6718335390845095173';

function login(email) {
  return loginAt(BASE, email);
}

async function main() {
  runMigrate();
  runSeed();

  const pool = createPool();
  const server = startApi({ port: PORT, stdio: 'inherit', env: { INTERNAL_API_BASE: BASE } });

  try {
    await waitForHealth(BASE);
    const directorToken = await login('director@crearcontenidos.com');

    // 1) GET público: el feed trae los 4 seeds (oEmbed puede o no estar resuelto).
    const publicRes = await fetch(`${BASE}/api/public/social?network=tiktok`);
    assert.strictEqual(publicRes.status, 200);
    const publicPosts = await publicRes.json();
    assert.ok(publicPosts.length >= 1, 'se esperaba al menos 1 post de muestra');

    // 2) GET admin: requiere auth.
    const noAuth = await fetch(`${BASE}/api/admin/social`);
    assert.strictEqual(noAuth.status, 401);
    const adminRes = await fetch(`${BASE}/api/admin/social`, { headers: { Authorization: 'Bearer ' + directorToken } });
    assert.strictEqual(adminRes.status, 200);

    // 3) POST con URL basura → 400.
    const badRes = await fetch(`${BASE}/api/admin/social`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + directorToken },
      body: JSON.stringify({ external_url: 'no es url' }),
    });
    assert.strictEqual(badRes.status, 400);

    // 4) POST con URL no reconocida → 400.
    const unknown = await fetch(`${BASE}/api/admin/social`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + directorToken },
      body: JSON.stringify({ external_url: 'https://example.com/video/123' }),
    });
    assert.strictEqual(unknown.status, 400);

    // 5) POST con URL TikTok real → 201 (oEmbed puede responder 200 o tirar 502;
    //    el endpoint SIEMPRE devuelve 201 si la URL es válida, aunque oEmbed falle —
    //    el post queda como borrador, lo cual también es comportamiento esperado).
    const created = await fetch(`${BASE}/api/admin/social`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + directorToken },
      body: JSON.stringify({ external_url: SAMPLE_URL, title: 'Video del check', position: 99 }),
    });
    const createdBody = await created.json();
    assert.ok(created.status === 201, 'POST /api/admin/social esperaba 201, dio ' + created.status);
    assert.strictEqual(createdBody.network, 'tiktok');
    assert.ok(createdBody.id, 'falta id en respuesta');
    const createdId = createdBody.id;

    // 6) Embed on-demand responde (puede ser 200 con embed_html, o 200 con fallback).
    const embedRes = await fetch(`${BASE}/api/public/social/` + createdId + '/embed');
    const embedBody = await embedRes.json();
    assert.strictEqual(embedRes.status, 200);
    assert.ok('embed_html' in embedBody, 'falta embed_html en respuesta');

    // 7) PATCH toggle publicado.
    const patchRes = await fetch(`${BASE}/api/admin/social/` + createdId, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + directorToken },
      body: JSON.stringify({ is_published: false }),
    });
    assert.strictEqual(patchRes.status, 200);
    const patched = await patchRes.json();
    assert.strictEqual(patched.is_published, false);

    // 7b) El borrador no es público, pero el panel sí lo previsualiza.
    assert.strictEqual((await fetch(`${BASE}/api/public/social/${createdId}/embed`)).status, 404);
    assert.strictEqual((await fetch(`${BASE}/api/admin/social/${createdId}/embed`)).status, 401);
    const draftEmbed = await fetch(`${BASE}/api/admin/social/${createdId}/embed`, { headers: { Authorization: 'Bearer ' + directorToken } });
    assert.strictEqual(draftEmbed.status, 200);
    assert.match((await draftEmbed.json()).embed_html, /tiktok\.com\/embed/);

    // 7c) Campos manuales: se guardan, se validan, y Tercer Tiempo filtra el feed público.
    const patch = (body) => fetch(`${BASE}/api/admin/social/${createdId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + directorToken },
      body: JSON.stringify(body),
    });
    assert.strictEqual((await patch({ orientation: 'diagonal' })).status, 400);
    const tercerTiempo = async () => (await (await fetch(`${BASE}/api/public/social?tercer_tiempo=1&limit=50`)).json()).some((p) => p.id === createdId);
    const edited = await (await patch({ title: 'Título manual', orientation: 'horizontal', is_published: true })).json();
    assert.deepStrictEqual([edited.title, edited.orientation, edited.program], ['Título manual', 'horizontal', null]);
    assert.strictEqual(await tercerTiempo(), false);
    const ttEdited = await (await patch({ program: 'tercer_tiempo', episode_number: 15, aired_at: '2026-12-21' })).json();
    assert.deepStrictEqual([ttEdited.episode_number, ttEdited.aired_at], [15, '2026-12-21']);
    assert.strictEqual((await patch({ program: 'novela' })).status, 400);
    assert.strictEqual((await patch({ aired_at: '2026-02-31' })).status, 400);
    assert.strictEqual(await tercerTiempo(), true);
    assert.strictEqual((await patch({ episode_number: 0 })).status, 400);
    assert.strictEqual((await patch({ thumbnail_url: 'https://evil.example.com/x.jpg' })).status, 400);

    // 7c-bis) Generar miniatura con plantilla, asignarla y verificar que /thumb la sirve.
    const genRes = await fetch(`${BASE}/api/admin/social/thumbnail/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + directorToken },
      body: JSON.stringify({ title: 'Episodio de prueba', program: 'tercer_tiempo', episode_number: 15 }),
    });
    assert.strictEqual(genRes.status, 201);
    const genBody = await genRes.json();
    assert.match(genBody.thumbnail_url, /^\/api\/public\/images\/[0-9a-f-]{36}$/i);
    const withThumb = await (await patch({ thumbnail_url: genBody.thumbnail_url })).json();
    assert.strictEqual(withThumb.thumbnail_url, genBody.thumbnail_url);
    const thumbRes = await fetch(`${BASE}/api/public/social/${createdId}/thumb`);
    assert.strictEqual(thumbRes.status, 200);
    assert.match(thumbRes.headers.get('content-type') || '', /image\/webp/);

    // 7d) Publicar exige título; un borrador o un video viejo sin título se puede seguir moviendo.
    const fbUrl = `https://www.facebook.com/creacontenidos/videos/${Date.now()}/`;
    const postFb = (body) => fetch(`${BASE}/api/admin/social`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + directorToken },
      body: JSON.stringify({ external_url: fbUrl, ...body }),
    });
    const untitled = await postFb({});
    assert.strictEqual(untitled.status, 400);
    assert.ok((await untitled.json()).fields.title);
    const draft = await postFb({ is_published: false });
    assert.strictEqual(draft.status, 201);
    const draftId = (await draft.json()).id;
    const patchDraft = async (body) => {
      const res = await fetch(`${BASE}/api/admin/social/${draftId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + directorToken },
        body: JSON.stringify(body),
      });
      return [res.status, (await res.json()).title];
    };
    try {
      assert.strictEqual((await patchDraft({ is_published: true }))[0], 400);
      assert.deepStrictEqual(await patchDraft({ position: 98 }), [200, null]);
      assert.deepStrictEqual(await patchDraft({ title: ' Feria ', is_published: true }), [200, 'Feria']);
      assert.strictEqual((await patchDraft({ title: '' }))[0], 400, 'no se vacía el título de un video publicado');
      assert.deepStrictEqual(await patchDraft({ position: 97 }), [200, 'Feria']);
    } finally {
      await fetch(`${BASE}/api/admin/social/${draftId}`, { method: 'DELETE', headers: { Authorization: 'Bearer ' + directorToken } });
    }

    // 7e) Página por video: filtro por programa, vecinos, imagen para compartir y páginas.
    const json = async (path) => (await fetch(`${BASE}${path}`)).json();
    const inProgram = await json('/api/public/social?program=tercer_tiempo&limit=50');
    assert.ok(inProgram.length && inProgram.every((p) => p.program === 'tercer_tiempo'), 'filtro por programa');
    assert.ok((await json('/api/public/social?program=none&limit=50')).every((p) => p.program === null));
    const newer = await (await fetch(`${BASE}/api/admin/social`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + directorToken },
      body: JSON.stringify({ external_url: `https://www.tiktok.com/@a/video/${Date.now()}`, title: 'Episodio 16', program: 'tercer_tiempo', episode_number: 16, aired_at: '2026-12-28' }),
    })).json();
    try {
      const single = await json(`/api/public/social/${createdId}`);
      assert.deepStrictEqual([single.id, single.next && single.next.id], [createdId, newer.id], 'el siguiente es el más nuevo');
      assert.strictEqual((await json(`/api/public/social/${newer.id}`)).prev.id, createdId);
      for (const bad of ['999999999', 'abc']) assert.strictEqual((await fetch(`${BASE}/api/public/social/${bad}`)).status, 404, bad);

      const share = await fetch(`${BASE}/api/public/social/${createdId}/thumb?og=1`);
      assert.match(share.headers.get('content-type') || '', /image\/jpeg/);
      const size = await require('sharp')(Buffer.from(await share.arrayBuffer())).metadata();
      assert.deepStrictEqual([size.width, size.height], [1200, 630]);

      const page = await fetch(`${BASE}/producciones/video/${createdId}`);
      const html = await page.text();
      assert.strictEqual(page.status, 200);
      assert.ok(html.includes('content="Tercer Tiempo · Ep. 15 · CREA Contenidos"'), 'título al compartir');
      assert.ok(html.includes(`/api/public/social/${createdId}/thumb?og=1"`), 'imagen al compartir');
      for (const path of ['/producciones', '/producciones/tercer-tiempo', '/producciones/mas-videos']) {
        assert.strictEqual((await fetch(BASE + path)).status, 200, path);
      }
      for (const path of ['/producciones/no-existe', '/producciones/video/999999999']) {
        assert.strictEqual((await fetch(BASE + path)).status, 404, path);
      }
      const sitemap = await (await fetch(`${BASE}/sitemap.xml`)).text();
      assert.ok(sitemap.includes(`/producciones/video/${createdId}<`) && sitemap.includes('/producciones/tercer-tiempo<'), 'sitemap');
    } finally {
      await fetch(`${BASE}/api/admin/social/${newer.id}`, { method: 'DELETE', headers: { Authorization: 'Bearer ' + directorToken } });
    }

    // 8) Conflicto por URL duplicada.
    const dup = await fetch(`${BASE}/api/admin/social`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + directorToken },
      body: JSON.stringify({ external_url: SAMPLE_URL }),
    });
    assert.strictEqual(dup.status, 409, 'duplicado esperaba 409, dio ' + dup.status);

    // 9) DELETE director: borra la fila del check.
    const del = await fetch(`${BASE}/api/admin/social/` + createdId, {
      method: 'DELETE', headers: { Authorization: 'Bearer ' + directorToken },
    });
    assert.strictEqual(del.status, 204);

    // 10) Después del delete, el embed endpoint debe dar 404.
    const embedAfter = await fetch(`${BASE}/api/public/social/` + createdId + '/embed');
    assert.strictEqual(embedAfter.status, 404);

    console.log('\n✔ check-social pasó.');
  } finally {
    await stopApi(server);
    // Cleanup incondicional: si un assert falla entre el POST (paso 5) y el
    // DELETE (paso 9), la fila quedaba viva y todas las corridas siguientes
    // morían en el paso 5 con 409 por URL duplicada.
    await pool.query('DELETE FROM social_posts WHERE external_url = $1', [SAMPLE_URL]).catch(() => {});
    await pool.end();
  }
}

main().catch((err) => {
  console.error('\n✘ check-social falló:', err.message);
  process.exit(1);
});
