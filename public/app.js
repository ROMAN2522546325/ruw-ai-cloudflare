const SUPABASE_SDK_URL = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
const RUW_AI_VERSION = '5.5.0';
console.info(`[RUW AI] Client ${RUW_AI_VERSION} loaded`);

const $ = (id) => document.getElementById(id);
const state = {
  supabase: null,
  supabaseReady: false,
  initError: '',
  user: null,
  session: null,
  chats: [],
  activeChatId: null,
  messages: [],
  selectedImage: null,
  selectedImageData: null,
  imageGenerating: false,
  mediaRecorder: null,
  mediaStream: null,
  audioChunks: [],
  sending: false,
  studio: {
    activeFile: 'html',
    html: '<main class="game-shell"><h1>Моя первая игра</h1><p>Нажми «Запустить», чтобы увидеть игру.</p><canvas id="game" width="720" height="420"></canvas></main>',
    css: 'body{margin:0;padding:24px;background:#101827;color:#f8fafc;font-family:system-ui,sans-serif}.game-shell{max-width:760px;margin:auto;text-align:center}canvas{width:100%;max-width:720px;border-radius:14px;background:#172b45;border:1px solid #45617c}',
    js: 'const canvas=document.querySelector("#game");\nconst ctx=canvas?.getContext("2d");\nif(ctx){ctx.fillStyle="#7dd3fc";ctx.font="28px system-ui";ctx.fillText("Привет, RuW Studio!",190,210);}',
    currentId: null,
    savedProjects: [],
    diagnostics: [],
    previewErrors: [],
    undoStack: [],
    redoStack: [],
    busy: false,
  },
};

const SYSTEM_ERROR_TEXT = 'Не удалось выполнить запрос. Проверь подключение и настройки владельца сайта.';
$('year').textContent = new Date().getFullYear();

function toast(message) {
  const node = $('toast');
  node.textContent = message;
  node.classList.add('show');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => node.classList.remove('show'), 3600);
}

function setAuthMessage(message, type = '') {
  const node = $('auth-message');
  node.textContent = message;
  node.className = `notice ${type}`;
}

window.addEventListener('error', (event) => {
  console.error('RUW AI browser error:', event.error || event.message);
  if (event.message) setAuthMessage(`Ошибка интерфейса: ${event.message}`, 'error');
});
window.addEventListener('unhandledrejection', (event) => {
  const reason = event.reason;
  console.error('RUW AI unhandled promise rejection:', reason);
  const message = reason?.message || String(reason || 'Неизвестная ошибка');
  if ($('auth-view') && !$('auth-view').classList.contains('hidden')) setAuthMessage(`Ошибка приложения: ${message}`, 'error');
});

function requireSupabase(context = 'Эта функция') {
  if (state.supabase && state.supabaseReady) return state.supabase;
  const message = state.initError || 'Не удалось подключить Supabase. Обнови страницу через Ctrl+F5 или проверь настройки Worker.';
  setAuthMessage(`${context}: ${message}`, 'error');
  return null;
}

function setAuthTab(tab) {
  const isLogin = tab === 'login';
  $('login-tab').classList.toggle('active', isLogin);
  $('signup-tab').classList.toggle('active', !isLogin);
  $('login-tab').setAttribute('aria-selected', String(isLogin));
  $('signup-tab').setAttribute('aria-selected', String(!isLogin));
  $('login-form').classList.toggle('hidden', !isLogin);
  $('signup-form').classList.toggle('hidden', isLogin);
  setAuthMessage('');
}
$('login-tab').addEventListener('click', () => setAuthTab('login'));
$('signup-tab').addEventListener('click', () => setAuthTab('signup'));

function showAuthenticatedView(user) {
  state.user = user;
  $('auth-view').classList.add('hidden');
  $('chat-view').classList.remove('hidden');
  $('user-name').textContent = user.user_metadata?.display_name || user.email || 'Мой аккаунт';
  $('user-name').classList.remove('hidden');
  $('profile-button').classList.remove('hidden');
  $('logout-button').classList.remove('hidden');
}

function showAuthView() {
  state.user = null;
  state.session = null;
  state.chats = [];
  state.activeChatId = null;
  state.messages = [];
  $('chat-view').classList.add('hidden');
  $('auth-view').classList.remove('hidden');
  $('user-name').classList.add('hidden');
  $('profile-button').classList.add('hidden');
  $('logout-button').classList.add('hidden');
  $('open-studio-button').classList.add('hidden');
  $('open-chat-button').classList.add('hidden');
  $('studio-view').classList.add('hidden');
}

function renderMessages() {
  const area = $('messages');
  area.replaceChildren();
  $('empty-state').classList.toggle('hidden', state.messages.length > 0);
  for (const message of state.messages) {
    const row = document.createElement('article');
    row.className = `message ${message.role === 'user' ? 'user' : 'assistant'}`;
    const avatar = document.createElement('div');
    avatar.className = 'avatar';
    avatar.textContent = message.role === 'user' ? 'Я' : '✦';
    const body = document.createElement('div');
    body.className = 'message-body';
    const name = document.createElement('div');
    name.className = 'message-name';
    name.textContent = message.role === 'user' ? 'Ты' : 'RUW AI';
    const text = document.createElement('div');
    text.className = 'message-text';
    text.textContent = message.content || '';
    body.append(name, text);
    if (message.imagePath || message.imageDataUrl) {
      const image = document.createElement('img');
      image.className = 'generated-chat-image';
      image.alt = message.imagePrompt || 'Изображение, созданное RUW AI';
      image.loading = 'lazy';
      image.referrerPolicy = 'no-referrer';
      if (message.imageDataUrl) image.src = message.imageDataUrl;
      else if (message.imageUrl) image.src = message.imageUrl;
      body.append(image);
      if (message.imagePath && state.supabase) {
        state.supabase.storage.from('ruw-chat-images').createSignedUrl(message.imagePath, 3600)
          .then(({ data, error }) => { if (!error && data?.signedUrl && image.isConnected) image.src = data.signedUrl; })
          .catch(() => {});
      }
      const imageNote = document.createElement('div');
      imageNote.className = 'message-meta';
      imageNote.textContent = message.imagePath ? 'Изображение сохранено в истории' : 'Изображение доступно до обновления страницы; выполни SQL миграцию хранилища для сохранения.';
      body.append(imageNote);
    }
    if (message.role === 'assistant' && message.content) {
      const actions = document.createElement('div');
      actions.className = 'message-actions';
      const speak = document.createElement('button');
      speak.className = 'speak-button'; speak.type = 'button'; speak.textContent = '🔊 Озвучить';
      speak.addEventListener('click', () => speakText(message.content));
      const copy = document.createElement('button');
      copy.className = 'speak-button'; copy.type = 'button'; copy.textContent = '▣ Копировать';
      copy.addEventListener('click', async () => { try { await navigator.clipboard.writeText(message.content); toast('Ответ скопирован.'); } catch { toast('Браузер не разрешил копирование.'); } });
      actions.append(speak, copy);
      if (message.reasoningEffort || message.model) {
        const meta = document.createElement('div'); meta.className = 'message-meta';
        const depth = ({ low: 'быстро', medium: 'сбалансированно', high: 'глубокое' })[message.reasoningEffort] || 'стандарт';
        meta.textContent = `${message.model || 'RUW AI'} · ${depth} мышление`; body.append(meta);
      }
      body.append(actions);
      if (Array.isArray(message.sources) && message.sources.length) {
        const sourceList = document.createElement('div');
        sourceList.className = 'source-list';
        for (const source of message.sources) {
          const link = document.createElement('a');
          link.href = source.url;
          link.target = '_blank';
          link.rel = 'noopener noreferrer';
          link.textContent = `Источник: ${source.title || source.url}`;
          sourceList.append(link);
        }
        body.append(sourceList);
      }
    }
    row.append(avatar, body);
    area.append(row);
  }
  area.scrollTop = area.scrollHeight;
}

function renderChatList() {
  const list = $('chat-list');
  list.replaceChildren();
  for (const chat of state.chats) {
    const row = document.createElement('div');
    row.className = 'chat-entry';
    const open = document.createElement('button');
    open.type = 'button';
    open.className = `chat-open ${chat.id === state.activeChatId ? 'active' : ''}`;
    open.textContent = chat.title || 'Новый чат';
    open.title = chat.title || 'Новый чат';
    open.addEventListener('click', () => openChat(chat.id));
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'chat-delete';
    remove.textContent = '×';
    remove.title = 'Удалить чат';
    remove.addEventListener('click', (event) => {
      event.stopPropagation();
      deleteChat(chat.id);
    });
    row.append(open, remove);
    list.append(row);
  }
}

async function loadChats() {
  if (!state.supabase || !state.supabaseReady) return;
  const { data, error } = await state.supabase
    .from('ruw_chats')
    .select('id,user_id,title,messages,created_at,updated_at')
    .order('updated_at', { ascending: false })
    .limit(30);
  if (error) {
    toast(`Не удалось загрузить историю: ${error.message}`);
    return;
  }
  state.chats = data || [];
  if (state.activeChatId) {
    const active = state.chats.find((chat) => chat.id === state.activeChatId);
    if (active) state.messages = Array.isArray(active.messages) ? active.messages : [];
    else state.activeChatId = null;
  }
  if (!state.activeChatId && state.chats.length) {
    state.activeChatId = state.chats[0].id;
    state.messages = Array.isArray(state.chats[0].messages) ? state.chats[0].messages : [];
  }
  renderChatList();
  renderMessages();
}

async function createChat() {
  if (!state.supabase || !state.supabaseReady || !state.user) throw new Error('Авторизация ещё не готова. Обнови страницу.');
  const { data, error } = await state.supabase
    .from('ruw_chats')
    .insert({ user_id: state.user.id, title: 'Новый чат', messages: [] })
    .select('id,user_id,title,messages,created_at,updated_at')
    .single();
  if (error) throw error;
  state.chats.unshift(data);
  state.activeChatId = data.id;
  state.messages = [];
  renderChatList();
  renderMessages();
  return data;
}

async function ensureChat() {
  if (state.activeChatId && state.chats.some((chat) => chat.id === state.activeChatId)) return;
  await createChat();
}

