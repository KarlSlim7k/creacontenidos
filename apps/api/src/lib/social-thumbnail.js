// Procesamiento y generación de miniaturas para Producciones CREA.
// Reutiliza sharp (ya instalado) y guarda WebP en generated_images: el sitio
// público nunca toca URLs externas arbitrarias (cumple /privacidad y evita SSRF).
const dns = require('node:dns').promises;
const net = require('node:net');
const sharp = require('sharp');

const MAX_BYTES = 5 * 1024 * 1024;
const MAX_PIXELS = 25e6;
const ALLOWED_FORMATS = new Set(['jpeg', 'png', 'webp', 'gif', 'heif', 'avif']);
const FETCH_TIMEOUT_MS = 8000;

function isPrivateIpv4(ip) {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT 100.64.0.0/10
  if (a === 169 && b === 254) return true; // link-local / metadata cloud
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 192 && b === 0 && parts[2] === 0) return true;
  if (a === 198 && (b === 18 || b === 19)) return true; // benchmark
  if (a >= 224) return true; // multicast + reserved
  return false;
}

function isPrivateIp(ip) {
  const version = net.isIP(ip);
  if (version === 4) return isPrivateIpv4(ip);
  if (version !== 6) return true;
  const lower = ip.toLowerCase();
  if (lower === '::' || lower === '::1') return true;
  // IPv4-mapped IPv6 (::ffff:127.0.0.1 o ::ffff:7f00:1)
  if (lower.startsWith('::ffff:')) {
    const rest = lower.slice(7);
    if (net.isIPv4(rest)) return isPrivateIpv4(rest);
    const hex = rest.match(/^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
    if (hex) {
      const hi = parseInt(hex[1], 16);
      const lo = parseInt(hex[2], 16);
      return isPrivateIpv4(`${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`);
    }
    return true;
  }
  const firstHextet = parseInt(lower.split(':')[0] || '0', 16);
  if (Number.isNaN(firstHextet)) return true;
  if ((firstHextet & 0xfe00) === 0xfc00) return true; // fc00::/7 ULA
  if ((firstHextet & 0xffc0) === 0xfe80) return true; // fe80::/10 link-local
  if ((firstHextet & 0xff00) === 0xff00) return true; // ff00::/8 multicast
  return false;
}

// Verifica URL pública + resolución DNS en cada salto para bloquear SSRF
// (localhost, RFC1918, metadata 169.254.169.254, IPv6 ULA).
async function assertSafeExternalUrl(rawUrl) {
  let u;
  try { u = new URL(rawUrl); } catch {
    throw Object.assign(new Error('URL de imagen inválida'), { status: 400 });
  }
  if (!['https:', 'http:'].includes(u.protocol)) {
    throw Object.assign(new Error('La URL debe empezar con https:// o http://'), { status: 400 });
  }
  if (u.username || u.password) {
    throw Object.assign(new Error('La URL no puede incluir credenciales'), { status: 400 });
  }
  if (u.port && !['80', '443'].includes(u.port)) {
    throw Object.assign(new Error('Puerto no permitido en URL de imagen'), { status: 400 });
  }
  const host = u.hostname.replace(/^\[|\]$/g, '');
  if (!host || host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) {
    throw Object.assign(new Error('Host de imagen no permitido'), { status: 400 });
  }
  if (net.isIP(host)) {
    if (isPrivateIp(host)) throw Object.assign(new Error('Host de imagen no permitido'), { status: 400 });
    return u.href;
  }
  let records;
  try {
    records = await dns.lookup(host, { all: true, verbatim: true });
  } catch {
    throw Object.assign(new Error('No se pudo resolver el host de la imagen'), { status: 400 });
  }
  if (!records.length || records.some((r) => isPrivateIp(r.address))) {
    throw Object.assign(new Error('Host de imagen no permitido'), { status: 400 });
  }
  return u.href;
}

async function processUploadedImage(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw Object.assign(new Error('Archivo de imagen vacío'), { status: 400 });
  }
  if (buffer.length > MAX_BYTES) {
    throw Object.assign(new Error('La imagen supera el límite de 5 MB'), { status: 400 });
  }
  try {
    const img = sharp(buffer, { limitInputPixels: MAX_PIXELS });
    const meta = await img.metadata();
    if (!ALLOWED_FORMATS.has(meta.format)) {
      throw Object.assign(new Error('Formato no soportado. Usa JPG, PNG o WebP.'), { status: 400 });
    }
    return await img
      .rotate()
      .resize({ width: 1280, height: 1280, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 84 })
      .toBuffer();
  } catch (err) {
    if (err.status) throw err;
    throw Object.assign(new Error('No se pudo leer la imagen. Verifica que sea JPG, PNG o WebP válido.'), { status: 400 });
  }
}

