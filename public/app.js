import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';

const $ = (id) => document.getElementById(id);
const state = {
  supabase: null,
  user: null,
  session: null,
  chats: [],
  activeChatId: null,
  messages: [],
  selectedImage: null,
  selectedImageData: null,
  mediaRecorder: null,
  mediaStream: null,
  audioChunks: [],
  sending: false,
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
    if (message.role === 'assistant' && message.content) {
      const actions = document.createElement('div');
      actions.className = 'message-actions';
      const speak = document.createElement('button');
      speak.className = 'speak-button';
      speak.type = 'button';
      speak.textContent = '🔊 Озвучить ответ';
      speak.addEventListener('click', () => speakText(message.content));
      actions.append(speak);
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
  if (!state.activeChatId) return;
  const firstUser = state.messages.find((item) => item.role === 'user');
  const title = firstUser ? firstUser.content.replace(/^🖼️\s*/, '').slice(0, 52) || 'Новый чат' : 'Новый чат';
  const { error } = await state.supabase
    .from('ruw_chats')
    .update({ title, messages: state.messages, updated_at: new Date().toISOString() })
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
  const { data } = await state.supabase.auth.getSession();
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
      }),
    });
    const payload = await response.json().catch(() => ({}));
    typing.remove();
    if (!response.ok) throw new Error(payload.error || SYSTEM_ERROR_TEXT);
    state.messages.push({ role: 'assistant', content: payload.answer || 'Ответ не получен.', sources: payload.sources || [] });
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
  setAuthMessage('Выполняется вход…');
  const email = $('login-email').value.trim();
  const password = $('login-password').value;
  const { data, error } = await state.supabase.auth.signInWithPassword({ email, password });
  if (error) return setAuthMessage(error.message, 'error');
  state.session = data.session;
  await onSession(data.session);
});

$('signup-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const name = $('signup-name').value.trim().slice(0, 40);
  const email = $('signup-email').value.trim();
  const password = $('signup-password').value;
  if (password.length < 8) return setAuthMessage('Пароль должен содержать не менее 8 символов.', 'error');
  setAuthMessage('Создаём аккаунт…');
  const { data, error } = await state.supabase.auth.signUp({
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
});

$('logout-button').addEventListener('click', async () => {
  await state.supabase.auth.signOut();
  showAuthView();
  toast('Ты вышел из аккаунта.');
});

$('profile-button').addEventListener('click', async () => {
  const current = state.user?.user_metadata?.display_name || '';
  const value = prompt('Имя в профиле RUW AI:', current);
  if (value === null) return;
  const displayName = value.trim().slice(0, 40);
  const { data, error } = await state.supabase.auth.updateUser({ data: { display_name: displayName } });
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
  await loadChats();
}

async function init() {
  try {
    const response = await fetch('/api/config', { cache: 'no-store' });
    const config = await response.json();
    if (!response.ok) throw new Error(config.error || 'Не удалось загрузить настройки сайта.');
    state.supabase = createClient(config.supabaseUrl, config.supabaseKey, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    });
    state.supabase.auth.onAuthStateChange((_event, session) => {
      state.session = session;
      queueMicrotask(() => onSession(session));
    });
    const { data } = await state.supabase.auth.getSession();
    await onSession(data.session);
  } catch (error) {
    setAuthMessage(error.message || 'Не удалось загрузить приложение.', 'error');
  }
}

init();
