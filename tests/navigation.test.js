import assert from 'node:assert/strict';
import { test } from 'node:test';
import { shellTemplate } from '../src/components/sidebar.js';

test('mobile navigation keeps core tasks visible before secondary sections', () => {
  const shell = shellTemplate('finance');
  const bottomNav = shell.match(/<nav class="bottom-nav"[^>]*>([\s\S]*?)<\/nav>/)?.[1];
  assert.ok(bottomNav);
  assert.deepEqual(
    [...bottomNav.matchAll(/data-route="([^"]+)"/g)].map(([, route]) => route),
    ['dashboard', 'sales', 'finance', 'clients']
  );
  assert.match(bottomNav, />Mais<\/span>/);
  assert.match(bottomNav, /class="nav-item active" data-route="finance" aria-current="page"/);
});
