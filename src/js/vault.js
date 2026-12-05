import { getSupabaseClient } from './supabase.js';
import {
  createEnvelopeVault,
  deriveEncryptionKey,
  openEnvelopeVault,
  rewrapEnvelopeVault,
  decryptPayload,
} from './crypto.js';

const vaultCacheKey = (userId) => `pf-vault:${userId}`;
const LEGACY_VAULT_CHECK_PREFIX = 'frutuoso-vault-check-v1:';
const VAULT_COLUMNS = 'user_id,salt,key_check,format,algorithm,kdf,kdf_iterations,password_salt,recovery_salt,wrapped_by_password,wrapped_by_recovery,key_check_v2,revision';
let unlockedUserId = '';
let encryptionKey = null;
let unlockGeneration = 0;

function readCachedVault(userId) {
  const cached = globalThis.localStorage?.getItem(vaultCacheKey(userId));
  if (!cached) return null;
  try {
    return JSON.parse(cached);
  } catch (error) {
    throw new Error('Os metadados locais de criptografia estão inválidos. Conecte-se para recuperá-los.', { cause: error });
  }
}

function cacheVault(userId, vault) {
  try {
    globalThis.localStorage?.setItem(vaultCacheKey(userId), JSON.stringify(vault));
  } catch {
    // O cache é opcional; não contém senha nem chave descriptografada.
  }
}

function cacheRow(row) {
  if (!row) return null;
  const {
    user_id,
    salt,
    key_check,
    format,
    algorithm,
    kdf,
    kdf_iterations,
    password_salt,
    recovery_salt,
    wrapped_by_password,
    wrapped_by_recovery,
    key_check_v2,
    revision,
  } = row;
  return {
    user_id,
    salt,
    key_check,
    format,
    algorithm,
    kdf,
    kdf_iterations,
    password_salt,
    recovery_salt,
    wrapped_by_password,
    wrapped_by_recovery,
    key_check_v2,
    revision,
  };
}

async function loadVault(supabase, userId) {
  const { data, error } = await supabase.from('app_vaults')
    .select(VAULT_COLUMNS)
    .eq('user_id', userId)
    .maybeSingle();
  if (error) throw error;
  return data;
}

export async function getVaultMetadata(userId) {
  try {
    const supabase = await getSupabaseClient();
    const row = await loadVault(supabase, userId);
    if (row) {
      cacheVault(userId, cacheRow(row));
      return row;
    }
    return readCachedVault(userId);
  } catch (error) {
    const cached = readCachedVault(userId);
    if (cached) return cached;
    throw error;
  }
}

export async function hasVault(userId) {
  return Boolean(await getVaultMetadata(userId));
}

function asEnvelope(vault) {
  return {
    format: vault.format,
    algorithm: vault.algorithm,
    kdf: vault.kdf,
    kdfIterations: vault.kdf_iterations,
    passwordSalt: vault.password_salt,
    recoverySalt: vault.recovery_salt,
    wrappedByPassword: vault.wrapped_by_password,
    wrappedByRecovery: vault.wrapped_by_recovery,
    keyCheck: vault.key_check_v2,
  };
}

function vaultRow(userId, envelope, revision = 1) {
  return {
    user_id: userId,
    // Keep legacy NOT NULL columns populated for databases not yet migrated.
    salt: envelope.passwordSalt,
    key_check: envelope.keyCheck,
    format: envelope.format,
    algorithm: envelope.algorithm,
    kdf: envelope.kdf,
    kdf_iterations: envelope.kdfIterations,
    password_salt: envelope.passwordSalt,
    recovery_salt: envelope.recoverySalt,
    wrapped_by_password: envelope.wrappedByPassword,
    wrapped_by_recovery: envelope.wrappedByRecovery,
    key_check_v2: envelope.keyCheck,
    revision,
  };
}

async function persistNewVault(userId, created, previousVault = null) {
  const supabase = await getSupabaseClient();
  const validatedKey = await openEnvelopeVault(userId, created.vault, created.recoverySecret, 'recovery');
  const row = vaultRow(userId, created.vault, (Number(previousVault?.revision) || 0) + 1);
  if (!previousVault) {
    const { data, error } = await supabase.from('app_vaults').insert(row).select(VAULT_COLUMNS).single();
    if (error) throw error;
    if (!data || data.format !== created.vault.format) throw new Error('O servidor não confirmou a persistência do novo cofre.');
    cacheVault(userId, cacheRow(data));
    return validatedKey;
  }

  const updateFields = { ...row };
  delete updateFields.user_id;
  delete updateFields.salt;
  delete updateFields.key_check;
  let query = supabase.from('app_vaults').update(updateFields).eq('user_id', userId);
  if (previousVault.format) {
    query = query.eq('format', previousVault.format);
    if (Number.isInteger(previousVault.revision)) query = query.eq('revision', previousVault.revision);
  } else {
    query = query.is('format', null);
  }
  const { data, error } = await query.select(VAULT_COLUMNS).maybeSingle();
  if (error) throw error;
  if (!data || data.format !== created.vault.format || data.revision !== row.revision) {
    throw new Error('O cofre mudou em outro dispositivo. Nenhuma nova credencial foi ativada.');
  }
  cacheVault(userId, cacheRow(data));
  return validatedKey;
}

