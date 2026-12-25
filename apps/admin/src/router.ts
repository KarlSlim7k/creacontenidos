// CREA Panel Admin — render raíz y mapa de pantallas.
import { state, setRender, setRenderToasts, type Screen } from './store';
import { renderLogin, currentRoute } from './auth';
import { renderShell, renderToasts } from './shell';
import { renderDashboard } from './screens/dashboard';
import { renderIdeas } from './screens/ideas';
import { renderEditor } from './screens/editor';
import { renderAprobacion } from './screens/aprobacion';
import { renderComercial, renderLeads } from './screens/comercial';
import { renderMetricas } from './screens/metricas';
import { renderRadar } from './screens/radar';
import { renderPropuestas } from './screens/propuestas';
import { renderHermes, renderPipeline } from './screens/hermes';
import { renderProducciones, renderPublicadas } from './screens/producciones';
import { renderConfiguracion } from './screens/configuracion';
import { renderDenegado } from './screens/denegado';
import { navItemsAll } from './util';

const screenRenderers: Record<Exclude<Screen, 'login'>, () => string> = {
  dashboard: renderDashboard, ideas: renderIdeas, editor: renderEditor, aprobacion: renderAprobacion,
  comercial: renderComercial, leads: renderLeads, metricas: renderMetricas, radar: renderRadar, propuestas: renderPropuestas,
  producciones: renderProducciones, publicadas: renderPublicadas,
  hermes: renderHermes, pipeline: renderPipeline, denegado: renderDenegado, configuracion: renderConfiguracion,
};

export function renderToastStack() {
  document.getElementById('toasts')!.innerHTML = renderToasts();
}

interface FocusSnapshot { key: string | null; start: number | null; end: number | null; scroll: number; navScroll: number }

// Cómo volver a encontrar el elemento enfocado después de que innerHTML lo destruyó.
// El id solo existe en campos de formulario: los botones del panel no lo llevan, pero
// sí data-action (+ data-id), que sobrevive al repintado y los identifica igual.
function focusKeyOf(el: Element): string | null {
  if (el.id) return '#' + CSS.escape(el.id);
  const action = el.getAttribute('data-action');
  if (!action) return null;
  const id = el.getAttribute('data-id');
  // El tag es parte de la clave, no decoración: una fila clickable y el botón que
  // lleva dentro comparten data-action y data-id (RADAR, Editor), así que sin él
  // querySelector devolvía el <div> de la fila — que no acepta foco, y el foco se perdía.
  return el.tagName.toLowerCase() + `[data-action="${CSS.escape(action)}"]` + (id ? `[data-id="${CSS.escape(id)}"]` : '');
}

// Red de seguridad del re-render total: sin esto, cualquier setState mientras el
// encargado escribe le mueve el cursor al inicio del campo (o se lo quita). No
// sustituye a sincronizar el form al state — solo evita el salto visible.
function captureFocus(): FocusSnapshot {
  const el = document.activeElement as HTMLInputElement | HTMLTextAreaElement | null;
  const content = document.querySelector('.padmin-content');
  let start: number | null = null;
  let end: number | null = null;
  // selectionStart lanza InvalidStateError en input[type=email|number]: no todos
  // los tipos exponen selección, y ahí solo interesa recuperar el foco.
  try { start = el ? el.selectionStart : null; end = el ? el.selectionEnd : null; } catch { /* tipo sin selección */ }
  return { key: el ? focusKeyOf(el) : null, start, end, scroll: content ? content.scrollTop : 0, navScroll: document.querySelector('.padmin-nav')?.scrollTop || 0 };
}

function restoreFocus(snap: FocusSnapshot) {
  const content = document.querySelector('.padmin-content');
  if (content && snap.scroll) content.scrollTop = snap.scroll;
  const nav = document.querySelector('.padmin-nav');
  if (nav && snap.navScroll) nav.scrollTop = snap.navScroll;
  if (!snap.key) return;
  const el = document.querySelector(snap.key) as HTMLInputElement | HTMLTextAreaElement | null;
  if (!el) return;
  el.focus();
  if (snap.start != null) {
    try { el.setSelectionRange(snap.start, snap.end != null ? snap.end : snap.start); } catch { /* tipo sin selección */ }
  }
}

export const FOCUSABLE = 'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

