# Обновление RUW AI 5.2

## Что исправлено

1. Добавлен отдельный endpoint `/api/version` с версией `5.2.0` и build `ruw-ai-5.2-auth-stability`.
2. `/api/health` и `/api/config` должны возвращать `version` и `build`. Если этого нет, опубликован не новый Worker.
3. Включён `keep_vars: true` в `wrangler.jsonc`, чтобы обычные переменные Dashboard не перезаписывались Wrangler при Deploy. Secrets остаются шифрованными и в GitHub не добавляются.
4. Главная страница, `app.js`, `styles.css` и favicon проходят через Worker и получают `Cache-Control: no-store` и `X-RUW-AI-Version: 5.2.0`.
5. Импорт Supabase SDK стал динамическим и обёрнут в `try/catch`: недоступность CDN больше не мешает остальным обработчикам интерфейса зарегистрироваться. Вход при этом будет недоступен до восстановления SDK, но покажется понятная ошибка.
6. Добавлены обработчики глобальных ошибок интерфейса.

## Обновление

1. Распакуйте ZIP в отдельную папку.
2. Скопируйте всё содержимое в корень локального репозитория `ruw-ai-cloudflare`, подтвердите замену.
3. В GitHub Desktop проверьте, что изменились как минимум `wrangler.jsonc`, `src/worker.js`, `public/app.js`, `public/index.html`, `public/styles.css`, `package.json`.
4. Commit: `RUW AI 5.2 stability`; затем Push origin.
5. В Cloudflare дождитесь самого нового Production deployment со статусом Success и проверьте, что commit hash совпадает с GitHub.
6. Откройте `/api/version`, затем `/api/health`. Ожидается `version: \"5.2.0\"` и `build: \"ruw-ai-5.2-auth-stability\"`.
7. Перезагрузите сайт с `Ctrl+Shift+R` либо в приватном окне. В ответе `app.js` должен быть заголовок `X-RUW-AI-Version: 5.2.0`.

## Переменные Cloudflare

Проверьте Settings → Variables and Secrets → Production: `SUPABASE_URL`, `SUPABASE_KEY`, `GROQ_API_KEY`. Код также понимает `NEXT_PUBLIC_SUPABASE_URL` и `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. Не добавляйте `sb_secret` или `service_role`.

## Диагностика

- `/api/version` — показывает фактическую версию Worker.
- `/api/health` — показывает readiness-флаги `supabaseUrl`, `supabaseKey`, `groq`.
- `/api/config` — возвращает version/build и publishable config либо `missing` с точными именами отсутствующих переменных.
- Если `/api/version` не показывает 5.2.0, опубликован не тот репозиторий, branch, Worker или deployment не стал Production.
- Если версия есть, но `app.js` всё ещё показывает syntax error, в Network проверь URL и заголовок `X-RUW-AI-Version`. Должен быть `5.2.0`.

SQL миграция не нужна. Существующие аккаунты, чаты и проекты не удаляются.
