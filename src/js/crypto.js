const ENCRYPTED_PAYLOAD_VERSION = 2;
export const LEGACY_ENCRYPTED_PAYLOAD_VERSION = 1;
export const CRYPTO_FORMAT_VERSION = 'frutuoso-envelope-v2';
export const PBKDF2_ITERATIONS = 600000;
export const LEGACY_PBKDF2_ITERATIONS = 310000;
export const PBKDF2_SALT_BYTES = 16;
export const DEK_BYTES = 32;
export const RECOVERY_SECRET_BYTES = 32;
const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();
const FILE_MAGIC = textEncoder.encode('PFIM');
const FILE_VERSION = 2;

export function webCrypto() {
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
  if (typeof value !== 'string') throw new Error('O valor criptografado está incompleto.');
  if (value === '') return new Uint8Array();
  const normalized = value.replace(/-/g, '+').replace(/_/g, '/');
  if (!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(normalized)) {
    throw new Error('O envelope criptográfico é inválido.');
  }
  const binary = atob(normalized);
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
      iterations: LEGACY_PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    true,
    ['encrypt', 'decrypt']
  );
}

function additionalData(userId, purpose = 'record', collection = '', recordId = '') {
  return textEncoder.encode([
    'frutuoso',
    `v${ENCRYPTED_PAYLOAD_VERSION}`,
    String(userId),
    String(purpose),
    String(collection),
    String(recordId),
  ].join(':'));
}

export function isEncryptedPayload(payload) {
  return payload?.__frutuoso_crypto === ENCRYPTED_PAYLOAD_VERSION;
}

export async function encryptPayload(payload, key, userId, collection = '', recordId = '') {
  const crypto = webCrypto();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: additionalData(userId, 'record', collection, recordId) },
    key,
    textEncoder.encode(JSON.stringify(await serializeValue(payload)))
  );
  return {
    __frutuoso_crypto: ENCRYPTED_PAYLOAD_VERSION,
    format: CRYPTO_FORMAT_VERSION,
    iv: bytesToBase64(iv),
    ciphertext: bytesToBase64(new Uint8Array(ciphertext)),
  };
}

export async function decryptPayload(payload, key, userId, collection = '', recordId = '') {
  if (!payload || typeof payload !== 'object') return payload;
  if (payload.__frutuoso_crypto === LEGACY_ENCRYPTED_PAYLOAD_VERSION) {
    try {
      const plaintext = await webCrypto().subtle.decrypt(
        {
          name: 'AES-GCM',
          iv: base64ToBytes(payload.iv),
          additionalData: textEncoder.encode(`frutuoso:v1:record:${userId}`),
        },
        key,
        base64ToBytes(payload.ciphertext)
      );
      return deserializeValue(JSON.parse(textDecoder.decode(plaintext)));
    } catch (error) {
      throw new Error('Não foi possível descriptografar os dados legados. Confira a senha da conta.', { cause: error });
    }
  }
  if (!isEncryptedPayload(payload)) {
    if (payload.__frutuoso_crypto === undefined
      && !payload.format?.startsWith?.('frutuoso-')
      && !(typeof payload.iv === 'string' && typeof payload.ciphertext === 'string')) return payload;
    throw new Error('O formato criptográfico legado ou desconhecido não pode ser aberto.');
  }
  if (payload.format !== CRYPTO_FORMAT_VERSION) {
    throw new Error('A versão do envelope criptográfico não é compatível.');
  }
  if (base64ToBytes(payload.iv).length !== 12) {
    throw new Error('O vetor de inicialização do envelope é inválido.');
  }
  try {
    const plaintext = await webCrypto().subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: base64ToBytes(payload.iv),
        additionalData: additionalData(userId, 'record', collection, recordId),
      },
      key,
      base64ToBytes(payload.ciphertext)
    );
    return deserializeValue(JSON.parse(textDecoder.decode(plaintext)));
  } catch (error) {
    throw new Error('Não foi possível descriptografar os dados. Confira a senha da conta.', { cause: error });
  }
}