// Foco de modales, centralizado: los 5 overlays comparten estructura, así que la
// regla vive aquí y no repetida en cada pantalla. Al abrir se recuerda quién tenía el
// foco (por focusKeyOf, porque el re-render destruye el nodo) y al cerrar se le
// devuelve — si no, cerrar un modal dejaba el foco en <body> y el teclado volvía
// al inicio de la página, lejos de la fila donde estaba trabajando.
let overlayWasOpen = false;
let focusReturnKey: string | null = null;

function manageOverlayFocus(previousFocusKey: string | null) {
  const overlays = document.querySelectorAll<HTMLElement>('.padmin-overlay');
  const overlay = overlays[overlays.length - 1];
  if (overlay) {
    if (!overlayWasOpen) { focusReturnKey = previousFocusKey; overlayWasOpen = true; }
    if (!overlay.contains(document.activeElement)) {
      const first = overlay.querySelector<HTMLElement>(FOCUSABLE);
      if (first) first.focus();
    }
    return;
  }
  if (overlayWasOpen) {
    overlayWasOpen = false;
    const back = focusReturnKey ? document.querySelector<HTMLElement>(focusReturnKey) : null;
    focusReturnKey = null;
    if (back) back.focus();
  }
}

// El repintado rehace los campos desde state. Lo escrito que aún no está en state se
// aparta y vuelve solo si el campo conserva su valor inicial: si el servidor o el
// estado trae un dato nuevo, gana el nuevo.
type Field = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

// Fuera: contraseñas y códigos 2FA, y el editor y Producciones, que ya viven en state
// (restaurarlos reviviría lo tecleado al restaurar una versión o descartar). Los de
// data-action guardan al cambiar: si el guardado falla, deben mostrar lo que hay en el servidor.
const KEEPABLE = ':is(input, select, textarea)[id]:not([data-action], [type="password"], [autocomplete$="password"], [type="file"], [id$="2fa-code"], [id^="tfa-"], [id^="editor-"], [id^="social-"])';

let shownRoute = '';
let shownForm = '';

// [valor actual, valor con el que se pintó]
function fieldValues(el: Field): [string | boolean, string | boolean] {
  if (el.type === 'checkbox') return [(el as HTMLInputElement).checked, (el as HTMLInputElement).defaultChecked];
  if ('options' in el) {
    const initial = Array.from(el.options).find((o) => o.defaultSelected) || el.options[0];
    return [el.value, initial ? initial.value : ''];
  }
  return [el.value, el.defaultValue];
}

// Nada se conserva al cambiar de pantalla o de pieza; lo de un <form>, tampoco si
// entre tanto se abrió, cerró o cambió de registro (state.form).
function captureTyped(app: HTMLElement, route: string) {
  if (route !== shownRoute) return [];
  const sameForm = shownForm === JSON.stringify(state.form);
  return Array.from(app.querySelectorAll<Field>(KEEPABLE)).flatMap((el) => {
    const [value, initial] = fieldValues(el);
    return value !== initial && (sameForm || !el.form) ? [{ id: el.id, value, initial }] : [];
  });
}

// Asignar value/checked no dispara eventos: nada se guarda ni se pide por restaurar.
function restoreTyped(fields: ReturnType<typeof captureTyped>) {
  for (const { id, value, initial } of fields) {
    const el = document.getElementById(id) as Field | null;
    if (!el || fieldValues(el)[1] !== initial) continue;
    if (typeof value === 'boolean') (el as HTMLInputElement).checked = value;
    else el.value = value;
  }
}

export function render() {
  const app = document.getElementById('app')!;
  const snap = captureFocus();
  const route = currentRoute();
  const typed = captureTyped(app, route);
  if (state.screen === 'login' || !state.user) {
    app.innerHTML = renderLogin();
  } else {
    const fn = screenRenderers[state.screen] || renderDashboard;
    app.innerHTML = renderShell(fn());
  }
  restoreTyped(typed);
  const name = state.screen === 'login' || !state.user ? 'Iniciar sesión' : navItemsAll.find((n) => n.id === state.screen)?.label || 'Sin acceso';
  document.title = `${name} · CREA Contenidos`;
  // Una pantalla nueva empieza arriba. En escritorio desplaza .padmin-content; en
  // teléfono, la ventana (?. porque el check de Node no tiene scrollTo).
  if (route !== shownRoute) {
    snap.scroll = 0;
    window.scrollTo?.(0, 0);
  }
  shownRoute = route;
  shownForm = JSON.stringify(state.form);
  restoreFocus(snap);
  manageOverlayFocus(snap.key);
  renderToastStack();
}

setRender(render);
setRenderToasts(renderToastStack);
