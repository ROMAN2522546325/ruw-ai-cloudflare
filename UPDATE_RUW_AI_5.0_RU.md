# RUW AI 5.0 — обновление и исправление входа

## Почему вход перестал работать
В браузере `/api/config` возвращал HTTP 503. Из-за этого Supabase JS-клиент не создавался, а обработчик входа пытался прочитать `state.supabase.auth` у `null`.

В этой версии Worker поддерживает оба набора имён переменных Supabase:
- URL: `SUPABASE_URL` или `NEXT_PUBLIC_SUPABASE_URL` (также `PUBLIC_SUPABASE_URL`).
- ключ: `SUPABASE_KEY`, `SUPABASE_PUBLISHABLE_KEY` или `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (также `SUPABASE_ANON_KEY`).

Обычная рекомендация — оставить `SUPABASE_URL` и `SUPABASE_KEY`. Если у тебя уже были заведены `NEXT_PUBLIC_SUPABASE_URL` и `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, можно не переименовывать их: эта сборка их прочитает. Никогда не указывай `service_role` или `sb_secret`.

## Установка
1. Скачай и распакуй ZIP.
2. Открой локальную папку `ruw-ai-cloudflare` в GitHub Desktop.
3. Скопируй ВСЁ содержимое распакованного архива в корень локального репозитория, согласись на замену файлов. Папки `src` и `public` должны лежать рядом с `wrangler.jsonc`.
4. GitHub Desktop: Commit to main → Push origin.
5. Дождись Cloudflare Deployments → Success.
6. Открой `https://ruw-ai.romayoutuber02.workers.dev/api/health`. В `readiness.supabaseUrl` и `readiness.supabaseKey` ожидается `true`.
7. Открой `https://ruw-ai.romayoutuber02.workers.dev/api/config`. Если вернулся JSON с `supabaseUrl` и `supabaseKey`, обнови страницу RUW AI через Ctrl+F5 и попробуй войти.

## Если /api/config всё ещё 503
В JSON будет `missing`, например `["SUPABASE_URL (или NEXT_PUBLIC_SUPABASE_URL)"]`. Это означает, что Worker не видит переменную в Production environment. Открой Cloudflare → Workers & Pages → ruw-ai → Settings → Variables and Secrets. Добавь указанное имя и значение в Production, затем нажми Deploy.

Не отправляй API-ключи в чат. `/api/health` показывает только true/false и никогда не возвращает значения ключей.

## Новые функции
- Экспорт открытого чата в Markdown.
- RuW Studio: архитектурное планирование игры без изменения кода.
- Быстрая проверка HTML, JS, CSS, DOM-селекторов и части требований доступности.
- Undo/Redo до 30 шагов.
- Отслеживание ошибок загрузки ресурсов внутри iframe-предпросмотра.

Глубина и качество ответов зависят от выбранной Groq-модели, уровня reasoning, лимитов API и качества запроса. Обновление не делает модель буквально в миллион раз мощнее и не гарантирует обнаружение всех ошибок игры.
