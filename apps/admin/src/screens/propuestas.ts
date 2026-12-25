// CREA Panel Admin — pantalla Propuestas IA.
import { state, type Proposal } from '../store';
import { esc, badge, loadingCard, errorCard, STATUS_LABEL, formatLabel } from '../util';
import { reasonSelectOptions, reasonLabel } from '../reasons';

function renderPropuestasRechazadas(): string {
  const rechazadas = state.data.proposalsByKey.rechazada;
  if (!rechazadas || !rechazadas.length || state.user!.role !== 'director') return '';
  return `<p class="padmin-section-title" style="margin-top:24px;">Rechazadas</p>
    <div class="padmin-card">${rechazadas.map((p: Proposal) => {
      const reason = reasonLabel(p.review_reason_code);
      return `<div class="padmin-row"><div><p class="padmin-row-title padmin-titular">${esc(p.title)}</p><p class="padmin-row-meta">${reason ? `<b>${esc(reason)}</b> · ` : ''}${esc(p.review_comment || '')}</p></div>
        <button type="button" class="padmin-btn-sm padmin-btn-danger-outline" data-action="delete-propuesta" data-id="${p.id}">Eliminar</button></div>`;
    }).join('')}</div>`;
}

export function renderPropuestas(): string {
  const proposals = state.data.proposalsByKey.propuesta;
  if (!proposals) return state.dataError ? errorCard({ message: state.dataError }) : loadingCard();
  return `<div>
    <h1 class="padmin-h1">Propuestas de contenido</h1>
    <p class="padmin-lede">Generadas a partir de temas detectados en RADAR. Aprobar pasa la pieza al Editor de nota.</p>
    <div class="padmin-propuestas-grid">${proposals.length ? proposals.map((p: Proposal) => {
      const isRejecting = state.propuestaRejecting === p.id;
      let body: string;
      if (isRejecting) {
        body = `<div><div class="padmin-field" style="margin-bottom:8px;"><label for="reject-code-${p.id}">Motivo del rechazo</label>
          <select id="reject-code-${p.id}">${reasonSelectOptions()}</select></div>
          <div class="padmin-field" style="margin-bottom:8px;"><textarea id="reject-reason-${p.id}" aria-label="Detalle del motivo del rechazo" placeholder="Describe el motivo con más detalle..." style="min-height:56px;"></textarea></div>
          <button type="button" class="padmin-btn-sm padmin-btn-danger" data-action="confirm-reject-propuesta" data-id="${p.id}">Confirmar rechazo</button></div>`;
      } else {
        body = `<div style="display:flex;gap:6px;">
          <button type="button" class="padmin-btn-sm" style="background:var(--brand);color:#fff;" data-action="approve-propuesta" data-id="${p.id}">Aprobar</button>
          <button type="button" class="padmin-btn-sm padmin-btn-danger-outline" data-action="start-reject-propuesta" data-id="${p.id}">Rechazar</button>
        </div>`;
      }
      return `<div class="padmin-propuesta-card">
        <div style="display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin:0 0 10px;">
          <span style="font-size:10px;font-weight:600;color:var(--accent-text);background:var(--accent-soft);padding:3px 8px;border-radius:4px;">${esc(formatLabel(p.format))}</span>
          ${STATUS_LABEL['sens_' + p.sensibilidad] ? badge('sens_' + p.sensibilidad) : ''}
        </div>
        <p class="padmin-titular" style="font-size:13px;color:var(--text);margin:0 0 10px;">${esc(p.title)}</p>
        <p style="font-size:12px;color:var(--text-2);margin:0 0 16px;line-height:1.4;">${esc(p.angulo || '')}</p>
        ${body}
      </div>`;
    }).join('') : '<p class="padmin-lede">Sin propuestas pendientes de decisión.</p>'}</div>
    ${renderPropuestasRechazadas()}
  </div>`;
}
