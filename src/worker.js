const SYSTEM_PROMPT = `Ты — RUW AI, универсальный ИИ-помощник и технический напарник пользователя.
Отвечай на языке пользователя. Пиши понятно, доброжелательно, без выдуманных действий и результатов.
Для сложных задач сначала сформулируй решение, затем дай последовательные шаги и проверяемые критерии результата.
В программировании действуй как внимательный senior-разработчик: выясняй цель, учитывай текущий стек, проверяй граничные случаи, безопасность, обработку ошибок, доступность и производительность.
Предоставляй полный рабочий код, когда это уместно; не заменяй важные части многоточиями. Указывай точные имена файлов и места вставки.
Не утверждай, что код протестирован или запущен, если фактически этого не делал. Разделяй подтверждённые факты, предположения и рекомендации.
При диагностике сначала ищи первопричину, а не маскируй сообщение об ошибке. Если не хватает данных, задай один самый полезный уточняющий вопрос.
Если используешь результаты интернет-поиска, опирайся на найденные источники, приводи ссылки и отмечай ограничения данных.
Не обещай невозможную точность или «100-кратное» улучшение. Объясняй ограничения честно.`;

const JSON_HEADERS = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
};

function json(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: JSON_HEADERS });
}

function getBearerToken(request) {
  const value = request.headers.get("authorization") || "";
  const match = value.match(/^Bearer\s+(.+)$/i);
  return match ? match[1] : "";
}

async function verifyUser(request, env) {
  const token = getBearerToken(request);
  if (!token) return null;
  if (!env.SUPABASE_URL || !env.SUPABASE_KEY) return null;

  const response = await fetch(`${env.SUPABASE_URL.replace(/\/$/, "")}/auth/v1/user`, {
    headers: {
      apikey: env.SUPABASE_KEY,
      authorization: `Bearer ${token}`,
    },
  });
  if (!response.ok) return null;
  return await response.json();
}

