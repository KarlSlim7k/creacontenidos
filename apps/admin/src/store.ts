// CREA Panel Admin — estado central, API y carga de datos.
// Base compartida por todos los módulos de feature (sin bundler adicional: Vite + TS).

import { configTabs } from './util';

export interface User {
  id: number;
  name: string;
  role: string;
}

export interface Idea {
  id: number;
  title: string;
  category: string | null;
  description: string | null;
  score: string | null;
  column_status: 'nueva' | 'en_analisis' | 'aprobada' | 'descartada';
  collaborator_id: number | null;
  collaborator_name: string | null;
}

export interface Proposal {
  id: number;
  topic_id: number | null;
  format: string;
  title: string | null;
  body: string | null;
  dek: string | null;
  section: string | null;
  slug: string | null;
  cover_image_url: string | null;
  cover_caption: string | null;
  author_name: string | null;
  is_sponsored: boolean;
  sponsor_name: string | null;
  image_prompt: string | null;
  editorial_directive: string | null;
  angulo: string | null;
  sensibilidad: string | null;
  origin: string | null;
  status: string;
  author_id: number | null;
  review_comment: string | null;
  review_reason_code: string | null;
  published_at: string | null;
  created_at: string;
  updated_at: string;
  view_count: number;
  external_source: string | null;
}

export interface EditorialMetrics {
  piecesPublished: number;
  weeklyGoal: number;
  weeklyPieces: { week: string; count: number }[];
  socialChannels: unknown[];
  totalReach: null;
  totalPieces: number;
  approvalRate: number | null;
  avgDraftDays: number | null;
  topSections: { section: string; count: number }[];
  authors: { name: string; published: number }[];
}

export interface PipelineStep {
  label: string;
  status: 'completado' | 'pendiente' | 'esperando';
  at: string | null;
}

export interface Client {
  id: number;
  name: string;
  business_name: string | null;
  package: string | null;
  phone: string | null;
  email: string | null;
  active: boolean;
  pipeline_stage: 'identificado' | 'contactado' | 'propuesta_enviada' | 'cerrado';
  interest: string | null;
  estimated_value: string | null;
  last_contact_at: string | null;
  owner_id: number | null;
  website_url: string | null;
  sponsor_copy: string | null;
  last_sponsored_at: string | null;
}

export interface Lead {
  id: number;
  name: string;
  email: string;
  phone: string | null;
  company: string | null;
  service_interest: string | null;
  message: string;
  source_page: string | null;
  status: 'nuevo' | 'contactado' | 'descartado';
  notes: string | null;
  created_at: string;
}

export interface Service {
  id: number;
  name: string;
  price_label: string;
  description: string;
  features: string[];
  cta_interest: string;
  sort_order: number;
  active: boolean;
}

export interface Ad {
  id: number;
  slot: 'banner' | 'cintillo' | 'logo';
  advertiser: string;
  message: string | null;
  link_url: string | null;
  image_url: string | null;
  starts_on: string | null;
  ends_on: string | null;
  active: boolean;
  status: 'al_aire' | 'programado' | 'terminado' | 'apagado';
}

export interface AdminUser {
  id: number;
  name: string;
  email: string;
  role: string;
  active: boolean;
  created_at: string;
}

export interface MyProfile {
  id: number;
  name: string;
  email: string;
  role: string;
  created_at: string;
  two_factor_enabled: boolean;
}

export interface TwoFaSetup {
  secret: string;
  qr_data_url: string;
}

export interface EditorialSettings {
  default_directive: string | null;
  updated_at: string;
}

export interface TrustedDevice {
  id: number;
  label: string;
  created_at: string;
  last_used_at: string;
  expires_at: string;
  current: boolean;
}

export type RoleModules = Record<string, string[]>;

export interface SocialPost {
  id: number;
  network: 'tiktok' | 'youtube' | 'facebook' | 'instagram' | 'drive';
  external_url: string;
  title: string | null;
  author_name: string | null;
  thumbnail_url: string | null;
  is_published: boolean;
  position: number;
  orientation: 'vertical' | 'horizontal' | null;
  program: 'tercer_tiempo' | 'wensis' | 'especiales' | 'cuentame' | null;
  episode_number: number | null;
  aired_at: string | null;
  created_at: string;
  updated_at: string;
  fetched_at: string | null;
  created_by_name: string | null;
}

// Lo escrito en el formulario de Producciones. Vive aquí y no solo en el DOM porque
// cualquier setState repinta #app (ver scheduleAutosave en actions.ts).
export interface SocialDraft {
  url: string;
  title: string;
  orientation: string;
  program: string;
  episodeNumber: string;
  airedAt: string;
  thumbnailUrl: string;
  thumbUrlInput: string;
  published: boolean;
  position: string;
}

export interface ActivityEntry {
  id: number;
  action: string;
  detail: string | null;
  user_id: number | null;
  status: string;
  metadata: Record<string, unknown> | null;
  created_at: string;
  user_name: string | null;
}

export interface Integration {
  name: string;
  desc: string;
  connected: boolean;
}

export interface SiteMetrics {
  id: number;
  monthly_reach_label: string;
  municipalities_count: number;
  tercer_tiempo_listeners_label: string;
  audience_age_18_24_pct: number;
  audience_age_25_44_pct: number;
  audience_age_45_plus_pct: number;
  updated_at: string;
}

/** Evidencia de ficha RADAR (JSONB evidence[]). */
export interface TopicEvidence {
  label: string;
  url?: string | null;
  kind?: string | null;
  supports?: string | null;
  reliable?: boolean | null;
}

/** verified|checking|signal|risk — null = sin evaluar (topics pre-Fase 2). */
export type VerificationStatus = 'verified' | 'checking' | 'signal' | 'risk';

export interface Topic {
  id: number;
  title: string;
  source: string | null;
  mentions: number;
  sentiment: string | null;
  status: string;
  antecedentes: string | null;
  actores: string | null;
  angulos: string | null;
  audiencia: string | null;
  confidence: number | null;
  verification_status: VerificationStatus | null;
  known_facts: string | null;
  unknown_facts: string | null;
  evidence: TopicEvidence[] | null;
  risk_flags: Array<string | { code?: string; message?: string }> | null;
  editorial_decision: string | null;
  source_count: number | null;
  detected_at: string;
  // Señal externa (RADAR 2.0, R2-10/R2-15) — null en temas legacy y en los
  // detectados por los caminos internos (Firecrawl/Perplexity/Facebook).
  event_date: string | null;
  locality: string | null;
  territorial_scope: string | null;
  category: string | null;
  provider: string | null;
  external_id: string | null;
  media_available: boolean | null;
  // CREA Score (RADAR 2.0, punto 12, R2-26/R2-28). null = sin calcular
  // todavía (nunca 0 por defecto) — etiqueta visual, nunca un filtro.
  crea_score: number | null;
  crea_score_breakdown: Record<string, { score: number | null; weight: number; present: boolean }> | null;
}

