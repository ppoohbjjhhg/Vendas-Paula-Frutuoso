import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  bytesToBase64,
  decryptBlob,
  decryptPayload,
  deriveEncryptionKey,
  encryptBlob,
  encryptPayload,
  isEncryptedPayload,
} from '../src/js/crypto.js';

const userId = 'c0d0a802-68ca-475f-847e-7da266b4bc22';
const salt = bytesToBase64(globalThis.crypto.getRandomValues(new Uint8Array(16)));

test('encrypts records and decrypts them only with the derived account key', async () => {
  const key = await deriveEncryptionKey(userId, 'senha-segura-123', salt);
  const record = { name: 'Cliente confidencial', amount: 125.5 };
  const encrypted = await encryptPayload(record, key, userId);

  assert.equal(isEncryptedPayload(encrypted), true);
  assert.equal(JSON.stringify(encrypted).includes(record.name), false);
  assert.deepEqual(await decryptPayload(encrypted, key, userId), record);
  await assert.rejects(decryptPayload(encrypted, key, 'another-user'), /descriptografar os dados/);

  const wrongKey = await deriveEncryptionKey(userId, 'outra-senha-456', salt);
  await assert.rejects(decryptPayload(encrypted, wrongKey, userId), /descriptografar os dados/);
});

test('encrypts note files and preserves their bytes after decryption', async () => {
  const key = await deriveEncryptionKey(userId, 'senha-segura-123', salt);
  const original = new Blob(['imagem privada'], { type: 'image/png' });
  const encrypted = await encryptBlob(original, key, userId);
  const decrypted = await decryptBlob(encrypted, key, userId, original.type);

  assert.equal(encrypted.type, 'application/octet-stream');
  assert.equal(decrypted.type, original.type);
  assert.equal(await decrypted.text(), await original.text());
});

test('continues to read legacy plaintext records during migration', async () => {
  const legacyRecord = { id: 'legacy-1', name: 'Registro existente' };
  const key = await deriveEncryptionKey(userId, 'senha-segura-123', salt);

  assert.deepEqual(await decryptPayload(legacyRecord, key, userId), legacyRecord);
});
