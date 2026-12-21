# RUW AI 5.1

- Добавлен однозначный build fingerprint `ruw-ai-5.1-auth-hotfix` в `/api/health` и `/api/config`.
- `/api/health` показывает готовность Supabase, Groq, Tavily и Workers AI без раскрытия секретных значений.
- Клиентские JS/CSS assets получили cache-busting query `v=5.1.0`.
- Инициализация Supabase проверяет HTTPS URL и показывает подробную диагностику, вместо обращения к null.
- Сохранены все возможности v5 и исправленная структура шаблонов RuW Studio.
