const express = require('express');
const rateLimit = require('express-rate-limit');
const sharp = require('sharp');
const pool = require('../../db/pool');
const { requireAuth, requireRole } = require('../../middleware/auth');
const { rateLimitKey, isInternalRequest } = require('../../lib/client-ip');
const { processUploadedImage, fetchExternalImage, generateThumbnail } = require('../../lib/social-thumbnail');

const router = express.Router();

// Este router se monta en /api (server.js), fuera del rate limiter de /api/public.
// Limitar las rutas públicas aquí: cada /embed anónimo puede disparar un refetch.
const limiterOptions = { windowMs: 15 * 60 * 1000, standardHeaders: true, legacyHeaders: false, keyGenerator: rateLimitKey, skip: isInternalRequest };
const socialPublicLimiter = rateLimit({ ...limiterOptions, limit: 300 });
// Contador aparte y más holgado: cada página de producciones pide ~24 miniaturas.
const thumbLimiter = rateLimit({ ...limiterOptions, limit: 1200 });

// Refrescar metadata de oEmbed solo si está vieja: evita un UPDATE por cada visita
// anónima a producciones/portada/tercer-tiempo (3 páginas × N posts × cada visitante).
const OEMBED_TTL_MS = 6 * 60 * 60 * 1000;

// --- oEmbed: por red -> endpoint público, sin token. ---
// TikTok: https://www.tiktok.com/oembed?url=<encoded>
// YouTube: https://www.youtube.com/oembed?url=<encoded>&format=json
// Facebook/Instagram: requiere App Token de Meta (developers.facebook.com).
//   Cuando se obtenga el token, se agrega a FACEBOOK_APP_TOKEN en .env y el
//   endpoint se activa automáticamente. Mientras tanto, los posts de Facebook
//   se guardan sin metadata de oEmbed y se muestran con fallback (thumbnail + link).
const OEMBED_ENDPOINTS = {
  tiktok: (url) => `https://www.tiktok.com/oembed?url=${encodeURIComponent(url)}`,
  youtube: (url) => `https://www.youtube.com/oembed?url=${encodeURIComponent(url)}&format=json`,
  facebook: (url, token) => `https://graph.facebook.com/oembed_video?url=${encodeURIComponent(url)}&access_token=${token}`,
  instagram: (url, token) => `https://graph.facebook.com/oembed_post?url=${encodeURIComponent(url)}&access_token=${token}`,
};

const URL_RE = /^https?:\/\/\S+$/i;
const TIKTOK_RE = /^https?:\/\/([a-z0-9-]+\.)?(tiktok\.com|vm\.tiktok\.com|vt\.tiktok\.com)\//i;
const YOUTUBE_RE = /^https?:\/\/([a-z0-9-]+\.)?(youtube\.com|youtu\.be)\//i;
const FACEBOOK_RE = /^https?:\/\/([a-z0-9-]+\.)?(facebook\.com|fb\.watch)\//i;
const INSTAGRAM_RE = /^https?:\/\/([a-z0-9-]+\.)?instagram\.com\//i;
const DRIVE_RE = /^https?:\/\/drive\.google\.com\//i;

