# RUW AI 4.0 — Stability, Reasoning & Image Generation

- Fixed the malformed nested `3d` template declaration in `public/app.js`.
- Added authenticated `/api/image` endpoint powered by Cloudflare Workers AI `@cf/black-forest-labs/flux-1-schnell`.
- Added a chat image-generation button; generated images can be persisted in private Supabase Storage.
- Added Studio image-asset generation; assets are stored in a public Supabase bucket for game previews/exports.
- Added the `AI` binding to `wrangler.jsonc`.
- Improved studio prompt quality guidelines and made automatic diagnose/fix stop when diagnosis fails.
- Added deeper system instructions for multi-step tasks, coding, architecture, risk checks and verifiable tests.
- Fixed Groq payload parameters so `reasoning_effort` is sent only to GPT-OSS models; image/vision requests use a compatible payload.
- Kept Groq model/chat/image-understanding routes and all existing account/chat functionality.

## Required one-time setup
1. Deploy the updated GitHub repository; Wrangler config adds the `AI` binding.
2. Run `ruw_ai_media_schema.sql` once in Supabase SQL Editor to create storage buckets and RLS policies.
3. Check Worker -> Settings -> Bindings and confirm the Workers AI binding named `AI` exists.
4. Open `/api/health`; `features.imageGeneration` should be `true`.

The first chat image generation needs the private `ruw-chat-images` bucket. Studio asset generation needs the public `ruw-studio-assets` bucket. Generated image files are JPEG.
