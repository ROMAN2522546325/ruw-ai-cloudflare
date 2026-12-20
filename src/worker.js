const SYSTEM_PROMPT = `Ты — RUW AI, дружелюбный универсальный ИИ-помощник.
Отвечай на языке пользователя, если он не попросил другой язык.
Давай ясные, полезные и хорошо структурированные ответы.
Не выдумывай факты, источники, ссылки, даты или результаты действий.
Если вопрос неоднозначный, обозначь разумное предположение или задай один короткий уточняющий вопрос.
Если используешь результаты интернет-поиска, отделяй найденные факты от выводов и указывай неопределённость.
Если данных недостаточно или источники противоречат друг другу, прямо скажи об этом.
Для сложных задач разбивай решение на понятные шаги. Для кода добавляй необходимые инструкции по запуску.`;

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
      max_tokens: 1800,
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

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/api/config" && request.method === "GET") return handleConfig(env);
    if (url.pathname === "/api/chat" && request.method === "POST") return handleChat(request, env);
    if (url.pathname === "/api/transcribe" && request.method === "POST") return handleTranscribe(request, env);
    if (url.pathname === "/api/health" && request.method === "GET") return json({ status: "ok", app: "RUW AI" });
    return env.ASSETS.fetch(request);
  },
};
