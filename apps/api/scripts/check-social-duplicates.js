#!/usr/bin/env node
// Regresión sin red ni DB real: llama al helper compartido y a las rutas públicas
// con límites simulados.
const assert = require('node:assert/strict');
const poolPath = require.resolve('../src/db/pool');
let query;
require.cache[poolPath] = { id: poolPath, filename: poolPath, loaded: true, exports: { query: (...args) => query(...args) } };
const router = require('../src/modules/social');
const { insertSocialPost, parseDriveUrl } = router;
const express = require('express');
const sharp = require('sharp');
const realFetch = global.fetch; // solo para hablar con el servidor local del check
let fetches = 0;
global.fetch = async () => {
  fetches += 1;
  return { ok: true, json: async () => ({ title: 'Fixture', author_name: 'Fixture', thumbnail_url: 'https://example.test/thumbnail.jpg' }) };
};

function checkFeed() {
  const { parseFeed } = require('../src/lib/social-youtube-cron');
  const entry = (id, title, path = 'watch?v=') => `<entry><title>${title}</title><link rel="alternate" href="https://www.youtube.com/${path}${id}"/></entry>`;
  const xml = '<feed><title>Crea Contenidos</title>'
    + entry('aaaaaaaaaaa', 'Tercer Tiempo 81x 1')
    + entry('bbbbbbbbbbb', 'Final de Campe&#39;n &amp; Final de Campeón de Campeones')
    + entry('ccccccccccc', 'Emisión en directo de Crea Contenidos')
    + entry('ddddddddddd', 'Cuentos de Wensis Ep. 3')
    + entry('eeeeeeeeeee', 'Un corto', 'shorts/') + '</feed>';
  assert.deepEqual(parseFeed(xml).map((v) => [v.url.slice(-11), v.program, v.episodeNumber]), [
    ['aaaaaaaaaaa', 'tercer_tiempo', 81],
    ['bbbbbbbbbbb', 'especiales', null],
    ['ccccccccccc', null, null],
    ['ddddddddddd', 'wensis', 3],
  ]);
  assert.equal(parseFeed(xml)[1].title, "Final de Campe'n & Final de Campeón de Campeones");
}

