-- Primer Picatrend (cómic de CREA, publicado en Instagram el 10-oct-2026) como edición de Revistas.
-- Las láminas son archivos del portal (apps/web/public/assets/img/picatrend).
-- Se retira o se vuelve a publicar desde el panel, como cualquier otra revista.
INSERT INTO studio_magazines (studio_publication_id, slug, title, summary, format, published_at, pages)
VALUES (
  'portal-picatrend-2026-09',
  'picatrend-sobreviviendo-a-septiembre',
  'Picatrend: Sobreviviendo a septiembre en Perote',
  'La feria, la quincena, la neblina del Cofre, los parquímetros, el simulacro y San Miguel, contados por Chema, Lupita, Miguel y Michi. Patrocinado por POP y Rey Birria.',
  'comic',
  '2026-10-10 12:00:00-06',
  $json$[
    {
      "order": 1,
      "imageUrl": "/assets/img/picatrend/septiembre-1.webp",
      "alt": "Portada: Chema, Lupita y Miguel saludan junto al gato Michi, con el Cofre de Perote y la parroquia al fondo."
    },
    {
      "order": 2,
      "title": "La feria y la quincena",
      "subtitle": "Usted sabe que es septiembre en Perote cuando…",
      "imageUrl": "/assets/img/picatrend/septiembre-2.webp",
      "alt": "En la feria, Chema baila con un vaso de esquites, Lupita sostiene una taza y Miguel enseña el cartel. En un recuadro, una cartera vacía de la que sale una polilla.",
      "transcription": "Chema: ¡No me quedó ni pal pasaje, pero qué tal bailé!\nLupita: Y todavía faltan los tamales de San Miguel…\nMiguel: ¡Eso sí es fiesta peroteña!\nMichi: Bájenme de este bailongo…"
    },
    {
      "order": 3,
      "title": "La neblina del Cofre",
      "subtitle": "Manejar con sol vs. manejar con neblina…",
      "imageUrl": "/assets/img/picatrend/septiembre-3.webp",
      "alt": "Dentro de un coche entre la neblina: Chema maneja asustado, Miguel se agarra del cinturón, Lupita va tranquila atrás con su café y Michi viaja en su transportadora.",
      "transcription": "Lupita: Bájale, Checo, hoy nadie llega temprano.\nChema: ¡No veo ni mis propios faros!\nMichi: Siete vidas tengo… y ya estoy haciendo cuentas.\n\nCon neblina, baja la velocidad y aumenta la distancia."
    },
    {
      "order": 4,
      "title": "El misterio del parquímetro",
      "subtitle": "A usted le toma todo el día entender la tecnología…",
      "imageUrl": "/assets/img/picatrend/septiembre-4.webp",
      "alt": "En la calle, Chema grita con el celular en la mano, Lupita señala el número 17 pintado en la banqueta y Miguel revisa su teléfono junto a una motocicleta.",
      "transcription": "Chema: ¿Con una app? ¡Yo venía con monedas!\nLupita: ¡Con la app o en comercios seleccionados!\nMiguel: Paciencia, raza. Primero revisemos el número del espacio."
    },
    {
      "order": 5,
      "title": "El susto del simulacro",
      "subtitle": "Justo cuando cree que el día está tranquilo…",
      "imageUrl": "/assets/img/picatrend/septiembre-5.webp",
      "alt": "En un café suenan las alertas de los celulares: Chema llora y tira su taza, Lupita se ríe, Miguel le explica y Michi se eriza. Abajo, ya todos en el punto de reunión.",
      "transcription": "Chema: ¡Mamááá! ¡Ya llegó el fin del mundo!\nLupita: La alarma ya te hizo el cardio del día.\nMiguel: ¡Es el simulacro, Chema!\n\nDespués del susto, seguimos las indicaciones."
    },
    {
      "order": 6,
      "title": "San Miguel, tradición y cumbia",
      "subtitle": "El final feliz que todo peroteño merece…",
      "imageUrl": "/assets/img/picatrend/septiembre-6.webp",
      "alt": "De noche, sobre los tapetes de aserrín y frente al quiosco, Miguel y Chema bailan cumbia, Lupita toma de su taza y Michi duerme con audífonos.",
      "transcription": "Miguel: ¡Tapetes de aserrín, tradición y cumbia!\nChema: ¡Sobrevivimos a septiembre!\nLupita: Ahora vayan buscando el cobertor tigre…\n\n¿Qué momento de septiembre te marcó más?"
    }
  ]$json$::jsonb
)
ON CONFLICT DO NOTHING;