function fileAAD(metadata) {
  return textEncoder.encode([
    'frutuoso:file:v2',
    metadata.userId,
    metadata.collection,
    metadata.recordId,
    metadata.purpose,
    metadata.mimeType,
    metadata.fileName,
  ].join(':'));
}

export async function encryptBlob(blob, key, userId, context = {}) {
  if (!(blob instanceof Blob)) throw new TypeError('O arquivo deve ser um Blob ou File.');
  const crypto = webCrypto();
  const metadata = {
    userId: String(userId),
    collection: String(context.collection || ''),
    recordId: String(context.recordId || ''),
    purpose: String(context.purpose || 'file'),
    mimeType: blob.type || 'application/octet-stream',
    fileName: typeof File !== 'undefined' && blob instanceof File ? blob.name : String(context.fileName || ''),
    lastModified: typeof File !== 'undefined' && blob instanceof File ? blob.lastModified : Number(context.lastModified) || 0,
  };
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = new Uint8Array(await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: fileAAD(metadata) },
    key,
    await blob.arrayBuffer()
  ));
  const metadataBytes = textEncoder.encode(JSON.stringify(metadata));
  const encrypted = new Uint8Array(FILE_MAGIC.length + 1 + 4 + metadataBytes.length + iv.length + ciphertext.length);
  encrypted.set(FILE_MAGIC, 0);
  encrypted[FILE_MAGIC.length] = FILE_VERSION;
  new DataView(encrypted.buffer).setUint32(FILE_MAGIC.length + 1, metadataBytes.length);
  encrypted.set(metadataBytes, FILE_MAGIC.length + 5);
  encrypted.set(iv, FILE_MAGIC.length + 5 + metadataBytes.length);
  encrypted.set(ciphertext, FILE_MAGIC.length + 5 + metadataBytes.length + iv.length);
  return new Blob([encrypted], { type: 'application/octet-stream' });
}

export async function decryptBlob(blob, key, userId, contentType = 'application/octet-stream', context = {}) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  if (bytes.length <= 12) throw new Error('O arquivo criptografado está incompleto.');
  const hasMagic = FILE_MAGIC.every((byte, index) => bytes[index] === byte);
  if (hasMagic) {
    if (bytes[FILE_MAGIC.length] !== FILE_VERSION) throw new Error('A versão do arquivo criptografado não é suportada.');
    const metadataLength = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
      .getUint32(FILE_MAGIC.length + 1);
    const metadataStart = FILE_MAGIC.length + 5;
    const ivStart = metadataStart + metadataLength;
    if (!metadataLength || metadataLength > 4096 || ivStart + 12 + 16 > bytes.length) {
      throw new Error('O envelope do arquivo criptografado está inválido.');
    }
    let metadata;
    try {
      metadata = JSON.parse(textDecoder.decode(bytes.subarray(metadataStart, ivStart)));
    } catch (error) {
      throw new Error('Os metadados do arquivo criptografado estão inválidos.', { cause: error });
    }
    if (metadata.userId !== String(userId)
      || (context.collection !== undefined && metadata.collection !== String(context.collection))
      || (context.recordId !== undefined && metadata.recordId !== String(context.recordId))
      || (context.purpose !== undefined && metadata.purpose !== String(context.purpose))) {
      throw new Error('O arquivo pertence a outro usuário, registro ou finalidade.');
    }
    try {
      const plaintext = await webCrypto().subtle.decrypt(
        {
          name: 'AES-GCM',
          iv: bytes.subarray(ivStart, ivStart + 12),
          additionalData: fileAAD(metadata),
        },
        key,
        bytes.subarray(ivStart + 12)
      );
      const mimeType = metadata.mimeType || contentType;
      if (metadata.fileName && typeof File !== 'undefined') {
        return new File([plaintext], metadata.fileName, { type: mimeType, lastModified: metadata.lastModified || 0 });
      }
      return new Blob([plaintext], { type: mimeType });
    } catch (error) {
      throw new Error('Não foi possível descriptografar o arquivo. Confira a chave do cofre.', { cause: error });
    }
  }
  if (bytes[0] === FILE_MAGIC[0] && bytes[1] === FILE_MAGIC[1]
    && bytes[2] === FILE_MAGIC[2] && bytes[3] === FILE_MAGIC[3]) {
    throw new Error('A versão do arquivo criptografado não é suportada.');
  }
  try {
    const plaintext = await webCrypto().subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: bytes.subarray(0, 12),
        additionalData: textEncoder.encode(`frutuoso:v1:file:${userId}`),
      },
      key,
      bytes.subarray(12)
    );
    return new Blob([plaintext], { type: contentType });
  } catch (error) {
    throw new Error('Não foi possível descriptografar o arquivo legado. Ele pode estar corrompido.', { cause: error });
  }
}

