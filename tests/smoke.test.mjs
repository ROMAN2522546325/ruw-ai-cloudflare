import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/worker.js';

function makeEnv({ ai = true, rest = false } = {}) {
  const env = {
    SUPABASE_URL: 'https://test.supabase.co',
    SUPABASE_KEY: 'sb_publishable_test',
    GROQ_API_KEY: 'gsk_test',
    AI: ai ? { run: async () => ({ image: 'A'.repeat(160) }) } : undefined,
  };
  if (rest) {
    env.CF_ACCOUNT_ID = 'account-test';
    env.CF_AI_API_TOKEN = 'token-test';
  }
  return env;
}

const originalFetch = globalThis.fetch;

test('health reports image binding and readiness', async () => {
  const response = await worker.fetch(new Request('https://example.test/api/health'), makeEnv());
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.version, '5.5.0');
  assert.equal(body.readiness.workersAI, true);
  assert.equal(body.features.imageGeneration, true);
});

test('image status reports missing provider', async () => {
  const response = await worker.fetch(new Request('https://example.test/api/image/status'), makeEnv({ ai: false }));
  const body = await response.json();
  assert.equal(body.available, false);
  assert.equal(body.provider, 'not-configured');
});

test('image route uses Workers AI binding after token verification', async () => {
  globalThis.fetch = async (input, init = {}) => {
    const url = String(input);
    if (url.endsWith('/auth/v1/user')) return new Response(JSON.stringify({ id: 'user-1', email: 'test@example.com' }), { status: 200, headers: { 'content-type': 'application/json' } });
    throw new Error(`Unexpected fetch ${url}`);
  };
  try {
    const response = await worker.fetch(new Request('https://example.test/api/image', { method: 'POST', headers: { authorization: 'Bearer test-token', 'content-type': 'application/json' }, body: JSON.stringify({ prompt: 'A small blue robot' }) }), makeEnv());
    const body = await response.json();
    assert.equal(response.status, 200);
    assert.match(body.imageDataUrl, /^data:image\/jpeg/);
    assert.equal(body.provider, 'workers-ai-binding');
  } finally { globalThis.fetch = originalFetch; }
});

test('studio route returns full files from mocked Groq structured response', async () => {
  globalThis.fetch = async (input, init = {}) => {
    const url = String(input);
    if (url.endsWith('/auth/v1/user')) return new Response(JSON.stringify({ id: 'user-1', email: 'test@example.com' }), { status: 200, headers: { 'content-type': 'application/json' } });
    if (url.endsWith('/chat/completions')) {
      return new Response(JSON.stringify({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify({ message: 'Готовая тестовая игра', html: '<canvas id="game"></canvas>', css: 'canvas{background:#123}', js: 'document.querySelector("#game").getContext("2d").fillRect(2,2,20,20);', diagnostics: [] }) } }] }), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    throw new Error(`Unexpected fetch ${url}`);
  };
  try {
    const response = await worker.fetch(new Request('https://example.test/api/studio', { method: 'POST', headers: { authorization: 'Bearer test-token', 'content-type': 'application/json' }, body: JSON.stringify({ action: 'generate', prompt: 'Сделай простую игру', html: '', css: '', js: '', studioModel: 'openai/gpt-oss-20b' }) }), makeEnv());
    const body = await response.json();
    assert.equal(response.status, 200);
    assert.match(body.html, /canvas/);
    assert.match(body.js, /fillRect/);
    assert.equal(body.finishReason, 'stop');
  } finally { globalThis.fetch = originalFetch; }
});


