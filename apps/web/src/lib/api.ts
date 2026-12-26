// Server-side fetch helper — reemplaza creaApi() de main.js. Corre en el
// servidor (frontmatter de página), no en el navegador: mismo proceso/contenedor
// que apps/api una vez montado en server.js (import() dinámico), loopback en dev.
const API_BASE = process.env.INTERNAL_API_BASE || 'http://localhost:3000';

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export async function creaApi<T>(path: string): Promise<T> {
  const res = await fetch(API_BASE + path);
  if (!res.ok) throw new ApiError(res.status, 'API respondió ' + res.status);
  return res.json() as Promise<T>;
}

// La mayoría de los bloques de datos de una página (relacionadas, patrocinados,
// "lo más leído"...) no son críticos: si fallan, la página igual debe renderizar
// con una lista vacía en vez de tirar un 500. Este helper es ese try/catch.
export async function creaApiSafe<T>(path: string, fallback: T): Promise<T> {
  try {
    return await creaApi<T>(path);
  } catch {
    return fallback;
  }
}

// Igual que creaApiSafe, pero para páginas que muestran un EmptyState de
// "detalle técnico" distinto de una lista genuinamente vacía — necesitan
// saber SI falló, no solo el valor de reemplazo.
export async function creaApiOrFail<T>(path: string, fallback: T): Promise<{ data: T; failed: boolean }> {
  try {
    return { data: await creaApi<T>(path), failed: false };
  } catch {
    return { data: fallback, failed: true };
  }
}

// Puerto de renderEstudioSponsors() (main.js): deriva las marcas activas a
// partir de las notas patrocinadas publicadas (no hay tabla de "clientes
// destacados" separada) — una fila por sponsor_name distinto.
export async function getSponsors(): Promise<Article[]> {
  try {
    const articles = await creaApi<Article[]>('/api/public/articles?sponsored=true&limit=50');
    const bySponsor = new Map<string, Article>();
    for (const a of articles) {
      const name = a.sponsor_name || 'CREA Contenidos';
      if (!bySponsor.has(name)) bySponsor.set(name, a);
    }
    return [...bySponsor.values()];
  } catch {
    return [];
  }
}

// `?pagina=N` de los listados. Todo lo que no sea un entero >= 1 es la primera;
// el tope evita pedirle a la BD un OFFSET absurdo.
export function pageNumber(url: URL): number {
  const raw = url.searchParams.get('pagina') ?? '';
  return /^\d+$/.test(raw) ? Math.min(Math.max(Number(raw), 1), 500) : 1;
}

const MAGAZINE_FORMATS: Record<string, string> = {
  comic: 'Cómic', magazine: 'Revista', revista: 'Revista', special: 'Especial', especial: 'Especial',
};

export function magazineFormat(format: string | null | undefined): string {
  return MAGAZINE_FORMATS[String(format || '').toLowerCase()] ?? 'Edición digital';
}

export const OFFLINE_STATE = {
  title: 'La redacción está teniendo un detalle técnico',
  body: 'No pudimos cargar las notas en este momento. Vuelve a intentarlo en unos minutos; seguimos trabajando desde Perote.',
};

export interface Article {
  slug: string;
  title: string;
  dek: string;
  section: string;
  author_name: string;
  cover_image_url: string | null;
  published_at: string;
  is_sponsored: boolean;
  sponsor_name: string | null;
  cover_caption?: string | null;
  body?: string;
}

export interface SocialPost {
  id: string;
  network: string;
  external_url: string;
  title: string | null;
  author_name: string | null;
  thumbnail_url: string | null;
  orientation: 'vertical' | 'horizontal' | null;
  program: 'tercer_tiempo' | 'wensis' | 'especiales' | 'cuentame' | null;
  episode_number?: number | null;
  aired_at?: string | null;
  created_at: string;
}

export interface Service {
  id: number;
  name: string;
  price_label: string;
  description: string;
  features: string[];
  cta_interest: string | null;
}

export interface SiteMetrics {
  monthly_reach_label: string;
  municipalities_count: number;
  tercer_tiempo_listeners_label: string;
  audience_age_18_24_pct: number;
  audience_age_25_44_pct: number;
  audience_age_45_plus_pct: number;
  updated_at: string;
}

export interface Author {
  author_name: string;
  article_count: number;
  sections: string[];
}

export interface StudioMagazinePage {
  order: number;
  title?: string;
  subtitle?: string;
  alt?: string;
  transcription?: string;
  imageId?: string | null;
  imageUrl?: string | null;
}

export interface StudioMagazine {
  slug: string;
  title: string;
  summary: string;
  route: string;
  format: string;
  cover_image_id: string | null;
  cover_image_url: string | null;
  page_count?: number;
  pages?: StudioMagazinePage[];
  published_at: string;
}
