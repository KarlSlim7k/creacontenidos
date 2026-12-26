// Cron de ingesta automática: videos del canal de YouTube propio hacia Producciones
// (social_posts). YouTube expone un feed RSS público por canal — sin API key, sin
// scraping, sin el microservicio competitor-scraper. Solo trae los últimos ~15 videos,
// que es exactamente lo que necesitamos (novedades, no backfill histórico).
const cron = require('node-cron');
const pool = require('../db/pool');
const { insertSocialPost } = require('../modules/social');
const { logActivity } = require('./ai-client');

const TIMEZONE = 'America/Mexico_City';
// ponytail: 1 solo canal propio, hardcoded. Si sale un 2do, se promueve a config/DB
// como competitor_facebook_accounts (migración 031).
const CHANNEL_ID = 'UCz4ZiqExD6JPHZ5BxUtJcYw'; // @creacontenidos2022
const FEED_URL = `https://www.youtube.com/feeds/videos.xml?channel_id=${CHANNEL_ID}`;
const WATCH_URL_RE = /https:\/\/www\.youtube\.com\/watch\?v=[\w-]{11}/;
const XML_ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", '#39': "'" };

// El título del feed llega aunque el video no permita inserción (oEmbed ahí responde 401).
function parseFeed(xml) {
  const videos = [];
  for (const entry of xml.split('<entry>').slice(1)) {
    const url = (entry.match(WATCH_URL_RE) || [])[0];
    if (!url) continue;
    const raw = (entry.match(/<title>([^<]*)<\/title>/) || [])[1] || '';
    const title = raw.replace(/&(amp|lt|gt|quot|apos|#39);/g, (_, name) => XML_ENTITIES[name]).trim();
    videos.push({ url, title: title || null, ...classifyTitle(title) });
  }
  return videos;
}

// "Tercer Tiempo 86 x 1" → programa y episodio. Sin coincidencia queda sin programa.
function classifyTitle(title) {
  const tercerTiempo = title.match(/tercer\s+tiempo\s*(\d{1,4})?/i);
  if (tercerTiempo) return { program: 'tercer_tiempo', episodeNumber: Number(tercerTiempo[1]) || null };
  const episodeNumber = Number((title.match(/\bep\.?\s*(\d{1,4})/i) || [])[1]) || null;
  if (/final de campe/i.test(title)) return { program: 'especiales', episodeNumber };
  if (/wensi/i.test(title)) return { program: 'wensis', episodeNumber };
  if (/cu[eé]ntame de perote/i.test(title)) return { program: 'cuentame', episodeNumber };
  return { program: null, episodeNumber: null };
}

let running = false;

async function tick() {
  if (running) return;
  running = true;
  let inserted = 0;
  let skipped = 0;
  try {
    const res = await fetch(FEED_URL);
    if (!res.ok) throw new Error(`feed RSS respondió ${res.status}`);
    const xml = await res.text();
    const videos = parseFeed(xml);

    for (const { url, ...meta } of videos) {
      const result = await insertSocialPost(url, { ...meta, published: true, createdBy: null });
      if (result.duplicate || result.error) { skipped += 1; continue; }
      inserted += 1;
    }

    await logActivity(pool, 'social_scrape_yt_own', `${inserted} video(s) nuevo(s) de YouTube propio a Producciones`, null, 'exito', {
      returned: videos.length,
      inserted,
      skipped,
    });
  } catch (err) {
    await logActivity(pool, 'social_scrape_yt_own', err.message, null, 'fallo', {});
  } finally {
    running = false;
  }
}

function startSocialYoutubeCron() {
  // Mismo horario que los crons de RADAR, con 5 min de offset
  // para no pegarle a la DB al mismo tiempo que competitor-facebook-cron.js.
  cron.schedule('5 */6 * * *', () => { tick().catch(() => { /* ya logueado dentro de tick */ }); }, { timezone: TIMEZONE });
}

module.exports = { startSocialYoutubeCron, parseFeed };
