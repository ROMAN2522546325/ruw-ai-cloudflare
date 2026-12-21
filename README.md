# RUW AI 5.4 — Cloudflare Workers

RUW AI — chat assistant, image generation and RuW Studio for browser games.

## Main features
- Supabase authentication and chat/project storage.
- Groq chat API with supported reasoning effort controls.
- Tavily web search (optional).
- Cloudflare Workers AI FLUX.1 Schnell image generation (requires `AI` binding).
- RuW Studio with HTML/CSS/JavaScript editor, sandboxed preview, JavaScript ES modules, Three.js r160 import map, runtime diagnostics, AI plan/generate/diagnose/fix, undo/redo and project export.

## Deploy
1. Upload the contents of this folder to the root of your GitHub repository.
2. Connect the repository to Cloudflare Workers Builds or deploy with Wrangler.
3. Keep `wrangler.jsonc` as the deployment source of truth.
4. Add Production variables/secrets: `SUPABASE_URL`, `SUPABASE_KEY`, `GROQ_API_KEY`; optional `TAVILY_API_KEY`.
5. Confirm Workers AI binding `AI` exists.

## Local checks
```bash
npm install
npm run check
```

## RuW Studio module support
The editor's `game.js` is the project entry point and executes as a module. Bare imports supported by the import map:
```js
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
```
Avoid local imports such as `./script.js`: RuW Studio has one JS editor tab. Put the logic in `game.js` or add an explicit CDN mapping if needed. The preview removes stale same-origin references to `script.js`/`game.js` and injects the editor code.

## Image generation
The Worker calls `@cf/black-forest-labs/flux-1-schnell` through the Workers AI binding `AI`. No provider API key is required for this binding. The `/api/health` endpoint indicates whether the binding is available.

## Security notes
The preview is sandboxed without same-origin access. It permits selected CDNs for module dependencies but blocks arbitrary API endpoints. Do not remove the iframe sandbox or place private keys in browser code. Use Supabase RLS and Storage policies for user data.

## RUW AI 5.4 notes
- Studio API retries JSON Object Mode if strict JSON Schema is rejected by Groq.
- Image generation supports the native `AI` binding or optional REST secrets `CF_ACCOUNT_ID` + `CF_AI_API_TOKEN`.
- Check `/api/image/status` to see which image provider is configured.
