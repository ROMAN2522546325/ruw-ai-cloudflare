# RUW AI 5.5 — Studio Preview & Generation Reliability

- Удалён ResizeObserver из стартового 3D-шаблона: resize обрабатывается через window.resize и requestAnimationFrame, с renderer.setSize(width,height,false).
- Встроенный монитор предпросмотра выделяет ResizeObserver loop как одно неблокирующее layout-предупреждение, не засоряя список фатальных ошибок.
- Системные инструкции RuW Studio запрещают циклическое изменение размеров наблюдаемого элемента.
- Увеличен запас completion tokens для генерации игровых файлов.
- Добавлен один компактный повторный запрос, если JSON с файлами пустой, неполный или усечённый.
- Ответ API теперь сообщает generationRecovered и generatedBytes.
- Обновлены версия Worker и cache-busting интерфейса.

Проверки: syntax check app.js/worker.js, Node smoke tests и тесты статической структуры предпросмотра. Реальные Groq/Workers AI вызовы и запуск в браузере владельца требуют проверки после Deploy.
