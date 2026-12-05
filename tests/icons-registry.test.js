import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { icons } from '../src/js/icons.js';

async function sourceFiles(directory) {
  const files = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = `${directory}/${entry.name}`;
    if (entry.isDirectory()) files.push(...await sourceFiles(path));
    else if (entry.name.endsWith('.js')) files.push(path);
  }
  return files;
}

const toPascalCase = (value) => value.replace(/(\w)(\w*)(_|-|\s*)/g, (g0, g1, g2) => g1.toUpperCase() + g2.toLowerCase());

test('every literal Lucide reference has an explicit registered icon matching Lucide PascalCase lookup', async () => {
  const files = await sourceFiles(new URL('../src', import.meta.url).pathname);
  const references = new Set();
  for (const file of files) {
    const content = await readFile(file, 'utf8');
    for (const [, icon] of content.matchAll(/data-lucide=["']([a-z0-9-]+)["']/g)) references.add(icon);
  }
  const missing = [...references].filter((icon) => !Array.isArray(icons[toPascalCase(icon)]));
  assert.deepEqual(missing, []);
});
