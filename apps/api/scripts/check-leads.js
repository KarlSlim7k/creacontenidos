#!/usr/bin/env node
// Check ejecutable de Fase 3 (POST /api/public/leads).
// Uso: node scripts/check-leads.js   (requiere Postgres arriba)
// Corre migrate dos veces (idempotencia), levanta la API en :3998 y verifica:
// POST válido → 201 + fila en leads; inválidos (sin email, email malformado,
// message vacío, campos gigantes) → 400 con detalle por campo; honeypot lleno →
// 201 idéntico al éxito y CERO filas nuevas; ráfaga → 429 (límite estricto 5/15min).
// El aviso por correo va a un Resend de mentira en :3997: nunca sale un correo real.
// El límite es en memoria por proceso: el server se reinicia entre la fase
// funcional y la fase de ráfaga para no contaminar los conteos.
const assert = require('node:assert');
const http = require('node:http');
const { runMigrate, createPool, startApi, stopApi, waitForHealth, sleep } = require('./lib/check-helpers');

const PORT = Number(process.env.CHECK_PORT) || 3998;
const BASE = `http://localhost:${PORT}`;

const VALID = {
  name: 'Lead de Prueba',
  email: 'lead@example.com',
  phone: '282 100 0000',
  company: 'Papas del Cofre',
  service_interest: 'Branded content',
  message: 'Quiero cotizar un paquete de branded content para temporada alta.',
  source_page: 'estudio/contacto',
};

function postLead(body, headers = {}) {
  return fetch(`${BASE}/api/public/leads`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
}

// Responde 500 a propósito: si Resend falla, el visitante igual recibe su 201.
const emails = [];
const resend = http.createServer((req, res) => {
  let raw = '';
  req.on('data', (c) => { raw += c; });
  req.on('end', () => { emails.push(JSON.parse(raw)); res.writeHead(500).end('{}'); });
});

function startServer() {
  return startApi({ port: PORT, env: { RESEND_API_KEY: 'check', RESEND_BASE_URL: 'http://127.0.0.1:3997', LEADS_EMAIL: 'avisos@example.com' } });
}

async function main() {
  // 0. migrate re-ejecutable.
  runMigrate();
  runMigrate();

  await new Promise((resolve) => resend.listen(3997, '127.0.0.1', resolve));
  const pool = createPool();
  const leadCount = async () =>
    (await pool.query('SELECT count(*)::int AS n FROM leads')).rows[0].n;

  // Fase A: validación + inserción (5 requests exactos, bajo el límite de 5/15min).
  let server = startServer();
  try {
    await waitForHealth(BASE);
    const before = await leadCount();

    // 1. Inválidos → 400 con detalle por campo, sin insertar.
    const cases = [
      [{ ...VALID, email: undefined }, 'email', 'sin email'],
      [{ ...VALID, email: 'no-es-un-email' }, 'email', 'email malformado'],
      [{ ...VALID, message: '   ' }, 'message', 'message vacío'],
      [{ ...VALID, name: 'x'.repeat(201), phone: '1'.repeat(31), message: 'x'.repeat(5001) }, 'name', 'campos gigantes'],
    ];
    for (const [body, field, label] of cases) {
      const res = await postLead(body);
      assert.strictEqual(res.status, 400, `${label}: esperaba 400, obtuve ${res.status}`);
      const json = await res.json();
      assert.ok(json.fields && json.fields[field], `${label}: falta detalle del campo "${field}"`);
      if (body.phone.length > 30) assert.ok(json.fields.phone, `${label}: falta detalle del campo "phone"`);
    }
    const giant = await pool.query('SELECT 1 FROM leads WHERE length(name) > 200');
    assert.strictEqual(giant.rowCount, 0, 'un campo gigante llegó a la DB');
    assert.strictEqual(await leadCount(), before, 'un POST inválido insertó fila');

    // 2. Válido → 201 {ok:true}, fila en leads, sin id en la respuesta.
    const res = await postLead(VALID);
    assert.strictEqual(res.status, 201);
    const okBody = await res.json();
    assert.deepStrictEqual(okBody, { ok: true }, 'la respuesta de éxito debe ser exactamente {ok:true}');
    assert.strictEqual(await leadCount(), before + 1, 'el POST válido no insertó fila');
    const { rows: [row] } = await pool.query(
      'SELECT name, email, phone, company, service_interest, message, source_page FROM leads ORDER BY id DESC LIMIT 1'
    );
    assert.deepStrictEqual(row, VALID, 'la fila insertada no coincide con el payload');

    // El aviso sale después de responder. Los inválidos de arriba no mandan nada.
    for (let i = 0; i < 20 && !emails.length; i++) await sleep(100);
    assert.strictEqual(emails.length, 1, `esperaba 1 aviso por correo, salieron ${emails.length}`);
    assert.strictEqual(emails[0].to, 'avisos@example.com');
    assert.strictEqual(emails[0].reply_to, VALID.email, 'al responder el aviso debe contestarse al visitante');
    assert.strictEqual(emails[0].html, undefined, 'el aviso va solo como texto');
    for (const value of Object.values(VALID)) assert.ok(emails[0].text.includes(value), `al aviso le falta "${value}"`);
  } finally {
    await stopApi(server);
  }
  await sleep(300);

  // Fase B: honeypot + ráfaga (server nuevo = contador de rate limit en cero).
  server = startServer();
  try {
    await waitForHealth(BASE);
    const before = await leadCount();

    // Sin teléfono (opcional) → 201 y phone NULL. Cuenta para el límite de este proceso.
    assert.strictEqual((await postLead({ ...VALID, phone: undefined })).status, 201, 'sin teléfono: esperaba 201');
    const { rows: [sinTel] } = await pool.query('SELECT phone FROM leads ORDER BY id DESC LIMIT 1');
    assert.strictEqual(sinTel.phone, null, 'sin teléfono: phone debe quedar NULL');
    const afterNoPhone = await leadCount();
    assert.strictEqual(afterNoPhone, before + 1, 'sin teléfono: no insertó fila');

    // 3. Honeypot lleno → respuesta idéntica al éxito, CERO filas nuevas.
    const res = await postLead({ ...VALID, website: 'http://spam.example' });
    assert.strictEqual(res.status, 201, 'honeypot: la respuesta debe ser idéntica al éxito');
    assert.deepStrictEqual(await res.json(), { ok: true });
    assert.strictEqual(await leadCount(), afterNoPhone, 'el honeypot insertó fila');
    await sleep(300);
    assert.strictEqual(emails.length, 2, 'el honeypot mandó un aviso por correo');

    // 4. Ráfaga: rota CF-Connecting-IP como haría un atacante directo. Al no venir
    // desde un proxy Cloudflare real, la cabecera se ignora y el límite sigue aplicando.
    const statuses = [];
    for (let i = 0; i < 7; i++) {
      statuses.push((await postLead(VALID, { 'CF-Connecting-IP': `203.0.113.${i + 1}` })).status);
    }
    assert.ok(statuses.includes(429), `la ráfaga nunca recibió 429 (statuses: ${statuses})`);
    assert.ok(statuses.filter((s) => s === 201).length <= 3, 'el límite estricto dejó pasar más de 5 requests');
  } finally {
    await stopApi(server);
    await pool.query("DELETE FROM leads WHERE email = 'lead@example.com'"); // limpia filas del check
    await pool.end();
    resend.close();
  }

  console.log('OK: POST /api/public/leads verificado (validación 400 por campo, 201+fila, aviso por correo, honeypot silencioso, 429 estricto).');
}

main().catch((err) => {
  console.error('CHECK FAILED:', err.message);
  process.exit(1);
});
