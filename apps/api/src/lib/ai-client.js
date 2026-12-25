const config = require('../config');
const { SECTIONS } = require('./sections');

const NOUS_BASE = 'https://inference-api.nousresearch.com/v1';
const PERPLEXITY_BASE = 'https://api.perplexity.ai';
const OPENROUTER_BASE = 'https://openrouter.ai/api/v1';

const MODELS = {
  default: config.aiModelDefault,
  complex: config.aiModelComplex,
  qa: config.aiModelQa,
};

const FALLBACK_STATUSES = new Set([402, 404, 408, 429]);

class AiProviderError extends Error {
  constructor(provider, model, status, code, latencyMs) {
    super(`${provider} (${model}) falló: ${status || code}`);
    this.name = 'AiProviderError';
    this.provider = provider;
    this.model = model;
    this.status = status || null;
    this.code = code;
    this.latencyMs = latencyMs;
  }
}

function canFallback(error) {
  return error instanceof AiProviderError
    && (error.status == null || FALLBACK_STATUSES.has(error.status) || error.status >= 500);
}

function failedAttempt(error, provider, model) {
  return {
    provider,
    model,
    status: error instanceof AiProviderError ? error.status : null,
    reason: error instanceof AiProviderError ? error.code : 'unexpected',
    latency_ms: error instanceof AiProviderError ? error.latencyMs : null,
  };
}

async function requestNousCompletion(model, systemPrompt, userMessage) {
  const startedAt = Date.now();
  let res;
  try {
    res = await fetch(`${NOUS_BASE}/chat/completions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.nousPortalKey}`,
        'Content-Type': 'application/json',
      },
      signal: AbortSignal.timeout(config.aiTextTimeoutMs),
      body: JSON.stringify({
        model,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userMessage },
        ],
        temperature: 0.7,
        max_tokens: 8192,
      }),
    });
  } catch (error) {
    throw new AiProviderError('nous', model, null, error.name === 'TimeoutError' ? 'timeout' : 'network', Date.now() - startedAt);
  }
  const json = await res.json().catch(() => null);
  if (!res.ok) throw new AiProviderError('nous', model, res.status, `http_${res.status}`, Date.now() - startedAt);
  const content = json && json.choices && json.choices[0] && json.choices[0].message && json.choices[0].message.content;
  if (!content) throw new AiProviderError('nous', model, 502, 'empty_response', Date.now() - startedAt);
  return { content, usage: json.usage || null, requestedModel: model, model: json.model || model, provider: 'nous', latencyMs: Date.now() - startedAt };
}

async function requestOpenRouterTextCompletion(model, systemPrompt, userMessage) {
  const startedAt = Date.now();
  let res;
  try {
    res = await fetch(`${OPENROUTER_BASE}/chat/completions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.openrouterKey}`,
        'Content-Type': 'application/json',
        'HTTP-Referer': config.publicSiteUrl,
        'X-OpenRouter-Title': 'CREA Command Center',
      },
      signal: AbortSignal.timeout(config.aiTextTimeoutMs),
      body: JSON.stringify({
        model,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userMessage },
        ],
        temperature: 0.7,
        max_tokens: 8192,
      }),
    });
  } catch (error) {
    throw new AiProviderError('openrouter', model, null, error.name === 'TimeoutError' ? 'timeout' : 'network', Date.now() - startedAt);
  }
  const json = await res.json().catch(() => null);
  if (!res.ok) throw new AiProviderError('openrouter', model, res.status, `http_${res.status}`, Date.now() - startedAt);
  if (json && json.error) {
    const status = Number(json.error.code) || 502;
    throw new AiProviderError('openrouter', model, status, 'provider_error', Date.now() - startedAt);
  }
  const choice = json && json.choices && json.choices[0];
  const content = choice && choice.message && choice.message.content;
  if (!content || choice.finish_reason === 'error' || choice.error) {
    const status = Number(choice && choice.error && choice.error.code) || 502;
    throw new AiProviderError('openrouter', model, status, content ? 'provider_error' : 'empty_response', Date.now() - startedAt);
  }
  return { content, usage: json.usage || null, requestedModel: model, model: json.model || model, provider: 'openrouter', latencyMs: Date.now() - startedAt };
}

