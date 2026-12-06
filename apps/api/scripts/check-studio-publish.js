#!/usr/bin/env node
// Check puro de validateStudioPublishPayload (modules/studio) sin DB ni red.
const assert = require('node:assert');
const { validateStudioPublishPayload } = require('../src/lib/studio-payload');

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
