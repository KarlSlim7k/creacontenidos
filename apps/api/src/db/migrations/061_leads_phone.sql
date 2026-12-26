-- Teléfono opcional del formulario de contacto de Estudio.
ALTER TABLE leads ADD COLUMN IF NOT EXISTS phone TEXT;