async function chatComplete(systemPrompt, userMessage, modelKey, primaryProvider) {
  modelKey = modelKey || 'default';
  const primaryModel = MODELS[modelKey];
  const hasOpenRouterFallback = Boolean(config.openrouterKey && config.aiOpenRouterFallbackModel);
  const hasNousFallback = Boolean(config.aiModelFallback && config.aiModelFallback !== primaryModel);
  const chain = primaryProvider === 'openrouter' && hasOpenRouterFallback
    ? [{ provider: 'openrouter', model: config.aiOpenRouterFallbackModel }]
    : [{ provider: 'nous', model: primaryModel }];
  if (chain[0].provider === 'nous') {
    // Cross-provider primero: si Nous falla, probar OpenRouter antes que otro
    // modelo de Nous — un segundo modelo de Nous casi siempre "funciona" y el
    // fallback a OpenRouter nunca se alcanzaba (verificado en activity_log).
    if (hasOpenRouterFallback) chain.push({ provider: 'openrouter', model: config.aiOpenRouterFallbackModel });
    if (hasNousFallback) chain.push({ provider: 'nous', model: config.aiModelFallback });
  } else {
    chain.push({ provider: 'nous', model: primaryModel });
  }
  const attempts = [];

  for (let i = 0; i < chain.length; i++) {
    const attempt = chain[i];
    try {
      const result = attempt.provider === 'nous'
        ? await requestNousCompletion(attempt.model, systemPrompt, userMessage)
        : await requestOpenRouterTextCompletion(attempt.model, systemPrompt, userMessage);
      const output = {
        ...result,
        usedFallback: i > 0,
        fallbackReason: attempts[0] ? attempts[0].reason : null,
        attempts,
      };
      console.info('[ai_completion]', JSON.stringify({
        provider: output.provider,
        requested_model: output.requestedModel,
        model: output.model,
        latency_ms: output.latencyMs,
        tokens: output.usage && output.usage.total_tokens || null,
        used_fallback: output.usedFallback,
        fallback_reason: output.fallbackReason,
      }));
      return output;
    } catch (error) {
      attempts.push(failedAttempt(error, attempt.provider, attempt.model));
      if (i === chain.length - 1) {
        const combined = new Error(`IA no disponible tras ${attempts.length} intento(s): ${attempts.map((a) => `${a.provider}/${a.model} (${a.reason})`).join(' | ')}`);
        combined.attempts = attempts;
        throw combined;
      }
      // canFallback() solo aplica quedándose en el MISMO provider: un 401/403 ahí
      // es un error persistente que reintentar no arregla. Cruzar de provider SÍ
      // vale la pena pase lo que pase — sus credenciales/estado son independientes
      // (verificado en prod: un 401 de OpenRouter frenaba la cadena antes de
      // llegar al último recurso de Nous).
      const next = chain[i + 1];
      if (next.provider === attempt.provider && !canFallback(error)) throw error;
    }
  }
}

// Directriz editorial (por-nota o default global desde editorial_settings): va
// primero en el user prompt para que la IA la aplique antes de redactar, no
// después de ya haber generado algo que habría que tirar.
function directiveBlock(directive) {
  const clean = directive && String(directive).trim();
  return clean ? `Directriz editorial — aplícala antes que nada: ${clean}\n\n` : '';
}

function parseJson(text) {
  const match = text.match(/\{[\s\S]*\}|\[[\s\S]*\]/);
  const raw = match ? match[0] : text;
  try {
    return JSON.parse(raw);
  } catch (err) {
    // Modelos débiles (fallback gratis de OpenRouter) a veces devuelven una
    // palabra suelta sin comillas donde tocaba boolean/string, ej.
    // `"reliable": moderately` en vez de `"reliable": false`. Reparación
    // mínima: comillar cualquier palabra suelta tras ":" que no sea
    // true/false/null (esas sí son JSON válido).
    const repaired = raw.replace(/:(\s*)([a-zA-Z][a-zA-Z0-9_]*)(\s*[,}\]])/g, (m, pre, word, post) => (
      ['true', 'false', 'null'].includes(word) ? m : `:${pre}"${word}"${post}`
    ));
    return JSON.parse(repaired);
  }
}