async function saveChat() {
  if (!state.supabase || !state.supabaseReady || !state.activeChatId) return;
  const firstUser = state.messages.find((item) => item.role === 'user');
  const title = firstUser ? firstUser.content.replace(/^🖼️\s*/, '').slice(0, 52) || 'Новый чат' : 'Новый чат';
  const storedMessages = state.messages.map((item) => {
    const { imageUrl, imageDataUrl, ...safeItem } = item;
    return safeItem;
  });
  const { error } = await state.supabase
    .from('ruw_chats')
    .update({ title, messages: storedMessages, updated_at: new Date().toISOString() })
    .eq('id', state.activeChatId);
  if (error) toast(`Не удалось сохранить переписку: ${error.message}`);
  const local = state.chats.find((chat) => chat.id === state.activeChatId);
  if (local) {
    local.title = title;
    local.messages = state.messages;
    local.updated_at = new Date().toISOString();
  }
  state.chats.sort((a, b) => new Date(b.updated_at) - new Date(a.updated_at));
  renderChatList();
}

async function openChat(chatId) {
  const chat = state.chats.find((item) => item.id === chatId);
  if (!chat) return;
  state.activeChatId = chat.id;
  state.messages = Array.isArray(chat.messages) ? chat.messages : [];
  renderChatList();
  renderMessages();
}

async function deleteChat(chatId) {
  if (!state.supabase || !state.supabaseReady) return toast('Supabase ещё не подключён.');
  if (!confirm('Удалить эту переписку? Это действие нельзя отменить.')) return;
  const { error } = await state.supabase.from('ruw_chats').delete().eq('id', chatId);
  if (error) return toast(`Не удалось удалить чат: ${error.message}`);
  state.chats = state.chats.filter((chat) => chat.id !== chatId);
  if (state.activeChatId === chatId) {
    state.activeChatId = null;
    state.messages = [];
    if (state.chats.length) {
      state.activeChatId = state.chats[0].id;
      state.messages = Array.isArray(state.chats[0].messages) ? state.chats[0].messages : [];
    }
  }
  renderChatList();
  renderMessages();
}

function speakText(text) {
  if (!('speechSynthesis' in window)) return toast('В этом браузере нет поддержки озвучивания.');
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = 'ru-RU';
  utterance.rate = 1;
  window.speechSynthesis.speak(utterance);
}

async function getAccessToken() {
  const supabase = requireSupabase('Запрос к ИИ недоступен');
  if (!supabase) throw new Error(state.initError || 'Supabase не подключён.');
  const { data } = await supabase.auth.getSession();
  const token = data?.session?.access_token;
  if (!token) throw new Error('Сессия завершилась. Войди в аккаунт ещё раз.');
  return token;
}

async function compressImage(file) {
  if (!file || !file.type.startsWith('image/')) throw new Error('Выбери изображение JPG, PNG или WEBP.');
  if (file.size > 12 * 1024 * 1024) throw new Error('Файл больше 12 МБ. Выбери изображение поменьше.');
  const image = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(image.width, image.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));
  const ctx = canvas.getContext('2d');
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close?.();
  return canvas.toDataURL('image/jpeg', 0.84);
}

function showImagePreview(file, dataUrl) {
  state.selectedImage = file;
  state.selectedImageData = dataUrl;
  $('image-preview-img').src = dataUrl;
  $('image-file-name').textContent = file.name;
  $('image-preview').classList.remove('hidden');
}

function clearSelectedImage() {
  state.selectedImage = null;
  state.selectedImageData = null;
  $('image-input').value = '';
  $('image-preview').classList.add('hidden');
  $('image-preview-img').removeAttribute('src');
}
$('image-input').addEventListener('change', async (event) => {
  const file = event.target.files?.[0];
  if (!file) return;
  try {
    const data = await compressImage(file);
    showImagePreview(file, data);
  } catch (error) {
    clearSelectedImage();
    toast(error.message || 'Не удалось открыть изображение.');
  }
});
$('remove-image-button').addEventListener('click', clearSelectedImage);

async function sendMessage(textValue) {
  const text = String(textValue || '').trim();
  if ((!text && !state.selectedImageData) || state.sending) return;
  state.sending = true;
  $('send-button').disabled = true;
  $('record-button').disabled = true;
  try {
    await ensureChat();
    const imageData = state.selectedImageData;
    const displayText = `${text || 'Опиши, что изображено на фотографии.'}${imageData ? `\n\n🖼️ Прикреплено изображение: ${state.selectedImage.name} (файл не сохраняется в истории).` : ''}`;
    state.messages.push({ role: 'user', content: displayText });
    renderMessages();
    $('message-input').value = '';
    clearSelectedImage();
    const typing = document.createElement('div');
    typing.className = 'typing';
    typing.textContent = 'RUW AI печатает…';
    $('messages').append(typing);
    $('messages').scrollTop = $('messages').scrollHeight;

    const token = await getAccessToken();
    const apiHistory = state.messages.slice(0, -1).filter((m) => ['user', 'assistant'].includes(m.role)).map((m) => ({ role: m.role, content: m.content }));
    apiHistory.push({ role: 'user', content: text || 'Опиши, что изображено на фотографии.' });
    const response = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify({
        messages: apiHistory,
        imageDataUrl: imageData,
        search: $('search-toggle').checked,
        mode: $('chat-mode')?.value || 'general',
        model: $('chat-model')?.value || 'openai/gpt-oss-20b',
        reasoningEffort: $('chat-reasoning')?.value || 'high',
      }),
    });
    const payload = await response.json().catch(() => ({}));
    typing.remove();
    if (!response.ok) throw new Error(payload.error || SYSTEM_ERROR_TEXT);
    state.messages.push({ role: 'assistant', content: payload.answer || 'Ответ не получен.', sources: payload.sources || [], model: payload.model || '', reasoningEffort: payload.reasoningEffort || 'medium' });
    renderMessages();
    await saveChat();
  } catch (error) {
    const message = error.message || SYSTEM_ERROR_TEXT;
    state.messages.push({ role: 'assistant', content: `Не удалось выполнить запрос: ${message}` });
    renderMessages();
    await saveChat().catch(() => {});
  } finally {
    state.sending = false;
    $('send-button').disabled = false;
    $('record-button').disabled = false;
    $('message-input').focus();
  }
}

async function uploadBlobToSupabase(bucket, blob, path) {
  const supabase = requireSupabase('Загрузка файла недоступна');
  if (!supabase) throw new Error(state.initError || 'Supabase не подключён.');
  const { error } = await supabase.storage.from(bucket).upload(path, blob, {
    contentType: blob.type || 'image/jpeg',
    upsert: false,
    cacheControl: '31536000',
  });
  if (error) throw error;
  return path;
}

async function requestGeneratedImage(prompt) {
  const token = await getAccessToken();
  const statusResponse = await fetch('/api/image/status', { cache: 'no-store', signal: AbortSignal.timeout(12000) });
  const imageStatus = await statusResponse.json().catch(() => ({}));
  if (!statusResponse.ok || imageStatus.available !== true) {
    throw new Error('Генерация изображений не настроена на сервере. В Cloudflare подключи Workers AI binding с именем AI. Если binding не создаётся, добавь CF_ACCOUNT_ID (Text) и CF_AI_API_TOKEN (Secret). Затем проверь /api/health.');
  }
  const response = await fetch('/api/image', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}`, accept: 'application/json' },
    body: JSON.stringify({ prompt }),
    signal: AbortSignal.timeout(150000),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const hints = {
      AI_PROVIDER_NOT_CONFIGURED: 'В Cloudflare не подключён Workers AI. Открой /api/image/status и настрой AI binding либо CF_ACCOUNT_ID + CF_AI_API_TOKEN.',
      AUTH_REQUIRED: 'Сессия истекла. Выйди из аккаунта и войди снова.',
      IMAGE_QUOTA_OR_BILLING: 'Проверь лимит и биллинг Workers AI в Cloudflare.',
    };
    const detail = payload.hint || hints[payload.code] || '';
    throw new Error([payload.error || `Генерация изображения: HTTP ${response.status}`, detail].filter(Boolean).join(' '));
  }
  if (typeof payload.imageDataUrl !== 'string' || !payload.imageDataUrl.startsWith('data:image/')) {
    throw new Error('Сервис генерации ответил, но не вернул готовую картинку. Проверь /api/image/status и Cloudflare Logs.');
  }
  return payload.imageDataUrl;
}

async function generateChatImage() {
  const prompt = $('message-input').value.trim();
  if (!prompt) return toast('Сначала опиши изображение в поле сообщения.');
  if (state.imageGenerating || state.sending) return;
  state.imageGenerating = true;
  $('generate-image-button').disabled = true;
  $('send-button').disabled = true;
  let typing = null;
  try {
    await ensureChat();
    state.messages.push({ role: 'user', content: `🎨 Создай изображение: ${prompt}` });
    renderMessages();
    $('message-input').value = '';
    typing = document.createElement('div');
    typing.className = 'typing';
    typing.textContent = 'RUW AI создаёт изображение…';
    $('messages').append(typing);
    const imageDataUrl = await requestGeneratedImage(prompt);
    const blob = await (await fetch(imageDataUrl)).blob();
    let imagePath = null;
    let imageUrl = imageDataUrl;
    try {
      const safeChatId = state.activeChatId || crypto.randomUUID();
      imagePath = `${state.user.id}/${safeChatId}/${crypto.randomUUID()}.jpg`;
      await uploadBlobToSupabase('ruw-chat-images', blob, imagePath);
      const { data, error } = await state.supabase.storage.from('ruw-chat-images').createSignedUrl(imagePath, 3600);
      if (error) throw error;
      imageUrl = data.signedUrl;
    } catch (storageError) {
      imagePath = null;
      toast(`Изображение создано, но не сохранено в истории. Выполни ruw_ai_media_schema.sql: ${storageError.message}`);
    }
    typing.remove();
    state.messages.push({
      role: 'assistant',
      content: 'Готово! Я создал изображение по твоему описанию.',
      imagePath,
      imageUrl,
      imageDataUrl: imagePath ? undefined : imageDataUrl,
      imagePrompt: prompt,
      model: '@cf/black-forest-labs/flux-1-schnell',
    });
    renderMessages();
    await saveChat();
  } catch (error) {
    if (typing?.isConnected) typing.remove();
    state.messages.push({ role: 'assistant', content: `Не удалось создать изображение: ${error.message}` });
    renderMessages();
    await saveChat().catch(() => {});
    toast(error.message || 'Ошибка генерации изображения.');
  } finally {
    state.imageGenerating = false;
    $('generate-image-button').disabled = false;
    $('send-button').disabled = false;
  }
}
$('generate-image-button').addEventListener('click', generateChatImage);

$('composer').addEventListener('submit', (event) => {
  event.preventDefault();
  sendMessage($('message-input').value);
});
$('message-input').addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && !event.shiftKey) {
    event.preventDefault();
    sendMessage($('message-input').value);
  }
});
$('new-chat-button').addEventListener('click', async () => {
  try { await createChat(); } catch (error) { toast(`Не удалось создать чат: ${error.message}`); }
});

function exportCurrentConversation() {
  if (!state.messages.length) return toast('В текущем чате пока нет сообщений.');
  const title = state.chats.find((chat) => chat.id === state.activeChatId)?.title || 'Переписка RUW AI';
  const lines = [`# ${title}`, `\nЭкспортировано: ${new Date().toLocaleString('ru-RU')}\n`];
  for (const message of state.messages) {
    lines.push(`## ${message.role === 'user' ? 'Пользователь' : 'RUW AI'}`);
    lines.push(message.content || '');
    if (message.imagePrompt) lines.push(`\nИзображение создано по запросу: ${message.imagePrompt}`);
    if (Array.isArray(message.sources) && message.sources.length) {
      lines.push('\nИсточники:');
      for (const source of message.sources) lines.push(`- [${source.title || source.url}](${source.url})`);
    }
    lines.push('');
  }
  const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `ruw-ai-chat-${new Date().toISOString().slice(0, 10)}.md`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1200);
  toast('Переписка экспортирована в Markdown.');
}
$('chat-export-button')?.addEventListener('click', exportCurrentConversation);
document.querySelectorAll('[data-prompt]').forEach((button) => {
  button.addEventListener('click', () => {
    $('message-input').value = button.dataset.prompt;
    sendMessage(button.dataset.prompt);
  });
});