async function serializeValue(value) {
  if (value instanceof Blob) {
    return {
      __frutuoso_value: typeof File !== 'undefined' && value instanceof File ? 'file' : 'blob',
      type: value.type,
      name: typeof File !== 'undefined' && value instanceof File ? value.name : '',
      lastModified: typeof File !== 'undefined' && value instanceof File ? value.lastModified : 0,
      data: bytesToBase64(new Uint8Array(await value.arrayBuffer())),
    };
  }
  if (value instanceof Date) return { __frutuoso_value: 'date', data: value.toISOString() };
  if (value instanceof ArrayBuffer) return { __frutuoso_value: 'array-buffer', data: bytesToBase64(new Uint8Array(value)) };
  if (ArrayBuffer.isView(value)) {
    return {
      __frutuoso_value: 'typed-array',
      type: value.constructor.name,
      data: bytesToBase64(new Uint8Array(value.buffer, value.byteOffset, value.byteLength)),
    };
  }
  if (Array.isArray(value)) return Promise.all(value.map(serializeValue));
  if (value && typeof value === 'object') {
    const entries = await Promise.all(Object.entries(value).map(async ([key, nested]) => [key, await serializeValue(nested)]));
    return Object.fromEntries(entries);
  }
  return value;
}

function deserializeValue(value) {
  if (Array.isArray(value)) return value.map(deserializeValue);
  if (!value || typeof value !== 'object') return value;
  if (value.__frutuoso_value === 'date') return new Date(value.data);
  if (value.__frutuoso_value === 'array-buffer') return base64ToBytes(value.data).buffer;
  if (value.__frutuoso_value === 'typed-array') {
    const bytes = base64ToBytes(value.data);
    const constructor = globalThis[value.type];
    if (typeof constructor !== 'function' || !constructor.BYTES_PER_ELEMENT) {
      throw new Error('O tipo de dado criptografado não é suportado.');
    }
    return new constructor(bytes.buffer, bytes.byteOffset, bytes.byteLength / constructor.BYTES_PER_ELEMENT);
  }
  if (value.__frutuoso_value === 'blob' || value.__frutuoso_value === 'file') {
    const bytes = base64ToBytes(value.data);
    if (value.__frutuoso_value === 'file' && typeof File !== 'undefined') {
      return new File([bytes], value.name, { type: value.type, lastModified: value.lastModified });
    }
    return new Blob([bytes], { type: value.type });
  }
  return Object.fromEntries(Object.entries(value).map(([key, nested]) => [key, deserializeValue(nested)]));
}

