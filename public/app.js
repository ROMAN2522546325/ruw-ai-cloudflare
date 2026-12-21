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
  studio: {
    activeFile: 'html',
    html: '<main class="game-shell"><h1>Моя первая игра</h1><p>Нажми «Запустить», чтобы увидеть игру.</p><canvas id="game" width="720" height="420"></canvas></main>',
    css: 'body{margin:0;padding:24px;background:#101827;color:#f8fafc;font-family:system-ui,sans-serif}.game-shell{max-width:760px;margin:auto;text-align:center}canvas{width:100%;max-width:720px;border-radius:14px;background:#172b45;border:1px solid #45617c}',
    js: 'const canvas=document.querySelector("#game");\nconst ctx=canvas?.getContext("2d");\nif(ctx){ctx.fillStyle="#7dd3fc";ctx.font="28px system-ui";ctx.fillText("Привет, RuW Studio!",190,210);}',
    currentId: null,
    savedProjects: [],
    diagnostics: [],
    previewErrors: [],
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
  $('open-studio-button').classList.remove('hidden');
  $('open-chat-button').classList.add('hidden');
  restoreStudioLocal();
  await loadChats();
  await loadStudioCloudList();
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
  '3d': {
    html: '<div class="scene-ui"><h1>RuW 3D Playground</h1><p>Вращающаяся 3D-сцена. Перетащи мышью, чтобы повернуть камеру.</p><div id="scene" class="scene"></div></div><script src="https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.min.js"></script>',
    css: 'body{margin:0;background:#0b1222;color:#eef3ff;font-family:system-ui,sans-serif}.scene-ui{padding:18px}.scene-ui h1{margin:0 0 6px}.scene-ui p{color:#9eafca}.scene{width:100%;height:min(68vh,620px);min-height:360px;overflow:hidden;border:1px solid #344d71;border-radius:16px;background:radial-gradient(circle at 50% 35%,#263d63,#0a1020)}.scene canvas{display:block;width:100%;height:100%}',
    js: `const host = document.querySelector('#scene');
if (!window.THREE) { throw new Error('Не удалось загрузить Three.js. Проверь подключение к CDN и перезапусти предпросмотр.'); }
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
function resize(){const w=host.clientWidth,h=host.clientHeight;camera.aspect=w/h;camera.updateProjectionMatrix();renderer.setSize(w,h);}
new ResizeObserver(resize).observe(host);
function animate(){requestAnimationFrame(animate);object.rotation.y += 0.006;object.rotation.x = Math.sin(performance.now()*0.0004)*0.24 + rotX;object.rotation.y += rotY*0.003;renderer.render(scene,camera);}
animate();`,
  },
};

