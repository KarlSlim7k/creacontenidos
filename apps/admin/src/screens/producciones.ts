// CREA Panel Admin — pantallas Producciones (social embeds) y Publicadas.
import { state, type SocialPost, type Proposal, type StudioMagazineItem } from '../store';
import { esc, loadingCard, errorCard, relativeTime, badge, paginateRows, renderPager, safeHttpUrl, detectNetwork, NETWORK_LABELS, PROGRAM_LABELS, capitalize } from '../util';
import { icon, type IconName } from '../icons';

const NETWORK_COLORS: Record<string, { color: string; iconName: IconName }> = {
  drive: { color: '#1A73E8', iconName: 'film' },
  tiktok: { color: '#EE1D52', iconName: 'tiktok' },
  youtube: { color: '#FF0000', iconName: 'youtube' },
  facebook: { color: '#1877F2', iconName: 'facebook' },
  instagram: { color: '#E4405F', iconName: 'instagram' },
};

export function renderProducciones(): string {
  const posts = state.data.socialPosts;
  if (!posts) return state.dataError ? errorCard({ message: state.dataError }) : loadingCard();

  const netFilter = state.produccionesNetwork || 'todas';
  const statusFilter = state.produccionesStatus || 'todos';
  const search = (state.produccionesSearch || '').trim().toLowerCase();

  const filtered = posts.filter((p: SocialPost) => {
    if (netFilter !== 'todas' && p.network !== netFilter) return false;
    if (statusFilter === 'publicados' && !p.is_published) return false;
    if (statusFilter === 'borradores' && p.is_published) return false;
    if (search) {
      const matchTitle = (p.title || '').toLowerCase().includes(search);
      const matchAuthor = (p.author_name || '').toLowerCase().includes(search);
      const matchUrl = (p.external_url || '').toLowerCase().includes(search);
      if (!matchTitle && !matchAuthor && !matchUrl) return false;
    }
    return true;
  });

  const { pageItems, page, totalPages } = paginateRows(filtered, state.produccionesPage);
  const totalPublished = posts.filter((p: SocialPost) => p.is_published).length;
  const totalDrafts = posts.length - totalPublished;

  const networks = [
    { id: 'todas', label: 'Todos los orígenes' },
    ...Object.entries(NETWORK_LABELS).map(([id, label]) => ({ id, label })),
  ];

  const statuses = [
    { id: 'todos', label: 'Todos' },
    { id: 'publicados', label: `Publicados (${totalPublished})` },
    { id: 'borradores', label: `Borradores (${totalDrafts})` },
  ];

  return `<div>
    <div style="display:flex;justify-content:space-between;align-items:flex-start;flex-wrap:wrap;gap:12px;margin-bottom:12px;">
      <div>
        <h1 class="padmin-h1" style="margin-bottom:4px;">Producciones CREA</h1>
        <p class="padmin-lede" style="margin:0;">Videos de Google Drive y redes visibles en <code>/producciones</code>.</p>
      </div>
      <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
        <button type="button" class="padmin-btn padmin-btn-brand padmin-btn-sm" data-action="open-social-form">${icon('plus', { size: 12, style: 'vertical-align:-1px;margin-right:4px;' })} Agregar video</button>
      </div>
    </div>

    <!-- Barra de resumen métrico -->
    <div class="padmin-pipeline-metrics-bar">
      <div class="padmin-pipeline-metric-item">
        <span class="padmin-pipeline-metric-label">Total de videos</span>
        <span class="padmin-pipeline-metric-value">${posts.length}</span>
      </div>
      <div class="padmin-pipeline-metric-item">
        <span class="padmin-pipeline-metric-label">Publicados en el sitio</span>
        <span class="padmin-pipeline-metric-value" style="color:var(--brand);">${totalPublished}</span>
      </div>
      <div class="padmin-pipeline-metric-item">
        <span class="padmin-pipeline-metric-label">Borradores</span>
        <span class="padmin-pipeline-metric-value" style="color:var(--text-mute);">${totalDrafts}</span>
      </div>
      <div class="padmin-pipeline-metric-item">
        <span class="padmin-pipeline-metric-label">Por origen</span>
        <span class="padmin-pipeline-metric-value" style="font-size:13px;font-weight:500;">
${Object.entries(NETWORK_LABELS).map(([id, label]) => `${label} (${posts.filter((p: SocialPost) => p.network === id).length})`).join(' · ')}
        </span>
      </div>
    </div>

    <!-- Barra de filtros y búsqueda -->
    <div class="padmin-card padmin-pipeline-action-bar" style="margin-bottom:16px;">
      <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
        <span style="font-size:11px;font-weight:600;color:var(--text-mute);margin-right:4px;">Origen:</span>
        ${networks.map((n) => {
          const active = netFilter === n.id;
          return `<button type="button" class="padmin-chip${active ? ' active' : ''}" aria-pressed="${active}" data-action="set-producciones-network" data-value="${n.id}">${esc(n.label)}</button>`;
        }).join('')}
      </div>

      <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
        <span style="font-size:11px;font-weight:600;color:var(--text-mute);margin-right:4px;">Estado:</span>
        ${statuses.map((s) => {
          const active = statusFilter === s.id;
          return `<button type="button" class="padmin-chip${active ? ' active' : ''}" aria-pressed="${active}" data-action="set-producciones-status" data-value="${s.id}">${esc(s.label)}</button>`;
        }).join('')}
      </div>

      <div style="display:flex;align-items:center;gap:6px;flex:1;max-width:320px;min-width:200px;">
        <input id="producciones-search-input" class="padmin-search" type="search" aria-label="Buscar videos" placeholder="Buscar por título, autor o URL…" value="${esc(state.produccionesSearch || '')}">
        ${state.produccionesSearch ? `<button type="button" class="padmin-btn-sm padmin-btn-outline" data-action="clear-producciones-search" aria-label="Borrar búsqueda" style="padding:4px 8px;">&times;</button>` : ''}
      </div>
    </div>

    <!-- Listado de producciones -->
    <div class="padmin-card">
      <div class="padmin-table-head padmin-cols-social">
        <span>Mini</span>
        <span>Origen</span>
        <span>Título / autor</span>
        <span style="text-align:center;">Orden</span>
        <span>Estado</span>
        <span style="text-align:right;">Acciones</span>
      </div>

      ${filtered.length ? pageItems.map((p: SocialPost) => {
        const netConf = NETWORK_COLORS[p.network] || { color: 'var(--brand)', iconName: 'film' as IconName };
        const safeExt = safeHttpUrl(p.external_url);

        return `<div class="padmin-table-row padmin-cols-social">
          <div style="position:relative;cursor:pointer;" data-action="open-preview-social" data-id="${p.id}" title="Clic para previsualizar">
            ${safeHttpUrl(p.thumbnail_url)
              ? `<img src="${esc(safeHttpUrl(p.thumbnail_url))}" alt="" style="width:44px;height:44px;object-fit:cover;border-radius:6px;background:var(--line-soft);border:0.5px solid var(--line-soft);" data-image-error="hide">`
              : `<div style="width:44px;height:44px;background:var(--line-soft);border-radius:6px;display:flex;align-items:center;justify-content:center;color:var(--text-mute);">${icon(netConf.iconName, { size: 18 })}</div>`}
          </div>

          <div>
            <span class="padmin-badge" style="background:var(--bg-soft);color:var(--text);font-weight:600;font-size:11px;display:inline-flex;align-items:center;gap:4px;">
              <span style="color:${netConf.color};display:inline-flex;">${icon(netConf.iconName, { size: 12 })}</span> ${esc(NETWORK_LABELS[p.network] || p.network)}
            </span>
          </div>

          <div class="padmin-cell-main">
            <p class="padmin-row-title" style="margin:0 0 2px;font-size:13px;line-height:1.3;">${p.title ? esc(p.title) : '<span style="color:var(--mute-2);font-style:italic;">(Sin título)</span>'}</p>
            <div style="display:flex;gap:8px;align-items:center;font-size:11px;color:var(--text-mute);">
              ${p.program ? `<span>${esc(PROGRAM_LABELS[p.program])}${p.episode_number ? ` · Ep. ${p.episode_number}` : ''}</span> · ` : (p.episode_number ? `<span>Ep. ${p.episode_number}</span> · ` : '')}${p.author_name ? `<span>${esc(p.author_name)}</span> · ` : ''}
              ${safeExt ? `<a href="${esc(safeExt)}" target="_blank" rel="noopener noreferrer" style="color:var(--brand);text-decoration:none;display:inline-flex;align-items:center;gap:3px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:260px;">${icon('externalLink', { size: 11 })} Ver original</a>` : ''}
            </div>
          </div>

          <!-- Posición con flechas -->
          <div style="display:flex;align-items:center;justify-content:center;gap:4px;">
            <button type="button" class="padmin-btn-sm padmin-btn-outline" style="padding:3px 6px;" data-action="move-produccion-pos" data-id="${p.id}" data-dir="up" title="Subir prioridad">${icon('chevronUp', { size: 12 })}</button>
            <span style="font-size:12px;font-weight:600;min-width:18px;text-align:center;">${p.position}</span>
            <button type="button" class="padmin-btn-sm padmin-btn-outline" style="padding:3px 6px;" data-action="move-produccion-pos" data-id="${p.id}" data-dir="down" title="Bajar prioridad">${icon('chevronDown', { size: 12 })}</button>
          </div>

          <div>
            ${badge(p.is_published ? 'publicado' : 'no_publicado')}
          </div>

          <div style="display:flex;gap:4px;justify-content:flex-end;flex-wrap:wrap;">
            <button type="button" class="padmin-btn-sm padmin-btn-outline" data-action="open-preview-social" data-id="${p.id}" title="Ver reproductor">${icon('eye', { size: 12, style: 'vertical-align:-1px;' })} Ver</button>
            <button type="button" class="padmin-btn-sm padmin-btn-outline" data-action="toggle-social" data-id="${p.id}" data-pub="${!p.is_published}">
              ${p.is_published ? 'Despublicar' : 'Publicar'}
            </button>
            <button type="button" class="padmin-btn-sm padmin-btn-outline" data-action="open-edit-social" data-id="${p.id}" title="Editar" aria-label="Editar">${icon('edit', { size: 11 })}</button>
            <button type="button" class="padmin-btn-sm padmin-btn-outline" data-action="refetch-social" data-id="${p.id}" title="Actualizar miniatura y datos" aria-label="Actualizar miniatura y datos">${icon('refresh', { size: 11 })}</button>
            ${state.user!.role === 'director' ? `<button type="button" class="padmin-btn-sm padmin-btn-danger-outline" data-action="delete-social" data-id="${p.id}" title="Eliminar">${icon('trash', { size: 11 })}</button>` : ''}
          </div>
        </div>`;
      }).join('') : `<div class="padmin-row"><p class="padmin-row-meta">${posts.length ? 'No hay producciones que coincidan con los filtros seleccionados.' : 'Aún no hay producciones. Usa “Agregar video” con un enlace de Google Drive o de una red.'}</p></div>`}

      ${renderPager(page, totalPages, filtered.length, 'set-producciones-page')}
    </div>

    ${state.form?.kind === 'social' ? renderSocialForm() : ''}
    ${renderPreviewSocialModal()}
  </div>`;
}

