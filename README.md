# RUW AI — Cloudflare Edition

Публичное веб-приложение RUW AI для Cloudflare Workers + Static Assets. Эта сборка не использует Streamlit и не требует Render или Hugging Face Spaces.

## Что входит

- чат с Groq (`openai/gpt-oss-20b`);
- анализ фотографий через Groq Vision (`qwen/qwen3.8-27b`);
- голосовой ввод через Groq Whisper (`whisper-large-v3-turbo`);
- озвучивание ответов средствами браузера;
- интернет-поиск через Tavily;
- регистрация, вход и личная история чатов через Supabase Auth/Postgres;
- проверка Supabase access token на серверной стороне перед каждым AI-запросом.

## Важно

Это адаптированная веб-сборка: исходный Streamlit `app.py` нельзя просто загрузить на Cloudflare Workers. Cloudflare запускает `src/worker.js`, а сайт отдаётся из `public/`.

## Требования

- GitHub account;
- Cloudflare Free account;
- Groq API key;
- Supabase project с таблицей из `supabase_schema.sql`;
- Tavily API key — необязателен, но нужен для интернет-поиска.

## 1. Supabase

Если ты уже создал проект Supabase и выполнил `supabase_schema.sql` ранее, повторно выполнять SQL не нужно. Если таблицу ещё не создавал:

1. Открой Supabase → SQL Editor → New query.
2. Скопируй весь `supabase_schema.sql`.
3. Нажми Run.
4. В Authentication → URL Configuration после публикации сайта добавь адрес Worker в Site URL и Redirect URLs.

Нужны Project URL и publishable key (`sb_publishable_...`). Не используй `sb_secret` или `service_role`.

## 2. Создай отдельный GitHub-репозиторий

Не перезаписывай старый Streamlit-репозиторий: оставь его как резервную копию.

1. Создай новый репозиторий, например `ruw-ai-cloudflare`.
2. Распакуй архив.
3. Загрузи в корень репозитория все файлы и папки этой сборки: `wrangler.jsonc`, `package.json`, `src/`, `public/`, `supabase_schema.sql`, `README.md`, `.gitignore`.
4. Не загружай API-ключи в GitHub.

## 3. Создай Cloudflare Worker из GitHub

1. Открой https://dash.cloudflare.com/ и создай бесплатный аккаунт.
2. Открой Workers & Pages → Create application → Workers.
3. Выбери Connect to Git / GitHub.
4. Разреши Cloudflare Workers & Pages доступ только к новому репозиторию `ruw-ai-cloudflare`.
5. Выбери репозиторий и ветку `main`.
6. Build command оставь пустым (сборка фронтенда не требуется).
7. Deploy command оставь стандартным `npx wrangler deploy`.
8. Root directory: `/`.
9. Заверши создание Worker. В репозитории уже есть `wrangler.jsonc`, который указывает entry point и папку статического сайта.

Если интерфейс Cloudflare предлагает только шаблон Worker без GitHub, не вставляй текущий Python-код в редактор. Вернись и выбери вариант подключения существующего Git-репозитория.

## 4. Добавь переменные и секреты

В Cloudflare Dashboard открой созданный Worker → Settings → Variables and Secrets → Add.

Добавь обычные переменные (тип Text):

| Name | Value |
|---|---|
| `SUPABASE_URL` | Project URL из Supabase |
| `SUPABASE_KEY` | Publishable key `sb_publishable_...` |
| `RUW_AI_MODEL` | `openai/gpt-oss-20b` |
| `RUW_AI_VISION_MODEL` | `qwen/qwen3.8-27b` |

Добавь секреты (тип Secret):

| Name | Value |
|---|---|
| `GROQ_API_KEY` | Твой ключ Groq, начинается с `gsk_` |
| `TAVILY_API_KEY` | Ключ Tavily, начинается с `tvly-` (необязательно) |

`SUPABASE_KEY` — публичный publishable key; `GROQ_API_KEY` и `TAVILY_API_KEY` — секреты и не должны находиться в браузере или GitHub.

После добавления переменных нажми Deploy/Save and deploy, если Cloudflare просит подтвердить публикацию.

## 5. Настрой Supabase Auth

После появления адреса Worker вида `https://ruw-ai.<твой-субдомен>.workers.dev`:

1. Открой Supabase → Authentication → URL Configuration.
2. Установи этот адрес как Site URL.
3. Добавь этот адрес в Redirect URLs.
4. Для публичной регистрации оставь подтверждение почты включённым и настрой SMTP провайдера, если стандартной почтовой отправки недостаточно.

## 6. Проверь приложение

Открой URL Worker. Проверь регистрацию, подтверждение email, вход, ответ на обычный вопрос, сохранение истории, загрузку фото, запись голоса и поиск. В браузере для микрофона нужно разрешение на использование микрофона.

## Используемые API

- Groq Chat Completions: `https://api.groq.com/openai/v1/chat/completions`
- Groq Speech-to-Text: `https://api.groq.com/openai/v1/audio/transcriptions`
- Tavily Search: `https://api.tavily.com/search`
- Supabase Auth и PostgREST.

## Ограничения бесплатного запуска

- Cloudflare Workers Free: до 100 000 Worker-запросов в сутки и 10 ms CPU на вызов по текущей документации Cloudflare. Это лимит инфраструктуры сайта, отдельно от квот Groq и Tavily.
- Вызовы модели и поиск расходуют лимиты API Groq/Tavily. У всех посетителей общего публичного сайта используется общий ключ владельца.
- Бесплатный Worker и бесплатные API-квоты не означают неограниченное использование. Не публикуй сайт массово без дополнительного rate limiting и мониторинга.
- История чатов сохраняется в Supabase, а не в локальной файловой системе Cloudflare.
- Загруженные изображения отправляются на анализ модели, но не сохраняются в таблице истории.
- Для публичного проекта добавь политику конфиденциальности и условия использования.

## Локальная разработка (необязательно)

Нужен Node.js. Затем в корне проекта:

```bash
npm install
npx wrangler login
npx wrangler secret put GROQ_API_KEY
npx wrangler secret put TAVILY_API_KEY
npm run dev
```

Публичные переменные задаются в Cloudflare Dashboard или в локальном `.dev.vars` (не добавляй этот файл в GitHub).
