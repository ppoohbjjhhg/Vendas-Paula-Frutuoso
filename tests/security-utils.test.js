import assert from 'node:assert/strict';
import { test } from 'node:test';
import { escapeHTML, safeImageSource } from '../src/js/utils.js';

test('escapes stored or reflected HTML payloads for text and quoted-attribute templates', () => {
  const payload = `"><img src=x onerror=alert(1)>'&`;

  assert.equal(escapeHTML(payload), '&quot;&gt;&lt;img src=x onerror=alert(1)&gt;&#039;&amp;');
});

test('rejects script and external data URLs for user-provided images', () => {
  assert.equal(safeImageSource('javascript:alert(1)'), '/icons/novalogoazul.png');
  assert.equal(safeImageSource('https://attacker.example/image.svg'), '/icons/novalogoazul.png');
});