function stripLeadingDuplicateTitle(body, title) {
  const text = String(body || '').replace(/^\uFEFF/, '');
  const lines = text.split(/\r?\n/);
  const first = lines.findIndex((line) => line.trim());
  if (first === -1 || !title) return text;

  let heading = lines[first].trim().replace(/^#{1,6}\s+/, '').trim();
  const emphasis = heading.match(/^(\*\*|__)([\s\S]+)\1$/);
  if (emphasis) heading = emphasis[2].trim();
  const comparable = (value) => String(value).normalize('NFKC').replace(/\s+/g, ' ').trim().toLocaleLowerCase('es-MX');
  if (comparable(heading) !== comparable(title)) return text;

  let next = first + 1;
  while (next < lines.length && !lines[next].trim()) next++;
  return lines.slice(next).join('\n').trimEnd();
}

// Búsqueda real de tendencias vía Perplexity Sonar Pro (tiene acceso a web
// en vivo). Nous Portal/Hermes NO buscaba nada — solo alucinaba desde su
// corte de entrenamiento, por eso salían notas fechadas en 2024.
async function perplexitySearch(systemPrompt, userMessage) {
  const res = await fetch(`${PERPLEXITY_BASE}/chat/completions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${config.apiKeys.perplexity}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: 'sonar-pro',
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userMessage },
      ],
      temperature: 0.2,
    }),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Perplexity respondió ${res.status}: ${text.slice(0, 300)}`);
  }
  const json = await res.json();
  const content = json.choices[0].message.content;
  if (!content) throw new Error('Perplexity no devolvió contenido');
  return { content, usage: json.usage || null };
}

async function detectTopics(query) {
  const { VERIFICATION_JSON_SPEC } = require('./topic-verification');
  const fecha = new Date().toLocaleDateString('es-MX', { year: 'numeric', month: 'long', day: 'numeric' });
  const system = `Eres un analista de tendencias y verificación para un medio editorial en Perote, Veracruz, México. Detectas temas relevantes y evalúas si son defendibles (no rumor ni clickbait). Hoy es ${fecha}. Busca en la web noticias y tendencias recientes (últimos días) — nunca reportes eventos de años anteriores como si fueran de hoy.`;
  const user = `Busca tendencias y noticias actuales relevantes para un medio de contenido en Perote, Veracruz sobre: "${query}".

Para cada topic, devuelve un JSON array con objetos: title, source (Web Search), mentions (número estimado de interés, NO es confianza), sentiment (positivo/negativo/neutral), antecedentes, actores, angulos, audiencia.
En "antecedentes" siempre precisa cuándo ocurrió el hecho (fecha exacta o al menos día/semana aproximada según la fuente) — si la fuente no da fecha, dilo explícitamente ("fecha exacta no reportada por la fuente").

${VERIFICATION_JSON_SPEC}

Devuelve SOLO el JSON array, sin texto adicional. Máximo 5 topics.`;
  const { content, usage } = await perplexitySearch(system, user);
  return { topics: parseJson(content), usage, model: 'sonar-pro', provider: 'perplexity' };
}

// Clasifica temas a partir de markdown YA scrapeado (Firecrawl). No busca en la
// web — solo analiza el texto dado, igual que enrichFacebookTopics. Usado por
// topic-detection cuando hay FIRECRAWL_API_KEY + URLs de fuentes.
// markdownSources: [{ url, markdown }]
async function detectTopicsFromMarkdown(query, markdownSources) {
  const { VERIFICATION_JSON_SPEC } = require('./topic-verification');
  const fecha = new Date().toLocaleDateString('es-MX', { year: 'numeric', month: 'long', day: 'numeric' });
  const system = `Eres un analista de tendencias y verificación para un medio editorial en Perote, Veracruz, México. Hoy es ${fecha}. Vas a recibir markdown YA scrapeado de sitios web públicos — no busques nada, solo analiza el texto dado. Evalúa defensibilidad (no rumor ni clickbait). Nunca reportes eventos de años anteriores como si fueran de hoy.`;
  const blocks = (markdownSources || []).map((s, i) => {
    const body = String(s.markdown || '').slice(0, 6000);
    return `### Fuente ${i + 1}: ${s.url || 'sin-url'}\n${body}`;
  }).join('\n\n');
  const user = `Consulta editorial: "${query}".

Markdown de fuentes:
${blocks}

A partir SOLO de ese markdown, extrae temas actuales relevantes para un medio en Perote, Veracruz. Para cada topic, JSON array con: title, source (Web Search), mentions (0 si no hay dato), sentiment (positivo/negativo/neutral), antecedentes, actores, angulos, audiencia.
En "antecedentes" precisa cuándo ocurrió el hecho según la fuente — si no hay fecha, dilo explícitamente.
En evidence.url usa solo URLs que aparezcan en el markdown de entrada (o la URL de la sección Fuente N).

${VERIFICATION_JSON_SPEC}

Devuelve SOLO el JSON array, sin texto adicional. Máximo 5 topics. Si el markdown no trae temas útiles, devuelve [].`;
  // ponytail: radar provisional en OpenRouter primero (Nous como fallback), revertir a 'nous' cuando se resuelva el motivo del cambio
  const { content, usage, model, usedFallback } = await chatComplete(system, user, 'default', 'openrouter');
  return { topics: parseJson(content), usage, model, usedFallback, provider: 'firecrawl' };
}