test('image route supports REST fallback when native AI binding is missing', async () => {
  globalThis.fetch = async (input, init = {}) => {
    const url = String(input);
    if (url.endsWith('/auth/v1/user')) return new Response(JSON.stringify({ id: 'user-2', email: 'test@example.com' }), { status: 200, headers: { 'content-type': 'application/json' } });
    if (url.includes('/accounts/account-test/ai/run/@cf/black-forest-labs/flux-1-schnell')) {
      assert.equal(init.headers.authorization, 'Bearer token-test');
      return new Response(JSON.stringify({ success: true, result: { image: 'B'.repeat(160) } }), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    throw new Error(`Unexpected fetch ${url}`);
  };
  try {
    const response = await worker.fetch(new Request('https://example.test/api/image', { method: 'POST', headers: { authorization: 'Bearer test-token', 'content-type': 'application/json' }, body: JSON.stringify({ prompt: 'A green dragon' }) }), makeEnv({ ai: false, rest: true }));
    const body = await response.json();
    assert.equal(response.status, 200);
    assert.equal(body.provider, 'workers-ai-rest');
    assert.match(body.imageDataUrl, /^data:image\/jpeg/);
  } finally { globalThis.fetch = originalFetch; }
});

test('studio route retries with JSON object mode when strict schema is rejected', async () => {
  let completions = 0;
  globalThis.fetch = async (input, init = {}) => {
    const url = String(input);
    if (url.endsWith('/auth/v1/user')) return new Response(JSON.stringify({ id: 'user-3', email: 'test@example.com' }), { status: 200, headers: { 'content-type': 'application/json' } });
    if (url.endsWith('/chat/completions')) {
      completions++;
      const requestBody = JSON.parse(init.body);
      if (requestBody.response_format.type === 'json_schema') return new Response(JSON.stringify({ error: { message: 'json_schema response_format unsupported' } }), { status: 400, headers: { 'content-type': 'application/json' } });
      return new Response(JSON.stringify({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify({ message: 'Fallback OK', html: '<div id="root"></div>', css: '', js: 'document.querySelector("#root").textContent="OK";', diagnostics: [] }) } }] }), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    throw new Error(`Unexpected fetch ${url}`);
  };
  try {
    const response = await worker.fetch(new Request('https://example.test/api/studio', { method: 'POST', headers: { authorization: 'Bearer test-token', 'content-type': 'application/json' }, body: JSON.stringify({ action: 'generate', prompt: 'Сделай простую игру', html: '', css: '', js: '' }) }), makeEnv());
    const body = await response.json();
    assert.equal(response.status, 200);
    assert.equal(completions, 2);
    assert.equal(body.providerMode, 'json-object-fallback');
    assert.match(body.js, /textContent/);
  } finally { globalThis.fetch = originalFetch; }
});

test('studio generation retries once with compact JSON when first response is incomplete', async () => {
  let completions = 0;
  globalThis.fetch = async (input, init = {}) => {
    const url = String(input);
    if (url.endsWith('/auth/v1/user')) return new Response(JSON.stringify({ id: 'user-retry', email: 'retry@example.com' }), { status: 200, headers: { 'content-type': 'application/json' } });
    if (url.endsWith('/chat/completions')) {
      completions++;
      if (completions === 1) {
        return new Response(JSON.stringify({ choices: [{ finish_reason: 'length', message: { content: '{"message":"truncated"}' } }] }), { status: 200, headers: { 'content-type': 'application/json' } });
      }
      return new Response(JSON.stringify({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify({ message: 'Игра восстановлена повторным запросом', html: '<canvas id="game"></canvas>', css: 'canvas{background:#123}', js: 'const c=document.querySelector("#game");c.getContext("2d").fillRect(5,5,20,20);', diagnostics: [] }) } }] }), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    throw new Error(`Unexpected fetch ${url}`);
  };
  try {
    const response = await worker.fetch(new Request('https://example.test/api/studio', { method: 'POST', headers: { authorization: 'Bearer test-token', 'content-type': 'application/json' }, body: JSON.stringify({ action: 'generate', prompt: 'Сделай простую игру', html: '', css: '', js: '' }) }), makeEnv());
    const body = await response.json();
    assert.equal(response.status, 200);
    assert.equal(completions, 2);
    assert.equal(body.providerMode, 'compact-retry-recovered');
    assert.equal(body.generationRecovered, true);
    assert.ok(body.generatedBytes > 0);
  } finally { globalThis.fetch = originalFetch; }
});
