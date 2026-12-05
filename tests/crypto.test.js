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
  createEnvelopeVault,
  openEnvelopeVault,
  generateRecoverySecret,
  encryptBackup,
  decryptBackup,
  rewrapEnvelopeVault,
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

test('opens an envelope vault with the password and with the independent recovery secret', async () => {
  const created = await createEnvelopeVault(userId, 'senha-forte-autenticacao-123');
  assert.match(created.vault.wrappedByPassword.iv, /^[A-Za-z0-9+/]{16}$/);
  assert.match(created.vault.wrappedByPassword.ciphertext, /^[A-Za-z0-9+/]{64}$/);
  assert.match(created.vault.keyCheck.iv, /^[A-Za-z0-9+/]{16}$/);
  assert.match(created.vault.keyCheck.ciphertext, /^[A-Za-z0-9+/]{47}=$/);
  const byPassword = await openEnvelopeVault(userId, created.vault, 'senha-forte-autenticacao-123', 'password');
  const byRecovery = await openEnvelopeVault(userId, created.vault, created.recoverySecret, 'recovery');
  const recordEnvelope = await encryptPayload({ id: 'record-1' }, byPassword, userId, 'clients', 'record-1');

  assert.equal(typeof created.recoverySecret, 'string');
  assert.equal(created.recoverySecret.length > 40, true);
  assert.deepEqual(Object.keys(created.vault.wrappedByPassword).sort(), ['ciphertext', 'iv']);
  assert.deepEqual(Object.keys(created.vault.wrappedByRecovery).sort(), ['ciphertext', 'iv']);
  assert.match(created.vault.wrappedByRecovery.iv, /^[A-Za-z0-9+/]{16}$/);
  assert.match(created.vault.wrappedByRecovery.ciphertext, /^[A-Za-z0-9+/]{64}$/);
  assert.deepEqual(Object.keys(created.vault.keyCheck).sort(), [
    '__frutuoso_crypto', 'ciphertext', 'format', 'iv',
  ]);
  assert.equal(created.vault.keyCheck.__frutuoso_crypto, 2);
  assert.equal(created.vault.keyCheck.format, 'frutuoso-envelope-v2');
  assert.deepEqual(Object.keys(recordEnvelope).sort(), [
    '__frutuoso_crypto', 'ciphertext', 'format', 'iv',
  ]);
  assert.equal(recordEnvelope.__frutuoso_crypto, 2);
  assert.match(recordEnvelope.iv, /^[A-Za-z0-9+/]{16}$/);
  assert.match(recordEnvelope.ciphertext, /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/);
  const record = { name: 'Cliente protegido', value: 99.9 };
  const ciphertext = await encryptPayload(record, byPassword, userId, 'clients', 'cliente-1');
  assert.deepEqual(await decryptPayload(ciphertext, byRecovery, userId, 'clients', 'cliente-1'), record);

  await assert.rejects(
    openEnvelopeVault(userId, created.vault, generateRecoverySecret(), 'recovery'),
    /Não foi possível/
  );
});

test('recovery changes the vault password without changing the data key', async () => {
  const first = await createEnvelopeVault(userId, 'senha-antiga-ficticia-forte');
  const key = await openEnvelopeVault(userId, first.vault, first.recoverySecret, 'recovery');
  const record = await encryptPayload({ total: 410.25 }, key, userId, 'sales', 'sale-recovery-1');
  const rotated = await rewrapEnvelopeVault(
    userId, first.vault, first.recoverySecret, 'recovery', 'senha-nova-ficticia-forte'
  );
  const recoveredKey = await openEnvelopeVault(userId, rotated.vault, 'senha-nova-ficticia-forte');

  assert.deepEqual(await decryptPayload(record, recoveredKey, userId, 'sales', 'sale-recovery-1'), { total: 410.25 });
  await assert.rejects(openEnvelopeVault(userId, rotated.vault, first.recoverySecret, 'recovery'), /Não foi possível/);
  assert.equal(typeof rotated.recoverySecret, 'string');
});

