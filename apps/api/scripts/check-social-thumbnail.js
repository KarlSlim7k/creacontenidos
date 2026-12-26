#!/usr/bin/env node
// Check unitario de miniaturas de Producciones CREA (anti-SSRF, subida y generación).
const assert = require('node:assert');
const sharp = require('sharp');
const {
  isPrivateIp,
  assertSafeExternalUrl,
  processUploadedImage,
  generateThumbnail,
} = require('../src/lib/social-thumbnail');

async function main() {
  // 1) Anti-SSRF: IPs privadas, loopback, metadata cloud e IPv6 interno bloqueados.
  for (const ip of [
    '127.0.0.1', '10.0.0.1', '172.16.5.1', '192.168.1.10', '169.254.169.254',
    '100.64.0.1', '0.0.0.0', '::1', 'fe80::1', 'fc00::1', '::ffff:127.0.0.1', '::ffff:7f00:1',
  ]) {
    assert.strictEqual(isPrivateIp(ip), true, `IP privada debía bloquearse: ${ip}`);
  }
  for (const ip of ['8.8.8.8', '1.1.1.1', '2606:4700:4700::1111']) {
    assert.strictEqual(isPrivateIp(ip), false, `IP pública no debía bloquearse: ${ip}`);
  }

  for (const bad of [
    'ftp://example.com/a.jpg',
    'http://localhost/a.png',
    'http://127.0.0.1/a.png',
    'http://169.254.169.254/latest/meta-data/',
    'https://user:pass@example.com/a.png',
    'https://example.com:8443/a.png',
  ]) {
    await assert.rejects(() => assertSafeExternalUrl(bad), { status: 400 }, `URL debía rechazarse: ${bad}`);
  }

  // 2) Subida: valida formato, rechaza basura, convierte a WebP.
  await assert.rejects(() => processUploadedImage(Buffer.from('no es imagen')), { status: 400 });
  const samplePng = await sharp({
    create: { width: 320, height: 180, channels: 3, background: { r: 47, g: 82, b: 51 } },
  }).png().toBuffer();
  const uploaded = await processUploadedImage(samplePng);
  const upMeta = await sharp(uploaded).metadata();
  assert.strictEqual(upMeta.format, 'webp');
  assert.strictEqual(upMeta.width, 320);

  // 3) Generación de portada Tercer Tiempo con fondo base + # de episodio (16:9).
  const ttHoriz = await generateThumbnail({
    title: 'Jornada de futbol regional en Perote y resultados del fin de semana',
    isTercerTiempo: true,
    episodeNumber: 42,
    orientation: 'horizontal',
    baseImageBuffer: samplePng,
  });
  const ttMeta = await sharp(ttHoriz).metadata();
  assert.strictEqual(ttMeta.format, 'webp');
  assert.strictEqual(ttMeta.width, 1280);
  assert.strictEqual(ttMeta.height, 720);

  // 4) Generación vertical sin imagen base (usa degradado de marca, escapa XML).
  const vert = await generateThumbnail({
    title: 'Crónica <especial> & cobertura "en vivo"',
    isTercerTiempo: false,
    episodeNumber: null,
    orientation: 'vertical',
  });
  const vertMeta = await sharp(vert).metadata();
  assert.strictEqual(vertMeta.format, 'webp');
  assert.strictEqual(vertMeta.width, 720);
  assert.strictEqual(vertMeta.height, 1280);

  console.log('✔ check-social-thumbnail pasó.');
}

main().catch((err) => {
  console.error('✘ check-social-thumbnail falló:', err);
  process.exit(1);
});