// Radar de competencia: publicaciones recientes de medios competidores de la región,
// vía Perplexity (web en vivo). El resultado mapea 1:1 a columnas de competitor_posts (008).
async function detectCompetitorPosts(competitors) {
  const fecha = new Date().toLocaleDateString('es-MX', { year: 'numeric', month: 'long', day: 'numeric' });
  const system = `Eres un analista de competencia para CREA Contenidos, medio digital en Perote, Veracruz, México. Hoy es ${fecha}. Busca en la web publicaciones recientes (últimos días) de los medios competidores indicados — nunca reportes contenido de años anteriores como si fuera actual.`;
  const user = `Medios competidores a revisar: ${competitors.join(', ')}.\n\nBusca sus publicaciones más recientes o con más interacción (notas, posts en redes sociales). Devuelve SOLO un JSON array (máximo 10 objetos) con: source_platform (facebook/instagram/tiktok/web), source_account (nombre del medio o cuenta), post_url, post_text (texto o resumen del post), post_date (ISO 8601, o null si la fuente no da fecha — no la inventes), reactions, comments, shares (números; 0 si no hay dato), media_type (texto/foto/video o null).`;
  const { content } = await perplexitySearch(system, user);
  return parseJson(content);
}

// Genera temas de RADAR a partir de publicaciones YA scrapeadas de Facebook
// (competitor_posts, source_platform='facebook'). A diferencia de detectTopics/
// detectCompetitorPosts, acá NO se busca en la web — el texto ya viene dado por
// el scraper — así que basta chatComplete (Nous) en vez de Perplexity.
// De 3 en 3: con lotes grandes el modelo contesta en prosa, manda JSON roto o se
// salta publicaciones, y el cruce con `posts` es por posición. Un lote que falla se
// parte en publicaciones sueltas; si una falla dos veces queda como objeto vacío y
// el tema se crea igual con su texto.
const FB_TOPICS_BATCH = 3;

async function enrichFacebookTopics(posts) {
  const enriched = [];
  for (let i = 0; i < posts.length; i += FB_TOPICS_BATCH) {
    enriched.push(...await enrichFacebookSafe(posts.slice(i, i + FB_TOPICS_BATCH)));
  }
  return enriched;
}

async function enrichFacebookSafe(batch, attempt = 1) {
  try {
    const reply = await enrichFacebookBatch(batch);
    // Con una sola publicación a veces llega el objeto suelto, sin array.
    const list = batch.length === 1 && !Array.isArray(reply) ? [reply] : reply;
    if (!Array.isArray(list) || list.length !== batch.length) throw new Error(`se esperaban ${batch.length} temas`);
    return list;
  } catch (err) {
    console.warn(`enrichFacebookTopics (${batch.length} post, intento ${attempt}): ${err.message}`);
    if (batch.length > 1) {
      const singles = [];
      for (const post of batch) singles.push(...await enrichFacebookSafe([post]));
      return singles;
    }
    return attempt < 2 ? enrichFacebookSafe(batch, attempt + 1) : [{}];
  }
}