/** Motor Editorial CREA (RADAR 2.0, punto 11, R2-19…R2-21). Objeto DISTINTO de
 * Topic: verificación = "es defendible", análisis = "qué significa". Los
 * campos que un nivel no llena quedan null — nunca inventados a medias.
 * docs/ia/motor-editorial-crea.md fija qué llena cada nivel. */
export interface EditorialAnalysis {
  id: number;
  topic_id: number;
  analysis_level: 1 | 2 | 3;
  que_paso: { resumen: string | null; hechos: string[] } | null;
  por_que_importa: string | null;
  contexto: string | null;
  datos: { label: string; value: string; source: string | null }[] | null;
  implicaciones: string[] | null;
  conversacion: unknown | null;
  pendientes: string | null;
  relevancia_perote: string | null;
  para_el_ciudadano: string | null;
  model: string | null;
  provider: string | null;
  tokens_used: number | null;
  created_by: number | null;
  created_at: string;
}

/** GET /api/content/renders?proposal_id= — render vigente por canal (R2-37/R2-38, fase 6).
 * `content` es {title, dek, body} para 'web' y un string ya armado para los otros tres canales. */
export type RenderChannel = 'web' | 'whatsapp' | 'audio' | 'social';
export interface ContentRender {
  id: number;
  proposal_id: number;
  channel: RenderChannel;
  content: { title: string; dek: string | null; body: string } | string;
  analysis_id: number | null;
  analysis_created_at: string | null;
  created_by: number | null;
  created_at: string;
  /** true si el tema ya tiene un análisis más nuevo que el usado en este render. */
  stale: boolean;
}

/** GET /api/editorial/proposals/:id/versions — historial de una propuesta (R2-50/R2-59).
 * 'ai_generated' = snapshot justo cuando lo escribió la IA; 'human_save' = un "Guardar
 * borrador" explícito del editor. El autosave del navegador nunca llega aquí (es solo local). */
export interface ProposalVersion {
  id: number;
  source: 'ai_generated' | 'human_save';
  title: string | null;
  body: string | null;
  created_by: number | null;
  created_at: string;
}

export interface CompetitorPost {
  id: number;
  source_platform: string;
  source_account: string | null;
  post_url: string | null;
  post_text: string | null;
  post_date: string | null;
  reactions: number;
  comments: number;
  shares: number;
  views: number;
  media_type: string | null;
  scraped_at: string;
  analyzed: boolean;
}

export interface FbAccount {
  id: number;
  label: string;
  handle_or_url: string;
  active: boolean;
  created_at: string;
  /** Salud del último escaneo (R2-53/R2-54, fase 09). null = nunca escaneada. */
  last_scan_at: string | null;
  access_status: 'ok' | 'stale' | 'error' | null;
  last_error: string | null;
}

/** Fuente de la lista editorial RADAR (radar_sources). */
export interface RadarSource {
  id: number;
  domain: string;
  label: string;
  trust: 'high' | 'medium' | 'low';
  active: boolean;
  notes: string | null;
  created_at: string;
  /** Salud del último intento de crawl (R2-52/R2-54, fase 09). */
  last_crawl_at: string | null;
  last_error: string | null;
  engine: string | null;
  status: 'ok' | 'stale' | 'error';
}

/** GET /api/listening/topics/summary — totales RADAR (independiente del filtro/página activa). */
export interface TopicSummary {
  total: number;
  by_verification: Record<string, number>;
  by_score_band: { alta: number; media: number; baja: number; sin_calcular: number };
  sources: string[];
  /** Síntesis operativa del día (R2-29) — números reales, no simulados. */
  today: {
    since_last_cutoff: number;
    discarded: number;
    signals: number;
    to_contextualize: number;
    crea_analyses: number;
  };
}

/** GET /api/listening/radar-stats — calibración Fase 6. */
export interface RadarStats {
  days: number;
  topics: {
    total: number;
    by_status: Record<string, { count: number; pct: number; avg_confidence: number | null }>;
  };
  proposals: {
    generated: number;
    by_verification_status: Record<string, number>;
    blocked_risk: number;
    forced_from_risk: number;
  };
  detection: {
    runs: number;
    inserted: number;
    upgraded: number;
    skipped_similar: number;
  };
  sources: { active: number; by_trust: Record<string, number> };
  hints: string[];
  knobs?: Record<string, string | number>;
}

export interface DistChannel {
  channel: 'facebook' | 'whatsapp' | 'wordpress';
  label: string;
  connected: boolean;
}

export interface DistLogEntry {
  id: number;
  proposal_id: number | null;
  platform: 'facebook' | 'whatsapp' | 'wordpress';
  published_at: string | null;
  url: string | null;
  status: 'ok' | 'error';
  detail: string | null;
  title: string | null;
  created_by_name: string | null;
}

export interface NewsletterSettings {
  enabled: boolean;
  send_hour: number;
  send_minute: number;
}

export interface NewsletterEvent {
  id: number;
  event_date: string;
  title: string;
}

export interface NewsletterContent {
  weekday: string;
  date: string;
  clima: string;
  notaDelDia: { titulo: string; cuerpo: string };
  enBreve: string[];
  datoDelDia: string;
  agenda: string | null;
  patrocinador: { nombre: string; copy: string; link: string } | null;
  guionPodcast: string | null;
  topicsUsed: number;
  // R2-34: aditivo — null si no hubo selección editorial, o si ninguno de los
  // temas elegidos traía un análisis nivel 3 asociado a propósito.
  paraEntender: { titulo: string; cuerpo: string } | null;
}

/** Selección editorial de un tema candidato para el boletín (R2-31/R2-33).
 * analysisId se resuelve solo (nivel 3 más reciente del tema, si existe) al
 * marcar el checkbox — el editor lo ve (hasLevel3), no lo escribe a mano. */
export interface NewsletterSelectionItem {
  section: string;
  analysisId: number | null;
  hasLevel3: boolean;
}

export interface StudioMagazineItem {
  id: number;
  studio_publication_id: string;
  slug: string;
  title: string;
  summary: string;
  route: string;
  format: string;
  page_count: number;
  contains_simulated: boolean;
  status: 'published' | 'withdrawn';
  published_at: string;
  updated_at: string;
}