// Saca el ID de archivo de cualquier forma de enlace de Drive (/file/d/ID/view,
// /file/u/1/d/ID, open?id=ID, uc?id=ID). null si es una carpeta u otra cosa.
// resourcekey: los archivos compartidos antes de sep-2021 no abren sin él.
function parseDriveUrl(url) {
  try {
    const parsed = new URL(url);
    if (!DRIVE_RE.test(url) || /\/folders\//.test(parsed.pathname)) return null;
    const m = parsed.pathname.match(/\/file\/(?:u\/\d+\/)?d\/([\w-]{20,})/);
    const id = m ? m[1] : parsed.searchParams.get('id');
    if (!id || !/^[\w-]{20,}$/.test(id)) return null;
    const key = parsed.searchParams.get('resourcekey');
    return { id, key: key && /^[\w-]+$/.test(key) ? key : null };
  } catch (_) { return null; }
}

function driveUrl({ id, key }, action) {
  return `https://drive.google.com/file/d/${id}/${action}` + (key ? `?resourcekey=${key}` : '');
}

const HTML_ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" };

// Drive no tiene oEmbed: la página pública del archivo da el nombre y, de paso, dice si
// está compartido (401/403/404 = un visitante sin cuenta no lo vería).
async function fetchDriveMeta(url) {
  const file = parseDriveUrl(url);
  if (!file) throw Object.assign(new Error('Enlace de Drive inválido'), { status: 400 });
  const res = await fetch(driveUrl(file, 'view'), { headers: { 'User-Agent': 'CREA-Contenidos/1.0' }, signal: AbortSignal.timeout(8000) });
  if ([401, 403, 404].includes(res.status)) {
    throw Object.assign(new Error('El archivo de Drive no es público'), { status: 502, code: 'drive_private' });
  }
  if (!res.ok) throw Object.assign(new Error(`Drive respondió ${res.status}`), { status: 502 });
  const m = (await res.text()).match(/<title>([^<]*) - Google Drive<\/title>/);
  const name = m ? m[1].replace(/&(amp|lt|gt|quot|#39);/g, (_, e) => HTML_ENTITIES[e]) : '';
  return {
    title: name.replace(/\.[a-z0-9]{2,4}$/i, '').trim() || null,
    author_name: null,
    thumbnail_url: `https://drive.google.com/thumbnail?id=${file.id}&sz=w640` + (file.key ? `&resourcekey=${file.key}` : ''),
  };
}

function extractYouTubeId(url) {
  if (!url) return null;
  const m = url.match(/(?:youtu\.be\/|v\/|u\/\w\/|embed\/|shorts\/|live\/|watch\?v=|&v=)([\w-]{11})/i);
  if (m) return m[1];
  try {
    const parsed = new URL(url);
    const v = parsed.searchParams.get('v');
    if (v && /^[\w-]{11}$/.test(v)) return v;
  } catch (_) {}
  return null;
}

// Cache en memoria: 6h. oEmbed es público y barato de pedir pero no tiene sentido
// pegarle cada render del feed. Ponytail: in-process map, fine para 1 instancia;
// si escalamos a N réplicas, mover a Redis o aceptar el duplicate-fetch.
const cache = new Map();
const CACHE_TTL_MS = 6 * 60 * 60 * 1000;
// Un bloqueo se olvida pronto: el dueño puede activar la inserción en cualquier momento.
const BLOCKED_TTL_MS = 10 * 60 * 1000;

async function fetchOembed(network, url, { force = false } = {}) {
  if (network === 'drive') return fetchDriveMeta(url);
  const builder = OEMBED_ENDPOINTS[network];
  if (!builder) throw Object.assign(new Error('Red no soportada'), { status: 400 });

  // YouTube: normalizar URL hacia watch?v=... para que oEmbed siempre resuelva
  // incluso si la URL original era /live/..., /shorts/... o youtu.be/...
  let targetUrl = url;
  let ytId = null;
  if (network === 'youtube') {
    ytId = extractYouTubeId(url);
    if (ytId) targetUrl = `https://www.youtube.com/watch?v=${ytId}`;
  }

  // Facebook/Instagram requieren token de app. Si no está configurado,
  // devolvemos metadata vacía para que el post se guarde sin romper el flujo.
  const isMeta = network === 'facebook' || network === 'instagram';
  const metaToken = process.env.FACEBOOK_APP_TOKEN;
  if (isMeta && !metaToken) {
    return { title: null, author_name: null, thumbnail_url: null, _noToken: true };
  }

  const key = network + '|' + targetUrl;
  const now = Date.now();
  const hit = cache.get(key);
  if (!force && hit && now - hit.at < (hit.value.blocked ? BLOCKED_TTL_MS : CACHE_TTL_MS)) return hit.value;

  const endpoint = isMeta ? builder(targetUrl, metaToken) : builder(targetUrl);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8000);
  let res;
  try { res = await fetch(endpoint, { headers: { 'User-Agent': 'CREA-Contenidos/1.0' }, signal: ctrl.signal }); }
  catch (err) {
    if (network === 'youtube' && ytId) {
      return { title: null, author_name: null, thumbnail_url: `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg` };
    }
    throw err;
  }
  finally { clearTimeout(timer); }

  if (!res.ok) {
    if (network === 'youtube' && ytId) {
      const fallback = { title: null, author_name: null, thumbnail_url: `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg` };
      // 401/403: el dueño deshabilitó la inserción. Es una respuesta (se cachea), no un
      // fallo de red ni un 5xx, que nunca cuentan como bloqueo.
      if (res.status === 401 || res.status === 403) {
        fallback.blocked = true;
        cache.set(key, { at: now, value: fallback });
      }
      return fallback;
    }
    const body = await res.text().catch(() => '');
    throw Object.assign(new Error(`oEmbed respondió ${res.status}`), { status: 502, detail: body.slice(0, 200) });
  }

  const data = await res.json();
  const thumb = data.thumbnail_url || (network === 'youtube' && ytId ? `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg` : null);
  const value = {
    title: data.title || null, // sin el nombre de la cuenta: titulaba igual todos sus videos
    author_name: data.author_name || null,
    thumbnail_url: thumb,
  };
  cache.set(key, { at: now, value });
  return value;
}

// Escapa TODO lo peligroso en un atributo HTML (no solo comillas dobles): un
// title con `"><script>` rompía el atributo e inyectaba HTML — el embed se mete
// vía innerHTML en el sitio público (main.js), así que esto es XSS almacenado.
function escAttr(str) {
  return String(str == null ? '' : str).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

const PROVIDER_NAMES = { tiktok: 'TikTok', youtube: 'YouTube', facebook: 'Facebook', instagram: 'Instagram', drive: 'Google Drive' };

function buildEmbedHtml(network, externalUrl, title) {
  const safeTitle = escAttr(String(title || '').trim() || 'Video de ' + PROVIDER_NAMES[network]);
  if (network === 'tiktok') {
    const m = externalUrl.match(/\/video\/(\d+)/);
    if (!m) return null;
    return '<iframe src="https://www.tiktok.com/embed/v2/' + m[1] + '" title="' + safeTitle + '" allow="accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen loading="lazy" style="width:100%;height:100%;border:0;"></iframe>';
  }
  if (network === 'youtube') {
    const ytId = extractYouTubeId(externalUrl);
    if (!ytId) return null;
    return '<iframe src="https://www.youtube.com/embed/' + ytId + '?rel=0" title="' + safeTitle + '" referrerpolicy="strict-origin-when-cross-origin" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen loading="lazy" style="width:100%;height:100%;border:0;"></iframe>';
  }
  if (network === 'drive') {
    const file = parseDriveUrl(externalUrl);
    if (!file) return null;
    // credentialless: con sesión de Google, Drive puede desviar el marco a accounts.google.com,
    // que frame-src bloquea ("contenido bloqueado"). Sin cookies carga siempre como anónimo.
    return '<iframe credentialless src="' + driveUrl(file, 'preview') + '" title="' + safeTitle + '" allow="autoplay; fullscreen; picture-in-picture" allowfullscreen loading="lazy" style="width:100%;height:100%;min-height:280px;border:0;"></iframe>';
  }
  // Facebook: el Video Plugin y Post Plugin (facebook.com/plugins/...) son públicos y no
  // requieren App Token. Cubre videos, reels, emisiones en vivo de Tercer Tiempo y posts.
  if (network === 'facebook') {
    const isReelOrVideo = /\/(videos|reel|watch|share\/v|share\/r)\//i.test(externalUrl) || /fb\.watch/i.test(externalUrl);
    if (isReelOrVideo) {
      const src = 'https://www.facebook.com/plugins/video.php?href=' + encodeURIComponent(externalUrl) + '&show_text=false&width=560&t=0';
      return '<iframe src="' + src + '" title="' + safeTitle + '" style="width:100%;height:100%;min-height:280px;border:0;" scrolling="no" frameborder="0" allowfullscreen loading="lazy" allow="autoplay; clipboard-write; encrypted-media; picture-in-picture; web-share"></iframe>';
    }
    const src = 'https://www.facebook.com/plugins/post.php?href=' + encodeURIComponent(externalUrl) + '&show_text=true&width=500';
    return '<iframe src="' + src + '" title="' + safeTitle + '" style="width:100%;height:100%;min-height:280px;border:0;" scrolling="no" frameborder="0" allowfullscreen loading="lazy" allow="autoplay; clipboard-write; encrypted-media; picture-in-picture; web-share"></iframe>';
  }
  if (network === 'instagram') {
    // Host fijo (el de frame-src) y ruta codificada: una comilla en la URL no rompe el atributo.
    const path = new URL(externalUrl).pathname.replace(/\/+$/, '');
    return '<iframe src="https://www.instagram.com' + escAttr(path) + '/embed" title="' + safeTitle + '" style="width:100%;height:100%;min-height:380px;border:0;" frameborder="0" scrolling="no" allowtransparency="true" loading="lazy"></iframe>';
  }
  return null;
}

// Facebook entrega al editor un <iframe> al presionar "Insertar",
// no una URL pelada. En vez de pedirle al editor que la extraiga a mano, aceptamos
// también ese snippet: sacamos el src del iframe y, de ahí, el "href" (la URL real
// del video) que trae adentro.
function extractVideoUrl(input) {
  var value = (input || '').trim();
  var iframeMatch = value.match(/<iframe[^>]*\ssrc=["']([^"']+)["']/i);
  var src = iframeMatch ? iframeMatch[1] : value;
  try {
    var parsed = new URL(src);
    if (parsed.hostname === 'www.facebook.com' && parsed.pathname === '/plugins/video.php') {
      var href = parsed.searchParams.get('href');
      if (href) return href;
    }
  } catch (err) { /* no es una URL válida; se deja tal cual para que falle la validación normal */ }
  return src;
}

function detectNetwork(url) {
  if (TIKTOK_RE.test(url)) return 'tiktok';
  if (YOUTUBE_RE.test(url)) return 'youtube';
  if (FACEBOOK_RE.test(url)) return 'facebook';
  if (INSTAGRAM_RE.test(url)) return 'instagram';
  if (parseDriveUrl(url)) return 'drive';
  return null;
}

// aired_at sale como texto: un DATE convertido a Date se corre un día según la zona horaria.
const POST_FIELDS = "id, network, external_url, title, author_name, thumbnail_url, is_published, position, orientation, program, episode_number, to_char(aired_at, 'YYYY-MM-DD') AS aired_at, created_at, updated_at, fetched_at";
const PROGRAMS = ['tercer_tiempo', 'wensis', 'especiales', 'cuentame'];
// Se leen en orden, desde el episodio 1; el resto, lo más nuevo primero.
const SERIES = ['wensis', 'cuentame'];
// URL de cada programa en el sitio (mismos slugs que apps/web/src/lib/programas.ts).
const PROGRAM_SLUGS = { tercer_tiempo: 'tercer-tiempo', wensis: 'cuentos-de-wensis', especiales: 'especiales', cuentame: 'cuentame-de-perote', none: 'mas-videos' };
const AIRED_ORDER = 'COALESCE(social_posts.aired_at, social_posts.created_at::date)';
const ORIENTATIONS = ['vertical', 'horizontal'];
const LOCAL_IMAGE_RE = /^\/api\/public\/images\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;

function localImageId(url) {
  const m = typeof url === 'string' ? url.match(LOCAL_IMAGE_RE) : null;
  return m ? m[1] : null;
}

async function storeThumbnailImage(webpBuffer, prompt) {
  const { rows } = await pool.query(
    'INSERT INTO generated_images (proposal_id, prompt, mime_type, data) VALUES (NULL, $1, $2, $3) RETURNING id',
    [prompt, 'image/webp', webpBuffer]
  );
  return `/api/public/images/${rows[0].id}`;
}

async function cleanupOrphanLocalThumb(url) {
  const imgId = localImageId(url);
  if (!imgId) return;
  await pool.query(
    'DELETE FROM generated_images WHERE id = $1 AND proposal_id IS NULL AND NOT EXISTS (SELECT 1 FROM social_posts WHERE thumbnail_url = $2)',
    [imgId, url]
  ).catch(() => {});
}

// Inserta un post ya validado en social_posts: detecta red, resuelve oEmbed (best-effort)
// e inserta. Compartido por POST /admin/social (URL manual del editor) y por
// social-youtube-cron.js (canal propio). El title y thumbnail_url que elige el editor
// ganan sobre los del proveedor. Devuelve { error } o { duplicate: true } en vez de tirar.
async function insertSocialPost(inputUrl, { position = 0, published = true, createdBy = null, title = null, orientation = null, program = null, episodeNumber = null, airedAt = null, thumbnailUrl = null, requireTitle = false } = {}) {
  const network = detectNetwork(inputUrl);
  if (!network) return { error: 'unrecognized_network' };
  // El mismo archivo de Drive llega con muchas formas de URL; una sola evita duplicados.
  const externalUrl = network === 'drive' ? driveUrl(parseDriveUrl(inputUrl), 'view') : inputUrl;

  const existing = await pool.query('SELECT id FROM social_posts WHERE external_url = $1 LIMIT 1', [externalUrl]);
  if (existing.rows.length) return { duplicate: true };

  let oembed = {};
  let oembedFailed = false;
  try {
    oembed = Object.assign({}, await fetchOembed(network, externalUrl));
  } catch (err) {
    if (err.code === 'drive_private') return { error: 'drive_private' };
    oembedFailed = true;
  }

  // Si es YouTube y no tiene thumbnail, garantizamos el de i.ytimg.com
  if (network === 'youtube' && !oembed.thumbnail_url) {
    const ytId = extractYouTubeId(externalUrl);
    if (ytId) oembed.thumbnail_url = `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`;
  }

  const safeTitle = (title || oembed.title || '').slice(0, 300) || null;
  if (requireTitle && !safeTitle) return { error: 'title_required' };
  const safeAuthor = (oembed.author_name || '').slice(0, 200) || null;
  const finalThumb = thumbnailUrl || oembed.thumbnail_url || null;

  const { rows } = await pool.query(
    `INSERT INTO social_posts (network, external_url, title, author_name, thumbnail_url,
                                is_published, position, created_by, orientation, program, episode_number, aired_at, fetched_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, CASE WHEN $3::text IS NULL AND $4::text IS NULL THEN NULL ELSE now() END)
     ON CONFLICT (external_url) DO NOTHING
     RETURNING ${POST_FIELDS}`,
    [network, externalUrl, safeTitle, safeAuthor, finalThumb, published, position, createdBy, orientation, program, episodeNumber, airedAt]
  );
  return rows.length ? { row: rows[0], oembedFailed } : { duplicate: true };
}

// --- miniaturas ---
// El navegador del visitante no debe tocar Google ni las redes antes del clic
// (/privacidad): la miniatura la descarga el servidor y la sirve desde casa.

const THUMB_HOSTS = /(^|\.)(ytimg\.com|tiktokcdn(-us|-eu)?\.com|fbcdn\.net|cdninstagram\.com)$|^(img\.youtube\.com|drive\.google\.com|lh\d+\.(google|googleusercontent)\.com)$/;
const THUMB_MAX_BYTES = 5 * 1024 * 1024;
const THUMB_TTL_MS = 24 * 60 * 60 * 1000;
const THUMB_FAIL_TTL_MS = 5 * 60 * 1000;
const THUMB_CACHE_MAX = 200; // ~10 MB en webp de 640px
const thumbCache = new Map(); // url -> { until, image: Promise<Buffer|null> }

function isThumbUrl(url) {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && !u.port && !u.username && !u.password && THUMB_HOSTS.test(u.hostname);
  } catch (_) { return false; }
}

const toThumb = (image) => image.resize({ width: 640, withoutEnlargement: true }).webp({ quality: 82 }).toBuffer();
// Vista previa al compartir: 1200x630 en JPEG, que es lo que leen WhatsApp y las redes.
const toShareImage = (image) => image.resize(1200, 630, { fit: 'cover' }).jpeg({ quality: 82 }).toBuffer();

async function downloadThumb(url, encode = toThumb) {
  const signal = AbortSignal.timeout(8000); // total, redirecciones incluidas
  for (let hop = 0; hop <= 3; hop += 1) {
    if (!isThumbUrl(url)) throw new Error('Host de miniatura no permitido');
    // redirect manual: cada salto pasa otra vez por la lista de hosts.
    const res = await fetch(url, { redirect: 'manual', signal, headers: { 'User-Agent': 'CREA-Contenidos/1.0' } });
    if (res.status >= 300 && res.status < 400) {
      url = new URL(res.headers.get('location'), url).href;
      continue;
    }
    if (!res.ok) throw new Error(`La miniatura respondió ${res.status}`);
    const chunks = [];
    let size = 0;
    for await (const chunk of res.body) {
      size += chunk.length;
      if (size > THUMB_MAX_BYTES) throw new Error('Miniatura demasiado grande');
      chunks.push(chunk);
    }
    const image = sharp(Buffer.concat(chunks), { limitInputPixels: 25e6 });
    const { format } = await image.metadata();
    if (!['jpeg', 'png', 'webp', 'gif', 'heif'].includes(format)) throw new Error('La miniatura no es una imagen raster');
    return encode(image);
  }
  throw new Error('Demasiadas redirecciones');
}

// Guarda la promesa, así las peticiones simultáneas comparten la descarga.
// ponytail: en memoria y por instancia, como la caché de oEmbed.
function cachedThumb(url, encode = toThumb) {
  const key = encode === toThumb ? url : 'og ' + url;
  let hit = thumbCache.get(key);
  if (!hit || hit.until < Date.now()) {
    hit = { until: Date.now() + THUMB_TTL_MS };
    const entry = hit;
    entry.image = downloadThumb(url, encode).catch(() => { entry.until = Date.now() + THUMB_FAIL_TTL_MS; return null; });
    thumbCache.delete(key);
    thumbCache.set(key, entry);
    if (thumbCache.size > THUMB_CACHE_MAX) thumbCache.delete(thumbCache.keys().next().value);
  }
  return hit.image;
}

// --- metadata ---

const isStale = (post) => !post.fetched_at || Date.now() - new Date(post.fetched_at).getTime() > OEMBED_TTL_MS;

// El título solo se rellena si falta: puede ser del editor.
// La miniatura propia (/api/public/images/...) nunca se sobreescribe en refrescos de oEmbed.
function saveMeta(id, fresh) {
  return pool.query(
    `UPDATE social_posts SET title = COALESCE(title, $1), author_name = COALESCE($2, author_name),
      thumbnail_url = CASE
        WHEN thumbnail_url LIKE '/api/public/images/%' THEN thumbnail_url
        ELSE COALESCE($3, thumbnail_url)
      END,
      fetched_at = now(), updated_at = now() WHERE id = $4`,
    [fresh.title, fresh.author_name, fresh.thumbnail_url, id]
  );
}

// En segundo plano: si oEmbed falla, la metadata existente se conserva.
function refreshMeta(id, post) {
  fetchOembed(post.network, post.external_url).then((fresh) => saveMeta(id, fresh)).catch(() => {});
}

// Una URL (perfil de Facebook, etc.) no es un nombre de autor.
const publicAuthor = (name) => (/^\s*(https?:\/\/|www\.)|\.(com|watch)\//i.test(name || '') ? null : name);

// Lo que sale al público: sin enlaces de Drive ni autores que en realidad son una URL.
const publicPost = (row) => ({
  ...row,
  external_url: row.network === 'drive' ? '' : row.external_url,
  author_name: publicAuthor(row.author_name),
});

// --- público ---

// GET /api/public/social?network=tiktok&tercer_tiempo=1&limit=12&offset=0
// Solo posts publicados, ordenados por position asc y luego por transmisión (o alta).
// NO devuelve embed_html para no inflar el payload: el frontend hace
// GET /api/public/social/:id/embed cuando renderiza el iframe.
router.get('/public/social', socialPublicLimiter, async (req, res, next) => {
  try {
    const network = req.query.network;
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 12, 1), 50);
    const offset = Math.min(Math.max(parseInt(req.query.offset, 10) || 0, 0), 1e6);
    const params = [];
    let where = "is_published = true";
    if (network) { params.push(network); where += ` AND network = $${params.length}`; }
    if (req.query.tercer_tiempo === '1') where += " AND program = 'tercer_tiempo'";
    const program = typeof req.query.program === 'string' ? req.query.program : '';
    if (program === 'none') where += ' AND program IS NULL';
    else if (program) { params.push(program); where += ` AND program = $${params.length}`; }
    const order = SERIES.includes(program) ? `episode_number ASC NULLS LAST, ${AIRED_ORDER} ASC` : `${AIRED_ORDER} DESC`;
    params.push(limit, offset);
    const { rows } = await pool.query(
      `SELECT ${POST_FIELDS} FROM social_posts
       WHERE ${where}
       ORDER BY position ASC, ${order}, created_at DESC, id DESC
       LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params
    );
    // Si oEmbed falló al dar de alta, el video quedaba sin título hasta que alguien
    // pulsara "Cargar video": se reintenta al listar (máximo cada 6h por video).
    for (const row of rows) {
      if (row.network === 'youtube' && !row.title && isStale(row)) refreshMeta(row.id, row);
    }
    res.json(rows.map(publicPost));
  } catch (err) { next(err); }
});

// GET /api/public/social/:id — la página de un video, con el anterior y el siguiente de su programa.
router.get('/public/social/:id', socialPublicLimiter, async (req, res, next) => {
  try {
    const notFound = () => res.status(404).json({ error: 'Post no encontrado' });
    if (!/^\d{1,9}$/.test(req.params.id)) return notFound();
    const { rows } = await pool.query(`SELECT ${POST_FIELDS} FROM social_posts WHERE id = $1 AND is_published = true`, [req.params.id]);
    const post = rows[0];
    if (!post) return notFound();
    let prev = null;
    let next_ = null;
    if (post.program) {
      // ponytail: trae el programa entero para hallar los vecinos; con miles de videos, LAG/LEAD.
      const order = SERIES.includes(post.program) ? `episode_number ASC NULLS LAST, ${AIRED_ORDER}` : AIRED_ORDER;
      const { rows: all } = await pool.query(
        `SELECT ${POST_FIELDS} FROM social_posts WHERE is_published = true AND program = $1 ORDER BY ${order}, created_at, id`,
        [post.program]
      );
      const i = all.findIndex((row) => row.id === post.id);
      if (i > 0) prev = publicPost(all[i - 1]);
      if (i >= 0 && all[i + 1]) next_ = publicPost(all[i + 1]);
    }
    res.json({ ...publicPost(post), prev, next: next_ });
  } catch (err) { next(err); }
});

// GET /api/public/social/:id/embed — el frontend lo pide on-demand por cada tarjeta.
// Devuelve el iframe HTML construido a partir de la URL. Si la red no expone
// oEmbed, igual servimos el iframe nativo (TikTok /embed/v2/:id, YouTube /embed/:id)
// sin necesidad del script embed.js.
router.get('/public/social/:id/embed', socialPublicLimiter, embedHandler({ drafts: false }));
// Misma respuesta para el panel, que también previsualiza borradores.
router.get('/admin/social/:id/embed', requireAuth, requireRole('director', 'produccion'), embedHandler({ drafts: true }));

function embedHandler({ drafts }) { return async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `SELECT network, external_url, title, author_name, thumbnail_url, fetched_at
       FROM social_posts WHERE id = $1 AND (is_published = true OR $2)`,
      [req.params.id, drafts]
    );
    const post = rows[0];
    if (!post) return res.status(404).json({ error: 'Post no encontrado' });

    // Refrescar metadata solo si está vieja (>6h): sin esto, cada visita anónima
    // escribía la BD. YouTube se consulta siempre (caché de 6h en memoria) porque la
    // BD no guarda si la inserción está bloqueada, y se espera antes de responder.
    let embeddingBlocked = false;
    if (post.network === 'youtube') {
      const fresh = await fetchOembed('youtube', post.external_url).catch(() => null);
      if (fresh) {
        embeddingBlocked = fresh.blocked === true;
        if (isStale(post)) await saveMeta(req.params.id, fresh).catch(() => {});
        post.title = post.title || fresh.title;
        post.author_name = fresh.author_name || post.author_name;
        post.thumbnail_url = fresh.thumbnail_url || post.thumbnail_url;
      }
    } else if (isStale(post)) {
      refreshMeta(req.params.id, post);
    }
    post.author_name = publicAuthor(post.author_name);

    // El iframe nativo siempre se puede construir mientras la URL sea válida, salvo
    // que YouTube tenga la inserción bloqueada (mostraría "Error 153" adentro).
    const iframe = embeddingBlocked ? null : buildEmbedHtml(post.network, post.external_url, post.title);

    if (iframe) {
      return res.json({ embed_html: iframe, title: post.title, author_name: post.author_name });
    }

    // No se pudo construir (URL malformada para esta red). Devolvemos fallback
    // con thumbnail + link externo en vez de 500, para que el feed siempre renderice.
    res.json({
      embed_html: null,
      title: post.title,
      author_name: post.author_name,
      fallback: {
        thumbnail_url: post.thumbnail_url,
        external_url: post.network === 'drive' ? null : post.external_url,
      },
    });
  } catch (err) { next(err); }
}; }

// GET /api/public/social/:id/thumb — miniatura en webp servida desde nuestro dominio.
router.get('/public/social/:id/thumb', thumbLimiter, async (req, res, next) => {
  try {
    const share = req.query.og === '1';
    let image = null;
    if (/^\d{1,9}$/.test(req.params.id)) {
      const { rows } = await pool.query('SELECT thumbnail_url, external_url FROM social_posts WHERE id = $1 AND is_published = true', [req.params.id]);
      const thumbUrl = rows[0] && rows[0].thumbnail_url;
      if (thumbUrl) {
        const localId = localImageId(thumbUrl);
        if (localId) {
          const { rows: imgRows } = await pool.query('SELECT data FROM generated_images WHERE id = $1', [localId]);
          if (imgRows[0]) image = await (share ? toShareImage : toThumb)(sharp(imgRows[0].data));
        } else if (share) {
          // YouTube guarda además la versión grande; no todos los videos la tienen.
          const ytId = /\/\/i\.ytimg\.com\//.test(thumbUrl) && extractYouTubeId(rows[0].external_url);
          if (ytId) image = await cachedThumb(`https://i.ytimg.com/vi/${ytId}/maxresdefault.jpg`, toShareImage);
          if (!image) image = await cachedThumb(thumbUrl, toShareImage);
        } else {
          image = await cachedThumb(thumbUrl);
        }
      }
    }
    if (!image) return res.status(404).json({ error: 'Miniatura no disponible' });
    res.set('Cache-Control', 'public, max-age=86400');
    res.type(share ? 'image/jpeg' : 'image/webp').send(image);
  } catch (err) { next(err); }
});