async function enrichFacebookBatch(posts) {
  const { VERIFICATION_JSON_SPEC } = require('./topic-verification');
  const fecha = new Date().toLocaleDateString('es-MX', { year: 'numeric', month: 'long', day: 'numeric' });
  const system = `Eres un analista de tendencias y verificación para un medio editorial en Perote, Veracruz, México. Hoy es ${fecha}. Vas a recibir publicaciones YA recopiladas de Facebook — no busques nada, solo analiza el texto. Un solo post de red social suele ser source_count=1 y kind social; no marques verified sin fuente primaria o corroboración.`;
  const postsJson = JSON.stringify(posts.map((p) => ({ source_account: p.source_account, post_text: p.post_text, post_date: p.post_date, post_url: p.post_url || null })));
  const user = `Publicaciones (array de longitud ${posts.length}):
${postsJson}

Para CADA publicación, en el mismo orden, devuelve un objeto con: title (tema editorial breve, no copies el texto literal), sentiment (positivo/negativo/neutral), antecedentes (qué pasó y cuándo, según post_date — si no hay fecha dilo explícitamente), actores, angulos, audiencia,
source (usa "Facebook"),
evidence (incluye la cuenta y post_url si viene en la entrada).

${VERIFICATION_JSON_SPEC}

Devuelve SOLO un JSON array de longitud ${posts.length}, mismo orden que la entrada, sin texto adicional.`;
  // ponytail: radar provisional en OpenRouter primero (Nous como fallback), revertir a 'nous' cuando se resuelva el motivo del cambio
  const { content } = await chatComplete(system, user, 'default', 'openrouter');
  return parseJson(content);
}

// R2-22: si el tema tiene un análisis del Motor Editorial (editorial_analyses),
// resume los campos ya sintetizados para que generateProposal() los use en
// vez de (o además de) la ficha cruda del tema — sin esto, generar-propuesta
// sigue leyendo solo topics, comportamiento idéntico a antes de esta fase.
function analysisBlock(analysis) {
  if (!analysis) return '';
  const parts = [];
  if (analysis.contexto) parts.push(`Contexto: ${analysis.contexto}`);
  if (analysis.por_que_importa) parts.push(`Por qué importa: ${analysis.por_que_importa}`);
  if (Array.isArray(analysis.implicaciones) && analysis.implicaciones.length) {
    parts.push(`Implicaciones: ${analysis.implicaciones.join('; ')}`);
  }
  if (Array.isArray(analysis.datos) && analysis.datos.length) {
    parts.push(`Datos: ${analysis.datos.map((d) => `${d.label}: ${d.value}`).join('; ')}`);
  }
  if (analysis.pendientes) parts.push(`Qué falta confirmar: ${analysis.pendientes}`);
  if (analysis.para_el_ciudadano) parts.push(`Qué necesita saber el ciudadano: ${analysis.para_el_ciudadano}`);
  if (analysis.relevancia_perote) parts.push(`Relevancia local: ${analysis.relevancia_perote}`);
  if (!parts.length) return '';
  return `\n\nAnálisis editorial CREA ya hecho (nivel ${analysis.analysis_level}) — enriquece el enfoque con esto, no te limites a repetir el resumen del tema:\n${parts.join('\n')}`;
}

// competitorPosts (opcional): posts de competencia ya recuperados por
// similarity() en content-engine/index.js — solo para que el modelo elija un
// ángulo distinto, nunca para copiar/parafrasear su texto (se le dice explícito).
// analysis (opcional, R2-22): fila más reciente de editorial_analyses para
// este topic, o null — sin análisis, el prompt queda igual que antes de R2-22.
async function generateProposal(context, format, angle, competitorPosts, directive, analysis) {
  const modelKey = format === 'guion_audio' || format === 'guion_video' ? 'complex' : 'default';
  const system = 'Eres un editor asistente para CREA Contenidos, un medio digital en Perote, Veracruz. Generas propuestas de contenido en español mexicano profesional.';
  const competitorBlock = competitorPosts && competitorPosts.length
    ? `\n\nCobertura reciente de competencia sobre temas similares (SOLO para elegir un ángulo distinto — NO copies ni parafrasees su texto):\n${JSON.stringify(competitorPosts.map((p) => ({ medio: p.source_account, texto: String(p.post_text || '').slice(0, 300) })))}`
    : '';
  const user = `${directiveBlock(directive)}Tema: ${context.title}\nDescripción: ${context.description || ''}\nAntecedentes: ${context.antecedentes || ''}\nActores: ${context.actores || ''}\nÁngulos sugeridos: ${context.angulos || ''}\nAudiencia: ${context.audiencia || ''}\nFormato pedido: ${format}\nÁngulo editorial: ${angle || 'libre'}${competitorBlock}${analysisBlock(analysis)}\n\nGenera una propuesta de contenido. Devuelve SOLO un JSON con: title, body (resumen de 2-3 párrafos), dek (subtítulo de 1 línea), section (una de: ${SECTIONS.join(', ')}), angulo, sensibilidad (verde/amarillo/rojo).`;
  const { content, ...metadata } = await chatComplete(system, user, modelKey);
  return { proposal: parseJson(content), ...metadata };
}