export interface AdminData {
  ideas: Idea[] | null;
  proposalsByKey: Record<string, Proposal[]>;
  clients: Client[] | null;
  topics: Topic[] | null;
  users: AdminUser[] | null;
  metrics: EditorialMetrics | null;
  socialPosts: SocialPost[] | null;
  activity: ActivityEntry[] | null;
  integrations: Integration[] | null;
  pipeline: PipelineStep[] | null;
  notifications: ActivityEntry[] | null;
  newsletterSettings: NewsletterSettings | null;
  newsletterEvents: NewsletterEvent[] | null;
  services: Service[] | null;
  ads: Ad[] | null;
  roleModules: RoleModules | null;
  leads: Lead[] | null;
  distLog: DistLogEntry[] | null;
  distChannels: DistChannel[] | null;
  competitors: CompetitorPost[] | null;
  radarSources: RadarSource[] | null;
  radarStats: RadarStats | null;
  topicSummary: TopicSummary | null;
  siteMetrics: SiteMetrics | null;
  fbAccounts: FbAccount[] | null;
  myProfile: MyProfile | null;
  editorialSettings: EditorialSettings | null;
  trustedDevices: TrustedDevice[] | null;
  studioMagazines: StudioMagazineItem[] | null;
}

export type Screen =
  | 'login' | 'dashboard' | 'ideas' | 'editor' | 'aprobacion'
  | 'comercial' | 'leads' | 'metricas' | 'radar' | 'propuestas'
  | 'producciones' | 'publicadas' | 'hermes' | 'pipeline'
  | 'denegado' | 'configuracion';

export interface QaResult {
  score: number;
  summary?: string;
  issues: { type: string; line?: number; text: string }[];
}

export interface EditorDraft {
  title: string;
  body: string;
  section: string;
  dek: string;
  slug: string;
  cover_image_url: string;
  cover_caption: string;
  author_name: string;
  is_sponsored: boolean;
  sponsor_name: string;
  image_prompt: string;
  sensibilidad: string | null;
  editorial_directive: string;
}

export interface EditChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface EditChatHunk {
  index: number;
  original: string;
  suggested: string;
}

export type LoadPart = 'renders' | 'versions' | 'distChannels' | 'distLog' | 'subscribers' | 'newsletter' | 'leads' | 'devices' | 'magazines' | 'events';

