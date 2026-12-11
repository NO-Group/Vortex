# Vortex Landing

Static marketing page (plain HTML + inline CSS, no build step).

This is **not** an npm workspace — it has no `package.json` and is not
built by `npm run build`. It is deployed as a hosted app via the engine
(`POST /v1/apps` + file upload, live at `/apps/<name>/`), or served
directly from `public/index.html`.

- `public/index.html` — the entire page (single file).


> Docs refreshed 2026-11-28 @ 720f0de — engine now 36 families, 29 migrations, ws 8.23.1, seams, chat, jason, 3 keys.