async function startRecording() {
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
    toast('Запись голоса не поддерживается этим браузером.');
    return;
  }
  try {
    state.mediaStream = await navigator.mediaDevices.getUserMedia({ audio: true });
    state.audioChunks = [];
    state.mediaRecorder = new MediaRecorder(state.mediaStream);
    state.mediaRecorder.addEventListener('dataavailable', (event) => {
      if (event.data.size) state.audioChunks.push(event.data);
    });
    state.mediaRecorder.addEventListener('stop', async () => {
      $('record-button').textContent = '◉ Голос';
      state.mediaStream?.getTracks().forEach((track) => track.stop());
      const blob = new Blob(state.audioChunks, { type: state.mediaRecorder.mimeType || 'audio/webm' });
      if (!blob.size) return toast('Не удалось записать звук.');
      try {
        const token = await getAccessToken();
        const form = new FormData();
        form.append('file', blob, 'voice.webm');
        $('record-button').textContent = '… Расшифровка';
        const response = await fetch('/api/transcribe', { method: 'POST', headers: { authorization: `Bearer ${token}` }, body: form });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(payload.error || SYSTEM_ERROR_TEXT);
        $('message-input').value = payload.text || '';
        $('message-input').focus();
        toast('Голос распознан. Проверь текст и отправь сообщение.');
      } catch (error) {
        toast(error.message || 'Не удалось распознать голос.');
      } finally {
        $('record-button').textContent = '◉ Голос';
      }
    }, { once: true });
    state.mediaRecorder.start();
    $('record-button').textContent = '■ Остановить';
    toast('Идёт запись. Нажми «Остановить», когда закончишь.');
  } catch (error) {
    toast('Не удалось включить микрофон. Разреши доступ к нему в браузере.');
  }
}
function stopRecording() {
  if (state.mediaRecorder?.state === 'recording') state.mediaRecorder.stop();
}
$('record-button').addEventListener('click', () => {
  if (state.mediaRecorder?.state === 'recording') stopRecording();
  else startRecording();
});

$('login-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const supabase = requireSupabase('Вход недоступен');
  if (!supabase) return;
  setAuthMessage('Выполняется вход…');
  const email = $('login-email').value.trim();
  const password = $('login-password').value;
  try {
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) return setAuthMessage(error.message, 'error');
    state.session = data.session;
    await onSession(data.session);
  } catch (error) {
    setAuthMessage(error?.message || 'Не удалось выполнить вход. Проверь соединение и настройки Supabase.', 'error');
  }
});

$('signup-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const supabase = requireSupabase('Регистрация недоступна');
  if (!supabase) return;
  const name = $('signup-name').value.trim().slice(0, 40);
  const email = $('signup-email').value.trim();
  const password = $('signup-password').value;
  if (password.length < 8) return setAuthMessage('Пароль должен содержать не менее 8 символов.', 'error');
  setAuthMessage('Создаём аккаунт…');
  try {
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: { data: { display_name: name } },
    });
    if (error) return setAuthMessage(error.message, 'error');
    if (data.session) {
      state.session = data.session;
      await onSession(data.session);
    } else {
      setAuthMessage('Аккаунт создан. Проверь почту и подтверди адрес, затем войди в RUW AI.', 'success');
      setAuthTab('login');
    }
  } catch (error) {
    setAuthMessage(error?.message || 'Не удалось создать аккаунт. Попробуй ещё раз.', 'error');
  }
});

$('logout-button').addEventListener('click', async () => {
  const supabase = requireSupabase('Выход недоступен');
  if (!supabase) return;
  try {
    const { error } = await supabase.auth.signOut();
    if (error) throw error;
    showAuthView();
    toast('Ты вышел из аккаунта.');
  } catch (error) { toast(`Не удалось выйти: ${error.message}`); }
});

$('profile-button').addEventListener('click', async () => {
  const supabase = requireSupabase('Профиль недоступен');
  if (!supabase) return;
  const current = state.user?.user_metadata?.display_name || '';
  const value = prompt('Имя в профиле RUW AI:', current);
  if (value === null) return;
  const displayName = value.trim().slice(0, 40);
  const { data, error } = await supabase.auth.updateUser({ data: { display_name: displayName } });
  if (error) return toast(`Не удалось обновить профиль: ${error.message}`);
  state.user = data.user;
  $('user-name').textContent = displayName || data.user.email || 'Мой аккаунт';
  toast('Профиль обновлён.');
});

async function onSession(session) {
  state.session = session;
  if (!session?.user) {
    showAuthView();
    return;
  }
  showAuthenticatedView(session.user);
  $('open-studio-button').classList.remove('hidden');
  $('open-chat-button').classList.add('hidden');
  restoreStudioLocal();
  await loadChats();
  await loadStudioCloudList();
}

async function init() {
  state.supabaseReady = false;
  setAuthMessage('Подключаем авторизацию RUW AI…');
  try {
    const response = await fetch(`/api/config?v=${RUW_AI_VERSION}`, { cache: 'no-store', headers: { accept: 'application/json' } });
    const config = await response.json().catch(() => ({}));
    if (!response.ok) {
      const missing = Array.isArray(config.missing) && config.missing.length ? ` Не настроено: ${config.missing.join('; ')}.` : '';
      throw new Error(`${config.error || `Сервер конфигурации ответил HTTP ${response.status}.`}${missing}`);
    }
    if (typeof config.supabaseUrl !== 'string' || typeof config.supabaseKey !== 'string' || !config.supabaseUrl || !config.supabaseKey) {
      throw new Error('Сервер не передал SUPABASE_URL и SUPABASE_KEY. Проверь Variables and Secrets в Cloudflare.');
    }
    if (!/^https:\/\//i.test(config.supabaseUrl)) throw new Error('SUPABASE_URL должен начинаться с https://');
    // Load the SDK dynamically: if the CDN is unavailable, the rest of the interface
    // still initializes and can show a useful auth error instead of losing all handlers.
    const supabaseSdk = await import(SUPABASE_SDK_URL);
    if (typeof supabaseSdk.createClient !== 'function') throw new Error('Supabase SDK загрузился без createClient.');
    state.supabase = supabaseSdk.createClient(config.supabaseUrl, config.supabaseKey, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    });
    state.supabaseReady = true;
    state.initError = '';
    state.supabase.auth.onAuthStateChange((_event, session) => {
      state.session = session;
      queueMicrotask(() => onSession(session).catch((error) => {
        console.error('RUW AI session restore failed:', error);
        setAuthMessage(`Не удалось восстановить сессию: ${error.message}`, 'error');
      }));
    });
    const { data, error } = await state.supabase.auth.getSession();
    if (error) throw error;
    await onSession(data.session);
    if (!data.session) setAuthMessage('Подключение готово. Войди или создай аккаунт.');
  } catch (error) {
    state.supabase = null;
    state.supabaseReady = false;
    state.initError = error?.message || 'Не удалось подключить Supabase.';
    setAuthMessage(`Не удалось подключить авторизацию RUW AI. ${state.initError} Проверь Cloudflare → Workers & Pages → ruw-ai → Settings → Variables and Secrets → Production, затем нажми Deploy.`, 'error');
    console.error('RUW AI initialization error:', error);
  }
}


