# Обновление RUW AI до 5.3 — RuW Studio ES Modules Fix

## Что исправлено

1. JavaScript в RuW Studio теперь выполняется как `<script type="module">`; top-level `import` и `export` допустимы.
2. В предпросмотр добавлена import map для Three.js r160:
   - `three` → `three.module.js`
   - `three/addons/` → `examples/jsm/`
3. Удаляются устаревшие локальные ссылки на `script.js`, `game.js`, `main.js`, `app.js`, `index.js`, если они ведут на текущий домен RUW AI. Код из вкладки `game.js` становится единственной точкой входа.
4. Удаляются локальные ссылки на `style.css`/`styles.css`, потому что CSS берётся из вкладки редактора.
5. Встроенные HTML-скрипты с `import`/`export` автоматически переводятся в module-режим.
6. Быстрая диагностика больше не проверяет ES-модули через `new Function` (это парсер обычного скрипта); ошибки модулей ловятся в изолированном предпросмотре.
7. Экспорт HTML также поддерживает ES-модули и import map.
8. Разрешены только выбранные CDN для библиотек; произвольные API-запросы игры по-прежнему ограничены CSP.
9. Генерация ассета в студии не теряет уже созданную картинку при недоступном Supabase Storage: используется компактный встроенный JPEG, а при подключённом Storage — облачный URL.
10. `/api/health` сообщает состояние Workers AI; `/api/image` возвращает понятную ошибку, если binding `AI` отсутствует.

## Обновление через GitHub Desktop

1. Скачай `ruw_ai_5_3_studio_modules_fix.zip` и распакуй его.
2. Открой локальную папку репозитория `ruw-ai-cloudflare`.
3. Скопируй всё содержимое распакованного архива в корень репозитория. Согласись на замену файлов. Не создавай вложенную папку `ruw_ai_5_3` внутри репозитория.
4. В GitHub Desktop проверь изменения как минимум в `src/worker.js`, `public/app.js`, `public/index.html`, `package.json`, `wrangler.jsonc`.
5. Commit to main: `RUW AI 5.3 — Studio ES Modules`; затем Push origin.
6. В Cloudflare дождись Production deployment со статусом Success и проверь совпадение последнего commit.

## Настройки Cloudflare

В `wrangler.jsonc` уже объявлен Workers AI binding с именем `AI`. После deploy открой Workers & Pages → ruw-ai → Settings → Bindings и проверь, что присутствует Workers AI binding `AI`. Если его нет, добавь Workers AI binding с переменной `AI` и опубликуй ещё раз.

Для создания картинок дополнительных API-ключей не нужно. Нужен именно binding `AI`; проверь `/api/health`, поле `readiness.workersAI`. Если оно `false`, ошибка будет показана в интерфейсе генерации. Cloudflare документирует FLUX.1 Schnell как модель Workers AI, возвращающую base64 в `response.image`: https://developers.cloudflare.com/workers-ai/models/flux-1-schnell/

Для постоянного облачного хранения игровых изображений желательно один раз выполнить `ruw_ai_media_schema.sql` в Supabase SQL Editor. Если этого не сделать, Studio постарается встроить уменьшенную картинку в проект локально.

## Проверки после deploy

1. `https://ТВОЙ-WORKER.workers.dev/api/version` → `version: 5.3.0`, `build: ruw-ai-5.3-studio-esm-preview`.
2. `https://ТВОЙ-WORKER.workers.dev/api/health` → `readiness.workersAI: true` для генерации изображений; `supabaseUrl`, `supabaseKey`, `groq` должны быть `true` для аккаунтов/чата/студии.
3. Открой сайт и обнови `Ctrl+Shift+R`.
4. В RuW Studio выбери шаблон 3D Playground, нажми «Открыть», затем «Запустить». В предпросмотре должна появиться вращающаяся 3D-фигура. Для этой проверки браузер должен иметь доступ к `cdn.jsdelivr.net`.
5. Проверь 2D шаблон; он работает на Canvas и не требует внешней библиотеки.
6. Для проверки локальной ссылки можно вставить в HTML `<script src="/script.js"></script>` — перед запуском эта устаревшая ссылка должна удалиться, а код будет запускаться из вкладки `game.js`.
7. Для проверки ES modules в `game.js` можно использовать: `import * as THREE from 'three'; console.log(THREE.REVISION);`.
8. Нажми «Создать арт-ассет». Если `/api/health` показывает `workersAI: false`, проверь binding `AI`.

## Ограничения

- RuW Studio сейчас использует один основной файл JS. Импорты отдельных локальных файлов вроде `./script.js` не поддерживаются — объедини их в `game.js` или используй пакет через поддерживаемый CDN/import map.
- CDN-зависимости требуют доступа к интернету и корректных CORS-заголовков.
- Предпросмотр остаётся изолированным iframe; произвольные API-запросы и WebSocket из игры не разрешены.
- Локальные проверки не гарантируют отсутствие всех игровых ошибок. Всегда запускай игру и проверяй управление вручную.
- Это локально проверенная сборка; она ещё не развёрнута в твоём аккаунте Cloudflare.