function studioFiles() {
  return { html: state.studio.html, css: state.studio.css, js: state.studio.js };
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
function setStudioFiles(files) {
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
function createPreviewDocument() {
  const monitor = `
    <script>
    (() => {
      const send = (kind, message, detail = '') => {
        try { parent.postMessage({ source: 'ruw-studio-preview', kind, message: String(message || 'Ошибка'), detail: String(detail || '').slice(0, 1800) }, '*'); } catch {}
      };
      addEventListener('error', (event) => send('error', event.message || 'Ошибка JavaScript', event.filename ? event.filename + ':' + (event.lineno || 0) + ':' + (event.colno || 0) : ''));
      addEventListener('unhandledrejection', (event) => send('error', 'Необработанная Promise-ошибка', event.reason?.stack || event.reason?.message || event.reason));
      const originalError = console.error.bind(console);
      console.error = (...args) => { const line = args.map(x => { if (typeof x === 'string') return x; try { return JSON.stringify(x); } catch { return String(x); } }).join(' '); send('console', line); originalError(...args); };
      addEventListener('load', () => send('ready', 'Предпросмотр запущен'));
    })();
    </script>`;
  const csp = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' https://cdn.jsdelivr.net https://unpkg.com https://cdnjs.cloudflare.com; style-src 'unsafe-inline' https://cdn.jsdelivr.net https://fonts.googleapis.com; font-src data: https://fonts.gstatic.com; img-src data: blob: https:; media-src data: blob:; connect-src 'none'; object-src 'none'; frame-src 'none'; base-uri 'none'">`;
  const style = `<style>${escapeForInlineTag(state.studio.css, 'style')}</style>`;
  const script = `<script>${escapeForInlineTag(state.studio.js, 'script')}</script>`;
  return `<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">${csp}${style}${monitor}</head><body>${state.studio.html}${script}</body></html>`;
}
function runStudioPreview() {
  const frame = $('studio-preview');
  frame.srcdoc = createPreviewDocument();
  state.studio.previewErrors = [];
  setStudioDiagnostics([]);
  setStudioStatus('Игра перезапущена в изолированном предпросмотре. Если возникнут ошибки, они появятся справа.');
}
function stopStudioPreview() {
  $('studio-preview').srcdoc = '<!doctype html><html><body style="font:14px system-ui;padding:24px;color:#334155">Предпросмотр остановлен. Нажми «Запустить», чтобы продолжить.</body></html>';
  setStudioStatus('Предпросмотр остановлен.');
}
window.addEventListener('message', (event) => {
  const frame = $('studio-preview');
  if (!frame || event.source !== frame.contentWindow || event.data?.source !== 'ruw-studio-preview') return;
  const item = `${event.data.kind === 'console' ? 'Console' : 'Runtime'}: ${event.data.message}${event.data.detail ? `\n${event.data.detail}` : ''}`;
  if (event.data.kind === 'ready') {
    if (state.studio.previewErrors.length === 0) setStudioStatus('Предпросмотр запущен. Играй и проверяй результат.');
    return;
  }
  state.studio.previewErrors.push(item);
  state.studio.previewErrors = state.studio.previewErrors.slice(-20);
  setStudioDiagnostics(state.studio.previewErrors, true);
  setStudioStatus('В предпросмотре обнаружена ошибка. Нажми «Исправить найденные ошибки», чтобы передать её ИИ.', true);
});
function studioSetBusy(busy) {
  state.studio.busy = busy;
  ['studio-generate-button','studio-analyze-button','studio-fix-button','studio-save-button','studio-load-cloud-button'].forEach((id) => { const node = $(id); if (node) node.disabled = busy; });
}
async function callStudioAI(action) {
  if (state.studio.busy) return;
  const prompt = $('studio-ai-prompt').value.trim();
  if (action !== 'diagnose' && action !== 'fix' && !prompt) return toast('Сначала опиши, что нужно создать или изменить.');
  studioSetBusy(true);
  setStudioStatus(action === 'diagnose' ? 'ИИ анализирует HTML, CSS, JavaScript и ошибки предпросмотра…' : action === 'fix' ? 'ИИ ищет первопричину и исправляет код…' : 'ИИ создаёт проект. Это может занять некоторое время…');
  try {
    const token = await getAccessToken();
    const response = await fetch('/api/studio', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify({
        action,
        prompt,
        projectName: $('studio-project-name').value.trim() || 'Новая игра',
        ...studioFiles(),
        diagnostics: state.studio.previewErrors.length ? state.studio.previewErrors : state.studio.diagnostics,
      }),
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error || `Ошибка студии: ${response.status}`);
    if (action !== 'diagnose') {
      setStudioFiles(payload);
      runStudioPreview();
    }
    const diagnostics = Array.isArray(payload.diagnostics) ? payload.diagnostics : [];
    setStudioDiagnostics(diagnostics, diagnostics.length > 0);
    setStudioStatus(`${payload.message || 'Готово.'}${payload.model ? `\nМодель: ${payload.model}` : ''}`);
    if (action === 'diagnose' && diagnostics.length === 0) toast('ИИ не обнаружил явных проблем в переданном коде.');
    else toast(action === 'fix' ? 'Исправленная версия готова. Проверь игру в предпросмотре.' : 'RuW Studio получила ответ от ИИ.');
  } catch (error) {
    setStudioStatus(error.message || 'Не удалось выполнить запрос.', true);
    toast(error.message || 'Ошибка RuW Studio.');
  } finally {
    studioSetBusy(false);
  }
}
async function loadStudioCloudList() {
  if (!state.supabase || !state.user) return;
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
  const output = `<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${$('studio-project-name').value.replace(/[<>]/g, '')}</title><style>${escapeForInlineTag(state.studio.css, 'style')}</style></head><body>${state.studio.html}<script>${escapeForInlineTag(state.studio.js, 'script')}</script></body></html>`;
  const blob = new Blob([output], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a'); link.href = url; link.download = `${($('studio-project-name').value || 'ruw-game').replace(/[^a-z0-9а-яё_-]+/gi, '-').slice(0,50)}.html`; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function loadStudioTemplate(name) {
  const template = STUDIO_TEMPLATES[name] || STUDIO_TEMPLATES.blank;
  $('studio-project-name').value = name === '2d' ? '2D Crystal Runner' : name === '3d' ? '3D Playground' : 'Новая игра';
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
$('studio-analyze-button').addEventListener('click', () => callStudioAI('diagnose'));
$('studio-fix-button').addEventListener('click', () => callStudioAI('fix'));
$('studio-save-button').addEventListener('click', saveStudioCloud);
$('studio-load-cloud-button').addEventListener('click', loadStudioCloud);
$('studio-export-button').addEventListener('click', exportStudioHtml);

init();