(async () => {
  checkFeed();
  const existingUrl = 'https://youtu.be/aaaaaaaaaaa';
  query = async (sql, params) => {
    assert.match(sql, /^SELECT/);
    assert.deepEqual(params, [existingUrl]);
    return { rows: [{ id: 1 }] };
  };
  assert.deepEqual(await insertSocialPost(existingUrl), { duplicate: true });
  assert.equal(fetches, 0, 'Un duplicado conocido no consulta oEmbed');

  for (const raced of [false, true]) {
    let calls = 0;
    const url = raced ? 'https://youtu.be/bbbbbbbbbbb' : 'https://youtu.be/ccccccccccc';
    query = async (sql, params) => {
      calls += 1;
      if (calls === 1) return { rows: [] };
      assert.match(sql, /ON CONFLICT \(external_url\) DO NOTHING/);
      assert.equal(params[1], url);
      return { rows: raced ? [] : [{ id: 2, external_url: url }] };
    };
    const result = await insertSocialPost(url);
    assert.equal(calls, 2);
    if (raced) assert.deepEqual(result, { duplicate: true }, 'La carrera conserva el registro existente');
    else assert.equal(result.row.external_url, url);
  }

  // Google Drive: toda forma de enlace a un archivo da el mismo ID; las carpetas no valen.
  const id = '1_9DdneodXi6mganh5KmxIJXDuEzhD3om';
  for (const url of [`https://drive.google.com/file/d/${id}/view?usp=sharing`, `https://drive.google.com/file/u/1/d/${id}/preview`, `https://drive.google.com/open?id=${id}`]) {
    assert.deepEqual(parseDriveUrl(url), { id, key: null }, url);
  }
  assert.equal(parseDriveUrl(`https://drive.google.com/file/d/${id}/view?resourcekey=0-ab_C`).key, '0-ab_C');
  for (const url of [`https://drive.google.com/drive/folders/${id}`, `https://drive.google.com.evil.test/file/d/${id}/view`, 'https://drive.google.com/open?id="><script>']) {
    assert.equal(parseDriveUrl(url), null, url);
  }

  let inserted;
  query = async (sql, params) => {
    if (sql.startsWith('SELECT')) return { rows: [] };
    inserted = params;
    return { rows: [{ id: 3 }] };
  };
  const drive = (status, html = '') => async () => ({ ok: status === 200, status, text: async () => html });
  global.fetch = drive(200, '<title>Feria &amp; tianguis.mp4 - Google Drive</title>');
  await insertSocialPost(`https://drive.google.com/open?id=${id}`);
  assert.deepEqual(inserted.slice(0, 3), ['drive', `https://drive.google.com/file/d/${id}/view`, 'Feria & tianguis']);
  await insertSocialPost(`https://drive.google.com/open?id=${id}`, { title: 'Título del editor' });
  assert.equal(inserted[2], 'Título del editor', 'El título escrito a mano gana al del archivo');
  inserted = null;
  global.fetch = async () => ({ ok: true, json: async () => ({ author_name: 'Producción CREA' }) });
  const untitled = 'https://www.tiktok.com/@crea/video/987';
  assert.deepEqual(await insertSocialPost(untitled, { requireTitle: true }), { error: 'title_required' }, 'el nombre de la cuenta no es un título');
  assert.equal(inserted, null, 'Sin título no se publica');
  await insertSocialPost(untitled, { title: 'Feria', requireTitle: true });
  assert.equal(inserted[2], 'Feria');
  inserted = null;
  for (const status of [401, 403, 404]) {
    global.fetch = drive(status);
    assert.deepEqual(await insertSocialPost(`https://drive.google.com/open?id=${id}`), { error: 'drive_private' });
  }
  assert.equal(inserted, null, 'Un archivo sin compartir no se guarda');
  global.fetch = drive(503);
  assert.equal((await insertSocialPost(`https://drive.google.com/open?id=${id}`)).oembedFailed, true, 'Drive caído no bloquea el alta');

  const failure = Object.assign(new Error('Fixture DB failure'), { code: '23503' });
  query = async () => { throw failure; };
  await assert.rejects(insertSocialPost(existingUrl), (err) => err === failure);
  console.log('✔ Duplicados, carreras, errores reales y enlaces de Google Drive: OK');
  await checkPublicRoutes();
  console.log('✔ Embeds, autor-URL, paginación y miniaturas públicas: OK');
  await checkInternalSkip();
  console.log('✔ Límites públicos: el SSR interno no cuenta; leads y newsletter sí: OK');
})().catch((err) => { console.error(err); process.exitCode = 1; });

async function checkPublicRoutes() {
  const app = express();
  app.use('/api', router);
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const get = (path) => realFetch(`http://127.0.0.1:${server.address().port}/api${path}`);
  try {
    await checkEmbeds(get);
    await checkList(get);
    await checkThumbs(get);
  } finally {
    server.close();
  }
}

