# Inventario de acciones del panel admin

Anexo de `AUDITORIA-UNSLOP-ADMIN-2026-12-24.md`. Commit base `e33a8f7`. Sirve para comprobar que un cambio no pierde ningún control.

- 159 acciones en pantallas, 108 campos y 20 formularios. Las líneas son de cada archivo; el handler está en `actions.ts`.
- **Sin handler:** ninguna. `move-idea` y `set-newsletter-section` se atienden en `handleChange`.
- **Handler sin uso:** `advance-client`.
- **Con nombre dinámico:** `set-radar-status`, `set-radar-verification` y `set-radar-confidence` (chips, `radar.ts:775`); `set-radar-page`, `set-leads-page` y `set-producciones-page` (paginador, `util.ts:109`).
- **Rutas:** `#login`, `#dashboard`, `#ideas`, `#propuestas`, `#editor`, `#editor/ID`, `#aprobacion`, `#producciones`, `#publicadas`, `#radar`, `#hermes`, `#pipeline`, `#comercial`, `#leads`, `#metricas`, `#configuracion`, `#reset/TOKEN`.

### auth.ts

| data-action | líneas | handler en actions.ts |
|---|---|---|
| `toggle-password` | 188 | 96 |
| `submit-2fa-verify` | 200 | 1207 |
| `submit-forgot-password` | 212 | 1210 |
| `show-login` | 216, 223 | 93 |
| `submit-reset-password` | 231 | 1213 |
| `submit-login` | 242 | 1204 |
| `show-forgot-password` | 247 | 92 |

**Campos:** `${id}` (input, 187) · `pl-2fa-code` (input, 201) · `pl-2fa-remember` (input, 202) · `pl-forgot-email` (input, 213) · `pl-email` (input, 243)

### screens/aprobacion.ts

| data-action | líneas | handler en actions.ts |
|---|---|---|
| `set-transparency` | 14 | 412 |
| `approve-piece` | 20 | 413 |
| `open-comentario` | 21 | 409 |
| `close-comentario` | 35, 43 | 410 |
| `confirm-comentario` | 44 | 411 |
| `distribute` | 67 | 414 |

**Campos:** `comentario-code` (select, 40) · `comentario-text` (textarea, 41)

### screens/comercial.ts

| data-action | líneas | handler en actions.ts |
|---|---|---|
| `save-sponsor-info` | 20 | 774 |
| `touch-client-contact` | 69 | 425 |
| `set-client-stage` | 75, 76 | 420 |
| `delete-client` | 78 | 450 |
| `submit-new-client` | 107 | 1399 |
| `close-client-form` | 113 | 449 |
| `open-client-form` | 124 | 448 |
| `clear-comercial-search` | 131 | 436 |
| `set-leads-status` | 157 | 340 |
| `mark-lead` | 177, 179 | 370 |
| `convert-lead` | 178 | 371 |
| `delete-lead` | 180 | 372 |

**Campos:** `sponsor-link-${c.id}` (input, 17) · `sponsor-copy-${c.id}` (input, 18) · `nc-name` (input, 108) · `nc-business` (input, 109) · `nc-package` (select, 110) · `nc-phone` (input, 111) · `nc-email` (input, 112) · `comercial-search-input` (input, 130)

### screens/configuracion.ts

| data-action | líneas | handler en actions.ts |
|---|---|---|
| `install-pwa` | 13 | 110 |
| `disable-push` | 47 | 118 |
| `enable-push` | 49 | 111 |
| `submit-new-user` | 67 | 1235 |
| `close-new-user` | 73 | 456 |
| `open-new-user` | 76 | 454 |
| `open-edit-user` | 86 | 455 |
| `toggle-user-active` | 87 | 457 |
| `submit-newsletter-settings` | 124 | 1302 |
| `submit-newsletter-event` | 146 | 1389 |
| `delete-newsletter-event` | 153 | 750 |
| `submit-service` | 167 | 1258 |
| `close-service-form` | 175 | 460 |
| `open-new-service` | 178 | 458 |
| `edit-service` | 188 | 459 |
| `delete-service` | 189 | 461 |
| `submit-fb-account` | 205 | 1282 |
| `close-fb-account-form` | 209 | 464 |
| `open-new-fb-account` | 212 | 462 |
| `edit-fb-account` | 224 | 463 |
| `delete-fb-account` | 225 | 465 |
| `submit-site-metrics` | 247 | 1314 |
| `dismiss-2fa-backup-codes` | 270 | 131 |
| `submit-2fa-enable` | 280 | 1358 |
| `cancel-2fa-setup` | 282 | 130 |
| `submit-2fa-disable` | 290 | 1368 |
| `start-2fa-setup` | 296 | 122 |
| `revoke-trusted-device` | 317 | 756 |
| `revoke-all-trusted-devices` | 319 | 765 |
| `submit-editorial-settings` | 331 | 1379 |
| `submit-my-profile` | 342 | 1329 |
| `set-config-tab` | 371 | 415 |

