-- Puente CREA-Studio: recordar qué publicó Studio y quién retiró, para no pisar cambios del portal.
ALTER TABLE content_proposals
  ADD COLUMN IF NOT EXISTS studio_content_hash TEXT;

ALTER TABLE studio_magazines
  ADD COLUMN IF NOT EXISTS withdrawn_by TEXT CHECK (withdrawn_by IN ('portal', 'studio'));