export async function createVault(userId, vaultPassword) {
  if (!userId || !vaultPassword) throw new Error('Informe uma senha criptográfica para criar o cofre.');
  const current = await getVaultMetadata(userId);
  if (current) throw new Error('Este usuário já possui um cofre. Use desbloqueio ou recuperação.');
  const created = await createEnvelopeVault(userId, vaultPassword);
  const key = await persistNewVault(userId, created);
  activateVault(userId, key);
  return { recoverySecret: created.recoverySecret };
}

function activateVault(userId, key, generation = unlockGeneration) {
  if (generation !== unlockGeneration) throw new Error('O acesso foi encerrado antes do desbloqueio terminar.');
  encryptionKey = key;
  unlockedUserId = userId;
}

export async function unlockVault(userId, vaultPassword) {
  const generation = unlockGeneration;
  const vault = await getVaultMetadata(userId);
  if (!vault) throw new Error('Este usuário ainda não possui cofre. Configure uma senha criptográfica.');
  if (vault.format !== 'frutuoso-envelope-v2') {
    throw new Error('Este cofre legado precisa ser migrado antes do desbloqueio. Use a senha criptográfica antiga.');
  }
  const key = await openEnvelopeVault(userId, asEnvelope(vault), vaultPassword, 'password');
  activateVault(userId, key, generation);
  return true;
}

async function openLegacyVault(userId, legacyPassword, vault) {
  if (!vault?.salt || !vault?.key_check) throw new Error('Os metadados do cofre legado estão incompletos.');
  const key = await deriveEncryptionKey(userId, legacyPassword, vault.salt);
  const check = await decryptPayload(vault.key_check, key, userId);
  if (check !== `${LEGACY_VAULT_CHECK_PREFIX}${userId}`) {
    throw new Error('A senha criptográfica antiga não corresponde ao cofre.');
  }
  return key;
}

export async function migrateLegacyVault(userId, legacyPassword, newVaultPassword) {
  const generation = unlockGeneration;
  const vault = await getVaultMetadata(userId);
  if (!vault || vault.format) throw new Error('Não há cofre legado pendente de migração.');
  const key = await openLegacyVault(userId, legacyPassword, vault);
  const created = await createEnvelopeVault(userId, newVaultPassword, key);
  const validatedKey = await persistNewVault(userId, created, vault);
  activateVault(userId, validatedKey, generation);
  return { recoverySecret: created.recoverySecret };
}

export async function recoverVaultWithSecret(userId, recoverySecret, newVaultPassword) {
  const generation = unlockGeneration;
  const previous = await getVaultMetadata(userId);
  if (!previous?.format) throw new Error('Este cofre ainda não possui recuperação criptográfica independente.');
  const created = await rewrapEnvelopeVault(userId, asEnvelope(previous), recoverySecret, 'recovery', newVaultPassword);
  const validatedKey = await persistNewVault(userId, created, previous);
  activateVault(userId, validatedKey, generation);
  return { recoverySecret: created.recoverySecret };
}

export async function rotateRecoverySecret(userId, vaultPassword) {
  const generation = unlockGeneration;
  const previous = await getVaultMetadata(userId);
  if (!previous?.format) throw new Error('Este cofre não suporta rotação do segredo de recuperação.');
  const created = await rewrapEnvelopeVault(userId, asEnvelope(previous), vaultPassword, 'password', vaultPassword);
  const validatedKey = await persistNewVault(userId, created, previous);
  activateVault(userId, validatedKey, generation);
  return { recoverySecret: created.recoverySecret };
}

export function isVaultUnlocked(userId) {
  return Boolean(encryptionKey && unlockedUserId === userId);
}

export function getVaultKey(userId) {
  if (!isVaultUnlocked(userId)) {
    throw new Error('Desbloqueie o cofre com sua senha criptográfica antes de acessar estes dados.');
  }
  return encryptionKey;
}

export function clearVaultKey() {
  unlockGeneration += 1;
  encryptionKey = null;
  unlockedUserId = '';
}
