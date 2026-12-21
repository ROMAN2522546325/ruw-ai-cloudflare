import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const app = await readFile(new URL('../public/app.js', import.meta.url), 'utf8');

test('preview handles ResizeObserver loop as a non-fatal layout warning', () => {
  assert.ok(app.includes('ResizeObserver loop'));
  assert.ok(app.includes("kind === 'layout-warning'"));
  assert.ok(app.includes('resizeLoopWarningSent'));
});

test('default 3D template uses rAF/window resize rather than ResizeObserver', () => {
  assert.ok(app.includes('function resizeScene()'));
  assert.ok(app.includes("window.addEventListener('resize', resizeScene"));
  assert.ok(app.includes('renderer.setSize(width, height, false)'));
  assert.ok(!app.includes('new ResizeObserver(resize).observe(host)'));
});