export interface State {
  user: User | null;
  allowedModules: string[];
  screen: Screen;
  loginError: string | null;
  loginBusy: boolean;
  requiresTwoFaSetup: boolean;
  /** true entre "password OK" y "código 2FA verificado"; la cookie pendiente es
   * HttpOnly y sólo /2fa/verify puede canjearla por una sesión completa. */
  loginTwoFaRequired: boolean;
  /** Sub-pantalla del login: formulario normal, "olvidé mi contraseña", confirmación
   * de envío, o elegir nueva contraseña (llegado por el link del correo). */
  loginView: 'password' | 'forgot' | 'forgot-sent' | 'reset';
  /** Token del link de recuperación (parseado del hash #reset/<token> en main.ts). */
  resetToken: string | null;
  /** Setup de 2FA en progreso (QR mostrado, esperando el código de confirmación). */
  twoFaSetup: TwoFaSetup | null;
  /** Códigos de respaldo recién generados — se muestran una sola vez tras /2fa/enable. */
  twoFaBackupCodes: string[] | null;
  twoFaBusy: boolean;
  data: AdminData;
  distBusy: string | null;
  radarSource: string;
  radarStatus: string;
  /** Filtro de verification_status: Todos | verified | checking | signal | risk | none */
  radarVerification: string;
  /** Búsqueda por palabra clave en RADAR */
  radarSearch: string;
  /** Filtro por nivel de confianza/interés: 'todos' | 'alta' | 'media' | 'baja' */
  radarConfidenceFilter: string;
  /** IDs de topics seleccionados para acciones en lote */
  radarSelectedTopicIds: number[];
  /** Orden en pestaña Competencia: 'fecha' | 'engagement' */
  radarCompetitorSort: 'fecha' | 'engagement';
  radarBusy: boolean;
  radarTab: 'temas' | 'manual' | 'competencia' | 'fuentes';
  /** Formulario para Radar Manual */
  radarManualTopic: string;
  radarManualZone: string;
  radarManualCategory: string;
  radarManualTimeframe: string;
  radarManualResult: { detected: number; count: number; topics: Topic[] } | null;
  /** Ventana de radar-stats: 7 | 30 */
  radarStatsDays: number;
  /** Error del fetch de radar-stats (se muestra inline en el bloque Calibración). */
  radarStatsError: string | null;
  /** true si la última página de topics vino llena → puede haber más en el servidor. */
  radarTopicsHasMore: boolean;
  /** Página actual (0-based) de la tabla visible en el tab activo de RADAR. */
  radarPage: number;
  competitorsBusy: boolean;
  leadsStatus: string;
  /** Página actual (0-based) de la tabla de Leads. */
  leadsPage: number;
  /** Búsqueda/filtro en Pipeline Comercial. */
  comercialSearch: string;
  /** Filtro de red en Producciones ('todas' | 'tiktok' | 'youtube' | 'facebook' | 'instagram') */
  produccionesNetwork: string;
  /** Filtro de estado en Producciones ('todos' | 'publicados' | 'borradores') */
  produccionesStatus: string;
  /** Búsqueda por texto en Producciones */
  produccionesSearch: string;
  /** ID del post de producción en vista previa embed */
  previewSocialId: number | null;
  /** HTML de embed resuelto para preview */
  previewSocialEmbedHtml: string | null;
  /** Estado de carga del preview embed */
  previewSocialLoading: boolean;
  /** Página actual (0-based) de la tabla de Producciones (admin). */
  produccionesPage: number;
  propuestaRejecting: number | null;
  editorProposalId: number | null;
  editorDraft: EditorDraft | null;
  generatingProposal: boolean;
  generatingDraft: boolean;
  qaResult: QaResult | null;
  qaBusy: boolean;
  editChatMessages: EditChatMessage[];
  editChatPending: EditChatHunk[];
  editChatBusy: boolean;
  editChatModel: string | null;
  editChatProvider: string | null;
  editChatUsesLeft: number | null;
  editChatError: string | null;
  notaPreviewHtml: string | null;
  editorImagePrompt: string | null;
  generatingImage: boolean;
  suggestingSlug: boolean;
  /** Renders por canal de la propuesta abierta en el editor (R2-38, fase 6). null = aún sin cargar. */
  editorRenders: ContentRender[] | null;
  /** Canal que se está (re)generando ahora mismo, o null si ninguno. */
  regeneratingRenderChannel: RenderChannel | null;
  /** Historial de versiones de la propuesta abierta (R2-59). null = aún sin cargar. */
  editorVersions: ProposalVersion[] | null;
  /** Borrador sin guardar detectado en localStorage al abrir el editor (R2-59, recarga
   * accidental) — banner "restaurar / descartar". null = nada pendiente u ya resuelto. */
  editorAutosavePending: { savedAt: string; form: Record<string, unknown> } | null;
  transparency: Record<string, unknown>;
  comentarioPieceId: number | null;
  comentarioText: string;
  /** Descarte de tema(s) de RADAR pendiente de motivo (R2-07/R2-08). null = modal cerrado;
   * 1 id = descarte individual, N ids = descarte en lote. */
  discardTopicIds: number[] | null;
  deletePublishedId: number | null;
  deletePublishedError: string | null;
  pickerPreview: Proposal | null;
  selectedRadarId: number | null;
  /** Historial de análisis del Motor Editorial por topic_id (R2-21). undefined =
   * sin respuesta todavía; null = falló la carga; [] = sin análisis previos.
   * Más reciente primero. */
  radarAnalysisByTopic: Record<number, EditorialAnalysis[] | null | undefined>;
  /** Nivel (1|2|3) en curso de generación, o null. Solo puede haber uno a la vez. */
  radarAnalysisBusy: 1 | 2 | 3 | null;
  configTab: string;
  showNotifications: boolean;
  notifError: boolean;
  /** Formulario de alta/edición abierto. Los cinco (usuario, servicio, cuenta FB,
   * cliente, producción) repetían el mismo trío abierto/error/editandoId, y cerrar
   * uno exigía acordarse de limpiar sus tres campos. Solo puede haber uno abierto
   * a la vez —viven en pantallas distintas—, así que un estado basta.
   * editingId null = alta; con id = edición. */
  form: { kind: 'user' | 'service' | 'ad' | 'fbAccount' | 'client' | 'social'; editingId: number | null } | null;
  formError: string | null;
  socialBusy: boolean;
  socialThumbBusy: boolean;
  // Imagen recién subida en el formulario de Publicidad, antes de guardar.
  adImage: string | null;
  socialDraft: SocialDraft;
  /** Lo escrito al cerrar el panel sin guardar, por id de video ('new' = alta). Solo los
   *  campos cambiados: si la fila se publicó o movió entre tanto, no se pisa eso. */
  socialUnsaved: Record<string, Partial<SocialDraft>>;
  newsletterContent: NewsletterContent | null;
  newsletterBusy: boolean;
  newsletterSending: boolean;
  newsletterSaving: boolean;
  newsletterPreview: string | null;
  newsletterPreviewDevice: 'desktop' | 'mobile';
  newsletterSubscriberCount: number | null;
  newsletterAudioBusy: boolean;
  newsletterAudioUrl: string | null;
  // Selección editorial para el boletín (R2-33). candidates = propuestas de
  // RADAR por CREA Score (undefined = no pedidas todavía); selection = solo
  // los temas marcados, por topic_id.
  newsletterCandidates: Topic[] | undefined;
  newsletterCandidatesLoading: boolean;
  newsletterSelection: Record<number, NewsletterSelectionItem>;
  demoNote: string | null;
  /** Confirmación destructiva por frase escrita (borrados masivos). null = cerrada. */
  dangerConfirm: { action: string; title: string; body: string; phrase: string } | null;
  dangerConfirmError: string | null;
  errorMsg: string | null;
  // Distinto de errorMsg: ese es un toast que se auto-oculta a los 6s (store.ts
  // setState). dataError persiste hasta la próxima navegación de pantalla —
  // sin esto, si el fetch que llena los datos de la pantalla falla, el toast
  // desaparece pero la pantalla se queda en "Cargando…" para siempre.
  dataError: string | null;
  /** Bloques de una pantalla cuya carga falló (el resto sí cargó): sin esto se verían vacíos. */
  loadErrors: Partial<Record<LoadPart, string>>;
  successMsg: string | null;
  soundMuted: boolean;
  deniedTarget?: string | null;
  mobileNavOpen?: boolean;
  pwaInstallAvailable: boolean;
  /** null mientras no se sabe (chequeo async al montar Configuración). */
  pushEnabled: boolean | null;
  pushBusy: boolean;
  pushError: string | null;
}

export const CREA_API_BASE = (function () {
  // Servido en el mismo origen que el API (Docker, prod) → llamadas relativas,
  // que es lo único compatible con CSP connect-src 'self'. Solo bajo `vite dev`
  // (puerto propio, API real en :3000) hace falta la base absoluta del meta tag.
  if (location.port !== '4001') return '';
  const meta = document.querySelector('meta[name="crea-api-base"]');
  return (meta && meta.getAttribute('content')) || 'http://localhost:3000';
})();

// Factory (no constante): logout() necesita una copia fresca — compartir el
// literal haría que un logout dejara referencias vivas del usuario anterior.
export function initialData(): AdminData {
  return {
    ideas: null, proposalsByKey: {}, clients: null, topics: null, users: null, metrics: null,
    socialPosts: null, activity: null, integrations: null, pipeline: null, notifications: null,
    newsletterSettings: null, newsletterEvents: null, services: null, ads: null, roleModules: null, leads: null,
    distLog: null, distChannels: null, competitors: null, radarSources: null, radarStats: null,
    topicSummary: null, siteMetrics: null, fbAccounts: null,
    myProfile: null, editorialSettings: null, trustedDevices: null, studioMagazines: null,
  };
}