**Campos:** `nu-name` (input, 68) · `nu-email` (input, 69) · `nu-password` (input, 70) · `nu-role` (select, 71) · `nu-2fa-code` (input, 72) · `nls-enabled` (input, 126) · `nls-hour` (select, 131) · `nls-minute` (select, 132) · `ne-date` (input, 147) · `ne-title` (input, 148) · `sv-name` (input, 168) · `sv-price` (input, 169) · `sv-interest` (input, 170) · `sv-desc` (textarea, 171) · `sv-features` (textarea, 172) · `sv-order` (input, 173) · `sv-active` (input, 174) · `fba-label` (input, 206) · `fba-handle` (input, 207) · `fba-active` (input, 208) · `sm-reach` (input, 248) · `sm-municipios` (input, 249) · `sm-listeners` (input, 250) · `sm-age-1` (input, 252) · `sm-age-2` (input, 253) · `sm-age-3` (input, 254) · `tfa-enable-code` (input, 281) · `tfa-disable-code` (input, 291) · `es-directive` (textarea, 333) · `me-name` (input, 343) · `me-email` (input, 344) · `me-password` (input, 346) · `me-password-confirm` (input, 347) · `me-current-password` (input, 348) · `me-2fa-code` (input, 349)

### screens/dashboard.ts

| data-action | líneas | handler en actions.ts |
|---|---|---|
| `goto` | 11, 37, 54, 56, 60, 62, 104 | 132 |

### screens/denegado.ts

| data-action | líneas | handler en actions.ts |
|---|---|---|
| `goto` | 13 | 132 |

### screens/editor.ts

| data-action | líneas | handler en actions.ts |
|---|---|---|
| `open-editor` | 27, 29 | 133 |
| `preview-piece` | 37 | 477 |
| `delete-borrador` | 38 | 485 |
| `close-picker-preview` | 47, 51 | 483 |
| `generate-draft` | 116 | 466 |
| `suggest-slug` | 127 | 547 |
| `generate-image` | 136 | 502 |
| `submit-review` | 145 | 453 |
| `save-draft` | 146 | 452 |
| `run-qa` | 147 | 559 |
| `preview-nota` | 148 | 613 |
| `close-editor` | 149 | 134 |
| `restore-autosave` | 166 | 531 |
| `discard-autosave` | 167 | 536 |
| `restore-version` | 188 | 540 |
| `regenerate-render` | 224 | 517 |
| `close-nota-preview` | 236 | 619 |
| `accept-edit-hunk` | 315 | 593 |
| `reject-edit-hunk` | 316 | 607 |
| `send-edit-chat` | 329 | 567 |
| `close-qa` | 345 | 566 |

**Campos:** `editor-directive` (textarea, 109) · `editor-title` (input, 113) · `editor-body` (textarea, 118) · `editor-section` (select, 122) · `editor-dek` (input, 123) · `editor-slug` (input, 126) · `editor-author` (input, 130) · `editor-cover` (input, 131) · `editor-skip-image` (input, 133) · `editor-image-prompt` (textarea, 137) · `editor-sponsored` (input, 139) · `editor-sponsor-name` (input, 140) · `edit-chat-input` (textarea, 328)

### screens/hermes.ts

| data-action | líneas | handler en actions.ts |
|---|---|---|
| `submit-newsletter-settings` | 203 | 1302 |
| `submit-newsletter-event` | 163 | 1389 |
| `delete-newsletter-event` | 186 | 750 |
| `refresh-screen` | 53 | 151 |
| `set-pipeline-tab` | 59, 60, 61 | 293 |
| `load-newsletter-candidates` | 84 | 622 |
| `toggle-newsletter-topic` | 97 | 626 |
| `set-newsletter-section` | 102 | handleChange |
| `generate-newsletter` | 270 | 620 |
| `regenerate-newsletter` | 293 | 621 |
| `save-newsletter` | 296 | 665 |
| `revert-newsletter` | 299 | 646 |
| `preview-newsletter` | 302 | 655 |
| `send-newsletter` | 305 | 681 |
| `copy-podcast-script` | 371 | 437 |
| `generate-newsletter-audio` | 380 | 672 |
| `set-newsletter-preview-device` | 407, 408 | 444 |
| `close-newsletter-preview` | 411 | 660 |

**Campos:** `${t.id}` (input, 97) · `${t.id}` (select, 102) · `ne-date` (input, 166) · `ne-title` (input, 170) · `nls-enabled` (input, 205) · `nls-hour` (select, 212) · `nls-minute` (select, 216) · `nl-clima` (input, 323) · `nl-nota-titulo` (input, 324) · `nl-nota-cuerpo` (textarea, 325) · `nl-en-breve` (textarea, 332) · `nl-para-entender-titulo` (input, 337) · `nl-para-entender-cuerpo` (textarea, 338) · `nl-dato` (input, 341) · `nl-agenda` (textarea, 342) · `nl-patro-nombre` (input, 358) · `nl-patro-link` (input, 359) · `nl-patro-copy` (input, 361) · `nl-guion` (textarea, 376)

### screens/ideas.ts

