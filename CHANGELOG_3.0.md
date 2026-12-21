# RUW AI 3.0 — Changelog

- Deep reasoning enabled by default for chat and studio (`high`).
- Model selector for GPT-OSS 20B and GPT-OSS 120B in chat and RuW Studio.
- Server-side model allowlist prevents arbitrary client model selection.
- GPT-OSS internal reasoning is excluded from returned responses.
- RuW Studio auto workflow: diagnose first, then fix if findings exist.
- Additional static diagnostics: duplicate HTML IDs, possible missing JS selectors, module syntax incompatibility, interval/animation cleanup hints.
- Fixed event handling and busy-state control for the auto-fix button.

No database migration or new API secret is required. Existing Groq, Supabase and Tavily secrets are reused.
