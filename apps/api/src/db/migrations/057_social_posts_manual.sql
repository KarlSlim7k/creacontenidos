-- Producciones se cargan a mano (enlace de Drive o de la red), ya no por scraping de
-- la página propia de Facebook.
-- orientation: NULL = deducirla de la URL (Reels/Shorts/TikTok vertical).
-- is_tercer_tiempo: la portada y /estudio/tercer-tiempo listaban "los últimos de
-- Facebook"; ahora listan los marcados. Se marcan los de Facebook ya cargados para que
-- ambas páginas sigan mostrando lo mismo que antes de migrar.
ALTER TABLE social_posts
  ADD COLUMN IF NOT EXISTS orientation TEXT CHECK (orientation IN ('vertical', 'horizontal')),
  ADD COLUMN IF NOT EXISTS is_tercer_tiempo BOOLEAN NOT NULL DEFAULT false;

UPDATE social_posts SET is_tercer_tiempo = true WHERE network = 'facebook';
