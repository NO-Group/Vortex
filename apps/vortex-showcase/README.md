# Vortex Showcase (Notes)

Static demo app — "Vortex Notes" (plain HTML + inline CSS, no build step).

This is **not** an npm workspace — it has no `package.json` and is not
built by `npm run build`. The engine serves it at
`GET /api/showcase/index.html` so the console can offer one-click deploy
(`POST /v1/apps` + file upload, live at `/apps/<name>/`).

- `public/index.html` — the entire app (single file).


> Docs refreshed 2026-11-28 @ 720f0de — engine now 36 families, 29 migrations, ws 8.23.1, seams, chat, jason, 3 keys.