// Factory y no literal, por la misma razón que initialData(): logout() necesita volver
// al estado inicial COMPLETO. Antes enumeraba a mano qué limpiar y ya se le escapaban
// campos (radarPage, configTab, transparency, qaResult sobrevivían a cerrar sesión);
// cada campo nuevo del State era una fuga más que nadie iba a recordar agregar.
export function initialState(): State {
  return {
  user: null, allowedModules: [],
  screen: 'login', loginError: null, loginBusy: false, loginTwoFaRequired: false, requiresTwoFaSetup: false,
  loginView: 'password', resetToken: null,
  twoFaSetup: null, twoFaBackupCodes: null, twoFaBusy: false,
  data: initialData(),
  distBusy: null,
  radarSource: 'Todas', radarStatus: 'Todos', radarVerification: 'Todos',
  radarSearch: '', radarConfidenceFilter: 'todos', radarSelectedTopicIds: [], radarCompetitorSort: 'fecha',
  radarBusy: false,
  radarTab: 'temas',
  radarManualTopic: '', radarManualZone: 'Perote, Veracruz', radarManualCategory: 'general', radarManualTimeframe: '24h',
  radarManualResult: null,
  competitorsBusy: false, radarStatsDays: 30,
  radarStatsError: null, radarTopicsHasMore: false, radarPage: 0,
  leadsStatus: 'todos', leadsPage: 0, comercialSearch: '',
  produccionesNetwork: 'todas', produccionesStatus: 'todos', produccionesSearch: '',
  previewSocialId: null, previewSocialEmbedHtml: null, previewSocialLoading: false,
  produccionesPage: 0,
  propuestaRejecting: null,
  editorProposalId: null, editorDraft: null,
  generatingProposal: false, generatingDraft: false, qaResult: null, qaBusy: false,
  editChatMessages: [], editChatPending: [], editChatBusy: false,
  editChatModel: null, editChatProvider: null, editChatUsesLeft: null, editChatError: null,
  notaPreviewHtml: null,
  editorImagePrompt: null, generatingImage: false, suggestingSlug: false,
  editorRenders: null, regeneratingRenderChannel: null,
  editorVersions: null, editorAutosavePending: null,
  transparency: {}, comentarioPieceId: null, comentarioText: '', discardTopicIds: null,
  deletePublishedId: null, deletePublishedError: null,
  pickerPreview: null,
  selectedRadarId: null,
  radarAnalysisByTopic: {}, radarAnalysisBusy: null,
  configTab: 'usuarios', showNotifications: false, notifError: false,
  form: null, formError: null, socialBusy: false, socialThumbBusy: false, adImage: null,
  socialDraft: { url: '', title: '', orientation: '', program: '', episodeNumber: '', airedAt: '', thumbnailUrl: '', thumbUrlInput: '', published: true, position: '0' },
  socialUnsaved: {},
  newsletterContent: null, newsletterBusy: false, newsletterSending: false, newsletterSaving: false,
  newsletterPreview: null, newsletterPreviewDevice: 'desktop', newsletterSubscriberCount: null,
  newsletterAudioBusy: false, newsletterAudioUrl: null,
  newsletterCandidates: undefined, newsletterCandidatesLoading: false, newsletterSelection: {},
  demoNote: null, dangerConfirm: null, dangerConfirmError: null,
  // isSoundMuted() y no false: es preferencia por dispositivo (localStorage), así que
  // sobrevive a cerrar sesión — es de quien usa la máquina, no de la sesión.
  errorMsg: null, dataError: null, loadErrors: {}, successMsg: null, soundMuted: isSoundMuted(),
  pwaInstallAvailable: false,
  pushEnabled: null, pushBusy: false, pushError: null,
  };
}

export const state: State = initialState();

// render() se registra desde router.ts (evita import circular: store no importa vistas).
let renderFn: () => void = function () {};
export function setRender(fn: () => void) { renderFn = () => { fn(); hideRepeatedToast(); }; }

// Los toasts se pintan en su propio nodo (#toasts), fuera de #app: el auto-dismiss
// dispara solo, 4-6s después de la acción, y con renderFn() repintaba TODA la pantalla
// a espaldas del usuario — lo que borraba lo que estuviera escribiendo en el Editor.
let renderToastsFn: () => void = function () {};
export function setRenderToasts(fn: () => void) { renderToastsFn = () => { fn(); hideRepeatedToast(); }; }

let errorDeCarga = false; // el aviso de error actual viene de cargar datos

// Si la pantalla ya muestra la tarjeta con "Reintentar", el aviso flotante repite lo mismo.
// Se oculta a la vista, no al lector de pantalla, y se decide en cada repintado: si la
// tarjeta se va porque otra carga sí llegó, el aviso vuelve.
function hideRepeatedToast() {
  if (!errorDeCarga || !state.errorMsg) return;
  if (!document.querySelector('.padmin-content .padmin-card > [data-action="refresh-screen"]')) return;
  document.querySelector('.padmin-toast-error')?.classList.add('padmin-toast-repetido');
}

// Vive aquí y no en auth.ts (que importa store) para no cerrar el ciclo de imports.
// Mismo reset que logout(), más el aviso de por qué se cayó la sesión.
function expireSession() {
  location.hash = '';
  setState(Object.assign(initialState(), {
    loginError: 'Tu sesión expiró. Vuelve a iniciar sesión.',
  }));
}

export interface ApiOpts {
  method?: string;
  body?: unknown;
}

export interface ApiError extends Error {
  status?: number;
  fields?: unknown;
}

function csrfToken(): string | null {
  const match = document.cookie.match(/(?:^|;\s*)crea_admin_csrf=([^;]*)/);
  if (!match) return null;
  try { return decodeURIComponent(match[1]); } catch { return null; }
}

// El error de red del navegador ("Failed to fetch") no le dice nada a quien usa el panel.
function apiFetch(path: string, init: RequestInit): Promise<Response> {
  return fetch(CREA_API_BASE + path, init).catch(() => { throw new Error('Sin conexión con el servidor'); });
}

export function adminApi<T = any>(path: string, opts: ApiOpts = {}): Promise<T> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const method = opts.method || 'GET';
  if (!['GET', 'HEAD', 'OPTIONS'].includes(method)) {
    const csrf = csrfToken();
    if (csrf) headers['X-CSRF-Token'] = csrf;
  }
  return apiFetch(path, {
    method,
    headers,
    credentials: 'same-origin',
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  }).then((res) => {
    if (res.status === 204) return null as T;
    return res.json().catch(() => null).then((json) => {
      if (!res.ok) {
        // Sesión expirada o revocada: sin esto, el token muerto seguía en localStorage
        // y CADA pantalla mostraba "API respondió 401" sin decir que hay que volver a
        // entrar — el usuario quedaba atascado hasta limpiar el navegador a mano.
        // Solo con sesión activa: un 401 de /auth/login es "contraseña incorrecta" y
        // lo maneja el propio formulario.
        if (res.status === 401 && state.user) expireSession();
        const err = new Error((json && json.error) || 'API respondió ' + res.status) as ApiError;
        err.status = res.status;
        err.fields = json && json.fields;
        throw err;
      }
      return json as T;
    });
  });
}