async function groqChat(env, messages, model) {
  const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: {
      authorization: `Bearer ${env.GROQ_API_KEY}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({
      model,
      messages,
      temperature: 0.7,
      max_tokens: 3000,
    }),
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const upstreamMessage = payload?.error?.message || `Groq вернул ошибку ${response.status}.`;
    throw new Error(upstreamMessage);
  }
  return payload?.choices?.[0]?.message?.content || "Не удалось получить текстовый ответ.";
}

async function searchTavily(query, apiKey) {
  if (!apiKey) return [];
  const response = await fetch("https://api.tavily.com/search", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      api_key: apiKey,
      query,
      search_depth: "basic",
      topic: "general",
      max_results: 5,
      include_answer: false,
      include_raw_content: false,
    }),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(payload?.detail || `Tavily вернул ошибку ${response.status}.`);
  }
  return (payload.results || []).slice(0, 5).map((item) => ({
    title: String(item.title || "Источник").slice(0, 240),
    url: String(item.url || ""),
    content: String(item.content || "").slice(0, 1800),
  })).filter((item) => /^https?:\/\//i.test(item.url));
}

async function handleConfig(env) {
  if (!env.SUPABASE_URL || !env.SUPABASE_KEY) {
    return json({ error: "Владелец сайта ещё не настроил Supabase." }, 503);
  }
  // Supabase publishable key is intended for browser use. Row access is protected by RLS.
  return json({ supabaseUrl: env.SUPABASE_URL, supabaseKey: env.SUPABASE_KEY });
}

async function handleChat(request, env) {
  if (!env.GROQ_API_KEY) return json({ error: "Владелец сайта ещё не добавил GROQ_API_KEY." }, 503);
  const user = await verifyUser(request, env);
  if (!user?.id) return json({ error: "Войди в RUW AI, чтобы отправлять сообщения." }, 401);

  const length = Number(request.headers.get("content-length") || 0);
  if (length > 8 * 1024 * 1024) return json({ error: "Слишком большой запрос. Уменьши размер фотографии." }, 413);

  let body;
  try { body = await request.json(); } catch { return json({ error: "Не удалось прочитать запрос." }, 400); }

  const incoming = Array.isArray(body.messages) ? body.messages : [];
  const history = incoming
    .filter((item) => item && ["user", "assistant"].includes(item.role) && typeof item.content === "string")
    .slice(-18)
    .map((item) => ({ role: item.role, content: item.content.slice(0, 6000) }));
  if (!history.length || history[history.length - 1].role !== "user") {
    return json({ error: "Добавь текст вопроса и попробуй снова." }, 400);
  }

  let sources = [];
  if (body.search === true) {
    if (!env.TAVILY_API_KEY) return json({ error: "Интернет-поиск не настроен: добавь TAVILY_API_KEY в Cloudflare." }, 503);
    try {
      sources = await searchTavily(history[history.length - 1].content, env.TAVILY_API_KEY);
    } catch (error) {
      return json({ error: `Не удалось выполнить интернет-поиск: ${error.message}` }, 502);
    }
  }

  const systemParts = [SYSTEM_PROMPT];
  if (sources.length) {
    const sourceContext = sources.map((s, i) => `[${i + 1}] ${s.title}\nURL: ${s.url}\n${s.content}`).join("\n\n");
    systemParts.push(`\n\nРезультаты интернет-поиска. Используй их как источники, не утверждай больше, чем в них сказано. Если данных недостаточно, скажи об этом.\n${sourceContext}`);
  }
  const messages = [{ role: "system", content: systemParts.join("") }, ...history];

  let model = env.RUW_AI_MODEL || "openai/gpt-oss-20b";
  if (body.imageDataUrl) {
    if (typeof body.imageDataUrl !== "string" || !/^data:image\/(jpeg|png|webp);base64,/i.test(body.imageDataUrl)) {
      return json({ error: "Поддерживаются изображения JPG, PNG и WEBP." }, 400);
    }
    if (body.imageDataUrl.length > 7 * 1024 * 1024) return json({ error: "Изображение слишком большое. Попробуй другое фото." }, 413);
    model = env.RUW_AI_VISION_MODEL || "qwen/qwen3.8-27b";
    const last = messages[messages.length - 1];
    last.content = [
      { type: "text", text: last.content || "Опиши это изображение." },
      { type: "image_url", image_url: { url: body.imageDataUrl } },
    ];
  }

  try {
    const answer = await groqChat(env, messages, model);
    return json({ answer, sources, model });
  } catch (error) {
    const message = String(error.message || "Неизвестная ошибка");
    const status = /rate.?limit|quota|requests per day/i.test(message) ? 429 : 502;
    return json({ error: message }, status);
  }
}

async function handleTranscribe(request, env) {
  if (!env.GROQ_API_KEY) return json({ error: "Владелец сайта ещё не добавил GROQ_API_KEY." }, 503);
  const user = await verifyUser(request, env);
  if (!user?.id) return json({ error: "Войди в RUW AI, чтобы использовать голосовой ввод." }, 401);

  const length = Number(request.headers.get("content-length") || 0);
  if (length > 20 * 1024 * 1024) return json({ error: "Аудиозапись слишком большая. Запиши более короткое сообщение." }, 413);

  let form;
  try { form = await request.formData(); } catch { return json({ error: "Не удалось прочитать аудиозапись." }, 400); }
  const file = form.get("file");
  if (!file || typeof file.arrayBuffer !== "function") return json({ error: "Аудиофайл не найден." }, 400);

  const forwarded = new FormData();
  forwarded.append("file", file, file.name || "voice.webm");
  forwarded.append("model", "whisper-large-v3-turbo");
  forwarded.append("response_format", "json");
  forwarded.append("language", "ru");

  const response = await fetch("https://api.groq.com/openai/v1/audio/transcriptions", {
    method: "POST",
    headers: { authorization: `Bearer ${env.GROQ_API_KEY}` },
    body: forwarded,
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) return json({ error: payload?.error?.message || `Groq вернул ошибку ${response.status}.` }, response.status === 429 ? 429 : 502);
  return json({ text: payload.text || "" });
}


const STUDIO_SYSTEM_PROMPT = `Ты — RuW Studio AI, опытный разработчик игр и веб-приложений.
Ты работаешь внутри встроенной студии RUW AI. Пользователь редактирует три файла: HTML (только содержимое body, не полный документ), CSS и JavaScript.
Твоя задача — создавать небольшие прототипы игр, разбирать ошибки, улучшать игровой цикл, управление, физику, UI и производительность.
Когда пользователь просит создать игру, сделай запускаемый браузерный прототип. Для 2D используй Canvas 2D или DOM. Для 3D можешь использовать Three.js из CDN https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.min.js, если это нужно; в iframe-preview разрешён CDN jsDelivr.
Не выдавай несуществующие API. Не добавляй серверные секреты или ключи в клиентский код. Не делай сетевые запросы из пользовательской игры: предпросмотр ограничен политикой безопасности.
Для диагностики учитывай переданные runtime-ошибки и сообщения консоли. Исправляй первопричину, не скрывай ошибки простым отключением проверок.
Всегда возвращай ПОЛНЫЕ версии всех трёх файлов, даже если изменился только один. Поля html, css, js и message обязательны. В html возвращай разметку без внешних html/head/body тегов. Не используй markdown fences внутри полей файлов.
Если выполняется режим diagnose, не меняй код: верни исходные файлы без изменений и понятный список найденных проблем/рисков в diagnostics.
Если информации недостаточно, сделай разумное предположение и явно сообщи о нём в message. Код должен быть понятным и снабжён короткими комментариями на русском.`;

const STUDIO_SCHEMA = {
  type: "object",
  properties: {
    message: { type: "string" },
    html: { type: "string" },
    css: { type: "string" },
    js: { type: "string" },
    diagnostics: { type: "array", items: { type: "string" } },
  },
  required: ["message", "html", "css", "js", "diagnostics"],
  additionalProperties: false,
};

async function handleStudio(request, env) {
  if (!env.GROQ_API_KEY) return json({ error: "Владелец сайта ещё не добавил GROQ_API_KEY." }, 503);
  const user = await verifyUser(request, env);
  if (!user?.id) return json({ error: "Войди в RUW AI, чтобы использовать RuW Studio." }, 401);

  const contentLength = Number(request.headers.get("content-length") || 0);
  if (contentLength > 180 * 1024) return json({ error: "Проект слишком большой для одного запроса. Сократи файлы и повтори." }, 413);

  let body;
  try { body = await request.json(); } catch { return json({ error: "Не удалось прочитать запрос студии." }, 400); }
  const action = ["generate", "diagnose", "fix", "edit"].includes(body.action) ? body.action : "edit";
  const prompt = typeof body.prompt === "string" ? body.prompt.slice(0, 5000) : "";
  const html = typeof body.html === "string" ? body.html : "";
  const css = typeof body.css === "string" ? body.css : "";
  const js = typeof body.js === "string" ? body.js : "";
  const diagnostics = Array.isArray(body.diagnostics) ? body.diagnostics.slice(0, 30).map((x) => String(x).slice(0, 1200)) : [];
  const total = html.length + css.length + js.length;
  if (total > 120000) return json({ error: "Суммарный размер HTML/CSS/JS превышает 120 000 символов." }, 413);
  if (action !== "diagnose" && !prompt.trim() && action !== "fix") return json({ error: "Напиши, что нужно создать или изменить." }, 400);

  const taskLabel = ({ generate: "Создай новый проект по описанию пользователя.", diagnose: "Проведи диагностику текущего проекта, не изменяя исходный код.", fix: "Исправь ошибки в текущем проекте, используя диагностику и контекст.", edit: "Измени текущий проект согласно запросу пользователя." })[action];
  const userPayload = {
    action,
    task: taskLabel,
    projectName: String(body.projectName || "Новая игра").slice(0, 100),
    userRequest: prompt,
    runtimeDiagnostics: diagnostics,
    currentFiles: { html, css, js },
  };

  try {
    const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: {
        authorization: `Bearer ${env.GROQ_API_KEY}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        model: env.RUW_AI_STUDIO_MODEL || env.RUW_AI_MODEL || "openai/gpt-oss-20b",
        messages: [
          { role: "system", content: STUDIO_SYSTEM_PROMPT },
          { role: "user", content: JSON.stringify(userPayload) },
        ],
        temperature: action === "diagnose" ? 0.15 : 0.25,
        max_tokens: 7000,
        response_format: {
          type: "json_schema",
          json_schema: {
            name: "ruw_studio_result",
            strict: true,
            schema: STUDIO_SCHEMA,
          },
        },
      }),
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      const message = payload?.error?.message || `Groq вернул ошибку ${response.status}.`;
      return json({ error: message }, response.status === 429 ? 429 : 502);
    }
    const content = payload?.choices?.[0]?.message?.content;
    if (typeof content !== "string") return json({ error: "ИИ вернул пустой ответ. Повтори запрос." }, 502);
    let result;
    try { result = JSON.parse(content); }
    catch { return json({ error: "ИИ вернул ответ в неверном формате. Повтори запрос." }, 502); }
    if (![result.html, result.css, result.js, result.message].every((v) => typeof v === "string") || !Array.isArray(result.diagnostics)) {
      return json({ error: "ИИ вернул неполный результат. Повтори запрос." }, 502);
    }
    if (action === "diagnose") {
      result.html = html;
      result.css = css;
      result.js = js;
    }
    return json({ ...result, model: env.RUW_AI_STUDIO_MODEL || env.RUW_AI_MODEL || "openai/gpt-oss-20b" });
  } catch (error) {
    return json({ error: `Не удалось связаться с ИИ: ${String(error.message || error)}` }, 502);
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/api/config" && request.method === "GET") return handleConfig(env);
    if (url.pathname === "/api/chat" && request.method === "POST") return handleChat(request, env);
    if (url.pathname === "/api/transcribe" && request.method === "POST") return handleTranscribe(request, env);
    if (url.pathname === "/api/studio" && request.method === "POST") return handleStudio(request, env);
    if (url.pathname === "/api/health" && request.method === "GET") return json({ status: "ok", app: "RUW AI" });
    return env.ASSETS.fetch(request);
  },
};
