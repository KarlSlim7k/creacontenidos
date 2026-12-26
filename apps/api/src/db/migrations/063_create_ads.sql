-- Espacios de publicidad del portal: banner, cintillo y logo. Se administran en el panel
-- (Configuración → Publicidad, solo Director) y salen vía GET /api/public/ads/:slot.
CREATE TABLE IF NOT EXISTS ads (
  id SERIAL PRIMARY KEY,
  slot TEXT NOT NULL CHECK (slot IN ('banner', 'cintillo', 'logo')),
  advertiser TEXT NOT NULL,
  message TEXT,
  link_url TEXT,
  image_url TEXT,
  starts_on DATE,
  ends_on DATE,
  active BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