export function adminApiRaw<T = any>(path: string, body: Blob, contentType: string): Promise<T> {
  const headers: Record<string, string> = { 'Content-Type': contentType || 'application/octet-stream' };
  const csrf = csrfToken();
  if (csrf) headers['X-CSRF-Token'] = csrf;
  return apiFetch(path, {
    method: 'POST',
    headers,
    credentials: 'same-origin',
    body,
  }).then((res) => {
    if (res.status === 204) return null as T;
    return res.json().catch(() => null).then((json) => {
      if (!res.ok) {
        if (res.status === 401 && state.user) expireSession();
        const err = new Error((json && json.error) || 'API respondió ' + res.status) as ApiError;
        err.status = res.status;
        err.fields = json && json.fields;
        throw err;
      }
      return json as T;
    });
  });
}

export function adminApiBlob(path: string, opts: ApiOpts = {}): Promise<Blob> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const method = opts.method || 'GET';
  if (!['GET', 'HEAD', 'OPTIONS'].includes(method)) {
    const csrf = csrfToken();
    if (csrf) headers['X-CSRF-Token'] = csrf;
  }
  return apiFetch(path, {
    method,
    headers,
    credentials: 'same-origin',
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  }).then((res) => {
    if (!res.ok) {
      return res.json().catch(() => null).then((json) => {
        throw new Error((json && json.error) || 'API respondió ' + res.status);
      });
    }
    return res.blob();
  });
}

// ---------- toasts: sonido + auto-dismiss ----------
let successToastTimer: ReturnType<typeof setTimeout> | null = null;
let audioCtx: AudioContext | null = null;

export function isSoundMuted(): boolean {
  try { return localStorage.getItem('crea-admin-sound-muted') === '1'; } catch { return false; }
}

export function playToastSound(kind: 'error' | 'success') {
  if (isSoundMuted()) return;
  try {
    const Ctx = window.AudioContext || (window as any).webkitAudioContext;
    if (!Ctx) return;
    audioCtx = audioCtx || new Ctx();
    if (audioCtx.state === 'suspended') audioCtx.resume();
    const freqs = kind === 'error' ? [392] : [523.25, 659.25];
    freqs.forEach((freq, i) => {
      const t0 = audioCtx!.currentTime + i * 0.09;
      const osc = audioCtx!.createOscillator();
      const gain = audioCtx!.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(0.12, t0 + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.14);
      osc.connect(gain).connect(audioCtx!.destination);
      osc.start(t0);
      osc.stop(t0 + 0.16);
    });
  } catch { /* autoplay bloqueado o Web Audio no soportado */ }
}

export function setState(patch: Partial<State>) {
  for (const k in patch) {
    if (Object.prototype.hasOwnProperty.call(patch, k)) {
      (state as any)[k] = (patch as any)[k];
    }
  }
  // Los errores NO se auto-cierran: publicar, distribuir o enviar el newsletter puede
  // fallar y desaparecer en 6s no dejaba rastro de qué pasó. Se cierran con la × o al
  // navegar. Los éxitos sí caducan solos — confirmar algo dos veces no aporta nada.
  if (Object.prototype.hasOwnProperty.call(patch, 'errorMsg')) {
    errorDeCarga = Boolean(patch.dataError); // las cargas ponen los dos a la vez
    if (patch.errorMsg) playToastSound('error');
  }
  if (Object.prototype.hasOwnProperty.call(patch, 'successMsg')) {
    if (successToastTimer) { clearTimeout(successToastTimer); successToastTimer = null; }
    if (patch.successMsg) {
      playToastSound('success');
      successToastTimer = setTimeout(() => { state.successMsg = null; renderToastsFn(); }, 4000);
    }
  }
  renderFn();
}

export function setData(patch: Partial<AdminData>) {
  state.data = Object.assign({}, state.data, patch);
  renderFn();
}

export function loadProposals(key: string, query: string) {
  if (state.data.proposalsByKey[key]) return;
  adminApi<Proposal[]>(`/api/editorial/proposals?${query}`)
    .then((rows) => {
      const byKey = Object.assign({}, state.data.proposalsByKey);
      byKey[key] = rows;
      setData({ proposalsByKey: byKey });
    })
    .catch((err: ApiError) => { setState({ errorMsg: err.message, dataError: err.message }); });
}

export function invalidateProposals() {
  state.data.proposalsByKey = {};
}

// ---------- RADAR: carga server-side (filtros + paginación viven en la API) ----------

export const RADAR_PAGE = 50;

// Pide RADAR_PAGE+1 filas: si llegan PAGE+1 hay más páginas — evita un COUNT
// extra en el API solo para mostrar "Cargar más".
export function loadRadarTopics(reset: boolean) {
  const offset = reset ? 0 : (state.data.topics || []).length;
  const p = new URLSearchParams();
  if (state.radarSource !== 'Todas') p.set('source', state.radarSource);
  if (state.radarStatus !== 'Todos') p.set('status', state.radarStatus);
  if (state.radarVerification !== 'Todos') p.set('verification_status', state.radarVerification);
  p.set('limit', String(RADAR_PAGE + 1));
  if (offset > 0) p.set('offset', String(offset));
  adminApi<Topic[]>('/api/listening/topics?' + p.toString())
    .then((rows) => {
      const hasMore = rows.length > RADAR_PAGE;
      const page = hasMore ? rows.slice(0, RADAR_PAGE) : rows;
      // Dedupe por id: un topic detectado entre página y página desplazaría el offset.
      const prev = reset ? [] : (state.data.topics || []);
      const seen = new Set(prev.map((t) => t.id));
      setState({
        data: Object.assign({}, state.data, { topics: prev.concat(page.filter((t) => !seen.has(t.id))) }),
        radarTopicsHasMore: hasMore,
      });
    })
    .catch((err: ApiError) => { setState({ errorMsg: err.message, dataError: err.message }); });
}

// Best-effort: si falla, las tarjetas muestran "—" (la lista sí reporta error).
export function loadRadarSummary() {
  adminApi<TopicSummary>('/api/listening/topics/summary')
    .then((r) => { setData({ topicSummary: r }); })
    .catch(() => { /* tarjetas en guion */ });
}

// Historial de análisis del Motor Editorial de un topic (R2-21). No repite el
// fetch si ya está en caché — refrescar (tras generar uno nuevo) pasa force:true.
export function loadRadarAnalysis(topicId: number, force?: boolean) {
  const cached = state.radarAnalysisByTopic[topicId];
  if (!force && cached) return;
  const put = (rows: EditorialAnalysis[] | null | undefined) => {
    setState({ radarAnalysisByTopic: Object.assign({}, state.radarAnalysisByTopic, { [topicId]: rows }) });
  };
  if (cached === null) put(undefined); // reintento: vuelve a "cargando"
  adminApi<EditorialAnalysis[]>(`/api/listening/topics/${topicId}/analysis`)
    .then(put)
    .catch(() => put(null));
}