| data-action | líneas | handler en actions.ts |
|---|---|---|
| `move-idea` | 6 | handleChange |
| `delete-idea` | 12 | 447 |
| `submit-idea` | 47 | 1224 |

**Campos:** `${i.id}` (select, 6) · `idea-title` (input, 48) · `idea-cat` (select, 49) · `idea-desc` (textarea, 50)

### screens/producciones.ts

| data-action | líneas | handler en actions.ts |
|---|---|---|
| `open-social-form` | 57 | 734 |
| `set-producciones-network` | 89 | 343 |
| `set-producciones-status` | 97 | 344 |
| `clear-producciones-search` | 103 | 345 |
| `open-preview-social` | 123, 155 | 358 |
| `move-produccion-pos` | 145, 147 | 346 |
| `toggle-social` | 156, 256 | 747 |
| `open-edit-social` | 159 | 735 |
| `refetch-social` | 160 | 748 |
| `delete-social` | 161 | 749 |
| `dismiss-social-form` | 181, 185 | 738 |
| `submit-social` | 188 | 1419 |
| `close-social-form` | 217 | 737 |
| `close-preview-social` | 233, 240, 259 | 369 |
| `reopen-published` | 276 | 486 |
| `open-delete-published` | 277 | 498 |
| `toggle-studio-magazine` | 290 | 487 |
| `close-delete-published` | 311, 322 | 499 |
| `copy-delete-title` | 317 | 501 |
| `confirm-delete-published` | 323 | 500 |

**Campos:** `producciones-search-input` (input, 102) · `social-url` (input, 194) · `social-title` (input, 199) · `social-orientation` (select, 203) · `social-tercer-tiempo` (input, 205) · `social-published` (input, 206) · `social-position` (input, 212) · `delete-published-input` (input, 319)

### screens/propuestas.ts

| data-action | líneas | handler en actions.ts |
|---|---|---|
| `delete-propuesta` | 15 | 451 |
| `confirm-reject-propuesta` | 32 | 418 |
| `approve-propuesta` | 35 | 416 |
| `start-reject-propuesta` | 36 | 417 |

**Campos:** `reject-code-${p.id}` (select, 30) · `reject-reason-${p.id}` (textarea, 31)

### screens/radar.ts

| data-action | líneas | handler en actions.ts |
|---|---|---|
| `run-radar-manual` | 381, 421 | 231, 1415 |
| `analyze-topic` | 140 | 378 |
| `close-radar` | 222, 226 | 379 |
| `generate-proposal-from-topic` | 263, 473 | 702 |
| `approve-topic` | 266, 472, 867 | 380 |
| `delete-topic` | 267, 868 | 382 |
| `close-discard-topics` | 286, 293 | 199 |
| `confirm-discard-topics` | 294 | 200 |
| `set-radar-tab` | 307 | 224 |
| `apply-radar-preset` | 432, 433, 434, 435, 436 | 225 |
| `open-radar` | 470, 859, 866 | 373 |
| `toggle-radar-source` | 555 | 294 |
| `set-radar-competitor-sort` | 586, 587 | 169 |
| `detect-competitors-fb` | 590 | 312 |
| `detect-competitors` | 591 | 302 |
| `clear-competitors` | 592 | 326, 407 |
| `competitor-to-idea` | 610 | 339 |
| `analyze-competitor` | 611 | 324 |
| `delete-competitor` | 612 | 325 |
| `retry-radar-stats` | 660 | 218 |
| `set-radar-stats-days` | 675 | 219 |
| `clear-radar-search` | 792 | 168 |
| `set-radar-source` | 798 | 164 |
| `refresh-radar` | 808 | 213 |
| `detect-radar` | 810 | 691 |
| `clear-topics` | 811 | 383, 406 |
| `batch-approve-topics` | 832 | 182 |
| `batch-delete-topics` | 833 | 194 |
| `toggle-radar-select-all` | 840 | 170 |
| `toggle-radar-topic-select` | 857 | 175 |

**Campos:** `proposal-directive-${topic.id}` (textarea, 258) · `proposal-format-${topic.id}` (select, 260) · `discard-reason-code` (select, 291) · `rm-topic` (input, 384) · `rm-zone` (select, 391) · `rm-category` (select, 398) · `rm-timeframe` (select, 407) · `rm-sources` (input, 414) · `radar-search-input` (input, 791) · `radar-source-select` (select, 798) · `${r.id}` (input, 857)

### shell.ts

| data-action | líneas | handler en actions.ts |
|---|---|---|
| `goto` | 11 | 132 |
| `refresh-screen` | 68 | 151 |
| `clear-notifications` | 44 | 146 |
| `toggle-notifications` | 61 | 139 |
| `toggle-sound` | 79 | 155 |
| `toggle-mobile-nav` | 88 | 484 |
| `logout` | 96 | 91 |
| `dismiss-toast` | 104, 107 | 160 |
| `close-danger-confirm` | 120, 128 | 396 |
| `confirm-danger` | 129 | 397 |

**Campos:** `danger-confirm-input` (input, 125)