function renderSocialForm(): string {
  const d = state.socialDraft;
  const editing = state.form?.editingId != null;
  const net = detectNetwork(d.url);
  const option = (value: string, label: string) => `<option value="${value}"${d.orientation === value ? ' selected' : ''}>${label}</option>`;
  const heading = editing ? 'Editar video' : 'Agregar video';
  const safeThumb = safeHttpUrl(d.thumbnailUrl);
  const isCustomThumb = safeThumb.startsWith('/api/public/images/');
  const thumbDisabled = state.socialBusy || state.socialThumbBusy ? ' disabled' : '';
  const showEpisode = Boolean(d.program || d.episodeNumber.trim());

  return `<div class="padmin-overlay">
    <div class="padmin-overlay-bg" data-action="dismiss-social-form"></div>
    <div class="padmin-drawer" role="dialog" aria-modal="true" aria-label="${heading}">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:18px;">
        <h2 style="font-size:16px;font-weight:600;color:var(--text);margin:0;">${heading}</h2>
        <button type="button" class="padmin-drawer-close" data-action="dismiss-social-form" aria-label="Cerrar">&times;</button>
      </div>
      ${state.formError ? `<p class="padmin-lede" role="alert" style="color:var(--danger);">${esc(state.formError)}</p>` : ''}
      <form data-action="submit-social">
        <div class="padmin-field">
          <div style="display:flex;justify-content:space-between;align-items:center;min-height:22px;">
            <label for="social-url">Enlace del video</label>
            <span id="social-detected-network" class="padmin-badge" style="background:var(--brand-soft);color:var(--brand);font-size:11px;"${net ? '' : ' hidden'}>${esc(NETWORK_LABELS[net] || '')}</span>
          </div>
          <input id="social-url" type="text" required value="${esc(d.url)}" ${editing ? 'readonly' : 'placeholder="Google Drive, YouTube, TikTok…"'}>
          <p id="social-drive-hint" class="padmin-row-meta" style="margin:0;"${net === 'drive' ? '' : ' hidden'}>En Drive, el video debe estar compartido como “Cualquier persona con el enlace”.</p>
        </div>
        <div class="padmin-field">
          <label for="social-title">Título</label>
          <input id="social-title" type="text" maxlength="300" value="${esc(d.title)}" aria-describedby="social-title-hint">
          <p id="social-title-hint" class="padmin-row-meta" style="margin:0;">Obligatorio para publicar. Si lo dejas vacío se usa el del enlace, cuando lo trae (Facebook e Instagram casi nunca).</p>
        </div>
        <div class="padmin-field">
          <label for="social-orientation">Formato</label>
          <select id="social-orientation">${option('', 'Automático (según el enlace)')}${option('horizontal', 'Horizontal')}${option('vertical', 'Vertical')}</select>
        </div>
        <div class="padmin-field">
          <label for="social-program">Programa</label>
          <select id="social-program">${[['', 'Sin programa'], ...Object.entries(PROGRAM_LABELS)].map(([value, label]) => `<option value="${value}"${d.program === value ? ' selected' : ''}>${label}</option>`).join('')}</select>
          <p class="padmin-row-meta" style="margin:0;">Tercer Tiempo sale también en portada y en su página.</p>
        </div>
        <div id="social-episode-wrap" class="padmin-field"${showEpisode ? '' : ' hidden'}>
          <label for="social-episode">Número de episodio (opcional)</label>
          <input id="social-episode" type="text" inputmode="numeric" maxlength="4" placeholder="Ej. 42" value="${esc(d.episodeNumber)}">
          <p class="padmin-row-meta" style="margin:0;">Se muestra en la tarjeta pública y en la portada generada (Ep. 42).</p>
        </div>
        <div class="padmin-field">
          <label for="social-aired-at">Fecha de transmisión (opcional)</label>
          <input id="social-aired-at" type="date" value="${esc(d.airedAt)}">
          <p class="padmin-row-meta" style="margin:0;">Si la dejas vacía, la tarjeta pública no muestra fecha.</p>
        </div>

        <div class="padmin-field">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px;">
            <label style="margin:0;">Miniatura</label>
            ${safeThumb ? `<span style="font-size:11px;color:var(--text-mute);">${isCustomThumb ? 'Personalizada (CREA)' : 'Automática del enlace'}</span>` : ''}
          </div>
          <div style="position:relative;width:100%;aspect-ratio:16/9;max-height:175px;border-radius:8px;overflow:hidden;background:var(--bg-soft);border:0.5px solid var(--line-soft);display:flex;align-items:center;justify-content:center;margin-bottom:10px;">
            ${safeThumb
              ? `<img src="${esc(safeThumb)}" alt="Vista previa de miniatura" style="width:100%;height:100%;object-fit:${d.orientation === 'vertical' ? 'contain' : 'cover'};background:#121A15;" data-image-error="hide">`
              : `<span style="font-size:12px;color:var(--text-mute);padding:12px;text-align:center;">Sin miniatura personalizada. Se usará la del enlace si está disponible.</span>`}
          </div>
          <input id="social-thumb-file" type="file" accept="image/jpeg,image/png,image/webp,image/gif" hidden>
          <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px;">
            <button type="button" class="padmin-btn-sm padmin-btn-outline" data-action="social-thumb-pick"${thumbDisabled}>${state.socialThumbBusy ? 'Procesando…' : 'Subir imagen'}</button>
            <button type="button" class="padmin-btn-sm padmin-btn-outline" data-action="social-thumb-generate"${thumbDisabled}>${icon('sparkles', { size: 12, style: 'vertical-align:-1px;margin-right:3px;' })} Generar portada</button>
            ${safeThumb ? `<button type="button" class="padmin-btn-sm padmin-btn-outline" data-action="social-thumb-clear"${thumbDisabled}>Usar automática</button>` : ''}
          </div>
          <div style="display:flex;gap:6px;align-items:center;">
            <input id="social-thumb-url-input" type="url" placeholder="O pega URL de imagen externa (https://…)" value="${esc(d.thumbUrlInput)}" style="flex:1;min-width:0;"${thumbDisabled}>
            <button type="button" class="padmin-btn-sm padmin-btn-outline" data-action="social-thumb-import"${thumbDisabled}>Importar</button>
          </div>
          <p class="padmin-row-meta" style="margin:4px 0 0;">“Generar portada” arma una miniatura con tu título${d.program === 'tercer_tiempo' ? ', Tercer Tiempo y # de episodio' : ''} sobre la captura del video o tu imagen actual.</p>
        </div>

        <div class="padmin-field padmin-field-inline"><input id="social-published" type="checkbox"${d.published ? ' checked' : ''}><label for="social-published">Visible en el sitio (sin marcar queda como borrador)</label></div>
        <details style="margin-bottom:18px;"${d.position !== '0' ? ' open' : ''}>
          <summary class="padmin-t-small" style="cursor:pointer;margin-bottom:10px;">Más opciones</summary>
          <div class="padmin-field">
            <label for="social-position">Posición en la web (0 = primero)</label>
            <!-- text y no number: un valor inválido con el bloque cerrado frenaría el envío sin mostrar por qué. -->
            <input id="social-position" type="text" inputmode="numeric" value="${esc(d.position)}">
          </div>
        </details>
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
          <button type="submit" class="padmin-btn padmin-btn-brand padmin-btn-sm" ${state.socialBusy || state.socialThumbBusy ? 'disabled' : ''}>${state.socialBusy ? 'Guardando…' : 'Guardar'}</button>
          <button type="button" class="padmin-btn-outline" data-action="close-social-form" ${state.socialBusy || state.socialThumbBusy ? 'disabled' : ''}>Cancelar</button>
        </div>
      </form>
    </div>
  </div>`;
}

