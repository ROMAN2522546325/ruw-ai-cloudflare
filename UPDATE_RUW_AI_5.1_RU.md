# RUW AI 5.1 — исправление авторизации и проверка версии

## Что означают твои ответы диагностики

Если `/api/health` показывает только `status` и `app`, а `/api/config` отвечает старым текстом «Владелец сайта ещё не настроил Supabase», Worker всё ещё исполняет старую сборку. Это не ответ кода 5.1. Новая сборка обязана показывать `version: "5.1.0"`, `build: "ruw-ai-5.1-auth-hotfix"` и объект `readiness`.

Ошибка Firefox `missing } after property list` с открывающей скобкой на строке 524 соответствует старой таблице шаблонов 3D из ранней сборки. В этой версии таблица шаблонов заменена исправленной структурой.

## Установка

1. Распакуй ZIP в отдельную папку.
2. Скопируй ВСЁ содержимое распакованной папки (включая `src` и `public`) в корень локального репозитория `ruw-ai-cloudflare`. Не создавай вложенную папку внутри репозитория.
3. В GitHub Desktop проверь, что изменились как минимум `src/worker.js`, `public/app.js`, `public/index.html`, `public/styles.css`, `wrangler.jsonc`.
4. Commit: `RUW AI 5.1 auth hotfix`; затем Push origin.
5. В Cloudflare → Workers & Pages → `ruw-ai` → Deployments открой последний deployment. Убедись, что commit hash совпадает с последним коммитом GitHub и Deployment имеет статус Success.
6. Открой сайт в приватном окне или нажми Ctrl+Shift+R. Скрипт и CSS теперь имеют параметр `?v=5.1.0`, поэтому старый кеш не должен использоваться.

## Обязательные переменные Cloudflare

Открой Workers & Pages → `ruw-ai` → Settings → Variables and Secrets → Production. Добавь/проверь:

- `SUPABASE_URL` = `https://<project-ref>.supabase.co`
- `SUPABASE_KEY` = Supabase Publishable key (`sb_publishable_...`)
- `GROQ_API_KEY` = Groq API key

В 5.1 дополнительно поддерживаются альтернативные имена `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_PUBLISHABLE_KEY` и `SUPABASE_ANON_KEY`. Переменные должны быть в **Production**, не только в Preview. После изменения нажми Deploy.

Не используй `sb_secret` или `service_role`. Не публикуй API-ключи в GitHub и не отправляй их в чат.

## Проверка после Deploy

Открой `/api/health`. Должно быть:

```json
{
  "status": "ok",
  "app": "RUW AI",
  "version": "5.1.0",
  "build": "ruw-ai-5.1-auth-hotfix",
  "readiness": {
    "supabaseUrl": true,
    "supabaseKey": true,
    "groq": true,
    "tavily": true,
    "workersAI": true
  }
}
```

`TAVILY_API_KEY` и `workersAI` могут быть `false`, если соответствующие дополнительные ключи/Binding не настроены. Для входа нужны только `supabaseUrl` и `supabaseKey`. Для чата также нужен `groq`.

Открой `/api/config`: при успешной настройке вернутся `version`, `build`, `supabaseUrl`, `supabaseKey`. Если приходит 503, JSON теперь перечислит отсутствующие имена переменных.

Если `/api/health` по-прежнему не содержит `version` и `readiness`, обновляется не тот Worker/репозиторий/branch, либо новый deployment не стал Production. Не переходи дальше, пока версия не станет 5.1.0.

## Обновление не меняет базу

SQL-миграции не нужны. Существующие аккаунты, чаты и студийные проекты остаются в Supabase.
