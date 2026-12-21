# RUW AI 5.4 — исправление генерации игр и изображений

## Что исправлено

1. `/api/studio` теперь использует увеличенный бюджет ответа, строгий JSON Schema и повторный запрос в JSON Object Mode, если провайдер отклоняет схему.
2. Добавлен более терпимый парсер JSON (в том числе ответы, обёрнутые в markdown fences), проверка полноты трёх файлов и понятные коды ошибок.
3. Генерация игры теперь явно требует реальные полные файлы html/css/js, а не план или текстовое описание.
4. Для изображений добавлен резервный Workers AI REST API, если нативный binding `AI` не появился у Worker.
5. Добавлен `/api/image/status`; `/api/health` показывает наличие AI binding или REST-настроек.
6. Предпросмотр остаётся в sandbox iframe; CSP расширена для blob workers и WASM, а локальные устаревшие `script.js`/`game.js` удаляются надёжнее.

## Обновление

1. Распакуй ZIP.
2. Скопируй его содержимое в корень локального репозитория `ruw-ai-cloudflare`, замени файлы.
3. Убедись, что в корне есть `src/worker.js`, `public/app.js`, `public/index.html`, `wrangler.jsonc`, `package.json`.
4. GitHub Desktop → Commit to main → Push origin.
5. Дождись Production Deployment = Success.

## Настройка генерации изображений

Сначала открой `https://ТВОЙ-WORKER.workers.dev/api/image/status`.

### Вариант A — Workers AI binding (предпочтительно)

Cloudflare → Workers & Pages → `ruw-ai` → Settings → Bindings → Add binding → Workers AI.

- Variable name: `AI`
- Account: текущий Cloudflare account
- Сохрани и выполни новый Deploy.

`wrangler.jsonc` также содержит:

```json
{
  "ai": { "binding": "AI" }
}
```

### Вариант B — REST fallback

Если binding не появляется, открой Cloudflare → Workers AI → Use REST API → Create a Workers AI API Token. Сохрани выданный Account ID и токен.

В Worker → Settings → Variables and Secrets → Production добавь:

- `CF_ACCOUNT_ID` — Type Text — Account ID из Cloudflare.
- `CF_AI_API_TOKEN` — Type Secret — Workers AI API Token.

Для токена используй шаблон Workers AI API Token. Документация Cloudflare указывает разрешения Workers AI Read/Write для REST API. Не добавляй токен в GitHub и не отправляй его в чат.

После сохранения повтори Deploy. Открой `/api/image/status`; `available` должен быть `true`, provider — `workers-ai-binding` или `workers-ai-rest`.

## Настройка генерации игр

- Убедись, что `GROQ_API_KEY` существует в Production Secrets.
- Открой RuW Studio, введи запрос и выбери «Быстрый прототип» для первой генерации.
- Нажми «Создать / изменить с ИИ».
- Если ответ не получен, теперь UI покажет код и подробную ошибку Groq (например, 429/квота, модель недоступна, JSON/response format).
- Для более сложного проекта используй 120B только если модель разрешена и квота доступна; 20B оставлен экономичным вариантом.

## Проверки после deploy

1. `/api/version` → `5.4.0`.
2. `/api/health` → `readiness.groq=true`, `readiness.supabaseUrl=true`, `readiness.supabaseKey=true`; для изображения достаточно `workersAI=true` или `workersAIRest=true`.
3. `/api/image/status` → `{ "available": true, ... }`.
4. RuW Studio → шаблон `2D Canvas — аркада` → `Открыть` → `Запустить`.
5. RuW Studio → `3D Three.js — сцена` → `Открыть` → `Запустить`; браузеру нужен доступ к `cdn.jsdelivr.net` и WebGL.
6. Для AI generation нажми `Создать / изменить с ИИ` с коротким тестом: «Создай простую 2D игру, где игрок двигается стрелками и собирает 5 монет. Добавь счёт и рестарт».
7. Для картинки нажми «Создать картинку» и введи описание.

## Ограничения

- Workers AI может требовать включённого доступа/кредитов и имеет тарифные лимиты.
- Groq имеет собственные лимиты и доступность моделей.
- Локальные импорты `./engine.js` по-прежнему не поддерживаются в одном JS editor pane; используй один ES-модуль и поддерживаемые CDN/import map.
- Исправления проверены локальными тестами кода и мок-ответами. Реальные внешние API и деплой в пользовательском аккаунте не выполнялись.
