// Markdown mínimo para el cuerpo de la nota. Devuelve datos, nunca HTML:
// ArticleBody.astro los pinta con plantillas que escapan solas.
// ponytail: sin tablas, código, listas anidadas ni escapes con "\". Si hacen
// falta, cambiar a una librería de Markdown con saneado.

export type Inline =
  | string
  | { type: 'strong' | 'em'; children: Inline[] }
  | { type: 'link'; href: string; children: Inline[] };

export interface Video {
  type: 'video';
  provider: 'YouTube' | 'Google Drive';
  src: string; // reproductor
  url: string; // original
  vertical: boolean;
}

export type Block =
  | { type: 'p'; children: Inline[] }
  | { type: 'heading'; level: 2 | 3; children: Inline[] }
  | { type: 'list'; ordered: boolean; start: number; items: Inline[][] }
  | { type: 'quote'; paragraphs: Inline[][] }
  | { type: 'image'; src: string; caption: string }
  | Video;

const BASE = 'https://interna.invalid';

// Ruta del mismo sitio, ya normalizada; null si sale de él (//otro, /\otro).
function internalPath(url: string): string | null {
  if (!url.startsWith('/')) return null;
  try {
    const parsed = new URL(url, BASE);
    return parsed.origin === BASE ? parsed.pathname : null;
  } catch {
    return null;
  }
}

const safeHref = (href: string) => /^(https?:\/\/|mailto:)/i.test(href) || internalPath(href) !== null;

// Solo imágenes subidas al sitio: una externa conectaría al lector con terceros
// al abrir la nota (queda como enlace). Sin query: el ancho lo pone ArticleBody.
function imagePath(src: string): string | null {
  const path = internalPath(src);
  return path?.startsWith('/api/public/images/') ? path : null;
}

// [texto](url) | **negritas** | *cursivas*. Los asteriscos deben ir pegados al
// texto, así "3 * 4 * 5" se queda como está.
const INLINE = /!?\[((?:[^[\]]|\[[^[\]]*\])+)\]\(((?:[^\s()]|\([^\s()]*\))+)\)|\*\*(?=\S)([\s\S]*?\S)\*\*(?!\*)|(?<![\p{L}\p{N}*])\*(?![\s*])((?:\*\*[^*]+\*\*|[^*])+?)(?<!\s)\*(?![\p{L}\p{N}*])/gu;

function inline(text: string): Inline[] {
  const out: Inline[] = [];
  let at = 0;
  for (const m of text.matchAll(INLINE)) {
    const [raw, label, href, strong, em] = m;
    if (href && !safeHref(href)) continue; // se queda como texto
    if (m.index > at) out.push(text.slice(at, m.index));
    out.push(
      href ? { type: 'link', href, children: inline(label) }
        : strong ? { type: 'strong', children: inline(strong) }
          : { type: 'em', children: inline(em) },
    );
    at = m.index + raw.length;
  }
  if (at < text.length) out.push(text.slice(at));
  return out;
}

function video(line: string): Video | null {
  if (!/^https?:\/\/\S+$/i.test(line)) return null;
  let url: URL;
  try {
    url = new URL(line);
  } catch {
    return null;
  }
  const host = url.hostname.replace(/^(www|m)\./, '');
  const path = url.pathname;

  if (host === 'youtube.com' || host === 'youtu.be') {
    const id = host === 'youtu.be' ? path.split('/')[1]
      : path === '/watch' ? url.searchParams.get('v')
        : path.match(/^\/(?:shorts|live|embed)\/([^/]+)/)?.[1];
    if (!id || !/^[\w-]{11}$/.test(id)) return null;
    return { type: 'video', provider: 'YouTube', src: `https://www.youtube.com/embed/${id}?rel=0`, url: line, vertical: path.startsWith('/shorts/') };
  }

  if (host === 'drive.google.com') {
    const id = path.match(/^\/file\/(?:u\/\d+\/)?d\/([^/]+)/)?.[1]
      ?? (path === '/open' || path === '/uc' ? url.searchParams.get('id') : null);
    if (!id || !/^[\w-]{20,}$/.test(id)) return null;
    // resourcekey: los archivos compartidos antes de sep-2021 no abren sin él.
    const key = url.searchParams.get('resourcekey');
    const query = key && /^[\w-]+$/.test(key) ? `?resourcekey=${key}` : '';
    return { type: 'video', provider: 'Google Drive', src: `https://drive.google.com/file/d/${id}/preview${query}`, url: line, vertical: false };
  }

  return null;
}

const HEADING = /^(#{1,6})\s+(.+)$/;
const IMAGE = /^!\[((?:[^[\]]|\[[^[\]]*\])*)\]\((\S+)\)$/;
const LIST_ITEM = /^(?:-|(\d{1,3})\.)\s+(.+)$/;

export function parseMarkdown(body: string): Block[] {
  const lines = body.replace(/\r\n?/g, '\n').split('\n');
  const blocks: Block[] = [];
  let para: string[] = [];
  const flush = () => {
    if (para.length) blocks.push({ type: 'p', children: inline(para.join('\n')) });
    para = [];
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    let m: RegExpMatchArray | null;
    let v: Video | null;
    let src: string | null;

    if (!line) {
      flush();
    } else if ((m = line.match(HEADING))) {
      flush();
      // "#" cuenta como h2: el único h1 es el título de la nota.
      blocks.push({ type: 'heading', level: m[1].length < 3 ? 2 : 3, children: inline(m[2]) });
    } else if ((m = line.match(IMAGE)) && (src = imagePath(m[2]))) {
      flush();
      blocks.push({ type: 'image', src, caption: m[1].trim() });
    } else if ((v = video(line))) {
      flush();
      blocks.push(v);
    } else if (line.startsWith('>')) {
      flush();
      const quoted = [line];
      while (lines[i + 1]?.trim().startsWith('>')) quoted.push(lines[++i].trim());
      const paragraphs = quoted.map((l) => l.replace(/^>\s?/, '')).join('\n')
        .split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean).map(inline);
      if (paragraphs.length) blocks.push({ type: 'quote', paragraphs });
    } else if ((m = line.match(LIST_ITEM)) && (!m[1] || m[1] === '1' || !para.length)) {
      // A media frase solo "1." abre lista numerada ("...en\n12. Después...").
      flush();
      let item = m[2];
      while (/^\s+\S/.test(lines[i + 1] ?? '') && !LIST_ITEM.test(lines[i + 1].trim())) item += '\n' + lines[++i].trim();
      const ordered = m[1] !== undefined;
      const last = blocks.at(-1);
      if (last?.type === 'list' && last.ordered === ordered) last.items.push(inline(item));
      else blocks.push({ type: 'list', ordered, start: Number(m[1] ?? 1), items: [inline(item)] });
    } else {
      para.push(line);
    }
  }
  flush();
  return blocks;
}
