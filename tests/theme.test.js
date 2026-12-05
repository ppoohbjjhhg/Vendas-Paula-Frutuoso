import assert from 'node:assert/strict';
import { test } from 'node:test';
import { normalizeThemePreference, themeOptions } from '../src/js/theme.js';

test('theme preference defaults to automatic and supports only system, light and dark', () => {
  assert.deepEqual(themeOptions.map(([key]) => key), ['system', 'light', 'dark']);
  assert.equal(normalizeThemePreference(null), 'system');
  assert.equal(normalizeThemePreference('unknown'), 'system');
  assert.equal(normalizeThemePreference('dark'), 'dark');
  assert.equal(normalizeThemePreference('light'), 'light');
});

test('legacy saved themes migrate without unexpectedly enabling system-following', () => {
  assert.equal(normalizeThemePreference('classic'), 'light');
  assert.equal(normalizeThemePreference('soft'), 'light');
  assert.equal(normalizeThemePreference('sage'), 'light');
});