// Candidatos del boletín (R2-33): RADAR propone por CREA Score. Se pide a
// demanda (botón), no en cada render — es la misma lista que RADAR, no hace
// falta duplicar el fetch automáticamente.
export function loadNewsletterCandidates() {
  setState({ newsletterCandidatesLoading: true });
  adminApi<Topic[]>('/api/listening/topics?order=score&limit=20')
    .then((rows) => {
      const candidates = rows.filter((t) => t.verification_status !== 'risk').slice(0, 15);
      setState({ newsletterCandidates: candidates, newsletterCandidatesLoading: false });
    })
    .catch((err: ApiError) => { setState({ newsletterCandidatesLoading: false, errorMsg: err.message }); });
}

// Guard contra respuestas fuera de orden al alternar 7d/30d rápido.
export function loadRadarStats() {
  const days = state.radarStatsDays || 30;
  adminApi<RadarStats>('/api/listening/radar-stats?days=' + days)
    .then((r) => {
      if ((state.radarStatsDays || 30) !== days) return;
      setState({ radarStatsError: null, data: Object.assign({}, state.data, { radarStats: r }) });
    })
    .catch((err: ApiError) => {
      if ((state.radarStatsDays || 30) !== days) return;
      setState({ radarStatsError: err.message });
    });
}

// Botón ↻ del shell. Las políticas de caché del panel son tres distintas
// (proposalsByKey cachea para siempre, RADAR por tab, el resto refetchea) y ninguna
// pantalla salvo RADAR tenía forma de forzar recarga. Tirar TODO el caché y recargar
// la pantalla activa es derrochador a propósito: es un botón manual, no un poll, y
// así no hay que mantener un mapa pantalla → claves que invalidar.
export function refreshCurrentScreen() {
  const screen = state.screen;
  setState({ data: initialData(), dataError: null, errorMsg: null, loadErrors: {} });
  // El Editor con una pieza abierta se excluye a propósito: su dato vivo es el
  // borrador que se está escribiendo, y recargarlo desde el servidor lo pisa con la
  // última versión guardada. Se refrescan las listas del picker, nunca la pieza
  // abierta. (Sin este guard, ↻ deshacía justo lo que editorDraft protege.)
  if (screen === 'editor' && state.editorDraft) {
    loadProposals('borrador', 'status=borrador');
    loadProposals('en_revision', 'status=en_revision');
    if (state.editorProposalId) loadEditorExtras(state.editorProposalId);
    return;
  }
  loadScreenData(screen);
}

// Los ~20 fetches de loadScreenData eran la misma línea copiada: pedir, guardar bajo
// una clave de AdminData, y ante error poner el toast + dataError (que es lo que
// evita que la pantalla se quede en "Cargando…" para siempre). Ahora se declara qué
// se pide y dónde va; el manejo de error es imposible de olvidar.
function fetchInto<K extends keyof AdminData>(path: string, key: K) {
  adminApi<AdminData[K]>(path)
    .then((r) => { setData({ [key]: r } as Partial<AdminData>); })
    .catch((err: ApiError) => { setState({ errorMsg: err.message, dataError: err.message }); });
}

function loadPart<T>(part: LoadPart, path: string, done: (result: T) => void) {
  adminApi<T>(path).then(done)
    .catch((err: ApiError) => { setState({ loadErrors: { ...state.loadErrors, [part]: err.message } }); });
}

// R2-38 y R2-59: renders por canal e historial de versiones, independientes del borrador.
// Se vacían aquí y no al llegar la pieza: si contestaban antes, ese reset los borraba.
function loadEditorExtras(id: number) {
  state.editorRenders = null;
  state.editorVersions = null;
  loadPart<ContentRender[]>('renders', `/api/content/renders?proposal_id=${id}`, (editorRenders) => { setState({ editorRenders }); });
  loadPart<ProposalVersion[]>('versions', `/api/editorial/proposals/${id}/versions`, (editorVersions) => { setState({ editorVersions }); });
}

// R2-59: autosave contra recarga accidental — es solo del navegador (localStorage),
// nunca toca el servidor ni el historial de content_proposal_versions (eso es
// 'human_save', un guardado explícito). Cada acceso va envuelto en try/catch: modo
// privado, cuota llena o bloqueo del sitio no deben romper la edición, solo dejan
// de ofrecer el autosave.
export type EditorAutosaveForm = Omit<EditorDraft, 'image_prompt' | 'sensibilidad'>;
export interface EditorAutosaveEntry {
  savedAt: string;
  form: EditorAutosaveForm;
}

function autosaveKey(proposalId: number): string {
  return `crea-editor-autosave-${proposalId}`;
}

export function readEditorAutosave(proposalId: number): EditorAutosaveEntry | null {
  try {
    const raw = localStorage.getItem(autosaveKey(proposalId));
    return raw ? (JSON.parse(raw) as EditorAutosaveEntry) : null;
  } catch {
    return null;
  }
}

export function writeEditorAutosave(proposalId: number, form: EditorAutosaveForm) {
  try {
    localStorage.setItem(autosaveKey(proposalId), JSON.stringify({ savedAt: new Date().toISOString(), form }));
  } catch {
    // localStorage no disponible (privado/cuota) — el autosave es conveniencia, no crítico.
  }
}

export function clearEditorAutosave(proposalId: number) {
  try {
    localStorage.removeItem(autosaveKey(proposalId));
  } catch {
    // ver writeEditorAutosave
  }
}