test('encrypted backups preserve Blob bytes and MIME type and reject wrong passwords', async () => {
  const blob = new Blob([new Uint8Array([0, 3, 10, 255])], { type: 'image/png' });
  const backup = await encryptBackup({ notes: [{ image: blob }] }, 'senha-backup-ficticia-forte');
  const restored = await decryptBackup(backup, 'senha-backup-ficticia-forte');

  assert.equal(restored.notes[0].image.type, 'image/png');
  assert.deepEqual(new Uint8Array(await restored.notes[0].image.arrayBuffer()), new Uint8Array([0, 3, 10, 255]));
  await assert.rejects(decryptBackup(backup, 'senha-incorreta-ficticia'), /Confira a senha/);
});

test('rejects ciphertext, IV and AAD tampering', async () => {
  const key = await deriveEncryptionKey(userId, 'senha-segura-123', salt);
  const ciphertext = await encryptPayload({ amount: 125.5 }, key, userId, 'sales', 'sale-1');
  const changedCiphertext = { ...ciphertext, ciphertext: `${ciphertext.ciphertext.slice(0, -4)}AAAA` };
  const changedIV = { ...ciphertext, iv: bytesToBase64(globalThis.crypto.getRandomValues(new Uint8Array(12))) };

  await assert.rejects(decryptPayload(changedCiphertext, key, userId, 'sales', 'sale-1'), /descriptografar/);
  await assert.rejects(decryptPayload(changedIV, key, userId, 'sales', 'sale-1'), /descriptografar/);
  await assert.rejects(decryptPayload(ciphertext, key, userId, 'payments', 'sale-1'), /descriptografar/);
});

test('decrypts fixed payload and image fixtures produced with the original V1 AAD', async () => {
  const fixtureSalt = 'MDEyMzQ1Njc4OWFiY2RlZg==';
  const key = await deriveEncryptionKey(userId, 'v1-fixture-password', fixtureSalt);
  const legacyRecord = {
    __frutuoso_crypto: 1,
    iv: 'AAECAwQFBgcICQoL',
    ciphertext: '1aeKB1LJZcTxeyOXvTSjBH+mmqR1SWDOa0JFNn+0tjpN18en+C/hF6g5pA8yJ8x81iocfe+S',
  };
  const legacyImage = new Blob([
    Uint8Array.from(atob('AAECAwQFBgcICQoL+LTDEwKaMcngeWKdqXiyUH3owb5xV+MKNr3Q+UvEKhLtrNvZeQI='), (char) => char.charCodeAt(0)),
  ], { type: 'application/octet-stream' });

  assert.deepEqual(await decryptPayload(legacyRecord, key, userId), { id: 'legacy-v1', name: 'Fixture V1' });
  const image = await decryptBlob(legacyImage, key, userId, 'image/png');
  assert.equal(image.type, 'image/png');
  assert.equal(await image.text(), 'V1 private image bytes');
});

test('serializes Blob and File bytes and metadata inside encrypted payloads', async () => {
  const key = await deriveEncryptionKey(userId, 'senha-segura-123', salt);
  const file = typeof File === 'undefined'
    ? new Blob(['arquivo de teste'], { type: 'image/jpeg' })
    : new File(['arquivo de teste'], 'teste.jpg', { type: 'image/jpeg', lastModified: 123456 });
  const encrypted = await encryptPayload({ attachment: file }, key, userId, 'notes', 'note-1');
  const result = await decryptPayload(encrypted, key, userId, 'notes', 'note-1');

  assert.equal(await result.attachment.text(), 'arquivo de teste');
  assert.equal(result.attachment.type, 'image/jpeg');
  if (typeof File !== 'undefined') {
    assert.equal(result.attachment.name, 'teste.jpg');
    assert.equal(result.attachment.lastModified, 123456);
  }
});

test('rejects unknown encrypted payload versions instead of treating them as legacy plaintext', async () => {
  const key = await deriveEncryptionKey(userId, 'senha-segura-123', salt);
  await assert.rejects(
    decryptPayload({ format: 'frutuoso-envelope-v99', iv: 'AAECAwQFBgcICQoL', ciphertext: 'AAAA' }, key, userId),
    /formato criptográfico/
  );
});
