import { getSupabaseClient } from './supabase.js';
import {
  bytesToBase64,
  decryptPayload,
  deriveEncryptionKey,
  encryptPayload,
} from './crypto.js';

const vaultCheck = (userId) => `frutuoso-vault-check-v1:${userId}`;
const vaultCacheKey = (userId) => `pf-vault:${userId}`;
let unlockedUserId = '';
let encryptionKey = null;

function readCachedVault(userId) {
  const cached = localStorage.getItem(vaultCacheKey(userId));
  if (!cached) return null;
  try {
    return JSON.parse(cached);
  } catch (error) {
    throw new Error('Os metadados locais de criptografia estão inválidos. Conecte-se para recuperá-los.', { cause: error });
  }
}

function cacheVault(userId, vault) {
  try {
    localStorage.setItem(vaultCacheKey(userId), JSON.stringify(vault));
  } catch (error) {
    console.warn('Não foi possível guardar o verificador de desbloqueio offline.', error);
  }
}

async function loadVault(supabase, userId) {
  const { data, error } = await supabase.from('app_vaults')
    .select('salt,key_check')
    .eq('user_id', userId)
    .maybeSingle();
  if (error) throw error;
  return data;
}

async function unlockExistingVault(userId, password, vault) {
  const key = await deriveEncryptionKey(userId, password, vault.salt);
  const check = await decryptPayload(vault.key_check, key, userId);
  if (check !== vaultCheck(userId)) {
    throw new Error('A senha da conta não corresponde à chave destes dados.');
  }
  encryptionKey = key;
  unlockedUserId = userId;
}

export async function unlockVault(userId, password) {
  let supabase;
  let existing;
  try {
    supabase = await getSupabaseClient();
    existing = await loadVault(supabase, userId);
  } catch (error) {
    existing = readCachedVault(userId);
    if (!existing) throw error;
  }
  existing ||= readCachedVault(userId);
  if (existing) {
    await unlockExistingVault(userId, password, existing);
    return;
  }

  const salt = bytesToBase64(globalThis.crypto.getRandomValues(new Uint8Array(16)));
  const key = await deriveEncryptionKey(userId, password, salt);
  const keyCheck = await encryptPayload(vaultCheck(userId), key, userId);
  const vault = { salt, key_check: keyCheck };
  if (!supabase) supabase = await getSupabaseClient();
  const { error } = await supabase.from('app_vaults').insert({
    user_id: userId,
    salt,
    key_check: keyCheck,
  });
  if (!error) {
    cacheVault(userId, vault);
    encryptionKey = key;
    unlockedUserId = userId;
    return;
  }
  if (error.code !== '23505') throw error;

  const createdByAnotherDevice = await loadVault(supabase, userId);
  if (!createdByAnotherDevice) throw error;
  cacheVault(userId, createdByAnotherDevice);
  await unlockExistingVault(userId, password, createdByAnotherDevice);
}

export function isVaultUnlocked(userId) {
  return Boolean(encryptionKey && unlockedUserId === userId);
}

export function getVaultKey(userId) {
  if (!isVaultUnlocked(userId)) {
    throw new Error('Desbloqueie os dados com a senha da sua conta antes de sincronizar.');
  }
  return encryptionKey;
}

export function clearVaultKey() {
  encryptionKey = null;
  unlockedUserId = '';
}
