// Facebook vía api.scrapecreators.com: solo datos públicos, sin cuenta ni cookies.
// Devuelve items con la misma forma que apps/competitor-scraper.
//
// Créditos: cada consulta con resultados gasta 1. Una por cuenta (3 publicaciones);
// dos si includeReels (publicaciones + hasta 10 reels).
const BASE_URL = 'https://api.scrapecreators.com/v1/facebook/profile';
const TIMEOUT_MS = 90 * 1000;

function toPageUrl(account) {
  const value = String(account).trim();
  if (/^https?:\/\//i.test(value)) return value;
  if (/^\d+$/.test(value)) return `https://www.facebook.com/profile.php?id=${value}`;
  return `https://www.facebook.com/${value.replace(/^@/, '')}`;
}

function toItem(account, post) {
  // /posts entrega los reels con "/" final y /reels sin ella: se unifica para
  // que el dedupe por URL (competitor_posts, social_posts) funcione.
  const url = (post.url || post.permalink || '').replace(/(\/reel\/\d+)\/?$/, '$1/') || null;
  const isVideo = /\/(reel|videos)\//.test(url || '') || Object.keys(post.videoDetails || {}).length > 0;
  let mediaType = post.image ? 'imagen' : 'texto';
  if (isVideo) mediaType = 'video';
  return {
    source_platform: 'facebook',
    source_account: account,
    post_url: url,
    post_text: post.text || post.description || null,
    post_date: post.publishTime ? new Date(post.publishTime * 1000).toISOString() : post.creation_time || null,
    reactions: post.reactionCount || 0,
    comments: post.commentCount || 0,
    shares: post.share_count || 0,
    views: post.videoViewCount || post.view_count || 0,
    media_type: mediaType,
  };
}

async function scrapeWithScrapeCreators({ apiKey, accounts, sinceDate, includeReels, logger = console }) {
  const since = sinceDate ? Date.parse(sinceDate) : null;
  const items = new Map();
  const errors = [];

  for (const account of accounts) {
    for (const kind of includeReels ? ['posts', 'reels'] : ['posts']) {
      try {
        const res = await fetch(`${BASE_URL}/${kind}?url=${encodeURIComponent(toPageUrl(account))}`, {
          headers: { 'x-api-key': apiKey },
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });
        const body = await res.json().catch(() => ({}));
        // Una página privada responde 200 sin la lista, solo con "message".
        if (!res.ok || !Array.isArray(body[kind])) throw new Error(body.message || `HTTP ${res.status}`);
        for (const post of body[kind]) {
          const item = toItem(account, post);
          if (since && item.post_date && Date.parse(item.post_date) < since) continue;
          if (item.post_url && !items.has(item.post_url)) items.set(item.post_url, item);
        }
        logger.info?.(`scrapecreators ${kind}: ${body[kind].length} item(s), quedan ${body.credits_remaining} créditos`);
      } catch (err) {
        errors.push(`${account} (${kind}): ${err.message}`);
      }
    }
  }

  // Una página que falla no tumba a las demás; sin ningún resultado, sí es un fallo.
  if (errors.length) {
    if (!items.size) throw new Error(`ScrapeCreators: ${errors.join('; ')}`);
    logger.warn?.(`scrapecreators: ${errors.join('; ')}`);
  }
  return [...items.values()];
}

module.exports = { scrapeWithScrapeCreators };
