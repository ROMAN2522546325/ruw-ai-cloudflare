# RUW AI 5.3 — RuW Studio module runtime and asset reliability

## Fixes
- RuW Studio executes the `game.js` editor file as an ES module (`type=module`), so top-level `import`/`export` statements are supported.
- Added import maps for Three.js r160 and its addons (`three`, `three/addons/`).
- Local HTML references to `script.js`, `game.js`, `main.js`, `app.js`, and `index.js` are removed when they point to the RUW AI origin; the editor's `game.js` tab is the canonical app entry point. Local `style.css`/`styles.css` links are removed because the CSS editor is injected directly.
- Inline HTML scripts with top-level module syntax are upgraded to module scripts.
- Quick diagnostics no longer feed ES-module source into `new Function`, which only parses classic scripts. Relative imports of missing project files are reported separately.
- Preview CSP allows selected dependency CDNs for modules and model assets while still blocking arbitrary network endpoints. The preview remains in a sandboxed iframe without same-origin access.
- Exported HTML also uses an import map and module script.
- Improved preview runtime error reporting.
- Studio image assets now fall back to a compact embedded JPEG when Supabase Storage is not configured, instead of discarding a successful generation. Cloud storage remains recommended.
- Health endpoint reports Workers AI availability and the configured FLUX model. Missing AI binding returns an actionable error.

## Tests run
- `node --check src/worker.js`
- `node --check public/app.js`
- preview-document smoke test: module script/import map are emitted and local `script.js`/`style.css` references are removed
- Worker mock tests: `/api/version`, `/api/health`, `/api/config`, and `/api/image` with stubbed auth/AI services
- HTML ID check: all 73 literal JS ID references exist in `public/index.html`

These are local syntax and mock tests, not a live deployment or an end-to-end browser test against the user's Cloudflare account.
