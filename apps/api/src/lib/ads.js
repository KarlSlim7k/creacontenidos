// Estado de un anuncio según su interruptor y sus fechas (inclusive), en hora de Perote.
// Una sola regla para el panel y para el sitio.
const TODAY = "(now() AT TIME ZONE 'America/Mexico_City')::date";
const AD_STATUS = `CASE WHEN NOT active THEN 'apagado' WHEN starts_on > ${TODAY} THEN 'programado' WHEN ends_on < ${TODAY} THEN 'terminado' ELSE 'al_aire' END`;

module.exports = { AD_STATUS };