function renderPreviewSocialModal(): string {
  if (state.previewSocialId == null) return '';
  const posts = state.data.socialPosts || [];
  const post = posts.find((p: SocialPost) => p.id === state.previewSocialId);
  if (!post) return '';

  const safeExt = safeHttpUrl(post.external_url);

  return `<div class="padmin-overlay">
    <div class="padmin-overlay-bg" data-action="close-preview-social"></div>
    <div class="padmin-modal" style="max-width:560px;" role="dialog" aria-modal="true" aria-label="Previsualización de video">
      <div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:12px;gap:8px;">
        <div>
          <p style="font-size:14px;font-weight:600;color:var(--text);margin:0 0 4px;">${esc(post.title || 'Previsualización de video')}</p>
          <p style="font-size:11px;color:var(--text-mute);margin:0;">Origen: <strong>${esc(NETWORK_LABELS[post.network] || post.network)}</strong> ${post.author_name ? `· Autor: ${esc(post.author_name)}` : ''}</p>
        </div>
        <button type="button" class="padmin-drawer-close" data-action="close-preview-social" aria-label="Cerrar">&times;</button>
      </div>

      <div style="background:#000;border-radius:8px;overflow:hidden;min-height:300px;display:flex;align-items:center;justify-content:center;margin-bottom:14px;">
        ${state.previewSocialLoading
          ? '<p style="color:#fff;font-size:13px;">Cargando reproductor…</p>'
          : (state.previewSocialEmbedHtml
              ? `<div style="width:100%;max-height:480px;overflow:auto;display:flex;justify-content:center;">${state.previewSocialEmbedHtml}</div>`
              : (safeHttpUrl(post.thumbnail_url)
                  ? `<div style="text-align:center;padding:20px;"><img src="${esc(safeHttpUrl(post.thumbnail_url))}" style="max-width:100%;max-height:280px;border-radius:4px;margin-bottom:8px;"><p style="color:#aaa;font-size:12px;">Vista previa no disponible directamente en iframe. Usa el enlace oficial.</p></div>`
                  : '<p style="color:#aaa;font-size:13px;">Sin vista previa disponible.</p>'))}
      </div>

      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
        ${safeExt ? `<a href="${esc(safeExt)}" target="_blank" rel="noopener noreferrer" class="padmin-btn-sm padmin-btn-outline" style="text-decoration:none;display:inline-flex;align-items:center;gap:4px;">${icon('externalLink', { size: 12 })} Abrir en ${esc(NETWORK_LABELS[post.network] || post.network)}</a>` : '<div></div>'}
        <div style="display:flex;gap:8px;">
          <button type="button" class="padmin-btn-sm padmin-btn-outline" data-action="toggle-social" data-id="${post.id}" data-pub="${!post.is_published}">
            ${post.is_published ? 'Despublicar' : 'Publicar'}
          </button>
          <button type="button" class="padmin-btn-sm padmin-btn-brand" data-action="close-preview-social">Cerrar</button>
        </div>
      </div>
    </div>
  </div>`;
}

