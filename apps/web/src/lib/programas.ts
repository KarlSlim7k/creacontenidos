// Programas de Producciones: nombre, URL y orden en la página. Los slugs se repiten
// en apps/api/src/modules/social (sitemap).
import type { SocialPost } from './api';
import { fechaLarga } from './format';

export interface Programa {
  key: string;
  slug: string;
  name: string;
  description?: string;
}

export const PROGRAMAS: Programa[] = [
  { key: 'tercer_tiempo', slug: 'tercer-tiempo', name: 'Tercer Tiempo', description: 'Deportes y comunidad, en vivo.' },
  { key: 'wensis', slug: 'cuentos-de-wensis', name: 'Cuentos de Wensis' },
  { key: 'especiales', slug: 'especiales', name: 'Especiales', description: 'Finales y transmisiones especiales.' },
  { key: 'cuentame', slug: 'cuentame-de-perote', name: 'Cuéntame de Perote' },
  { key: 'none', slug: 'mas-videos', name: 'Más videos' },
];

export function programaDe(key: string | null): Programa {
  return PROGRAMAS.find((p) => p.key === (key || 'none')) || PROGRAMAS[PROGRAMAS.length - 1];
}

export function programaHref(programa: Programa): string {
  return `/producciones/${programa.slug}`;
}

export function videoHref(id: string | number): string {
  return `/producciones/video/${id}`;
}

// Solo la fecha de transmisión: la de alta no lo es. Al mediodía UTC no cambia de día en México.
export function airDate(post: SocialPost): string | null {
  return post.aired_at ? fechaLarga(`${post.aired_at}T12:00:00Z`) : null;
}

// Facebook corta algunos títulos a media palabra ("C… See more"): mejor decir qué es y de cuándo.
export function hasTitle(post: SocialPost): boolean {
  const clean = (post.title || '').trim();
  return clean !== '' && !/(…|\.\.\.) ?see more$/i.test(clean);
}

export function videoTitle(post: SocialPost): string {
  if (hasTitle(post)) return post.title!.replace(/\s+/g, ' ').trim();
  const name = post.program ? programaDe(post.program).name : 'Producción CREA';
  return [name, airDate(post)].filter(Boolean).join(' · ');
}