// -------------------- RuW Studio --------------------
const STUDIO_TEMPLATES = {
  blank: {
    html: '<main class="game-shell"><h1>Новый проект</h1><p>Измени HTML, CSS и JavaScript, затем нажми «Запустить».</p><div id="game-root"></div></main>',
    css: 'body{margin:0;padding:24px;background:#101827;color:#f8fafc;font-family:system-ui,sans-serif}.game-shell{max-width:900px;margin:auto}button{padding:10px 14px;border:0;border-radius:9px;background:#7c6cf0;color:white;cursor:pointer}',
    js: 'document.querySelector("#game-root").innerHTML = "<p>Игра готова к разработке.</p>";',
  },
  '2d': {
    html: '<main class="game-wrap"><header><div><h1>Crystal Runner</h1><p>Собирай кристаллы и избегай красных препятствий.</p></div><div class="score">Счёт: <b id="score">0</b></div></header><canvas id="game" width="900" height="520" aria-label="Игровое поле"></canvas><p class="hint">Управление: WASD или стрелки. Нажми пробел, чтобы начать заново.</p></main>',
    css: 'body{margin:0;background:#0b1222;color:#edf4ff;font-family:system-ui,sans-serif;padding:22px}.game-wrap{max-width:940px;margin:auto}header{display:flex;justify-content:space-between;align-items:center;gap:12px}h1{margin:0;font-size:26px}p{color:#9eafca}.score{background:#1b2b46;padding:10px 15px;border-radius:12px}canvas{display:block;width:100%;height:auto;background:linear-gradient(#142b49,#0b172b);border:1px solid #355477;border-radius:16px;box-shadow:0 16px 40px #0005}.hint{text-align:center;font-size:13px}',
    js: `const canvas = document.querySelector('#game');
const ctx = canvas.getContext('2d');
const scoreNode = document.querySelector('#score');
const keys = new Set();
const player = { x: 90, y: 250, r: 15, speed: 250 };
let score = 0;
let last = performance.now();
let coin = { x: 600, y: 260, r: 11 };
let hazards = [{ x: 360, y: 120, w: 30, h: 150 }, { x: 710, y: 330, w: 34, h: 120 }];
addEventListener('keydown', e => { keys.add(e.key.toLowerCase()); if (e.code === 'Space') reset(); });
addEventListener('keyup', e => keys.delete(e.key.toLowerCase()));
function reset() { score = 0; player.x = 90; player.y = 250; scoreNode.textContent = score; }
function circleRectHit(c, r) { const x = Math.max(r.x, Math.min(c.x, r.x + r.w)); const y = Math.max(r.y, Math.min(c.y, r.y + r.h)); return Math.hypot(c.x-x, c.y-y) < c.r; }
function frame(now) {
  const dt = Math.min((now - last) / 1000, 0.04); last = now;
  if (keys.has('arrowleft') || keys.has('a')) player.x -= player.speed * dt;
  if (keys.has('arrowright') || keys.has('d')) player.x += player.speed * dt;
  if (keys.has('arrowup') || keys.has('w')) player.y -= player.speed * dt;
  if (keys.has('arrowdown') || keys.has('s')) player.y += player.speed * dt;
  player.x = Math.max(player.r, Math.min(canvas.width-player.r, player.x));
  player.y = Math.max(player.r, Math.min(canvas.height-player.r, player.y));
  ctx.clearRect(0,0,canvas.width,canvas.height);
  ctx.strokeStyle = '#294465'; ctx.lineWidth = 1;
  for(let x=0;x<canvas.width;x+=45){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,canvas.height);ctx.stroke();}
  for(let y=0;y<canvas.height;y+=45){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(canvas.width,y);ctx.stroke();}
  ctx.fillStyle = '#ff637d'; hazards.forEach(h=>{ctx.fillRect(h.x,h.y,h.w,h.h); if(circleRectHit(player,h)){reset();}});
  ctx.beginPath();ctx.arc(coin.x,coin.y,coin.r,0,Math.PI*2);ctx.fillStyle='#f8d66d';ctx.shadowColor='#f8d66d';ctx.shadowBlur=18;ctx.fill();ctx.shadowBlur=0;
  if(Math.hypot(player.x-coin.x,player.y-coin.y)<player.r+coin.r){score++;scoreNode.textContent=score;coin={x:50+Math.random()*(canvas.width-100),y:50+Math.random()*(canvas.height-100),r:11};}
  ctx.beginPath();ctx.arc(player.x,player.y,player.r,0,Math.PI*2);ctx.fillStyle='#73d7ff';ctx.shadowColor='#73d7ff';ctx.shadowBlur=18;ctx.fill();ctx.shadowBlur=0;
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);`,
  },
  platformer: {
    html: '<main class="platformer"><header><h1>Skybound</h1><p>Прыгай по платформам · Собирай звёзды · Доберись до флага</p></header><canvas id="platform" width="900" height="500"></canvas><p class="hint">A/D или ←/→ — движение, W/↑/Пробел — прыжок, R — рестарт</p></main>',
    css: 'body{margin:0;padding:20px;background:#10182d;color:#eef3ff;font:15px system-ui}.platformer{max-width:960px;margin:auto}header{display:flex;align-items:baseline;justify-content:space-between;gap:12px;flex-wrap:wrap}h1{margin:0;color:#9be2ff}p{color:#a7b7d2}canvas{display:block;width:100%;height:auto;background:linear-gradient(#162f55,#4d86a0);border-radius:16px;border:1px solid #6c93b8}.hint{text-align:center;font-size:13px}',
    js: `const canvas=document.querySelector('#platform'),ctx=canvas.getContext('2d');const keys=new Set();let player={x:70,y:390,w:30,h:42,vx:0,vy:0,onGround:false};let stars=[{x:250,y:300},{x:510,y:220},{x:760,y:150}],score=0,dead=false;const platforms=[{x:0,y:450,w:900,h:50},{x:150,y:370,w:130,h:16},{x:330,y:310,w:130,h:16},{x:510,y:250,w:130,h:16},{x:690,y:190,w:120,h:16}];addEventListener('keydown',e=>{keys.add(e.key.toLowerCase());if([' ','arrowup','arrowleft','arrowright'].includes(e.key.toLowerCase()))e.preventDefault();if(e.key.toLowerCase()==='r')reset();});addEventListener('keyup',e=>keys.delete(e.key.toLowerCase()));function reset(){player={x:70,y:390,w:30,h:42,vx:0,vy:0,onGround:false};score=0;dead=false;stars=[{x:250,y:300},{x:510,y:220},{x:760,y:150}];}function frame(){requestAnimationFrame(frame);const left=keys.has('a')||keys.has('arrowleft'),right=keys.has('d')||keys.has('arrowright'),jump=keys.has('w')||keys.has('arrowup')||keys.has(' ');if(!dead){player.vx=((right?1:0)-(left?1:0))*3.7;player.x=Math.max(0,Math.min(870,player.x+player.vx));if(jump&&player.onGround){player.vy=-11;player.onGround=false;}const oldY=player.y;player.vy=Math.min(13,player.vy+.48);player.y+=player.vy;player.onGround=false;for(const p of platforms){if(player.vy>=0&&oldY+player.h<=p.y+3&&player.y+player.h>=p.y&&player.x+player.w>p.x&&player.x<p.x+p.w){player.y=p.y-player.h;player.vy=0;player.onGround=true;}}for(let i=stars.length-1;i>=0;i--){const s=stars[i];if(Math.hypot(player.x+15-s.x,player.y+15-s.y)<25){stars.splice(i,1);score++;}}if(player.y>540)dead=true;}ctx.clearRect(0,0,900,500);ctx.fillStyle='#ffe18a';for(let i=0;i<80;i++){ctx.globalAlpha=.25+(i%3)*.2;ctx.fillRect((i*137)%900,(i*71)%260,2,2);}ctx.globalAlpha=1;for(const p of platforms){ctx.fillStyle='#315b6d';ctx.fillRect(p.x,p.y,p.w,p.h);ctx.fillStyle='#80d6ad';ctx.fillRect(p.x,p.y,p.w,5);}for(const s of stars){ctx.beginPath();ctx.arc(s.x,s.y,9,0,Math.PI*2);ctx.fillStyle='#ffe16b';ctx.fill();}ctx.fillStyle='#8fe2ff';ctx.fillRect(player.x,player.y,player.w,player.h);ctx.fillStyle='#11233c';ctx.fillRect(player.x+18,player.y+9,5,5);ctx.fillStyle='#fff';ctx.font='20px system-ui';ctx.fillText('Звёзды: '+score,22,32);if(dead||stars.length===0){ctx.fillStyle='#06101ddd';ctx.fillRect(0,0,900,500);ctx.fillStyle='#fff';ctx.textAlign='center';ctx.font='bold 34px system-ui';ctx.fillText(dead?'Попробуй ещё раз':'Уровень пройден!',450,235);ctx.font='18px system-ui';ctx.fillText('Нажми R для рестарта',450,275);ctx.textAlign='left';}}requestAnimationFrame(frame);`
  },
  topdown: {
    html: '<main class="arena"><header><h1>Neon Arena</h1><strong>Собрано: <span id="score">0</span></strong></header><canvas id="arena" width="900" height="560"></canvas><p>WASD / стрелки — движение. Собирай светящиеся ядра.</p></main>',
    css: 'body{margin:0;padding:20px;background:#090f20;color:#eff4ff;font:15px system-ui}.arena{max-width:960px;margin:auto}header{display:flex;justify-content:space-between;align-items:center}h1{color:#9fe9ff}strong{background:#1b2947;padding:10px 14px;border-radius:10px}canvas{display:block;width:100%;height:auto;background:radial-gradient(circle at center,#1a2e50,#0a1225);border:1px solid #32486d;border-radius:16px}p{text-align:center;color:#99aac6}',
    js: `const c=document.querySelector('#arena'),ctx=c.getContext('2d'),scoreEl=document.querySelector('#score'),keys=new Set();let player={x:450,y:280,r:17},score=0,last=performance.now(),orbs=Array.from({length:12},()=>({x:30+Math.random()*840,y:30+Math.random()*500,r:7}));addEventListener('keydown',e=>keys.add(e.key.toLowerCase()));addEventListener('keyup',e=>keys.delete(e.key.toLowerCase()));function frame(now){requestAnimationFrame(frame);const dt=Math.min((now-last)/1000,.04);last=now;let dx=(keys.has('d')||keys.has('arrowright')?1:0)-(keys.has('a')||keys.has('arrowleft')?1:0),dy=(keys.has('s')||keys.has('arrowdown')?1:0)-(keys.has('w')||keys.has('arrowup')?1:0),len=Math.hypot(dx,dy)||1;player.x=Math.max(player.r,Math.min(c.width-player.r,player.x+dx/len*250*dt));player.y=Math.max(player.r,Math.min(c.height-player.r,player.y+dy/len*250*dt));for(let i=orbs.length-1;i>=0;i--)if(Math.hypot(player.x-orbs[i].x,player.y-orbs[i].y)<player.r+orbs[i].r){orbs.splice(i,1);score++;scoreEl.textContent=score;if(orbs.length===0)orbs=Array.from({length:12},()=>({x:30+Math.random()*840,y:30+Math.random()*500,r:7}));}ctx.clearRect(0,0,c.width,c.height);ctx.strokeStyle='#21395f';for(let x=0;x<c.width;x+=45){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,c.height);ctx.stroke();}for(let y=0;y<c.height;y+=45){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(c.width,y);ctx.stroke();}for(const o of orbs){ctx.beginPath();ctx.arc(o.x,o.y,o.r,0,Math.PI*2);ctx.fillStyle='#ffe47a';ctx.shadowColor='#ffe47a';ctx.shadowBlur=18;ctx.fill();}ctx.shadowBlur=15;ctx.shadowColor='#79e0ff';ctx.beginPath();ctx.arc(player.x,player.y,player.r,0,Math.PI*2);ctx.fillStyle='#79e0ff';ctx.fill();ctx.shadowBlur=0;}requestAnimationFrame(frame);`
  },
  '3d': {
    html: '<div class="scene-ui"><h1>RuW 3D Playground</h1><p>Вращающаяся 3D-сцена. Перетащи мышью, чтобы повернуть камеру.</p><div id="scene" class="scene"></div></div>',
    css: 'body{margin:0;background:#0b1222;color:#eef3ff;font-family:system-ui,sans-serif}.scene-ui{padding:18px}.scene-ui h1{margin:0 0 6px}.scene-ui p{color:#9eafca}.scene{width:100%;height:min(68vh,620px);min-height:360px;overflow:hidden;border:1px solid #344d71;border-radius:16px;background:radial-gradient(circle at 50% 35%,#263d63,#0a1020)}.scene canvas{display:block;width:100%;height:100%}',
    js: `import * as THREE from 'three';
const host = document.querySelector('#scene');
if (!host) throw new Error('В HTML не найден контейнер #scene.');
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x101b31);
const camera = new THREE.PerspectiveCamera(60, host.clientWidth / host.clientHeight, 0.1, 100);
camera.position.set(3, 2.4, 5);
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(host.clientWidth, host.clientHeight);
host.appendChild(renderer.domElement);
scene.add(new THREE.HemisphereLight(0xbad7ff, 0x20243c, 2));
const light = new THREE.DirectionalLight(0xffffff, 2.2); light.position.set(3,5,4); scene.add(light);
const geometry = new THREE.TorusKnotGeometry(1, 0.28, 140, 18);
const material = new THREE.MeshStandardMaterial({ color: 0x9d8aff, metalness: 0.35, roughness: 0.22 });
const object = new THREE.Mesh(geometry, material); scene.add(object);
const floor = new THREE.GridHelper(12, 24, 0x49658f, 0x263957); floor.position.y = -1.7; scene.add(floor);
let dragging = false, previousX = 0, previousY = 0, rotX = 0, rotY = 0;
renderer.domElement.addEventListener('pointerdown', e => { dragging = true; previousX=e.clientX; previousY=e.clientY; renderer.domElement.setPointerCapture(e.pointerId); });
renderer.domElement.addEventListener('pointerup', () => dragging=false);
renderer.domElement.addEventListener('pointermove', e => { if(!dragging)return; rotY += (e.clientX-previousX)*0.008; rotX += (e.clientY-previousY)*0.008; previousX=e.clientX; previousY=e.clientY; });
let resizeFrame = 0, lastWidth = 0, lastHeight = 0;
function resizeScene() {
  if (resizeFrame) return;
  resizeFrame = requestAnimationFrame(() => {
    resizeFrame = 0;
    const rect = host.getBoundingClientRect();
    const width = Math.max(1, Math.round(rect.width));
    const height = Math.max(1, Math.round(rect.height));
    if (width === lastWidth && height === lastHeight) return;
    lastWidth = width; lastHeight = height;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
  });
}
window.addEventListener('resize', resizeScene, { passive: true });
resizeScene();
function animate(){requestAnimationFrame(animate);object.rotation.y += 0.006;object.rotation.x = Math.sin(performance.now()*0.0004)*0.24 + rotX;object.rotation.y += rotY*0.003;renderer.render(scene,camera);}
animate();`,
  },
};

