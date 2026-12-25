-- Pie y crédito de la foto principal, en un solo texto como los pies del cuerpo:
-- "Mercado de Perote. Foto: Ana Ruiz".
ALTER TABLE content_proposals ADD COLUMN IF NOT EXISTS cover_caption TEXT;
