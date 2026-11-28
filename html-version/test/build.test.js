import test from 'node:test';
import assert from 'node:assert/strict';
import { Script, runInNewContext } from 'node:vm';
import { embedAssets } from '../build-html.mjs';

test('HTML embedding preserves literal replacement tokens in bundled JavaScript', () => {
  const javascript = 'const $ = true; globalThis.result = $&&true; globalThis.tokens = ["$&", "$`", "$\'", "$$"];';
  const html = embedAssets('<head><!--STYLE--></head><body><!--SCRIPT--></body>', '/* $& */', javascript);
  assert.ok(html.includes(`<script>${javascript}</script>`));
  assert.ok(html.includes('<style>/* $& */</style>'));
  assert.ok(!html.includes('<!--SCRIPT-->'));
  const script = html.match(/<script>([\s\S]*?)<\/script>/i)[1];
  new Script(script);
  const context = {};
  runInNewContext(script, context);
  assert.equal(context.result, true);
  assert.deepEqual(Array.from(context.tokens), ['$&', '$`', "$'", '$$']);
});

test('embedded script closing tags are escaped case-insensitively', () => {
  const html = embedAssets('<!--SCRIPT-->', '', 'globalThis.value = "</ScRiPt>";');
  const script = html.match(/<script>([\s\S]*?)<\/script>/i)[1];
  const context = {};
  runInNewContext(script, context);
  assert.equal(context.value.toLowerCase(), '</script>');
});