// --- admin ---

// GET /api/admin/social — todos los posts, publicados o no.
router.get('/admin/social', requireAuth, requireRole('director', 'produccion'), async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `SELECT sp.id, sp.network, sp.external_url, sp.title, sp.author_name, sp.thumbnail_url,
              sp.is_published, sp.position, sp.orientation, sp.program, sp.episode_number, to_char(sp.aired_at, 'YYYY-MM-DD') AS aired_at,
              sp.created_at, sp.updated_at, sp.fetched_at,
              u.name AS created_by_name
       FROM social_posts sp LEFT JOIN users u ON u.id = sp.created_by
       ORDER BY sp.is_published DESC, sp.position ASC, sp.created_at DESC`
    );
    res.json(rows);
  } catch (err) { next(err); }
});

// --- admin: miniaturas personalizadas (subir, importar URL con anti-SSRF, generar plantilla) ---

// POST /api/admin/social/thumbnail/upload — sube imagen cruda (JPG/PNG/WebP/GIF/AVIF hasta 5 MB).
// El parser raw corre DESPUÉS de auth y solo para Content-Type de imagen (express.json lo ignora).
router.post(
  '/admin/social/thumbnail/upload',
  requireAuth,
  requireRole('director', 'produccion'),
  express.raw({ type: ['image/*', 'application/octet-stream'], limit: '5mb' }),
  async (req, res, next) => {
    try {
      if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
        return res.status(400).json({ error: 'Selecciona una imagen válida (JPG, PNG o WebP, máximo 5 MB).' });
      }
      const webp = await processUploadedImage(req.body);
      const thumbnail_url = await storeThumbnailImage(webp, 'social_thumb_upload');
      res.status(201).json({ thumbnail_url });
    } catch (err) {
      if (err.status) return res.status(err.status).json({ error: err.message });
      next(err);
    }
  }
);

