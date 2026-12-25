#!/usr/bin/env node
// Regresión sin red ni DB real: llama al helper compartido con límites simulados.
const assert = require('node:assert/strict');
const poolPath = require.resolve('../src/db/pool');
let query;
require.cache[poolPath] = { id: poolPath, filename: poolPath, loaded: true, exports: { query: (...args) => query(...args) } };
const { insertSocialPost, parseDriveUrl } = require('../src/modules/social');
let fetches = 0;
global.fetch = async () => {
  fetches += 1;
  return { ok: true, json: async () => ({ title: 'Fixture', author_name: 'Fixture', thumbnail_url: 'https://example.test/thumbnail.jpg' }) };
};

(async () => {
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
})().catch((err) => { console.error(err); process.exitCode = 1; });
