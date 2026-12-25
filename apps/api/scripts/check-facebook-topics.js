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
  // Lo visto en producción: el lote contesta en prosa; suelta, una publicación llega
  // como objeto sin array (p4) y otra nunca responde bien (p5).
  const has = (t) => posts.some((p) => p.post_text === t);
  let content = JSON.stringify(posts.map((p) => ({ title: `tema ${p.post_text}` })));
  if ((posts.length > 1 && has('p3')) || has('p5')) content = 'Aquí está el resultado';
  else if (has('p4')) content = JSON.stringify({ title: 'tema p4' });
  return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content } }] }) };
};

(async () => {
  const posts = Array.from({ length: 7 }, (_, i) => ({ post_text: `p${i}` }));
  const out = await enrichFacebookTopics(posts);
  assert.deepEqual(out.map((t) => t.title || null), ['tema p0', 'tema p1', 'tema p2', 'tema p3', 'tema p4', null, 'tema p6']);
  assert.deepEqual(sizes, [3, 3, 1, 1, 1, 1, 1], 'el lote que falla se parte; la suelta que falla se reintenta');
  console.log('OK check-facebook-topics');
})().catch((err) => { console.error(err.message); process.exit(1); });