export function renderPublicadas(): string {
  const published = state.data.proposalsByKey.published;
  if (!published) return state.dataError ? errorCard({ message: state.dataError }) : loadingCard();
  const rows = published.map((p: Proposal) =>
    `<div class="padmin-row" style="flex-wrap:wrap;gap:8px;">
      <div style="min-width:0;">
        <p class="padmin-row-title padmin-titular">${esc(p.title)}</p>
        <p class="padmin-row-meta">${esc(capitalize(p.section || ''))}${p.published_at ? ' · publicada ' + esc(relativeTime(p.published_at)) : ''}${p.author_name ? ' · ' + esc(p.author_name) : ''}${p.view_count != null ? ' · ' + p.view_count + ' vistas' : ''}</p>
      </div>
      <span style="display:flex;gap:6px;flex-wrap:wrap;">
        <button type="button" class="padmin-btn-sm padmin-btn-outline" data-action="reopen-published" data-id="${p.id}">Retirar y editar</button>
        ${state.user!.role === 'director' ? `<button type="button" class="padmin-btn-sm padmin-btn-danger-outline" data-action="open-delete-published" data-id="${p.id}">Eliminar</button>` : ''}
      </span>
    </div>`
  ).join('');
  const studioMagazines = state.data.studioMagazines;
  const magRows = (studioMagazines || []).map((m: StudioMagazineItem) =>
    `<div class="padmin-row" style="flex-wrap:wrap;gap:8px;">
      <div style="min-width:0;">
        <p class="padmin-row-title">${esc(m.title)} ${badge(m.status === 'published' ? 'publicado' : 'inactivo', m.status === 'published' ? 'Publicada' : 'Retirada')}</p>
        <p class="padmin-row-meta">/revistas/${esc(m.slug)} · ${m.page_count} págs · ${esc(m.route)}${m.contains_simulated ? ' · incluye contenido simulado' : ''}</p>
      </div>
      <span style="display:flex;gap:6px;flex-wrap:wrap;">
        ${m.status === 'published' ? `<a href="/revistas/${encodeURIComponent(m.slug)}" target="_blank" rel="noopener noreferrer" class="padmin-btn-sm padmin-btn-outline" style="text-decoration:none;">Ver</a>` : ''}
        ${state.user!.role === 'director' ? `<button type="button" class="padmin-btn-sm padmin-btn-outline" data-action="toggle-studio-magazine" data-id="${m.id}" data-status="${m.status === 'published' ? 'withdrawn' : 'published'}">${m.status === 'published' ? 'Retirar' : 'Republicar'}</button>` : ''}
      </span>
    </div>`
  ).join('');
  const magError = state.loadErrors.magazines;
  return `<div>
    <h1 class="padmin-h1">Publicadas</h1>
    <p class="padmin-lede">Notas visibles en el sitio (incluidas las enviadas desde CREA-Studio). "Retirar y editar" la regresa a borrador y sale del sitio hasta que se vuelva a publicar tras pasar por revisión.</p>
    <div class="padmin-card">${rows || '<div class="padmin-row"><p class="padmin-row-meta">Todavía no hay notas publicadas.</p></div>'}</div>
    <p class="padmin-section-title" style="margin-top:24px;">Revistas digitales y piezas de CREA-Studio</p>
    ${magError ? errorCard({ message: magError }) : ''}
    ${studioMagazines == null
      ? (magError ? '' : '<div class="padmin-card"><div class="padmin-row"><p class="padmin-row-meta">Cargando revistas de CREA-Studio…</p></div></div>')
      : `<div class="padmin-card">${magRows || '<div class="padmin-row"><p class="padmin-row-meta">Todavía no hay revistas publicadas desde CREA-Studio.</p></div>'}</div>`}
    ${renderDeletePublishedModal()}
  </div>`;
}