async function generateDraft(proposal, instructions, directive) {
  const system = 'Eres un redactor para CREA Contenidos, medio digital en Perote, Veracruz. Escribes artículos completos en español mexicano, tono profesional pero accesible. Devuelve texto plano, sin Markdown. NO repitas el título al inicio. NO uses emojis. NO uses caracteres CJK o no latinos.';
  const user = `${directiveBlock(directive)}Título: ${proposal.title}\nDek: ${proposal.dek || ''}\nSección: ${proposal.section || ''}\nÁngulo: ${proposal.angulo || ''}\nCuerpo actual: ${proposal.body || ''}\nInstrucciones del editor: ${instructions || 'ninguna'}\n\nEscribe únicamente el cuerpo completo del artículo, sin repetir el título.`;
  const { content } = await chatComplete(system, user, 'default');
  return stripLeadingDuplicateTitle(content, proposal.title);
}

// Chat de edición asistida en el editor: aplica una instrucción del encargado sobre
// párrafos existentes sin reescribir la nota completa — permite mostrar diff parcial
// y aceptar/rechazar cambio por cambio en vez de todo-o-nada. modelKey 'default' +
// primaryProvider 'openrouter' es el mismo patrón que detectTopicsFromMarkdown/
// enrichFacebookTopics: primer intento en el modelo free de OpenRouter
// (aiOpenRouterFallbackModel), Nous como respaldo pagado — feature nueva, sin
// presupuesto propio, con tope de 10 usos/día por usuario en la ruta.
async function editNoteChat(proposal, paragraphs, instruction, history) {
  const sensNote = proposal.sensibilidad === 'rojo' || proposal.sensibilidad === 'amarillo'
    ? ` Nota de sensibilidad ${proposal.sensibilidad}: mantén tono serio, no agregues acusaciones ni datos que no estén ya en el texto.`
    : '';
  const system = `Eres un editor de texto asistente para CREA Contenidos, medio digital en Perote, Veracruz. Vas a recibir el cuerpo de una nota dividido en párrafos numerados y una instrucción de edición del encargado. Aplica la instrucción solo donde corresponda.${sensNote} Nunca agregues ni elimines párrafos: la salida debe referirse al mismo número de párrafos, en el mismo orden. Español mexicano profesional, sin emojis, sin Markdown. Devuelve SOLO un JSON: {"changes": [{"index": <número de párrafo>, "text": "<párrafo reescrito completo>"}], "note": "<1 línea explicando qué cambiaste>"}. En "changes" incluye SOLO los párrafos que modificaste — omite los que dejas igual.`;
  const historyBlock = history && history.length
    ? `\nConversación previa (contexto, no repitas cambios ya aplicados):\n${history.map((h) => `${h.role === 'user' ? 'Editor' : 'IA'}: ${h.content}`).join('\n')}\n`
    : '';
  const user = `Título: ${proposal.title}\nSección: ${proposal.section || ''}\n\nPárrafos actuales:\n${paragraphs.map((p, i) => `[${i}] ${p}`).join('\n\n')}\n${historyBlock}\nInstrucción del editor: ${instruction}`;
  const { content, ...metadata } = await chatComplete(system, user, 'default', 'openrouter');
  return { result: parseJson(content), ...metadata };
}