// POST /api/admin/social/thumbnail/from-url — descarga una imagen externa validando
// DNS/IP pública en cada salto (anti-SSRF) y la guarda en generated_images como WebP.
router.post('/admin/social/thumbnail/from-url', requireAuth, requireRole('director', 'produccion'), async (req, res, next) => {
  try {
    const rawUrl = typeof (req.body && req.body.url) === 'string' ? req.body.url.trim() : '';
    if (!rawUrl || rawUrl.length > 1000) {
      return res.status(400).json({ error: 'Escribe una URL de imagen válida (https://…).' });
    }
    const webp = await fetchExternalImage(rawUrl);
    const thumbnail_url = await storeThumbnailImage(webp, 'social_thumb_url');
    res.status(201).json({ thumbnail_url });
  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.message });
    next(err);
  }
});

// POST /api/admin/social/thumbnail/generate — compone miniatura con identidad CREA /
// Tercer Tiempo (y # de episodio) sobre la captura del video o imagen actual.
router.post('/admin/social/thumbnail/generate', requireAuth, requireRole('director', 'produccion'), async (req, res, next) => {
  try {
    const body = req.body || {};
    const title = typeof body.title === 'string' ? body.title.trim().slice(0, 300) : '';
    const isTercerTiempo = body.program === 'tercer_tiempo';
    const rawEp = body.episode_number;
    let episodeNumber = null;
    if (rawEp != null && rawEp !== '') {
      const parsedEp = Number(rawEp);
      if (!Number.isInteger(parsedEp) || parsedEp < 1 || parsedEp > 9999) {
        return res.status(400).json({ error: 'El número de episodio debe estar entre 1 y 9999.' });
      }
      episodeNumber = parsedEp;
    }

    const rawVideoUrl = typeof body.video_url === 'string' ? extractVideoUrl(body.video_url) : '';
    let orientation = ORIENTATIONS.includes(body.orientation) ? body.orientation : null;
    if (!orientation && rawVideoUrl) {
      const net = detectNetwork(rawVideoUrl);
      orientation = (net === 'tiktok' || /\/(reel|reels|shorts)\//.test(rawVideoUrl)) ? 'vertical' : 'horizontal';
    }

    // Obtener fondo base (best-effort): 1) imagen actual si existe, 2) miniatura del enlace del video.
    let baseImageBuffer = null;
    const baseUrl = typeof body.base_url === 'string' ? body.base_url.trim() : '';
    if (baseUrl) {
      const localId = localImageId(baseUrl);
      if (localId) {
        const { rows } = await pool.query('SELECT data FROM generated_images WHERE id = $1', [localId]);
        if (rows[0]) baseImageBuffer = rows[0].data;
      } else if (isThumbUrl(baseUrl)) {
        baseImageBuffer = await downloadThumb(baseUrl).catch(() => null);
      }
    }
    if (!baseImageBuffer && rawVideoUrl) {
      const net = detectNetwork(rawVideoUrl);
      if (net) {
        const normUrl = net === 'drive' ? driveUrl(parseDriveUrl(rawVideoUrl), 'view') : rawVideoUrl;
        const meta = await fetchOembed(net, normUrl).catch(() => null);
        let providerThumb = meta && meta.thumbnail_url;
        if (!providerThumb && net === 'youtube') {
          const ytId = extractYouTubeId(normUrl);
          if (ytId) providerThumb = `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`;
        }
        if (providerThumb && isThumbUrl(providerThumb)) {
          baseImageBuffer = await downloadThumb(providerThumb).catch(() => null);
        }
      }
    }

    const webp = await generateThumbnail({
      title,
      isTercerTiempo,
      episodeNumber,
      orientation: orientation || 'horizontal',
      baseImageBuffer,
    });
    const thumbnail_url = await storeThumbnailImage(webp, 'social_thumb_generated');
    res.status(201).json({ thumbnail_url, used_base: Boolean(baseImageBuffer) });
  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.message });
    next(err);
  }
});