async function deriveBackupKey(password, salt) {
  if (typeof password !== 'string' || password.length < 12) {
    throw new Error('Use uma senha de backup com pelo menos 12 caracteres.');
  }
  const material = await webCrypto().subtle.importKey('raw', textEncoder.encode(password), 'PBKDF2', false, ['deriveKey']);
  return webCrypto().subtle.deriveKey({
    name: 'PBKDF2',
    salt,
    iterations: PBKDF2_ITERATIONS,
    hash: 'SHA-256',
  }, material, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

export async function encryptBackup(data, password) {
  const crypto = webCrypto();
  const salt = crypto.getRandomValues(new Uint8Array(PBKDF2_SALT_BYTES));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveBackupKey(password, salt);
  const plaintext = textEncoder.encode(JSON.stringify(await serializeValue(data)));
  const ciphertext = await crypto.subtle.encrypt({
    name: 'AES-GCM',
    iv,
    additionalData: textEncoder.encode('frutuoso:encrypted-backup:v1'),
  }, key, plaintext);
  return {
    format: 'frutuoso-encrypted-backup-v1',
    kdf: 'PBKDF2-SHA-256',
    iterations: PBKDF2_ITERATIONS,
    salt: bytesToBase64(salt),
    iv: bytesToBase64(iv),
    ciphertext: bytesToBase64(new Uint8Array(ciphertext)),
  };
}

export async function decryptBackup(backup, password) {
  if (backup?.format !== 'frutuoso-encrypted-backup-v1'
    || backup.kdf !== 'PBKDF2-SHA-256'
    || backup.iterations !== PBKDF2_ITERATIONS
    || base64ToBytes(backup.iv).length !== 12
    || base64ToBytes(backup.salt).length !== PBKDF2_SALT_BYTES) {
    throw new Error('O formato do backup criptografado não é suportado ou está inválido.');
  }
  try {
    const key = await deriveBackupKey(password, base64ToBytes(backup.salt));
    const plaintext = await webCrypto().subtle.decrypt({
      name: 'AES-GCM',
      iv: base64ToBytes(backup.iv),
      additionalData: textEncoder.encode('frutuoso:encrypted-backup:v1'),
    }, key, base64ToBytes(backup.ciphertext));
    return deserializeValue(JSON.parse(textDecoder.decode(plaintext)));
  } catch (error) {
    throw new Error('Não foi possível abrir o backup. Confira a senha e a integridade do arquivo.', { cause: error });
  }
}

function envelopeAAD(userId, purpose) {
  return textEncoder.encode(`frutuoso-envelope-v2:${purpose}:${userId}`);
}

async function derivePasswordKEK(userId, password, salt) {
  if (!userId || !password || !salt) throw new Error('Os parâmetros da chave não são válidos.');
  const crypto = webCrypto();
  const material = await crypto.subtle.importKey(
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
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

async function deriveRecoveryKEK(userId, recoverySecret, salt) {
  const secret = typeof recoverySecret === 'string'
    ? base64ToBytes(recoverySecret)
    : recoverySecret;
  if (!secret || secret.length < 32) throw new Error('O segredo de recuperação é inválido.');
  const crypto = webCrypto();
  const material = await crypto.subtle.importKey('raw', secret, 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({
    name: 'PBKDF2',
    salt: base64ToBytes(salt),
    iterations: PBKDF2_ITERATIONS,
    hash: 'SHA-256',
  }, material, 256);
  return crypto.subtle.importKey('raw', bits, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

async function wrapKey(dek, wrappingKey, userId, purpose) {
  const crypto = webCrypto();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: envelopeAAD(userId, purpose) },
    wrappingKey,
    dek
  );
  return { iv: bytesToBase64(iv), ciphertext: bytesToBase64(new Uint8Array(ciphertext)) };
}

async function unwrapKeyBytes(envelope, wrappingKey, userId, purpose) {
  if (!envelope?.iv || !envelope?.ciphertext) throw new Error('O envelope da chave está incompleto.');
  if (base64ToBytes(envelope.iv).length !== 12) throw new Error('O IV da chave é inválido.');
  try {
    const raw = await webCrypto().subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: base64ToBytes(envelope.iv),
        additionalData: envelopeAAD(userId, purpose),
      },
      wrappingKey,
      base64ToBytes(envelope.ciphertext)
    );
    if (raw.byteLength !== DEK_BYTES) throw new Error('A chave descriptografada tem tamanho inválido.');
    return new Uint8Array(raw);
  } catch (error) {
    throw new Error('Não foi possível abrir o cofre. Confira o segredo utilizado.', { cause: error });
  }
}

async function unwrapKey(envelope, wrappingKey, userId, purpose) {
  const raw = await unwrapKeyBytes(envelope, wrappingKey, userId, purpose);
  try {
    return await webCrypto().subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
  } finally {
    raw.fill(0);
  }
}

export function generateRecoverySecret() {
  return bytesToBase64(webCrypto().getRandomValues(new Uint8Array(RECOVERY_SECRET_BYTES)));
}

export async function createEnvelopeVault(userId, password, existingDEK = null) {
  const crypto = webCrypto();
  const passwordSalt = bytesToBase64(crypto.getRandomValues(new Uint8Array(PBKDF2_SALT_BYTES)));
  const recoverySalt = bytesToBase64(crypto.getRandomValues(new Uint8Array(PBKDF2_SALT_BYTES)));
  const recoverySecret = generateRecoverySecret();
  const dek = existingDEK instanceof Uint8Array
    ? new Uint8Array(existingDEK)
    : existingDEK
      ? new Uint8Array(await crypto.subtle.exportKey('raw', existingDEK))
      : crypto.getRandomValues(new Uint8Array(DEK_BYTES));
  try {
    const passwordKEK = await derivePasswordKEK(userId, password, passwordSalt);
    const recoveryKEK = await deriveRecoveryKEK(userId, recoverySecret, recoverySalt);
    const wrappedByPassword = await wrapKey(dek, passwordKEK, userId, 'password');
    const wrappedByRecovery = await wrapKey(dek, recoveryKEK, userId, 'recovery');
    const keyCheck = await encryptPayload('frutuoso-vault-v2', await unwrapKey(wrappedByPassword, passwordKEK, userId, 'password'), userId);
    return {
      userId,
      recoverySecret,
      vault: {
        format: 'frutuoso-envelope-v2',
        algorithm: 'AES-256-GCM',
        kdf: 'PBKDF2-SHA-256',
        kdfIterations: PBKDF2_ITERATIONS,
        passwordSalt,
        recoverySalt,
        wrappedByPassword,
        wrappedByRecovery,
        keyCheck,
      },
    };
  } finally {
    dek.fill(0);
  }
}

export async function rewrapEnvelopeVault(userId, vault, secret, secretType, newPassword) {
  if (secretType !== 'password' && secretType !== 'recovery') {
    throw new Error('O método de recuperação do cofre não é suportado.');
  }
  if (vault?.format !== CRYPTO_FORMAT_VERSION
    || vault.kdf !== 'PBKDF2-SHA-256'
    || vault.kdfIterations !== PBKDF2_ITERATIONS) {
    throw new Error('O formato ou os parâmetros do cofre não são compatíveis.');
  }
  const salt = secretType === 'recovery' ? vault.recoverySalt : vault.passwordSalt;
  const wrappingKey = secretType === 'recovery'
    ? await deriveRecoveryKEK(userId, secret, salt)
    : await derivePasswordKEK(userId, secret, salt);
  const wrappedDEK = secretType === 'recovery' ? vault.wrappedByRecovery : vault.wrappedByPassword;
  const rawDEK = await unwrapKeyBytes(wrappedDEK, wrappingKey, userId, secretType);
  try {
    const created = await createEnvelopeVault(userId, newPassword, rawDEK);
    const key = await openEnvelopeVault(userId, created.vault, newPassword, 'password');
    return { ...created, key };
  } finally {
    rawDEK.fill(0);
  }
}

export async function openEnvelopeVault(userId, vault, secret, secretType = 'password') {
  if (vault?.format !== 'frutuoso-envelope-v2') throw new Error('O formato do cofre não é suportado.');
  if (vault.kdf !== 'PBKDF2-SHA-256' || vault.kdfIterations !== PBKDF2_ITERATIONS) {
    throw new Error('Os parâmetros criptográficos do cofre não são compatíveis.');
  }
  const wrappingKey = secretType === 'recovery'
    ? await deriveRecoveryKEK(userId, secret, vault.recoverySalt)
    : await derivePasswordKEK(userId, secret, vault.passwordSalt);
  const envelope = secretType === 'recovery' ? vault.wrappedByRecovery : vault.wrappedByPassword;
  const dek = await unwrapKey(envelope, wrappingKey, userId, secretType);
  const check = await decryptPayload(vault.keyCheck, dek, userId);
  if (check !== 'frutuoso-vault-v2') throw new Error('O cofre não passou na validação de integridade.');
  return dek;
}