function studioFiles() {
  return { html: state.studio.html, css: state.studio.css, js: state.studio.js };
}
function studioSnapshot() { return { ...studioFiles(), name: $('studio-project-name')?.value || 'Проект' }; }
function updateUndoButton() {
  const undo = $('studio-undo-button');
  const redo = $('studio-redo-button');
  if (undo) undo.disabled = state.studio.undoStack.length === 0 || state.studio.busy;
  if (redo) redo.disabled = state.studio.redoStack.length === 0 || state.studio.busy;
}
function pushStudioUndo() {
  const snapshot = studioSnapshot(); const last = state.studio.undoStack.at(-1);
  if (last && last.html === snapshot.html && last.css === snapshot.css && last.js === snapshot.js && last.name === snapshot.name) return;
  state.studio.undoStack.push(snapshot); state.studio.undoStack = state.studio.undoStack.slice(-30); state.studio.redoStack = []; updateUndoButton();
}
function undoStudioChange() {
  const snapshot = state.studio.undoStack.pop(); if (!snapshot) return;
  state.studio.redoStack.push(studioSnapshot());
  state.studio.html = snapshot.html; state.studio.css = snapshot.css; state.studio.js = snapshot.js;
  $('studio-project-name').value = snapshot.name || 'Проект';
  updateStudioEditor(); persistStudioLocal(); runStudioPreview(); updateUndoButton();
  toast('Предыдущее состояние проекта восстановлено.');
}
function redoStudioChange() {
  const snapshot = state.studio.redoStack.pop(); if (!snapshot) return;
  state.studio.undoStack.push(studioSnapshot());
  state.studio.undoStack = state.studio.undoStack.slice(-30);
  state.studio.html = snapshot.html; state.studio.css = snapshot.css; state.studio.js = snapshot.js;
  $('studio-project-name').value = snapshot.name || 'Проект';
  updateStudioEditor(); persistStudioLocal(); runStudioPreview(); updateUndoButton();
  toast('Изменение повторено.');
}
function setStudioStatus(message, isError = false) {
  const node = $('studio-ai-status');
  if (!node) return;
  node.textContent = message;
  node.classList.toggle('error', isError);
}
function setStudioDiagnostics(items, isError = false) {
  state.studio.diagnostics = Array.isArray(items) ? items : [];
  const node = $('studio-diagnostics');
  const badge = $('studio-error-count');
  node.textContent = state.studio.diagnostics.length ? state.studio.diagnostics.map((item, index) => `${index + 1}. ${item}`).join('\n') : 'Ошибки выполнения появятся здесь после запуска игры. Нажми «Проверить проект на ошибки» для анализа ИИ.';
  node.classList.toggle('error', isError || state.studio.diagnostics.length > 0);
  badge.textContent = String(state.studio.diagnostics.length);
  badge.classList.toggle('has-errors', state.studio.diagnostics.length > 0);
}
function updateStudioEditor() {
  const file = state.studio.activeFile;
  $('studio-code-editor').value = state.studio[file];
  const labels = { html: 'HTML', css: 'CSS', js: 'JavaScript' };
  $('studio-editor-meta').textContent = `${labels[file]} · ${state.studio[file].length} символов`;
  document.querySelectorAll('.studio-file-tab').forEach((tab) => tab.classList.toggle('active', tab.dataset.file === file));
}
function persistStudioLocal() {
  if (!state.user) return;
  try {
    localStorage.setItem(`ruw-studio-${state.user.id}`, JSON.stringify({
      name: $('studio-project-name').value,
      html: state.studio.html, css: state.studio.css, js: state.studio.js,
      currentId: state.studio.currentId,
    }));
  } catch { /* Local autosave is optional; cloud save remains available. */ }
}
function restoreStudioLocal() {
  if (!state.user) return;
  try {
    const raw = localStorage.getItem(`ruw-studio-${state.user.id}`);
    if (!raw) return;
    const data = JSON.parse(raw);
    if (typeof data.html === 'string') state.studio.html = data.html;
    if (typeof data.css === 'string') state.studio.css = data.css;
    if (typeof data.js === 'string') state.studio.js = data.js;
    if (typeof data.currentId === 'string') state.studio.currentId = data.currentId;
    if (typeof data.name === 'string') $('studio-project-name').value = data.name;
  } catch { /* Ignore damaged local draft. */ }
  updateStudioEditor();
}
function setStudioFiles(files, recordHistory = true) {
  if (recordHistory) pushStudioUndo();
  state.studio.html = String(files.html ?? '');
  state.studio.css = String(files.css ?? '');
  state.studio.js = String(files.js ?? '');
  state.studio.previewErrors = [];
  setStudioDiagnostics([]);
  updateStudioEditor();
  persistStudioLocal();
}
function openStudioView() {
  $('chat-view').classList.add('hidden');
  $('studio-view').classList.remove('hidden');
  $('open-studio-button').classList.add('hidden');
  $('open-chat-button').classList.remove('hidden');
  updateStudioEditor();
}
function openChatView() {
  $('studio-view').classList.add('hidden');
  $('chat-view').classList.remove('hidden');
  $('open-chat-button').classList.add('hidden');
  $('open-studio-button').classList.remove('hidden');
}
function escapeForInlineTag(value, tag) {
  const closeTag = new RegExp(`</${tag}`, 'ig');
  return String(value).replace(closeTag, `<\\/${tag}`);
}
function normalizeStudioMarkup(markup) {
  let html = String(markup || '');
  const removedLocalScripts = [];
  // The Studio editor has one canonical JavaScript file (game.js). Remove stale
  // local script references emitted by generators; otherwise srcdoc requests /script.js
  // from the production site and reports a 404 while the editor code is already injected.
  html = html.replace(/<script\b([^>]*)>[\s\S]*?<\/script\s*>/gi, (whole, attrs) => {
    const sourceMatch = attrs.match(/\bsrc\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s>]+))/i);
    if (!sourceMatch) return whole;
    const src = sourceMatch[1] || sourceMatch[2] || sourceMatch[3] || '';
    let parsed;
    try { parsed = new URL(src, location.href); } catch { return whole; }
    const sameOrigin = parsed.origin === location.origin;
    const file = parsed.pathname.split('/').pop().toLowerCase();
    const looksLikeEditorEntry = /^(?:script|game|main|app|index)\.js$/.test(file);
    const isRelativeReference = !/^(?:https?:)?\/\//i.test(src) && !src.startsWith('data:') && !src.startsWith('blob:');
    if (looksLikeEditorEntry && (sameOrigin || isRelativeReference)) {
      removedLocalScripts.push(src);
      return '';
    }
    return whole;
  });
  // The CSS editor is authoritative; remove common local stylesheet links to avoid 404s.
  html = html.replace(/<link\b([^>]*)\bhref\s*=\s*(["'])([^"']+)\2([^>]*)>/gi, (whole, before, quote, href) => {
    let parsed;
    try { parsed = new URL(href, location.href); } catch { return whole; }
    const sameOrigin = parsed.origin === location.origin;
    const file = parsed.pathname.split('/').pop().toLowerCase();
    return sameOrigin && /^(?:style|styles)\.css$/.test(file) ? '' : whole;
  });
  // Inline scripts that contain static imports/exports must also be modules.
  html = html.replace(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi, (whole, attrs, code) => {
    if (/\bsrc\s*=|\btype\s*=\s*["'](?:application\/(?:json|ld\+json)|importmap)["']/i.test(attrs)) return whole;
    const moduleCode = /(^|\n)\s*(?:import\s+(?:[\w*{]|["'])|export\s+(?:\*|\{|default|const|let|var|function|class))/m.test(code);
    if (!moduleCode) return whole;
    const cleanAttrs = attrs.replace(/\s*type\s*=\s*(["'])[^"']*\1/ig, '');
    return `<script${cleanAttrs} type="module">${escapeForInlineTag(code, 'script')}</script>`;
  });
  return { html, removedLocalScripts };
}

function studioUsesModules(code) {
  return /(^|\n)\s*(?:import\s+(?:[\w*{]|["'])|export\s+(?:\*|\{|default|const|let|var|function|class))/m.test(String(code || ''));
}

function createPreviewDocument() {
  const monitor = `
    <script>
    (() => {
      const send = (kind, message, detail = '') => {
        try { parent.postMessage({ source: 'ruw-studio-preview', kind, message: String(message || 'Ошибка'), detail: String(detail || '').slice(0, 1800) }, '*'); } catch {}
      };
      let resizeLoopWarningSent = false;
      addEventListener('error', (event) => {
        const message = String(event.message || event.error?.message || event.error || '');
        if (/ResizeObserver loop (?:completed with undelivered notifications|limit exceeded)/i.test(message)) {
          if (!resizeLoopWarningSent) {
            resizeLoopWarningSent = true;
            send('layout-warning', 'Неблокирующее предупреждение браузера о размерах. Это не означает, что генерация игры завершилась ошибкой; проверь масштаб сцены, если она визуально обрезана.');
          }
          return;
        }
        if (event.message || event.error) {
          send('error', message || 'Ошибка JavaScript', event.filename ? event.filename + ':' + (event.lineno || 0) + ':' + (event.colno || 0) : '');
          return;
        }
        if (event.target && event.target !== window) {
          const resource = event.target.src || event.target.href || event.target.tagName || 'ресурс';
          send('warning', 'Не удалось загрузить ресурс', resource);
        }
      }, true);
      addEventListener('unhandledrejection', (event) => send('error', 'Необработанная Promise-ошибка', event.reason?.stack || event.reason?.message || event.reason));
      const stringify = (args) => args.map(x => { if (typeof x === 'string') return x; try { return JSON.stringify(x); } catch { return String(x); } }).join(' ');
      const originalError = console.error.bind(console), originalWarn = console.warn.bind(console), originalLog = console.log.bind(console);
      console.error = (...args) => { send('error', stringify(args)); originalError(...args); };
      console.warn = (...args) => { send('warning', stringify(args)); originalWarn(...args); };
      console.log = (...args) => { send('log', stringify(args)); originalLog(...args); };
      addEventListener('load', () => send('ready', 'Предпросмотр запущен'));
    })();
    </script>`;
  const csp = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'wasm-unsafe-eval' blob: https://cdn.jsdelivr.net https://unpkg.com https://cdnjs.cloudflare.com https://esm.sh; worker-src blob:; style-src 'unsafe-inline' https://cdn.jsdelivr.net https://fonts.googleapis.com https://unpkg.com; font-src data: https://fonts.gstatic.com https://cdn.jsdelivr.net; img-src data: blob: https:; media-src data: blob: https:; connect-src https://cdn.jsdelivr.net https://unpkg.com https://cdnjs.cloudflare.com https://esm.sh; object-src 'none'; frame-src 'none'; base-uri 'none'">`;
  const importMap = `<script type="importmap">${JSON.stringify({ imports: {
    three: 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js',
    'three/addons/': 'https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/',
    'three/examples/jsm/': 'https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/'
  } })}</script>`;
  const style = `<style>${escapeForInlineTag(state.studio.css, 'style')}</style>`;
  const normalized = normalizeStudioMarkup(state.studio.html);
  const moduleScript = `<script type="module">${escapeForInlineTag(state.studio.js, 'script')}</script>`;
  const removedNotice = normalized.removedLocalScripts.length
    ? `<script>parent.postMessage({source:'ruw-studio-preview',kind:'warning',message:'Локальная ссылка на script.js/game.js удалена: основной код берётся из вкладки game.js RuW Studio.',detail:${JSON.stringify(normalized.removedLocalScripts.join(', '))}},'*');</script>`
    : '';
  return `<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">${csp}${importMap}${style}${monitor}</head><body>${normalized.html}${removedNotice}${moduleScript}</body></html>`;
}
function collectLocalDiagnostics() {
  const findings = [], { html, css, js } = studioFiles();
  if (!html.trim()) findings.push('HTML: документ пуст — добавь контейнер игры или интерфейс.');
  if (!js.trim()) findings.push('JavaScript: файл пуст; интерактивность не будет работать.');
  else if (!studioUsesModules(js)) {
    try { new Function(js); } catch (error) { findings.push(`JavaScript: ошибка синтаксиса — ${error.message}`); }
  } else {
    const localImports = [...js.matchAll(/(?:\bfrom\s*|\bimport\s*|\bimport\s*\(\s*)['"]((?:\.\.?\/|\/)[^'"]+\.js(?:[?#][^'"]*)?)['"]/g)].map((match) => match[1]);
    if (localImports.length) findings.push(`ES-модули: обнаружены импорты отдельных локальных файлов (${[...new Set(localImports)].join(', ')}). RuW Studio использует один файл game.js; объедини код модулей в нём или подключай пакет через URL/CDN.`);
  }
  const opens = (css.match(/{/g) || []).length, closes = (css.match(/}/g) || []).length;
  if (opens !== closes) findings.push(`CSS: не совпадает количество фигурных скобок (${opens}/${closes}).`);
  const ids = [...html.matchAll(/\bid\s*=\s*["']([^"']+)["']/gi)].map(match => match[1]);
  const duplicates = ids.filter((id, index) => ids.indexOf(id) !== index);
  if (duplicates.length) findings.push(`HTML: повторяются id: ${[...new Set(duplicates)].join(', ')}. Уникальные id упрощают и делают надёжнее поиск элементов.`);
  const knownIds = new Set(ids);
  const selectors = [
    ...[...js.matchAll(/getElementById\s*\(\s*['"]([A-Za-z][\w:-]*)['"]/g)].map(match => match[1]),
    ...[...js.matchAll(/querySelector(?:All)?\s*\(\s*['"]#([A-Za-z][\w:-]*)['"]/g)].map(match => match[1]),
  ];
  const missing = [...new Set(selectors.filter(id => !knownIds.has(id)))];
  if (missing.length) findings.push(`JavaScript: проверь селекторы ${missing.slice(0, 8).map(id => `#${id}`).join(', ')} — соответствующие id не найдены в HTML. Если элемент создаётся динамически, это предупреждение можно игнорировать.`);
  if (/\beval\s*\(/.test(js)) findings.push('Безопасность: найден eval(); по возможности замени его явной логикой.');
  if (/\bdocument\.write\s*\(/.test(js)) findings.push('Совместимость: document.write() может перезаписать страницу. Используй DOM API.');
  if (/\bsetInterval\s*\(/.test(js) && !/\bclearInterval\s*\(/.test(js)) findings.push('Производительность: найден setInterval без clearInterval. Проверь остановку таймера при паузе и перезапуске игры.');
  if (/\brequestAnimationFrame\s*\(/.test(js) && !/\bcancelAnimationFrame\s*\(/.test(js)) findings.push('Игровой цикл: используется requestAnimationFrame без cancelAnimationFrame. Добавь остановку цикла при завершении/перезапуске игры.');
  if (typeof DOMParser !== 'undefined') {
    const parsed = new DOMParser().parseFromString(html, 'text/html');
    if (parsed.querySelector('parsererror')) findings.push('HTML: браузер обнаружил ошибку разбора разметки. Проверь вложенность тегов.');
    const imagesWithoutAlt = [...parsed.querySelectorAll('img:not([alt])')].length;
    if (imagesWithoutAlt) findings.push(`Доступность: ${imagesWithoutAlt} изображений не имеют атрибута alt.`);
    const buttonsWithoutNames = [...parsed.querySelectorAll('button')].filter((button) => !button.textContent.trim() && !button.getAttribute('aria-label')).length;
    if (buttonsWithoutNames) findings.push(`Доступность: ${buttonsWithoutNames} кнопок не имеют текста или aria-label.`);
  }
  if (css.trim() && typeof CSSStyleSheet !== 'undefined') {
    try { const sheet = new CSSStyleSheet(); sheet.replaceSync(css); }
    catch (error) { findings.push(`CSS: браузер не смог разобрать таблицу стилей — ${error.message}`); }
  }
  if (js.length > 70000 || html.length > 50000 || css.length > 50000) findings.push('Размер: один из файлов очень большой. Подумай о разделении кода.');
  return [...new Set(findings)];
}

function runStudioQuickChecks() {
  const findings = collectLocalDiagnostics();
  state.studio.previewErrors = [];
  setStudioDiagnostics(findings, findings.length > 0);
  if (findings.length) {
    setStudioStatus(`Быстрая проверка завершена. Найдено замечаний: ${findings.length}. Передай их ИИ через «Исправить» или «Авто: проверить и исправить».`, true);
    toast(`Быстрая проверка: найдено замечаний — ${findings.length}.`);
  } else {
    setStudioStatus('Быстрая проверка пройдена: базовый синтаксис JS/CSS и часть структуры HTML не выявили явных проблем. Это не заменяет тестирование игры.');
    toast('Быстрая проверка пройдена. Запусти игру и проверь управление.');
  }
  return findings;
}

function applyStudioViewport() {
  const frame = $('studio-preview'), viewport = $('studio-viewport')?.value || 'desktop';
  frame.style.width = ({ desktop: '100%', tablet: '768px', mobile: '390px' })[viewport];
  frame.style.maxWidth = '100%'; frame.style.marginInline = 'auto';
}
function runStudioPreview() {
  const frame = $('studio-preview'); frame.srcdoc = createPreviewDocument(); state.studio.previewErrors = [];
  const localFindings = collectLocalDiagnostics(); setStudioDiagnostics(localFindings, localFindings.length > 0); applyStudioViewport();
  setStudioStatus(localFindings.length ? 'Предпросмотр запущен с замечаниями предварительной проверки. Смотри диагностику справа.' : 'Игра перезапущена в изолированном предпросмотре. Проверь результат.');
}
function stopStudioPreview() {
  $('studio-preview').srcdoc = '<!doctype html><html><body style="font:14px system-ui;padding:24px;color:#334155">Предпросмотр остановлен. Нажми «Запустить», чтобы продолжить.</body></html>';
  setStudioStatus('Предпросмотр остановлен.');
}
window.addEventListener('message', (event) => {
  const frame = $('studio-preview');
  if (!frame || event.source !== frame.contentWindow || event.data?.source !== 'ruw-studio-preview') return;
  if (event.data.kind === 'ready') { if (state.studio.previewErrors.length === 0) setStudioStatus('Предпросмотр запущен. Играй и проверяй результат.'); return; }
  if (event.data.kind === 'log') return;
  if (event.data.kind === 'layout-warning') {
    setStudioStatus(String(event.data.message || 'Неблокирующее предупреждение компоновки.') + '\nИгра не должна останавливаться из-за этого сообщения.');
    return;
  }
  const label = event.data.kind === 'warning' ? 'Предупреждение' : event.data.kind === 'error' ? 'Ошибка' : 'Console';
  const item = `${label}: ${event.data.message}${event.data.detail ? `\n${event.data.detail}` : ''}`;
  state.studio.previewErrors.push(item); state.studio.previewErrors = state.studio.previewErrors.slice(-30);
  setStudioDiagnostics([...collectLocalDiagnostics(), ...state.studio.previewErrors], event.data.kind === 'error');
  setStudioStatus(event.data.kind === 'error' ? 'В предпросмотре обнаружена ошибка. Передай её ИИ кнопкой «Исправить».' : 'В предпросмотре есть предупреждение. Проверь ресурс или зависимость.', event.data.kind === 'error');
});
function studioSetBusy(busy) {
  state.studio.busy = busy;
  ['studio-generate-button','studio-plan-button','studio-analyze-button','studio-fix-button','studio-auto-fix-button','studio-save-button','studio-load-cloud-button','studio-undo-button','studio-redo-button','studio-quick-check-button'].forEach((id) => { const node = $(id); if (node) node.disabled = busy; });
}
async function callStudioAI(action) {
  if (state.studio.busy) return;
  const prompt = $('studio-ai-prompt').value.trim();
  if (!['diagnose', 'fix'].includes(action) && !prompt) return toast('Сначала опиши, что нужно создать или изменить.');
  studioSetBusy(true);
  setStudioStatus(action === 'diagnose' ? 'ИИ анализирует HTML, CSS, JavaScript и ошибки предпросмотра…' : action === 'plan' ? 'ИИ проектирует архитектуру, игровые системы и план тестирования…' : action === 'fix' ? 'ИИ ищет первопричину и исправляет код…' : 'ИИ создаёт проект. Это может занять некоторое время…');
  try {
    const token = await getAccessToken();
    const response = await fetch('/api/studio', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}`, accept: 'application/json' },
      signal: AbortSignal.timeout(150000),
      body: JSON.stringify({
        action,
        prompt,
        projectName: $('studio-project-name').value.trim() || 'Новая игра',
        ...studioFiles(),
        reasoningEffort: $('studio-reasoning')?.value || 'high',
        studioModel: $('studio-model')?.value || 'openai/gpt-oss-20b',
        qualityMode: $('studio-quality-mode')?.value || 'polished',
        diagnostics: [...state.studio.diagnostics, ...state.studio.previewErrors].slice(-40),
      }),
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      const details = [payload.error || `Ошибка студии: ${response.status}`, payload.hint].filter(Boolean).join(' ');
      throw new Error(details);
    }
    if (!['diagnose', 'plan'].includes(action)) {
      if (typeof payload.html !== 'string' || typeof payload.css !== 'string' || typeof payload.js !== 'string' || !payload.html.trim() || !payload.js.trim()) {
        throw new Error('ИИ вернул неполные файлы игры. Повтори запрос или выбери более короткое описание. Исходный проект не заменён.');
      }
      setStudioFiles(payload);
      runStudioPreview();
      if (action === 'generate') { runStudioQuickChecks(); setStudioStatus(`ИИ вернул файлы игры (${Number(payload.generatedBytes || (payload.html.length + payload.css.length + payload.js.length)).toLocaleString('ru-RU')} символов). Предпросмотр перезапущен. Проверь управление и игровые сценарии.`); }
    }
    const diagnostics = Array.isArray(payload.diagnostics) ? payload.diagnostics : [];
    setStudioDiagnostics(diagnostics, diagnostics.length > 0);
    setStudioStatus(`${payload.message || 'Готово.'}${payload.model ? `\nМодель: ${payload.model}` : ''}${payload.providerMode ? `\nФормат ответа: ${payload.providerMode}` : ''}${payload.finishReason && payload.finishReason !== 'stop' ? `\nЗавершение модели: ${payload.finishReason}` : ''}`);
    if (action === 'diagnose' && diagnostics.length === 0) toast('ИИ не обнаружил явных проблем в переданном коде.');
    else if (action === 'plan') toast('План разработки готов. Исходники не изменены.');
    else toast(action === 'fix' ? 'Исправленная версия готова. Проверь игру в предпросмотре.' : 'RuW Studio получила ответ от ИИ.');
    return { ok: true, payload };
  } catch (error) {
    setStudioStatus(error.message || 'Не удалось выполнить запрос.', true);
    toast(error.message || 'Ошибка RuW Studio.');
    return { ok: false, error };
  } finally {
    studioSetBusy(false);
  }
}
async function autoDiagnoseAndFix() {
  if (state.studio.busy) return;
  const findingsBeforeAI = [...state.studio.diagnostics, ...state.studio.previewErrors];
  toast('Запускаю диагностику. Если найду проблемы — передам их на исправление.');
  const diagnosis = await callStudioAI('diagnose');
  if (!diagnosis?.ok) return;
  const combinedFindings = [...new Set([...findingsBeforeAI, ...state.studio.diagnostics, ...state.studio.previewErrors])];
  if (!combinedFindings.length) {
    setStudioStatus('Проверка завершена: явных проблем не найдено. Это не заменяет ручное тестирование игры.');
    toast('Явных проблем не найдено. Проверь основные игровые сценарии вручную.');
    return;
  }
  setStudioDiagnostics(combinedFindings, true);
  $('studio-ai-prompt').value = `Исправь перечисленные проблемы и сохрани существующую игровую механику. После исправления проверь согласованность HTML, CSS и JavaScript. Диагностика: ${combinedFindings.join(' | ')}`;
  await callStudioAI('fix');
}

async function compressStudioImage(dataUrl, maxSide = 320, quality = 0.52) {
  const response = await fetch(dataUrl);
  const sourceBlob = await response.blob();
  if (typeof createImageBitmap !== 'function') return dataUrl;
  const bitmap = await createImageBitmap(sourceBlob);
  try {
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Не удалось создать canvas для сжатия изображения.');
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    let output = canvas.toDataURL('image/jpeg', quality);
    if (output.length > 88000) {
      canvas.width = Math.max(1, Math.round(canvas.width * 0.75));
      canvas.height = Math.max(1, Math.round(canvas.height * 0.75));
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      output = canvas.toDataURL('image/jpeg', 0.42);
    }
    return output;
  } finally {
    bitmap.close?.();
  }
}

function escapeHtmlAttribute(value) {
  return String(value).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

async function generateStudioAsset() {
  const prompt = $('studio-ai-prompt').value.trim();
  if (!prompt) return toast('Опиши ассет: например, «пиксельный кристалл на прозрачном фоне».');
  if (state.studio.busy) return;
  studioSetBusy(true);
  setStudioStatus('Создаю игровой арт-ассет через FLUX…');
  try {
    const dataUrl = await requestGeneratedImage(`Game asset for a browser game: ${prompt}. Single isolated game asset, clean composition, no text, centered subject, game-ready visual design.`);
    let assetUrl = '';
    let storageWarning = '';
    try {
      if (!state.supabase || !state.supabaseReady || !state.user) throw new Error('Supabase не подключён.');
      const blob = await (await fetch(dataUrl)).blob();
      const path = `${state.user.id}/${crypto.randomUUID()}.jpg`;
      await uploadBlobToSupabase('ruw-studio-assets', blob, path);
      const { data, error } = state.supabase.storage.from('ruw-studio-assets').getPublicUrl(path);
      if (error) throw error;
      assetUrl = data.publicUrl;
    } catch (error) {
      // Do not discard a successfully generated image just because Storage is not configured.
      // Embed a resized JPEG into this project as a portable fallback.
      try { assetUrl = await compressStudioImage(dataUrl); } catch { assetUrl = dataUrl; }
      storageWarning = `Изображение создано и встроено в проект, но не загружено в облачное хранилище: ${error.message}. Для облачной библиотеки выполни ruw_ai_media_schema.sql.`;
    }
    if (assetUrl.length > 92_000 && assetUrl.startsWith('data:image/')) throw new Error('Изображение создано, но для его добавления нужно облачное хранилище. Выполни ruw_ai_media_schema.sql в Supabase и повтори генерацию.');
    pushStudioUndo();
    const safeUrl = escapeHtmlAttribute(assetUrl);
    const safeCaption = escapeHtmlAttribute(prompt.slice(0, 180));
    const assetHtml = `\n<figure class="ruw-generated-asset"><img src="${safeUrl}" alt="${safeCaption}" loading="lazy"><figcaption>${safeCaption}</figcaption></figure>\n`;
    state.studio.html += assetHtml;
    if (!/\.ruw-generated-asset/.test(state.studio.css)) {
      state.studio.css += '\n.ruw-generated-asset{display:inline-grid;gap:6px;max-width:min(100%,360px);margin:12px;padding:10px;border:1px solid #71809a55;border-radius:14px;background:#111827}.ruw-generated-asset img{display:block;width:100%;height:auto;object-fit:contain;border-radius:9px}.ruw-generated-asset figcaption{font:12px system-ui;color:#94a3b8}\n';
    }
    updateStudioEditor();
    persistStudioLocal();
    runStudioPreview();
    setStudioStatus(storageWarning || 'Арт-ассет создан, сохранён в Supabase Storage и добавлен в HTML проекта.', Boolean(storageWarning));
    toast(storageWarning ? 'Изображение создано и добавлено локально. Облачное сохранение пока не настроено.' : 'Арт-ассет создан и добавлен в игру.');
  } catch (error) {
    setStudioStatus(`Не удалось создать ассет: ${error.message}. Проверь AI binding, лимит Workers AI и авторизацию.`, true);
    toast(error.message || 'Ошибка создания ассета.');
  } finally {
    studioSetBusy(false);
  }
}
async function loadStudioCloudList() {
  if (!state.supabase || !state.supabaseReady || !state.user) return;
  const select = $('studio-saved-projects');
  const { data, error } = await state.supabase.from('ruw_studio_projects').select('id,name,updated_at').order('updated_at', { ascending: false }).limit(30);
  if (error) {
    setStudioStatus(`Не удалось загрузить список проектов: ${error.message}\nПроверь, что выполнил studio_schema.sql в Supabase.`);
    return;
  }
  state.studio.savedProjects = data || [];
  select.replaceChildren();
  if (!data?.length) {
    select.add(new Option('Нет облачных проектов', ''));
    return;
  }
  for (const project of data) select.add(new Option(`${project.name} · ${new Date(project.updated_at).toLocaleString('ru-RU')}`, project.id));
}
async function saveStudioCloud() {
  if (!state.supabase || !state.supabaseReady) return toast('Supabase не подключён. Проверь настройки Worker.');
  if (!state.user) return toast('Войди в аккаунт RUW AI.');
  const name = $('studio-project-name').value.trim().slice(0, 80) || 'Без названия';
  const files = studioFiles();
  const record = { user_id: state.user.id, name, ...files, updated_at: new Date().toISOString() };
  let query;
  if (state.studio.currentId) {
    query = state.supabase.from('ruw_studio_projects').update(record).eq('id', state.studio.currentId).select('id').single();
  } else {
    query = state.supabase.from('ruw_studio_projects').insert(record).select('id').single();
  }
  const { data, error } = await query;
  if (error) {
    toast(`Не удалось сохранить проект: ${error.message}. Проверь, что выполнил studio_schema.sql.`);
    return;
  }
  state.studio.currentId = data.id;
  persistStudioLocal();
  await loadStudioCloudList();
  $('studio-saved-projects').value = data.id;
  toast('Проект сохранён в твоём аккаунте RUW AI.');
}
async function loadStudioCloud() {
  if (!state.supabase || !state.supabaseReady) return toast('Supabase не подключён. Проверь настройки Worker.');
  const id = $('studio-saved-projects').value;
  if (!id) return toast('Сначала выбери сохранённый проект.');
  const { data, error } = await state.supabase.from('ruw_studio_projects').select('id,name,html,css,js').eq('id', id).single();
  if (error) return toast(`Не удалось открыть проект: ${error.message}`);
  state.studio.currentId = data.id;
  $('studio-project-name').value = data.name || 'Проект';
  setStudioFiles(data);
  runStudioPreview();
  toast('Проект загружен из облака.');
}
function newStudioProject() {
  if (!confirm('Создать новый проект? Несохранённые изменения останутся в локальном черновике, но текущий редактор очистится.')) return;
  state.studio.currentId = null;
  $('studio-project-name').value = 'Новая игра';
  setStudioFiles(STUDIO_TEMPLATES.blank);
  $('studio-ai-prompt').value = '';
  stopStudioPreview();
  persistStudioLocal();
}
function exportStudioHtml() {
  const normalized = normalizeStudioMarkup(state.studio.html);
  const importMap = `<script type="importmap">${JSON.stringify({ imports: { three: 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js', 'three/addons/': 'https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/', 'three/examples/jsm/': 'https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/' } })}</script>`;
  const output = `<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${$('studio-project-name').value.replace(/[<>]/g, '')}</title>${importMap}<style>${escapeForInlineTag(state.studio.css, 'style')}</style></head><body>${normalized.html}<script type="module">${escapeForInlineTag(state.studio.js, 'script')}</script></body></html>`;
  const blob = new Blob([output], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a'); link.href = url; link.download = `${($('studio-project-name').value || 'ruw-game').replace(/[^a-z0-9а-яё_-]+/gi, '-').slice(0,50)}.html`; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function downloadJson(data, filename) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob); const link = document.createElement('a'); link.href = url; link.download = filename; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1200);
}
function exportStudioProject() {
  const safeName = ($('studio-project-name').value || 'ruw-project').replace(/[^a-z0-9а-яё_-]+/gi, '-').slice(0, 50);
  downloadJson({ format: 'ruw-studio-project', version: 1, name: $('studio-project-name').value || 'Проект', exportedAt: new Date().toISOString(), files: studioFiles() }, `${safeName}.ruw-project.json`);
  toast('Исходники проекта экспортированы в JSON.');
}
function importStudioProject(file) {
  if (!file) return; if (file.size > 2 * 1024 * 1024) return toast('Файл проекта больше 2 МБ.');
  const reader = new FileReader(); reader.onload = () => {
    try { const data = JSON.parse(String(reader.result || '{}')); const files = data.files || data;
      if (![files.html, files.css, files.js].every(value => typeof value === 'string')) throw new Error('В файле должны быть строки html, css и js.');
      pushStudioUndo(); $('studio-project-name').value = String(data.name || 'Импортированный проект').slice(0, 80); setStudioFiles(files, false); runStudioPreview(); toast('Проект импортирован. Проверь его перед запуском.');
    } catch (error) { toast(`Не удалось импортировать проект: ${error.message}`); }
  }; reader.readAsText(file);
}
function loadStudioTemplate(name) {
  const template = STUDIO_TEMPLATES[name] || STUDIO_TEMPLATES.blank;
  $('studio-project-name').value = name === '2d' ? '2D Crystal Runner' : name === 'platformer' ? '2D Platformer' : name === 'topdown' ? '2D Top-down Arena' : name === '3d' ? '3D Playground' : 'Новая игра';
  state.studio.currentId = null;
  setStudioFiles(template);
  runStudioPreview();
}
document.querySelectorAll('.studio-file-tab').forEach((tab) => tab.addEventListener('click', () => {
  state.studio[state.studio.activeFile] = $('studio-code-editor').value;
  state.studio.activeFile = tab.dataset.file;
  updateStudioEditor();
}));
$('studio-code-editor').addEventListener('input', () => {
  state.studio[state.studio.activeFile] = $('studio-code-editor').value;
  $('studio-editor-meta').textContent = `${state.studio.activeFile.toUpperCase()} · ${$('studio-code-editor').value.length} символов`;
  persistStudioLocal();
});
$('studio-project-name').addEventListener('input', persistStudioLocal);
$('open-studio-button').addEventListener('click', openStudioView);
$('open-chat-button').addEventListener('click', openChatView);
$('studio-run-button').addEventListener('click', () => { state.studio[state.studio.activeFile] = $('studio-code-editor').value; persistStudioLocal(); runStudioPreview(); });
$('studio-stop-button').addEventListener('click', stopStudioPreview);
$('studio-new-button').addEventListener('click', newStudioProject);
$('studio-load-template').addEventListener('click', () => loadStudioTemplate($('studio-template').value));
$('studio-generate-button').addEventListener('click', () => callStudioAI('generate'));
$('studio-generate-asset-button').addEventListener('click', generateStudioAsset);
$('studio-analyze-button').addEventListener('click', () => callStudioAI('diagnose'));
$('studio-fix-button').addEventListener('click', () => callStudioAI('fix'));
$('studio-auto-fix-button').addEventListener('click', autoDiagnoseAndFix);
$('studio-save-button').addEventListener('click', saveStudioCloud);
$('studio-load-cloud-button').addEventListener('click', loadStudioCloud);
$('studio-export-button').addEventListener('click', exportStudioHtml);
$('studio-undo-button').addEventListener('click', undoStudioChange);
$('studio-redo-button').addEventListener('click', redoStudioChange);
$('studio-quick-check-button').addEventListener('click', runStudioQuickChecks);
$('studio-plan-button').addEventListener('click', () => callStudioAI('plan'));
$('studio-export-project-button').addEventListener('click', exportStudioProject);
$('studio-import-button').addEventListener('click', () => $('studio-import-input').click());
$('studio-import-input').addEventListener('change', (event) => { importStudioProject(event.target.files?.[0]); event.target.value = ''; });
$('studio-viewport').addEventListener('change', applyStudioViewport);
$('studio-fullscreen-button').addEventListener('click', async () => { try { await $('studio-preview').requestFullscreen(); } catch { toast('Не удалось открыть предпросмотр на весь экран.'); } });
$('studio-code-editor').addEventListener('keydown', (event) => {
  if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') { event.preventDefault(); $('studio-run-button').click(); }
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') { event.preventDefault(); saveStudioCloud(); }
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'y') { event.preventDefault(); redoStudioChange(); }
  if ((event.ctrlKey || event.metaKey) && event.shiftKey && event.key.toLowerCase() === 'f') { event.preventDefault(); callStudioAI('fix'); }
});

init().catch((error) => {
  state.initError = error?.message || 'Не удалось запустить приложение.';
  setAuthMessage(`Не удалось запустить RUW AI: ${state.initError}`, 'error');
  console.error('RUW AI bootstrap failed:', error);
});