// POST /api/admin/social — agregar URL. Valida formato, detecta red, resuelve oEmbed.
// Si oEmbed falla (red caída), el post se guarda igual: el iframe no depende de oEmbed.
// Excepción: un archivo de Drive sin compartir se rechaza, nadie podría verlo.
const POST_BODY_MAX = 600;
const TITLE_REQUIRED = 'Este enlace no trae título. Escríbelo para poder publicar el video.';

function parseEpisodeNumber(raw) {
  if (raw == null || raw === '') return { ok: true, value: null };
  const n = typeof raw === 'number' ? raw : Number(String(raw).trim());
  if (!Number.isInteger(n) || n < 1 || n > 9999) return { ok: false };
  return { ok: true, value: n };
}

// AAAA-MM-DD que además exista en el calendario (Postgres rechazaría un 31 de febrero con 500).
function isDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + 'T00:00:00Z');
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

// Campos que el editor llena a mano; compartido por POST y PATCH.
function validateManualFields(body) {
  const fields = {};
  if (body.title != null && (typeof body.title !== 'string' || body.title.trim().length > 300)) fields.title = 'El título admite hasta 300 caracteres';
  if (body.orientation != null && !ORIENTATIONS.includes(body.orientation)) fields.orientation = 'Formato inválido (vertical u horizontal)';
  if (body.program != null && body.program !== '' && !PROGRAMS.includes(body.program)) fields.program = 'Programa inválido';
  if (body.aired_at != null && body.aired_at !== '' && !isDate(body.aired_at)) fields.aired_at = 'Fecha inválida (AAAA-MM-DD)';
  if (body.episode_number !== undefined && !parseEpisodeNumber(body.episode_number).ok) {
    fields.episode_number = 'El número de episodio debe ser un entero entre 1 y 9999';
  }
  if (body.thumbnail_url != null && body.thumbnail_url !== '') {
    const t = typeof body.thumbnail_url === 'string' ? body.thumbnail_url.trim() : '';
    if (!t || t.length > 1000 || (!localImageId(t) && !isThumbUrl(t))) {
      fields.thumbnail_url = 'Miniatura inválida. Súbela, impórtala desde URL o genérala desde el panel.';
    }
  }
  return Object.keys(fields).length ? fields : null;
}

