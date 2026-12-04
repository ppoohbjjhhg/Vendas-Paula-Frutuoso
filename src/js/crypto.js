const ENCRYPTED_PAYLOAD_VERSION = 1;
const PBKDF2_ITERATIONS = 310000;
const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

function webCrypto() {
  if (!globalThis.crypto?.subtle) {
    throw new Error('A criptografia exige uma conexão segura (HTTPS) ou localhost.');
  }
  return globalThis.crypto;
}

export function bytesToBase64(bytes) {
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  }
  return btoa(binary);
}

export function base64ToBytes(value) {
  const binary = atob(value);
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

export async function deriveEncryptionKey(userId, password, salt) {
  if (!userId || !password || !salt) throw new Error('Não foi possível preparar a chave de criptografia.');
  const crypto = webCrypto();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    textEncoder.encode(password),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: base64ToBytes(salt),
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

function additionalData(userId, purpose = 'record') {
  return textEncoder.encode(`frutuoso:v${ENCRYPTED_PAYLOAD_VERSION}:${purpose}:${userId}`);
}

export function isEncryptedPayload(payload) {
  return payload?.__frutuoso_crypto === ENCRYPTED_PAYLOAD_VERSION;
}

export async function encryptPayload(payload, key, userId) {
  const crypto = webCrypto();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: additionalData(userId) },
    key,
    textEncoder.encode(JSON.stringify(payload))
  );
  return {
    __frutuoso_crypto: ENCRYPTED_PAYLOAD_VERSION,
    iv: bytesToBase64(iv),
    ciphertext: bytesToBase64(new Uint8Array(ciphertext)),
  };
}

export async function decryptPayload(payload, key, userId) {
  if (!isEncryptedPayload(payload)) return payload;
  try {
    const plaintext = await webCrypto().subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: base64ToBytes(payload.iv),
        additionalData: additionalData(userId),
      },
      key,
      base64ToBytes(payload.ciphertext)
    );
    return JSON.parse(textDecoder.decode(plaintext));
  } catch (error) {
    throw new Error('Não foi possível descriptografar os dados. Confira a senha da conta.', { cause: error });
  }
}

export async function encryptBlob(blob, key, userId) {
  const crypto = webCrypto();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = new Uint8Array(await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: additionalData(userId, 'file') },
    key,
    await blob.arrayBuffer()
  ));
  const encrypted = new Uint8Array(iv.length + ciphertext.length);
  encrypted.set(iv);
  encrypted.set(ciphertext, iv.length);
  return new Blob([encrypted], { type: 'application/octet-stream' });
}

export async function decryptBlob(blob, key, userId, contentType = 'application/octet-stream') {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  if (bytes.length <= 12) throw new Error('O arquivo criptografado está incompleto.');
  try {
    const plaintext = await webCrypto().subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: bytes.subarray(0, 12),
        additionalData: additionalData(userId, 'file'),
      },
      key,
      bytes.subarray(12)
    );
    return new Blob([plaintext], { type: contentType });
  } catch (error) {
    throw new Error('Não foi possível descriptografar o arquivo. Confira a senha da conta.', { cause: error });
  }
}