export function loadScreenData(screen: Screen, extra?: number | null) {
  state.dataError = null;
  state.loadErrors = {};
  if (screen === 'dashboard') {
    loadProposals('en_revision', 'status=en_revision');
    if (state.user!.role === 'produccion') loadProposals('mine', 'author_id=' + state.user!.id);
    if (!state.data.ideas) fetchInto('/api/editorial/ideas', 'ideas');
    // Tarjetas y avisos del inicio del director. Best-effort a propósito: si alguno
    // falla, su tarjeta muestra "—" en vez de tumbar toda la pantalla de inicio.
    if (state.user!.role === 'director') {
      loadProposals('propuesta', 'status=propuesta');
      loadProposals('published', 'status=published');
      loadPart<Lead[]>('leads', '/api/commercial/leads', (r) => { setData({ leads: r }); });
      adminApi<ActivityEntry[]>('/api/admin/activity?limit=20').then((r) => { setData({ activity: r }); }).catch(() => { /* sin aviso de fallos */ });
    }
  } else if (screen === 'ideas') {
    fetchInto('/api/editorial/ideas', 'ideas');
  } else if (screen === 'editor') {
    const id = extra != null ? extra : state.editorProposalId;
    loadProposals('borrador', 'status=borrador');
    loadProposals('en_revision', 'status=en_revision');
    if (id) {
      adminApi<Proposal>(`/api/editorial/proposals/${id}`).then((p) => {
        const serverDraft: EditorDraft = {
          title: p.title || '', body: p.body || '', section: p.section || '', dek: p.dek || '', slug: p.slug || '',
          cover_image_url: p.cover_image_url || '', cover_caption: p.cover_caption || '', author_name: p.author_name || state.user!.name,
          is_sponsored: Boolean(p.is_sponsored), sponsor_name: p.sponsor_name || '',
          image_prompt: p.image_prompt || '', sensibilidad: p.sensibilidad || null,
          editorial_directive: p.editorial_directive || '',
        };
        // R2-59: si hay un autosave local más nuevo y distinto de lo que ya está
        // guardado en el servidor, se ofrece restaurarlo — no se aplica solo.
        const autosave = readEditorAutosave(id);
        const autosaveDiffers = autosave && (autosave.form.title !== serverDraft.title || autosave.form.body !== serverDraft.body);
        setState({
          editorProposalId: id, notaPreviewHtml: null, editorImagePrompt: null,
          editChatMessages: [], editChatPending: [], editChatModel: null, editChatProvider: null,
          editChatUsesLeft: null, editChatError: null,
          regeneratingRenderChannel: null,
          editorAutosavePending: autosaveDiffers ? { savedAt: autosave!.savedAt, form: autosave!.form } : null,
          editorDraft: serverDraft,
        });
        if (autosave && !autosaveDiffers) clearEditorAutosave(id); // idéntico al servidor: nada que ofrecer
      }).catch((err: ApiError) => { setState({ errorMsg: err.message, dataError: err.message }); });
      loadEditorExtras(id);
    }
  } else if (screen === 'aprobacion') {
    loadProposals('en_revision', 'status=en_revision');
    loadProposals('published', 'status=published');
    loadPart<DistChannel[]>('distChannels', '/api/distribution/channels', (distChannels) => { setData({ distChannels }); });
    loadPart<DistLogEntry[]>('distLog', '/api/distribution/log?limit=30', (distLog) => { setData({ distLog }); });
  } else if (screen === 'comercial') {
    fetchInto('/api/commercial/clients', 'clients');
  } else if (screen === 'leads') {
    fetchInto('/api/commercial/leads', 'leads');
  } else if (screen === 'metricas') {
    fetchInto('/api/editorial/metrics', 'metrics');
  } else if (screen === 'radar') {
    // Carga perezosa por tab con caché: cambiar de tab no refetchea lo que ya
    // está cargado (los datos se refrescan con el botón ↻ o tras mutaciones).
    if (state.radarTab === 'competencia') {
      if (!state.data.competitors) {
        fetchInto('/api/listening/competitors', 'competitors');
      }
    } else if (state.radarTab === 'fuentes') {
      if (!state.data.radarSources) {
        fetchInto('/api/listening/radar-sources', 'radarSources');
      }
    } else {
      if (!state.data.topics) loadRadarTopics(true);
      if (!state.data.topicSummary) loadRadarSummary();
      if (!state.data.radarStats) loadRadarStats();
    }
  } else if (screen === 'propuestas') {
    loadProposals('propuesta', 'status=propuesta');
    loadProposals('rechazada', 'status=rechazada');
  } else if (screen === 'producciones') {
    fetchInto('/api/admin/social', 'socialPosts');
  } else if (screen === 'publicadas') {
    loadProposals('published', 'status=published');
    loadPart<StudioMagazineItem[]>('magazines', '/api/studio/admin/magazines', (studioMagazines) => { setData({ studioMagazines }); });
  } else if (screen === 'configuracion') {
    // Un configTab heredado ('usuarios' por default) no debe disparar fetches de otro rol.
    const isDirector = state.user!.role === 'director';
    const tabs = configTabs(state.user!.role, state.requiresTwoFaSetup);
    const tab = tabs.includes(state.configTab) ? state.configTab : tabs[0];
    if (tab === 'usuarios') fetchInto('/api/auth/users', 'users');
    if (tab === 'permisos' && !state.data.roleModules) fetchInto('/api/auth/roles', 'roleModules');
    if (tab === 'integraciones') fetchInto('/api/admin/integrations', 'integrations');
    if (tab === 'newsletter') {
      if (isDirector) fetchInto('/api/newsletter/settings', 'newsletterSettings');
      loadPart<NewsletterEvent[]>('events', '/api/newsletter/events', (r) => { setData({ newsletterEvents: r }); });
    }
    if (tab === 'servicios') fetchInto('/api/commercial/services', 'services');
    if (tab === 'publicidad') fetchInto('/api/commercial/ads', 'ads');
    if (tab === 'cuentas-fb') fetchInto('/api/listening/competitors/accounts', 'fbAccounts');
    if (tab === 'metricas-sitio') fetchInto('/api/admin/site-metrics', 'siteMetrics');
    if (tab === 'perfil') {
      fetchInto('/api/auth/me', 'myProfile');
      if (isDirector && !state.requiresTwoFaSetup) fetchInto('/api/admin/editorial-settings', 'editorialSettings');
      if (!state.requiresTwoFaSetup) loadPart<TrustedDevice[]>('devices', '/api/auth/devices', (r) => { setData({ trustedDevices: r }); });
    }
  } else if (screen === 'hermes') {
    fetchInto('/api/admin/activity?limit=20', 'activity');
  } else if (screen === 'pipeline') {
    fetchInto('/api/editorial/pipeline', 'pipeline');
    loadPart<{ count: number }>('subscribers', '/api/newsletter/subscribers/count', (r) => { setState({ newsletterSubscriberCount: r.count }); });
    if (!state.newsletterContent) {
      loadPart<NewsletterContent | null>('newsletter', '/api/newsletter/pending', (r) => { if (r) setState({ newsletterContent: r }); });
    }
  }
}

// ---------- helpers de estado compartidos por acciones ----------

export function mergeKey<T extends Record<string, unknown>>(obj: T, key: string, value: unknown): T {
  return { ...obj, [key]: value };
}

export function setProposalsKey(key: string, list: Proposal[]) {
  const byKey = Object.assign({}, state.data.proposalsByKey);
  byKey[key] = list;
  setData({ proposalsByKey: byKey });
}
