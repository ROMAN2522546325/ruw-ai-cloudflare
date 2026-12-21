# Обновление RUW AI 5.5

1. Распакуй архив и скопируй всё содержимое в локальный `ruw-ai-cloudflare`, подтвердив замену.
2. Убедись, что в корне находятся `src/worker.js`, `public/app.js`, `public/index.html`, `public/styles.css`, `wrangler.jsonc`.
3. GitHub Desktop: Commit to main → Push origin.
4. Cloudflare: дождись Production Deploy со статусом Success.
5. Открой `/api/version`: должна быть версия `5.5.0`.
6. Перезагрузи сайт через Ctrl+Shift+R, открой RuW Studio, выбери шаблон 3D и нажми «Открыть» → «Запустить».
7. Затем выбери 2D Canvas, введи короткое задание и нажми «Создать / изменить с ИИ».
8. Если генерация не удалась: DevTools → Network → POST `/api/studio`; пришли HTTP status и JSON response body. Не присылай Authorization header, cookies или API-ключи.

Известное сообщение `ResizeObserver loop completed with undelivered notifications` больше не будет повторно записываться в список фатальных ошибок предпросмотра; стартовый 3D-шаблон больше не использует ResizeObserver.

SQL-миграции и новые API-ключи не нужны.