async function fetchExternalImage(rawUrl) {
  const signal = AbortSignal.timeout(FETCH_TIMEOUT_MS);
  let url = rawUrl;
  for (let hop = 0; hop <= 3; hop += 1) {
    const safeUrl = await assertSafeExternalUrl(url);
    let res;
    try {
      res = await fetch(safeUrl, {
        redirect: 'manual',
        signal,
        headers: { 'User-Agent': 'CREA-Contenidos/1.0' },
      });
    } catch {
      throw Object.assign(new Error('No se pudo descargar la imagen desde esa URL'), { status: 502 });
    }
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get('location');
      if (!loc) throw Object.assign(new Error('Redirección inválida en la imagen'), { status: 502 });
      url = new URL(loc, safeUrl).href;
      continue;
    }
    if (!res.ok) {
      throw Object.assign(new Error(`La URL de imagen respondió ${res.status}`), { status: 502 });
    }
    const chunks = [];
    let size = 0;
    for await (const chunk of res.body) {
      size += chunk.length;
      if (size > MAX_BYTES) throw Object.assign(new Error('La imagen supera el límite de 5 MB'), { status: 400 });
      chunks.push(chunk);
    }
    return processUploadedImage(Buffer.concat(chunks));
  }
  throw Object.assign(new Error('Demasiadas redirecciones al descargar la imagen'), { status: 502 });
}

function escXml(str) {
  return String(str == null ? '' : str).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;',
  }[c]));
}

function wrapLines(text, maxChars, maxLines) {
  const words = String(text || '').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  if (!words.length) return [];
  const lines = [];
  let current = '';
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length <= maxChars) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word.length > maxChars ? word.slice(0, maxChars - 1) + '…' : word;
      if (lines.length === maxLines - 1) break;
    }
  }
  if (current && lines.length < maxLines) lines.push(current);
  // Si quedaron palabras fuera, cerrar la última línea con puntos suspensivos.
  const usedWords = lines.join(' ').split(' ').length;
  if (usedWords < words.length && lines.length) {
    const last = lines[lines.length - 1];
    lines[lines.length - 1] = last.length >= maxChars ? last.slice(0, maxChars - 1) + '…' : `${last}…`;
  }
  return lines;
}

