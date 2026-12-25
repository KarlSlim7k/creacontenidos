#!/usr/bin/env node
// Check sin red: enrichFacebookTopics va por lotes y queda alineado con los posts.
const assert = require('node:assert');

Object.assign(process.env, {
  OPENROUTER_API_KEY: 'check',
  NOUS_PORTAL_API_KEY: 'check',
  DATABASE_URL: process.env.DATABASE_URL || 'postgres://check',
  JWT_SECRET: process.env.JWT_SECRET || 'check-jwt-secret',
});
const { enrichFacebookTopics } = require('../src/lib/ai-client');

console.info = console.warn = () => {};
const sizes = [];
global.fetch = async (url, opts) => {
  const prompt = JSON.parse(opts.body).messages[1].content;
  const posts = JSON.parse(prompt.split('\n')[1]);
  sizes.push(posts.length);
  // El segundo lote siempre contesta en prosa (lo que pasó en producción).
  const content = posts[0].post_text === 'p3' ? 'Aquí está el resultado' : JSON.stringify(posts.map((p) => ({ title: `tema ${p.post_text}` })));
  return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content } }] }) };
};

(async () => {
  const posts = Array.from({ length: 7 }, (_, i) => ({ post_text: `p${i}` }));
  const out = await enrichFacebookTopics(posts);
  assert.deepEqual(out.map((t) => t.title || null), ['tema p0', 'tema p1', 'tema p2', null, null, null, 'tema p6']);
  assert.deepEqual(sizes, [3, 3, 3, 1], 'lotes de 3 y un reintento del que falla');
  console.log('OK check-facebook-topics');
})().catch((err) => { console.error(err.message); process.exit(1); });
