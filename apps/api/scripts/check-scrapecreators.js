#!/usr/bin/env node
// Check sin red ni créditos del cliente ScrapeCreators (fetch simulado).
const assert = require('node:assert');
const { scrapeWithScrapeCreators } = require('../src/lib/scrapecreators-client');

const quiet = { info() {}, warn() {} };
const calls = [];
global.fetch = async (url) => {
  calls.push(url);
  const reply = (body) => ({ ok: true, status: 200, json: async () => body });
  if (url.includes('privada')) return reply({ success: true, message: 'Profile is private' });
  if (url.includes('/reels?')) {
    return reply({ reels: [
      { url: 'https://www.facebook.com/reel/1', creation_time: '2026-12-24T10:00:00.000Z' },
      { url: 'https://www.facebook.com/reel/2', creation_time: '2026-01-01T10:00:00.000Z' },
    ] });
  }
  return reply({ posts: [{ url: 'https://www.facebook.com/reel/1/', text: 'hola', publishTime: 1798106400, reactionCount: 5, videoDetails: {} }] });
};

(async () => {
  const run = (opts) => scrapeWithScrapeCreators({ apiKey: 'x', logger: quiet, ...opts });

  const items = await run({ accounts: ['615'], includeReels: true, sinceDate: '2026-12-20T00:00:00Z' });
  assert.equal(items.length, 1, 'el mismo reel de posts y reels se une; el viejo se descarta');
  assert.equal(items[0].post_url, 'https://www.facebook.com/reel/1/');
  assert.equal(items[0].media_type, 'video');
  assert.equal(items[0].reactions, 5);
  assert.ok(calls[0].includes(encodeURIComponent('profile.php?id=615')));

  assert.equal((await run({ accounts: ['privada', 'abierta'] })).length, 1, 'una privada no tumba a las demás');
  await assert.rejects(run({ accounts: ['privada'] }), /Profile is private/);

  console.log('OK check-scrapecreators');
})().catch((err) => { console.error(err); process.exit(1); });
