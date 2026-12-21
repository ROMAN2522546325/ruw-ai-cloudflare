# RUW AI 5.4 — Generation Reliability Update

- Hardened `/api/studio` generation: larger completion budget, strict JSON Schema with JSON-object fallback, tolerant JSON parsing, explicit provider errors and empty-file validation.
- Added Workers AI REST fallback for image generation when the native `AI` binding is unavailable.
- Added `/api/image/status` endpoint and expanded `/api/health` readiness diagnostics.
- Added request timeouts and clearer errors in RuW Studio and image generation UI.
- Expanded preview CSP for WASM and blob workers while retaining the sandboxed iframe and constrained network allow-list.
- Removed stale local editor entry scripts such as `script.js` more robustly.
- Improved generated image display from temporary and signed URLs.

All provider calls and deployment still need to be verified in the owner's Cloudflare/Groq account.
