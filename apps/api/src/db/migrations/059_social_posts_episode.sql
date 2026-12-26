-- Número de episodio opcional para series como Tercer Tiempo (se muestra en la
-- tarjeta pública y en la plantilla de miniatura generada desde el panel admin).
ALTER TABLE social_posts
  ADD COLUMN IF NOT EXISTS episode_number INTEGER
  CHECK (episode_number > 0 AND episode_number <= 9999);