async function checkInternalSkip() {
  const { isInternalRequest } = require('../src/lib/client-ip');
  const internal = (remoteAddress, headers = {}) => isInternalRequest({ socket: { remoteAddress }, headers });
  for (const ip of ['127.0.0.1', '127.8.9.10', '::1', '::ffff:127.0.0.1']) assert.equal(internal(ip), true, ip);
  for (const ip of ['203.0.113.10', '10.0.0.2', '172.18.0.3', '::ffff:10.0.0.2', '2606:4700::1', undefined]) assert.equal(internal(ip), false, String(ip));
  for (const header of ['x-forwarded-for', 'cf-connecting-ip', 'forwarded', 'x-real-ip']) {
    assert.equal(internal('127.0.0.1', { [header]: '127.0.0.1' }), false, header);
  }

  query = async () => ({ rows: [] });
  const app = express();
  app.use(express.json());
  app.use('/api', router);
  app.use('/api/public', require('../src/modules/public'));
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const call = (path, options) => realFetch(`http://127.0.0.1:${server.address().port}/api/public${path}`, options);
  try {
    // /services cae en el limitador de modules/public; /social, en el de modules/social.
    for (const path of ['/services', '/social']) {
      assert.equal((await call(path)).headers.get('ratelimit-limit'), null, 'interna: ' + path);
      const proxied = await call(path, { headers: { 'X-Forwarded-For': '203.0.113.10' } });
      assert.equal(proxied.headers.get('ratelimit-limit'), '300', 'con proxy: ' + path);
    }
    // Cuerpo inválido: cuenta para el límite estricto sin tocar la BD ni Resend.
    for (const path of ['/leads', '/newsletter/subscribe']) {
      const statuses = [];
      for (let i = 0; i < 6; i += 1) {
        statuses.push((await call(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).status);
      }
      assert.deepEqual(statuses, [400, 400, 400, 400, 400, 429], path);
    }
  } finally {
    server.close();
  }
}

async function checkEmbeds(get) {
  let post;
  query = async (sql) => ({ rows: sql.startsWith('SELECT') ? [{ ...post }] : [] });
  const embed = async (fields) => {
    post = { title: null, author_name: null, thumbnail_url: null, fetched_at: new Date(), ...fields };
    const res = await get('/public/social/1/embed');
    assert.equal(res.status, 200);
    return res.json();
  };
  const oembed = (status) => async () => ({ ok: status === 200, status, json: async () => ({ title: 'Fixture' }), text: async () => '' });
  const youtube = (id, extra) => ({ network: 'youtube', external_url: `https://youtu.be/${id}`, ...extra });

  global.fetch = oembed(200);
  const ok = await embed(youtube('ddddddddddd', { title: '"><script>' }));
  assert.match(ok.embed_html, /referrerpolicy="strict-origin-when-cross-origin"/);
  assert.match(ok.embed_html, /title="&quot;&gt;&lt;script&gt;"/);

  // Inserción bloqueada: se conservan los campos, y sigue bloqueada aunque la BD esté fresca.
  for (const [status, id] of [[401, 'eeeeeeeeeee'], [403, 'fffffffffff']]) {
    global.fetch = oembed(status);
    const blocked = youtube(id, { title: 'Programa', author_name: 'CREA' });
    for (let i = 0; i < 2; i += 1) {
      const body = await embed(blocked);
      assert.deepEqual([body.embed_html, body.title, body.author_name, body.fallback.external_url], [null, 'Programa', 'CREA', blocked.external_url]);
    }
  }
  // Caída de YouTube o de la red: no es bloqueo.
  global.fetch = oembed(503);
  assert.match((await embed(youtube('ggggggggggg'))).embed_html, /title="Video de YouTube"/);
  global.fetch = async () => { throw new Error('sin red'); };
  assert.match((await embed(youtube('hhhhhhhhhhh', { fetched_at: null }))).embed_html, /<iframe/);

  global.fetch = oembed(200);
  for (const [network, url, name] of [
    ['tiktok', 'https://www.tiktok.com/@a/video/123', 'TikTok'],
    ['facebook', 'https://www.facebook.com/a/videos/123/', 'Facebook'],
    ['facebook', 'https://www.facebook.com/a/posts/123', 'Facebook'],
    ['instagram', 'https://instagram.com/p/abc/?x=1', 'Instagram'],
    ['drive', 'https://drive.google.com/file/d/1_9DdneodXi6mganh5KmxIJXDuEzhD3om/view', 'Google Drive'],
  ]) {
    const { embed_html: html } = await embed({ network, external_url: url, title: '  ' });
    assert.ok(html.includes(`title="Video de ${name}"`), network + ': ' + html);
    assert.equal(html.includes('<iframe credentialless '), network === 'drive', 'solo Drive se carga sin cookies: ' + network);
  }
  const instagram = await embed({ network: 'instagram', external_url: 'https://instagram.com/p/a"onload="x' });
  assert.match(instagram.embed_html, /src="https:\/\/www\.instagram\.com\/p\/a%22onload=%22x\/embed"/);
  const authored = await embed({ network: 'tiktok', external_url: 'https://www.tiktok.com/@a/video/1', author_name: 'https://www.facebook.com/creacontenidos' });
  assert.equal(authored.author_name, null);
}

async function checkList(get) {
  let seen;
  const authors = ['https://www.facebook.com/x', 'facebook.com/x', 'www.tiktok.com/@x', 'Crea Contenidos', null];
  query = async (sql, params) => {
    seen = { sql, params };
    return { rows: authors.map((author_name, id) => ({ id, network: 'tiktok', author_name })) };
  };
  const rows = await (await get('/public/social?limit=5&offset=24')).json();
  assert.deepEqual(rows.map((r) => r.author_name), [null, null, null, 'Crea Contenidos', null]);
  assert.match(seen.sql, /ORDER BY position ASC, COALESCE\(social_posts\.aired_at, social_posts\.created_at::date\) DESC, created_at DESC, id DESC\s+LIMIT \$1 OFFSET \$2/);
  assert.deepEqual(seen.params, [5, 24]);
  for (const bad of ['-3', 'abc']) {
    await get('/public/social?offset=' + bad);
    assert.deepEqual(seen.params, [12, 0], 'offset=' + bad);
  }
}

async function checkThumbs(get) {
  const jpeg = await sharp({ create: { width: 1280, height: 720, channels: 3, background: '#172019' } }).jpeg().toBuffer();
  const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>');
  const image = (data) => ({ ok: true, status: 200, body: [data] });
  const redirect = (location) => ({ ok: false, status: 302, headers: { get: () => location } });
  let thumbnailUrl;
  let requested;
  let routes;
  query = async (sql) => {
    assert.match(sql, /is_published = true/);
    return { rows: thumbnailUrl ? [{ thumbnail_url: thumbnailUrl }] : [] };
  };
  global.fetch = async (url, options) => {
    assert.equal(options.redirect, 'manual');
    requested.push(url);
    return routes[url];
  };
  const thumb = async (url, map = {}) => {
    thumbnailUrl = url;
    routes = map;
    requested = [];
    return get('/public/social/1/thumb');
  };

  const drive = 'https://drive.google.com/thumbnail?id=abc&sz=w640';
  const lh3 = 'https://lh3.googleusercontent.com/d/abc';
  const ok = await thumb(drive, { [drive]: redirect(lh3), [lh3]: image(jpeg) });
  assert.equal(ok.status, 200);
  assert.equal(ok.headers.get('content-type'), 'image/webp');
  assert.equal(ok.headers.get('cache-control'), 'public, max-age=86400');
  const meta = await sharp(Buffer.from(await ok.arrayBuffer())).metadata();
  assert.deepEqual([meta.format, meta.width], ['webp', 640]);
  assert.equal((await thumb(drive)).status, 200);
  assert.deepEqual(requested, [], 'la segunda vez sale de la caché');

  for (const url of [
    'http://i.ytimg.com/a.jpg', 'https://i.ytimg.com:8443/a.jpg', 'https://u@i.ytimg.com/a.jpg',
    'https://evil.test/a.jpg', 'https://i.ytimg.com.evil.test/a.jpg', 'https://evilytimg.com/a.jpg',
    'https://127.0.0.1/a.jpg', 'https://4.3.2.1.bc.googleusercontent.com/a.jpg',
  ]) {
    assert.equal((await thumb(url)).status, 404, url);
    assert.deepEqual(requested, [], url);
  }
  for (const [i, location] of ['https://evil.test/a.jpg', 'http://i.ytimg.com/a.jpg', 'https://169.254.169.254/'].entries()) {
    const url = `https://i.ytimg.com/redirect${i}.jpg`;
    assert.equal((await thumb(url, { [url]: redirect(location) })).status, 404, location);
    assert.deepEqual(requested, [url], 'no debe seguir a ' + location);
  }
  for (const [name, response] of [
    ['svg', image(svg)],
    ['html', image(Buffer.from('<html></html>'))],
    ['grande', image(Buffer.alloc(5 * 1024 * 1024 + 1))],
    ['404', { ok: false, status: 404 }],
    ['bucle', redirect('https://i.ytimg.com/bucle.jpg')],
  ]) {
    const url = `https://i.ytimg.com/${name}.jpg`;
    assert.equal((await thumb(url, { [url]: response })).status, 404, name);
  }
  assert.equal((await thumb(null)).status, 404, 'sin post publicado o sin miniatura');
  assert.equal((await get('/public/social/abc/thumb')).status, 404);
}