async function qaCheck(title, body) {
  const system = "Eres un corrector de estilo para un medio editorial mexicano. Verificas: 1) Español correcto (gramática, ortografía), 2) Ausencia de caracteres no deseados (CJK, símbolos extraños, emojis colados), 3) Coherencia y fluidez. Devuelve un JSON con: score (0-100), issues (array de {type: 'symbol'|'grammar'|'coherence', line: número de línea, text: descripción}), summary (resumen en 1 línea). SOLO el JSON.";
  const user = `Título: ${title}\n\nCuerpo:\n${body}`;
  const { content } = await chatComplete(system, user, 'qa');
  return parseJson(content);
}

// Redacta las secciones editoriales del newsletter (nota del día, en breve, dato
// del día) a partir de los topics reales de RADAR. Modelo barato ('default'):
// es texto corto, no amerita el modelo complejo. El clima NUNCA pasa por acá —
// se arma con datos reales en weather-client.js para no dejar que el modelo
// invente temperaturas.
async function generateNewsletterEditorial(topics, weekday, date) {
  const system = 'Eres el editor matutino de CREA Contenidos en Perote, Veracruz. Escribes el newsletter diario "Buenos días, Perote": breve, útil, sin relleno, tono cercano y directo para adultos jóvenes (25-44 años). Nunca inventas datos que no estén en los temas proporcionados.';
  const topicsJson = JSON.stringify(topics.map((t) => ({
    title: t.title, sentiment: t.sentiment, antecedentes: t.antecedentes, angulos: t.angulos,
  })));
  const user = `TEMAS DETECTADOS HOY (RADAR):\n${topicsJson}\n\nFECHA: ${date}\nDÍA DE LA SEMANA: ${weekday}\n\nGenera las secciones del newsletter. Devuelve SOLO un JSON con:\n- notaDelDia: {titulo, cuerpo} — la noticia más relevante de los temas, 3-4 oraciones con datos concretos, sin adjetivos ni juicios.\n- enBreve: array de 2-4 strings, notas secundarias en 1-2 oraciones cada una.\n- datoDelDia: un dato curioso, histórico o estadístico sobre Perote, Veracruz (educativo, compartible, real — no lo inventes si no lo sabes con certeza, usa historia conocida de la región).\n\nReglas: máximo 400 palabras en total entre las tres secciones. Sin emojis. Sin clickbait. Si los temas no alcanzan para "en breve", devuelve un array más corto.`;
  const { content } = await chatComplete(system, user, 'default');
  return parseJson(content);
}

// Imagen de portada vía OpenRouter (docs/ia/generacion-imagenes.md): mismo formato
// chat/completions que chatComplete, solo cambia base/model y pide modalities de imagen.
// Devuelve buffer + mime porque OpenRouter responde data-URL base64, no URL pública.
async function generateImage(prompt) {
  const res = await fetch(`${OPENROUTER_BASE}/chat/completions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${config.openrouterKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: config.aiModelImage,
      messages: [{ role: 'user', content: prompt }],
      modalities: ['image', 'text'],
    }),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`OpenRouter respondió ${res.status}: ${text.slice(0, 300)}`);
  }
  const json = await res.json();
  const images = json.choices && json.choices[0] && json.choices[0].message && json.choices[0].message.images;
  if (!images || !images[0] || !images[0].image_url || !images[0].image_url.url) {
    throw new Error('OpenRouter no devolvió imagen');
  }
  const match = images[0].image_url.url.match(/^data:([^;]+);base64,(.+)$/);
  if (!match) throw new Error('OpenRouter devolvió un formato de imagen inesperado (se esperaba data-URL base64)');
  return { mimeType: match[1], buffer: Buffer.from(match[2], 'base64') };
}

async function logActivity(pool, action, detail, userId, status, metadata) {
  await pool.query(
    'INSERT INTO activity_log (action, detail, user_id, status, metadata) VALUES ($1, $2, $3, $4, $5)',
    [action, detail, userId, status || 'exito', metadata ? JSON.stringify(metadata) : null]
  );
}

module.exports = { chatComplete, requestNousCompletion, requestOpenRouterTextCompletion, detectTopics, detectTopicsFromMarkdown, detectCompetitorPosts, enrichFacebookTopics, generateProposal, generateDraft, editNoteChat, qaCheck, generateNewsletterEditorial, generateImage, logActivity, stripLeadingDuplicateTitle, parseJson, directiveBlock };