router.post('/admin/social', requireAuth, requireRole('director', 'produccion'), async (req, res, next) => {
  try {
    const rawInput = (req.body && req.body.external_url) || '';
    const external_url = typeof rawInput === 'string' ? extractVideoUrl(rawInput) : rawInput;
    const { is_published, position } = req.body || {};
    if (typeof external_url !== 'string' || !URL_RE.test(external_url) || external_url.length > POST_BODY_MAX) {
      return res.status(400).json({ error: 'Datos inválidos', fields: { external_url: 'URL pública requerida (http/https), máximo ' + POST_BODY_MAX + ' caracteres' } });
    }
    const invalid = validateManualFields(req.body);
    if (invalid) return res.status(400).json({ error: 'Datos inválidos', fields: invalid });
    const published = is_published !== false;
    const pos = Number.isFinite(position) ? Math.max(0, parseInt(position, 10)) : 0;
    const ep = parseEpisodeNumber(req.body.episode_number).value;
    const customThumb = typeof req.body.thumbnail_url === 'string' ? req.body.thumbnail_url.trim() || null : null;

    const result = await insertSocialPost(external_url, {
      position: pos,
      published,
      createdBy: req.user.id,
      title: (req.body.title || '').trim() || null,
      orientation: req.body.orientation || null,
      program: req.body.program || null,
      episodeNumber: ep,
      airedAt: req.body.aired_at || null,
      thumbnailUrl: customThumb,
      requireTitle: published,
    });
    if (result.error === 'title_required') return res.status(400).json({ error: TITLE_REQUIRED, fields: { title: TITLE_REQUIRED } });
    if (result.error === 'unrecognized_network') {
      const msg = DRIVE_RE.test(external_url)
        ? 'Ese enlace de Drive no es de un archivo. Abre el video en Drive y copia su enlace, no el de la carpeta.'
        : 'URL no reconocida (soportamos Google Drive, TikTok, YouTube, Facebook e Instagram)';
      return res.status(400).json({ error: 'Datos inválidos', fields: { external_url: msg } });
    }
    if (result.error === 'drive_private') {
      return res.status(400).json({ error: 'Datos inválidos', fields: { external_url: 'Drive no deja ver este archivo sin cuenta. En Drive: Compartir → Acceso general → "Cualquier persona con el enlace", y vuelve a guardar.' } });
    }
    if (result.duplicate) return res.status(409).json({ error: 'Esta URL ya está agregada' });
    if (result.oembedFailed) {
      return res.status(201).json(Object.assign(result.row, { warning: 'oEmbed no respondió (el video se puede mostrar de todas formas).' }));
    }
    res.status(201).json(result.row);
  } catch (err) {
    next(err);
  }
});