function renderDeletePublishedModal(): string {
  if (state.deletePublishedId == null) return '';
  const published = state.data.proposalsByKey.published || [];
  const piece = published.filter((p: Proposal) => p.id === state.deletePublishedId)[0];
  if (!piece) return '';
  const errorHtml = state.deletePublishedError ? `<p style="font-size:12px;color:var(--danger);margin:0 0 10px;">${esc(state.deletePublishedError)}</p>` : '';
  return `<div class="padmin-overlay">
    <div class="padmin-overlay-bg" data-action="close-delete-published"></div>
    <div class="padmin-modal" role="dialog" aria-modal="true" aria-label="Eliminar nota publicada">
      <p style="font-size:14px;font-weight:600;color:var(--text);margin:0 0 4px;">Eliminar nota publicada</p>
      <p style="font-size:12px;color:var(--text-mute);margin:0 0 16px;">Esta nota está VIVA en el sitio. Para eliminarla, escribe (o copia y pega) su título exacto:</p>
      <div style="display:flex;align-items:center;gap:8px;background:var(--bg-admin);border:0.5px solid var(--line-soft);border-radius:6px;padding:8px 10px;margin-bottom:12px;">
        <p style="font-size:13px;color:var(--text);margin:0;flex:1;min-width:0;overflow-wrap:anywhere;">${esc(piece.title)}</p>
        <button type="button" class="padmin-btn-sm padmin-btn-outline" style="flex-shrink:0;" data-action="copy-delete-title" data-text="${esc(piece.title)}">Copiar</button>
      </div>
      <input id="delete-published-input" type="text" class="padmin-search" aria-label="Título de la nota a eliminar" style="padding:9px 10px;margin-bottom:4px;" placeholder="Pega o escribe el título aquí" autocomplete="off">
      ${errorHtml}
      <div style="display:flex;gap:10px;justify-content:flex-end;margin-top:12px;">
        <button type="button" class="padmin-btn-outline" data-action="close-delete-published">Cancelar</button>
        <button type="button" class="padmin-btn padmin-btn-danger" data-action="confirm-delete-published" data-id="${piece.id}">Eliminar nota</button>
      </div>
    </div>
  </div>`;
}