// Genera portada 16:9 (1280×720) o 9:16 (720×1280) con identidad editorial CREA /
// Tercer Tiempo. Si recibe baseImageBuffer (captura del video o foto subida), la
// usa de fondo con degradado oscuro para asegurar contraste AA en el texto.
async function generateThumbnail({ title = '', isTercerTiempo = false, episodeNumber = null, orientation = 'horizontal', baseImageBuffer = null } = {}) {
  const vertical = orientation === 'vertical';
  const width = vertical ? 720 : 1280;
  const height = vertical ? 1280 : 720;
  const pad = vertical ? 52 : 68;
  const hasBase = Buffer.isBuffer(baseImageBuffer) && baseImageBuffer.length > 0;

  const displayTitle = String(title || '').trim() || (isTercerTiempo ? 'Tercer Tiempo' : 'Producción CREA');
  const maxChars = vertical ? 19 : 28;
  const lines = wrapLines(displayTitle, maxChars, 3);
  const titleSize = vertical
    ? (lines.length >= 3 ? 46 : 54)
    : (lines.length >= 3 ? 52 : 62);
  const lineHeight = Math.round(titleSize * 1.18);

  const accent = isTercerTiempo ? '#E89A3C' : '#7CB084';
  const badgeBg = isTercerTiempo ? '#C77D2E' : '#2F5233';
  const badgeLabel = isTercerTiempo ? 'TERCER TIEMPO' : 'PRODUCCIÓN CREA';
  const epLabel = episodeNumber ? `EP. ${episodeNumber}` : '';
  const footerText = isTercerTiempo
    ? 'PROGRAMA PROPIO · CREA CONTENIDOS'
    : 'CREA CONTENIDOS · PEROTE, VERACRUZ';

  // Ancho aproximado de las pastillas + centrado horizontal para que no dependa del kerning.
  const pillH = 44;
  const pill1W = Math.round(badgeLabel.length * 14 + 36);
  const pill2W = epLabel ? Math.round(epLabel.length * 13 + 30) : 0;

  const footerY = height - pad;
  const titleBottomY = footerY - 46;
  const titleStartY = titleBottomY - (lines.length - 1) * lineHeight;

  const bgLayer = hasBase
    ? `<rect width="${width}" height="${height}" fill="url(#scrim)"/>`
    : `<rect width="${width}" height="${height}" fill="url(#brandBg)"/>
       <circle cx="${Math.round(width * 0.88)}" cy="${Math.round(height * 0.18)}" r="${vertical ? 260 : 320}" fill="${accent}" opacity="0.12"/>
       <circle cx="${Math.round(width * 0.12)}" cy="${Math.round(height * 0.92)}" r="${vertical ? 220 : 280}" fill="#7CB084" opacity="0.10"/>`;

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <defs>
    <linearGradient id="brandBg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#121A15"/>
      <stop offset="55%" stop-color="#1C2E20"/>
      <stop offset="100%" stop-color="#27422B"/>
    </linearGradient>
    <linearGradient id="scrim" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#121A15" stop-opacity="0.58"/>
      <stop offset="40%" stop-color="#121A15" stop-opacity="0.22"/>
      <stop offset="72%" stop-color="#121A15" stop-opacity="0.72"/>
      <stop offset="100%" stop-color="#121A15" stop-opacity="0.93"/>
    </linearGradient>
  </defs>
  ${bgLayer}
  <!-- Barra superior de acento -->
  <rect x="0" y="0" width="${width}" height="10" fill="${accent}"/>

  <!-- Pastilla de programa -->
  <rect x="${pad}" y="${pad}" width="${pill1W}" height="${pillH}" rx="8" fill="${badgeBg}"/>
  <text x="${pad + Math.round(pill1W / 2)}" y="${pad + 29}" text-anchor="middle" fill="#FFFFFF" font-family="DejaVu Sans, Arial, Helvetica, sans-serif" font-size="20" font-weight="700" letter-spacing="1.4">${escXml(badgeLabel)}</text>

  ${epLabel ? `
  <!-- Pastilla de episodio -->
  <rect x="${pad + pill1W + 14}" y="${pad}" width="${pill2W}" height="${pillH}" rx="8" fill="#121A15" fill-opacity="0.82" stroke="${accent}" stroke-width="2"/>
  <text x="${pad + pill1W + 14 + Math.round(pill2W / 2)}" y="${pad + 29}" text-anchor="middle" fill="#F2EFE6" font-family="DejaVu Sans, Arial, Helvetica, sans-serif" font-size="20" font-weight="700" letter-spacing="1.2">${escXml(epLabel)}</text>
  ` : ''}

  <!-- Línea vertical de acento junto al titular -->
  <rect x="${pad}" y="${titleStartY - titleSize + 8}" width="8" height="${Math.max(titleSize, (lines.length - 1) * lineHeight + titleSize)}" rx="4" fill="${accent}"/>

  <!-- Titular -->
  ${lines.map((line, i) => `
  <text x="${pad + 26}" y="${titleStartY + i * lineHeight}" fill="#FFFFFF" font-family="DejaVu Sans, Arial, Helvetica, sans-serif" font-size="${titleSize}" font-weight="700">${escXml(line)}</text>
  `).join('')}

  <!-- Pie editorial -->
  <text x="${pad + 26}" y="${footerY}" fill="#E2DFD3" font-family="DejaVu Sans, Arial, Helvetica, sans-serif" font-size="18" font-weight="600" letter-spacing="1.6" opacity="0.92">${escXml(footerText)}</text>
</svg>`;

  const svgBuf = Buffer.from(svg);
  if (hasBase) {
    return sharp(baseImageBuffer, { limitInputPixels: MAX_PIXELS })
      .rotate()
      .resize({ width, height, fit: 'cover', position: 'attention' })
      .composite([{ input: svgBuf, top: 0, left: 0 }])
      .webp({ quality: 84 })
      .toBuffer();
  }
  return sharp(svgBuf).webp({ quality: 84 }).toBuffer();
}

module.exports = {
  isPrivateIp,
  assertSafeExternalUrl,
  processUploadedImage,
  fetchExternalImage,
  generateThumbnail,
};