// PATCH /api/admin/social/:id — publicar, mover, editar título/formato/miniatura/episodio, re-resolver embed.
router.patch('/admin/social/:id', requireAuth, requireRole('director', 'produccion'), async (req, res, next) => {
  try {
    const { rows: current } = await pool.query('SELECT * FROM social_posts WHERE id = $1', [req.params.id]);
    if (!current[0]) return res.status(404).json({ error: 'Post no encontrado' });
    const invalid = validateManualFields(req.body || {});
    if (invalid) return res.status(400).json({ error: 'Datos inválidos', fields: invalid });
    const sets = [];
    const params = [];
    let title = typeof req.body.title === 'string' ? req.body.title.trim() : current[0].title;
    // Publicar o vaciar el título exige que haya uno: el escrito o el del enlace. Mover o
    // marcar un video publicado antes de esta regla sigue funcionando sin título.
    const published = typeof req.body.is_published === 'boolean' ? req.body.is_published : current[0].is_published;
    if (!title && published && (typeof req.body.title === 'string' || req.body.is_published === true)) {
      const fresh = await fetchOembed(current[0].network, current[0].external_url).catch(() => ({}));
      title = (fresh.title || '').slice(0, 300);
      if (!title) return res.status(400).json({ error: TITLE_REQUIRED, fields: { title: TITLE_REQUIRED } });
    }
    if ((title || null) !== current[0].title || typeof req.body.title === 'string') {
      params.push(title || null); sets.push(`title = $${params.length}`);
    }
    if (req.body.orientation !== undefined) {
      params.push(req.body.orientation); sets.push(`orientation = $${params.length}`);
    }
    if (req.body.program !== undefined) {
      params.push(req.body.program || null); sets.push(`program = $${params.length}`);
    }
    if (req.body.aired_at !== undefined) {
      params.push(req.body.aired_at || null); sets.push(`aired_at = $${params.length}`);
    }
    if (req.body.episode_number !== undefined) {
      params.push(parseEpisodeNumber(req.body.episode_number).value); sets.push(`episode_number = $${params.length}`);
    }
    let thumbUpdated = false;
    let oldThumbToClean = null;
    if (req.body.thumbnail_url !== undefined) {
      let nextThumb = typeof req.body.thumbnail_url === 'string' ? req.body.thumbnail_url.trim() || null : null;
      // Si el editor quitó la miniatura personalizada, intentamos recuperar la del enlace.
      if (!nextThumb) {
        const fresh = await fetchOembed(current[0].network, current[0].external_url).catch(() => ({}));
        nextThumb = fresh.thumbnail_url || null;
        if (!nextThumb && current[0].network === 'youtube') {
          const ytId = extractYouTubeId(current[0].external_url);
          if (ytId) nextThumb = `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`;
        }
      }
      if (nextThumb !== current[0].thumbnail_url) {
        if (localImageId(current[0].thumbnail_url)) oldThumbToClean = current[0].thumbnail_url;
        params.push(nextThumb); sets.push(`thumbnail_url = $${params.length}`);
        thumbUpdated = true;
      }
    }
    if (typeof req.body.is_published === 'boolean') {
      params.push(req.body.is_published); sets.push(`is_published = $${params.length}`);
    }
    if (Number.isFinite(req.body.position)) {
      params.push(Math.max(0, parseInt(req.body.position, 10))); sets.push(`position = $${params.length}`);
    }
    if (req.body.refetch === true) {
      try {
        // fetchOembed() no devuelve embed_html (el iframe se construye on-demand en
        // GET /public/social/:id/embed); escribirlo aquí anulaba la columna en cada refetch.
        const fresh = await fetchOembed(current[0].network, current[0].external_url, { force: true });
        // Solo si falta: para recuperar el título original, el editor lo deja vacío.
        if (fresh.title && !title && typeof req.body.title !== 'string') { params.push(fresh.title.slice(0, 300)); sets.push(`title = $${params.length}`); }
        if (fresh.author_name) { params.push(fresh.author_name.slice(0, 200)); sets.push(`author_name = $${params.length}`); }
        // No pisar una miniatura subida/generada desde el panel.
        if (fresh.thumbnail_url && !thumbUpdated && !localImageId(current[0].thumbnail_url)) {
          params.push(fresh.thumbnail_url); sets.push(`thumbnail_url = $${params.length}`);
        }
        sets.push('fetched_at = now()');
      } catch (err) {
        return res.status(502).json({ error: 'oEmbed no respondió: ' + err.message });
      }
    }
    if (!sets.length) return res.status(400).json({ error: 'Nada que actualizar' });
    sets.push('updated_at = now()');
    params.push(req.params.id);
    const { rows } = await pool.query(
      `UPDATE social_posts SET ${sets.join(', ')} WHERE id = $${params.length} RETURNING ${POST_FIELDS}`,
      params
    );
    if (oldThumbToClean) await cleanupOrphanLocalThumb(oldThumbToClean);
    res.json(rows[0]);
  } catch (err) { next(err); }
});

// DELETE — solo director.
router.delete('/admin/social/:id', requireAuth, requireRole('director'), async (req, res, next) => {
  try {
    const { rows } = await pool.query('DELETE FROM social_posts WHERE id = $1 RETURNING id, thumbnail_url', [req.params.id]);
    if (!rows[0]) return res.status(404).json({ error: 'Post no encontrado' });
    if (rows[0].thumbnail_url) await cleanupOrphanLocalThumb(rows[0].thumbnail_url);
    res.status(204).end();
  } catch (err) { next(err); }
});

module.exports = router;
module.exports.insertSocialPost = insertSocialPost;
module.exports.parseDriveUrl = parseDriveUrl;
module.exports.PROGRAM_SLUGS = PROGRAM_SLUGS;
