# RUW AI 5.2 — Auth & deployment stability

- Bumped the Worker and browser app to version 5.2.0 with a unique build id.
- Added `/api/version`; `/api/health` and `/api/config` already include version/build metadata.
- Enabled `keep_vars: true` so Wrangler does not overwrite dashboard-managed plain-text vars on deploy. Dashboard secrets remain encrypted and should not be committed.
- Routed the HTML, JavaScript, CSS and favicon through the Worker so core assets receive no-store headers and `x-ruw-ai-version`.
- Changed Supabase SDK loading from a static top-level import to a guarded dynamic import. A CDN failure now reports an auth initialization message instead of preventing the rest of the UI module from registering handlers.
- Added global error and unhandled-rejection reporting for visible diagnostics.
- Bumped asset query strings to 5.2.0.
- No database migration is required.
