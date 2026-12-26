-- Producciones se organiza por programa. program sustituye a is_tercer_tiempo (la
-- columna vieja se elimina en una migración posterior) y aired_at es la fecha de
-- transmisión: created_at solo dice cuándo se dio de alta el video.
ALTER TABLE social_posts
  ADD COLUMN IF NOT EXISTS program TEXT
  CHECK (program IN ('tercer_tiempo', 'wensis', 'especiales', 'cuentame'));
ALTER TABLE social_posts ADD COLUMN IF NOT EXISTS aired_at DATE;

-- En vivo de @CreaContenidos2022 (tomados del canal el 25-dic-2026, fecha en hora de
-- México). Van a mano porque los que no permiten inserción no tienen título en la BD.
UPDATE social_posts p SET
  program = v.program,
  title = COALESCE(p.title, v.title),
  episode_number = COALESCE(p.episode_number, v.episode),
  aired_at = v.aired
FROM (VALUES
  ('lX-dNGc34C8', 'Tercer Tiempo 86 x 1', 'tercer_tiempo', 86, DATE '2026-12-21'),
  ('wD8yeZJy8Fw', 'Tercer Tiempo 85 x 1', 'tercer_tiempo', 85, DATE '2026-12-18'),
  ('v_8rqebkQQs', 'Tercer Tiempo 83 x 1', 'tercer_tiempo', 83, DATE '2026-12-04'),
  ('eBQa45Ve0aA', 'Tercer Tiempo 82 x 1', 'tercer_tiempo', 82, DATE '2026-11-30'),
  ('2Azx0biQwxM', 'Tercer Tiempo 81 x 1', 'tercer_tiempo', 81, DATE '2026-11-27'),
  ('-PB0LenVYk8', 'Tercer Tiempo 78 x 1', 'tercer_tiempo', 78, DATE '2026-11-20'),
  ('kcB_DRS9L-U', 'Tercer Tiempo 78 x 1', 'tercer_tiempo', 78, DATE '2026-11-16'),
  ('pgTHeLb-ZUI', 'Tercer Tiempo 77 x 1', 'tercer_tiempo', 77, DATE '2026-11-13'),
  ('iBAgEEcVkvA', 'Tercer Tiempo 76 x 1', 'tercer_tiempo', 76, DATE '2026-11-09'),
  ('bbiOi8Q9Ag8', 'Tercer Tiempo 75 x 1', 'tercer_tiempo', 75, DATE '2026-11-06'),
  ('6nYzldRSY8o', 'Tercer Tiempo 74 x 1', 'tercer_tiempo', 74, DATE '2026-10-30'),
  ('fWMqQkbXhIk', 'Tercer Tiempo 73 x 1', 'tercer_tiempo', 73, DATE '2026-10-26'),
  ('-kqFuJH5lPs', 'Tercer Tiempo 72 x 1', 'tercer_tiempo', 72, DATE '2026-10-16'),
  ('qDNTwqSeHD0', 'Tercer Tiempo 71 x 1', 'tercer_tiempo', 71, DATE '2026-10-12'),
  ('yiKRfe50E9o', 'Tercer Tiempo 70 x 1', 'tercer_tiempo', 70, DATE '2026-10-09'),
  ('JLAOGJepoz0', 'Tercer Tiempo 68 x 1', 'tercer_tiempo', 68, DATE '2026-10-05'),
  ('H-ZPSgbj7w4', 'Tercer Tiempo 68 x 1', 'tercer_tiempo', 68, DATE '2026-10-02'),
  ('3M4FUFmNq-I', 'Tercer Tiempo 67 x 1', 'tercer_tiempo', 67, DATE '2026-09-28'),
  ('9FzrpwMLhLg', 'Final de Campeón de Campeones', 'especiales', NULL, DATE '2026-09-25'),
  ('S_Fsp6EUTJs', 'Final de Campeón de Campeones', 'especiales', NULL, DATE '2026-09-25'),
  ('cl8iwlHAumE', 'Final de Campeón de Campeones', 'especiales', NULL, DATE '2026-09-24'),
  ('c8w7Ema1QUU', 'Tercer Tiempo 65 x 1', 'tercer_tiempo', 65, DATE '2026-09-21'),
  ('wPmXMBFe7wE', 'Tercer Tiempo 64 x 1', 'tercer_tiempo', 64, DATE '2026-09-18'),
  ('D_li0_zFzy4', 'Tercer Tiempo 63 x 1', 'tercer_tiempo', 63, DATE '2026-09-14'),
  ('nj0rgYf90TI', 'Tercer Tiempo 62 x 1', 'tercer_tiempo', 62, DATE '2026-09-11'),
  ('4gyRcS6X94c', 'Tercer Tiempo 60 x 1', 'tercer_tiempo', 60, DATE '2026-09-07'),
  ('Y8oDSKAXMaM', 'Tercer Tiempo 59 x 1', 'tercer_tiempo', 59, DATE '2026-09-04'),
  ('WC_FmHwTuSc', 'Tercer Tiempo 58 x 1', 'tercer_tiempo', 58, DATE '2026-08-31'),
  ('P-_Uu68a2hU', 'Tercer Tiempo 56 x 1', 'tercer_tiempo', 56, DATE '2026-08-21'),
  ('oThbTRYolZ4', 'Tercer Tiempo 55 x 1', 'tercer_tiempo', 55, DATE '2026-08-17'),
  ('cr-2pW99s7k', 'Tercer Tiempo 54 x 1', 'tercer_tiempo', 54, DATE '2026-08-14')
) AS v(video_id, title, program, episode, aired)
-- strpos y no LIKE: los IDs llevan "_", que en LIKE es comodín.
WHERE p.network = 'youtube' AND strpos(p.external_url, v.video_id) > 0;

-- Lo que no está en la lista, según su título.
UPDATE social_posts SET
  program = CASE
    WHEN title ~* 'tercer\s+tiempo' THEN 'tercer_tiempo'
    WHEN title ~* 'final de campe' THEN 'especiales'
    WHEN title ~* 'wensi' THEN 'wensis'
    ELSE 'cuentame'
  END,
  episode_number = COALESCE(episode_number, NULLIF(substring(title FROM '(?i)(?:tercer\s+tiempo|\mep\.?)\s*([0-9]{1,4})'), '')::int)
WHERE program IS NULL AND title ~* '(tercer\s+tiempo|final de campe|wensi|cu[eé]ntame de perote)';

-- Lo que ya estaba marcado a mano (o por la 057) conserva su programa.
UPDATE social_posts SET program = 'tercer_tiempo' WHERE program IS NULL AND is_tercer_tiempo;

-- Facebook entró por scraper: se oculta, no se borra. Se publica de nuevo desde el panel.
UPDATE social_posts SET is_published = false, updated_at = now()
WHERE network = 'facebook' AND is_published;
