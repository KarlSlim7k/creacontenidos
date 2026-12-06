-- Integración CREA-Studio -> crea-contenidos.com (artículos en content_proposals y revistas digitales).
ALTER TABLE content_proposals
  ADD COLUMN IF NOT EXISTS external_source TEXT,
  ADD COLUMN IF NOT EXISTS studio_publication_id TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS content_proposals_studio_id_key
  ON content_proposals (external_source, studio_publication_id)
  WHERE studio_publication_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS studio_magazines (
  id SERIAL PRIMARY KEY,
  studio_publication_id TEXT UNIQUE NOT NULL,
  slug TEXT UNIQUE NOT NULL,
  title TEXT NOT NULL,
  summary TEXT NOT NULL DEFAULT '',
  route TEXT NOT NULL DEFAULT 'magazine',
  format TEXT NOT NULL DEFAULT 'comic',
  cover_image_id UUID REFERENCES generated_images(id) ON DELETE SET NULL,
  pages JSONB NOT NULL DEFAULT '[]'::jsonb,
  contains_simulated BOOLEAN NOT NULL DEFAULT false,
  status TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('published', 'withdrawn')),
  published_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS studio_magazines_status_idx
  ON studio_magazines (status, published_at DESC);
