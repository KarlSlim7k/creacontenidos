// Destinos del sitio editorial: menú de escritorio, menú móvil, pie de página y 404.
import { SECTIONS } from '../../lib/sections';
import { seccionHref } from '../../lib/format';

export const NAV_LINKS = [
  ...SECTIONS.map((s) => ({ href: seccionHref(s), label: s as string })),
  { href: '/producciones', label: 'Producciones' },
  { href: '/revistas', label: 'Revistas' },
  { href: '/comunidad', label: 'Comunidad' },
];

export function ariaCurrent(pathname: string, href: string): 'page' | undefined {
  try {
    const path = decodeURIComponent(pathname).replace(/\/$/, '');
    // Las páginas de programa y de video siguen siendo Producciones.
    return path === decodeURIComponent(href) || (href === '/producciones' && path.startsWith('/producciones/')) ? 'page' : undefined;
  } catch {
    return undefined; // URL mal codificada (la 404 también pinta el menú)
  }
}
