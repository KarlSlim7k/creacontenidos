#!/usr/bin/env node
// Check puro de validateStudioPublishPayload (modules/studio) sin DB ni red.
const assert = require('node:assert');
const { validateStudioPublishPayload, studioContentHash } = require('../src/lib/studio-payload');

const validArticle = validateStudioPublishPayload({
  kind: 'article',
  studioPublicationId: 'studio-pub-1',
  slug: 'nota-cultura-perote',
  title: 'Crónica de murales locales',
  dek: 'Recorrido por el centro',
  section: 'Cultura',
  body: 'Párrafo uno.\n\nPárrafo dos.',
  authorName: 'Redacción',
  isSponsored: true,
  sponsorName: 'Aliado Local',
  origin: 'Asistido por IA',
});
assert.strictEqual(validArticle.ok, true);
assert.strictEqual(validArticle.value.section, 'Cultura');
assert.strictEqual(validArticle.value.sponsorName, 'Aliado Local');

const badSection = validateStudioPublishPayload({
  kind: 'article',
  studioPublicationId: 'studio-pub-2',
  slug: 'nota-invalida',
  title: 'Título',
  section: 'SeccionInexistente',
  body: 'Texto',
});
assert.strictEqual(badSection.ok, false);
assert.ok(badSection.fields.section);

const validMag = validateStudioPublishPayload({
  kind: 'magazine',
  studioPublicationId: 'studio-mag-1',
  slug: 'edicion-1',
  title: 'Edición Especial',
  summary: 'Resumen de prueba',
  pages: [
    {
      order: 1,
      title: 'Portada',
      subtitle: 'Subtítulo',
      alt: 'Imagen de portada',
      transcription: 'Texto de página 1',
      image: {
        mimeType: 'image/png',
        dataBase64: Buffer.from('fake-png-bytes').toString('base64'),
      },
    },
  ],
});
assert.strictEqual(validMag.ok, true);
assert.strictEqual(validMag.value.pages.length, 1);

const emptyMag = validateStudioPublishPayload({
  kind: 'magazine',
  studioPublicationId: 'studio-mag-2',
  slug: 'vacia',
  title: 'Vacía',
  pages: [],
});
assert.strictEqual(emptyMag.ok, false);
assert.ok(emptyMag.fields.pages);

console.log('OK: validateStudioPublishPayload validó artículos y revistas.');

const row = {
  title: 'Título', body: 'Uno.\n\nDos.', dek: '', section: 'Local', slug: 'nota', cover_image_url: null,
  author_name: 'Redacción', is_sponsored: false, sponsor_name: null, editorial_directive: null,
};
const hash = studioContentHash(row);
assert.match(hash, /^[0-9a-f]{64}$/);
assert.strictEqual(studioContentHash({ ...row }), hash);
assert.strictEqual(studioContentHash({ ...row, cover_caption: null }), hash, 'sin pie, la huella no cambia');
assert.notStrictEqual(studioContentHash({ ...row, cover_caption: 'Foto: Ana' }), hash, 'el pie escrito en el portal cuenta como edición');
// null, undefined y '' son lo mismo; el estado y las fechas no cuentan.
assert.strictEqual(studioContentHash({
  ...row, dek: null, cover_image_url: '', sponsor_name: undefined, editorial_directive: '',
  status: 'borrador', updated_at: new Date(),
}), hash);
// Ida y vuelta por el textarea del panel: CRLF -> LF y espacios en los extremos.
assert.strictEqual(studioContentHash({ ...row, body: ' Uno.\r\n\r\nDos.\r\n' }), hash);
for (const field of Object.keys(row)) {
  const changed = field === 'is_sponsored' ? true : `${row[field] ?? ''}x`;
  assert.notStrictEqual(studioContentHash({ ...row, [field]: changed }), hash, `cambiar ${field} debe cambiar el hash`);
}
// Mover texto de un campo al vecino no produce el mismo hash.
assert.notStrictEqual(studioContentHash({ title: 'ab', body: 'c' }), studioContentHash({ title: 'a', body: 'bc' }));

console.log('OK: studioContentHash detecta ediciones de contenido.');
