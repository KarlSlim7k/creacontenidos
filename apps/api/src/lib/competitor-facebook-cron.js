// Cron de RADAR: publicaciones de Facebook de la competencia. Solo corre con
// ScrapeCreators (sin cuenta); con el scraper propio el escaneo sigue siendo manual
// desde el panel. Producciones ya no se alimenta de aquí: se carga a mano.
const cron = require('node-cron');
const pool = require('../db/pool');
const config = require('../config');
const { listActiveFacebookAccounts, scanFacebookCompetitors } = require('../modules/listening');

const TIMEZONE = 'America/Mexico_City';

// Cada consulta gasta créditos: el cron sigue corriendo cada 6h pero solo consulta si
// ya pasó el intervalo (se cuenta en activity_log, sobrevive reinicios). La hora de
// margen evita saltarse la corrida justa por segundos.
async function isDue(action) {
  const { rows } = await pool.query(
    'SELECT 1 FROM activity_log WHERE action = $1 AND created_at > now() - make_interval(hours => $2) LIMIT 1',
    [action, config.scrapeCreatorsIntervalHours - 1],
  );
  return rows.length === 0;
}

async function tick() {
  if (!config.scrapeCreatorsApiKey || !(await isDue('competitors_scrape_fb'))) return;
  const accounts = await listActiveFacebookAccounts();
  if (accounts.length) await scanFacebookCompetitors(accounts);
}

function startCompetitorFacebookCron() {
  // Mismo horario que el cron de RADAR: 00:00, 06:00, 12:00, 18:00 hora CDMX.
  cron.schedule('0 */6 * * *', () => {
    tick().catch((err) => console.error('cron FB competencia:', err.message));
  }, { timezone: TIMEZONE });
}

module.exports = { startCompetitorFacebookCron };
