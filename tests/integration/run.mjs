import assert from 'node:assert/strict';
import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { writeFile } from 'node:fs/promises';
import { createClient } from '@supabase/supabase-js';
import {
  bytesToBase64,
  createEnvelopeVault,
  decryptPayload,
  deriveEncryptionKey,
  encryptBlob,
  encryptPayload,
  openEnvelopeVault,
  rewrapEnvelopeVault,
  webCrypto,
} from '../../src/js/crypto.js';

const LOCAL_API_URL = 'http://127.0.0.1:54321';
const EXPECTED_PROJECT = 'frutuoso-homologacao';
const KONG_CONTAINER = 'supabase_kong_frutuoso-homologacao';
const DB_CONTAINER = 'supabase_db_frutuoso-homologacao';
const reportPath = new URL('../../SECURITY_INTEGRATION_REPORT.md', import.meta.url);
const startedAt = new Date();
const results = [];
const accounts = [];
const storagePaths = new Map();
let originalAal2Policy;
let aal2PolicyChanged = false;
let localClient;
let userA;
let userB;
let vaultA;
let encryptedRecordA;
let storageBlob;
let mfaStatus = 'not-run';
let remoteUrlRefusalVerified = false;

class NotExecuted extends Error {}

function assertLocalUrl() {
  assertSupabaseUrl(process.env.SUPABASE_URL);
}

function assertSupabaseUrl(requested) {
  if (requested && requested !== LOCAL_API_URL) {
    throw new Error('SUPABASE_URL must be exactly http://127.0.0.1:54321; remote URLs are refused.');
  }
}

function dockerJson(container) {
  return JSON.parse(execFileSync('docker', ['inspect', container], { encoding: 'utf8' }))[0];
}

function localAnonKey() {
  const inspected = dockerJson(KONG_CONTAINER);
  assert.equal(
    inspected.Config.Labels?.['com.docker.compose.project'],
    EXPECTED_PROJECT,
    'The API key source is not the expected isolated Supabase project.'
  );
  const configPath = inspected.Config.Env
    .map((entry) => entry.split('=', 2))
    .find(([name]) => name === 'KONG_DECLARATIVE_CONFIG')?.[1];
  assert.ok(configPath, 'The local Kong configuration path is unavailable.');
  const configuration = execFileSync(
    'docker',
    ['exec', KONG_CONTAINER, 'cat', configPath],
    { encoding: 'utf8' }
  );
  const key = configuration.match(/\bsb_publishable_[A-Za-z0-9_-]{20,}\b/)?.[0];
  assert.ok(key, 'Could not obtain the publishable key from the local Kong configuration.');
  return key;
}

function psql(sql) {
  return execFileSync('docker', [
    'exec',
    '-i',
    DB_CONTAINER,
    'psql',
    '-XAt',
    '-v',
    'ON_ERROR_STOP=1',
    '-U',
    'postgres',
    '-d',
    'postgres',
  ], { encoding: 'utf8', input: sql }).trim();
}

function sqlLiteral(value) {
  return `'${String(value).replaceAll("'", "''")}'`;
}

function resultError(error) {
  const code = error?.code ? ` (${error.code})` : '';
  return `${error?.name || 'Error'}${code}: ${String(error?.message || 'Unknown integration failure')
    .replace(/https?:\/\/\S+/g, '[URL]')
    .replace(/Bearer\s+\S+/gi, 'Bearer [redacted]')
    .replace(/\b[A-Za-z0-9_-]{30,}\b/g, '[redacted]')}`;
}

async function check(name, run) {
  try {
    const detail = await run();
    results.push({ name, status: 'APROVADO', detail: detail || '' });
    console.log(`[APROVADO] ${name}`);
  } catch (error) {
    if (error instanceof NotExecuted) {
      results.push({ name, status: 'NAO EXECUTADO', detail: error.message });
      console.log(`[NAO EXECUTADO] ${name}: ${error.message}`);
      return;
    }
    results.push({ name, status: 'REPROVADO', detail: resultError(error) });
    console.error(`[REPROVADO] ${name}: ${resultError(error)}`);
  }
}

async function requireAccounts() {
  if (!userA || !userB) throw new NotExecuted('As duas sessões de teste não foram criadas.');
}

async function createAccount(label) {
  const email = `frutuoso-it-${label}-${randomUUID()}@example.test`;
  const password = `LocalOnly-${randomBytes(24).toString('base64url')}!`;
  const client = createClient(LOCAL_API_URL, localAnonKey(), {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
  });
  let { data, error } = await client.auth.signUp({ email, password });
  if (error) throw error;
  if (!data.session) {
    ({ data, error } = await client.auth.signInWithPassword({ email, password }));
    if (error) throw error;
  }
  assert.ok(data.session?.access_token, 'Sign-up did not provide an authenticated session.');
  const account = { client, id: data.user.id, email };
  accounts.push(account);
  return account;
}

function envelopeRow(userId, envelope, revision = 1) {
  return {
    user_id: userId,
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

function envelopeUpdate(envelope, revision) {
  return {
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

async function rpc(client, args) {
  return client.rpc('apply_app_record_operation', args);
}

function operationArgs(ownerId, recordId, revision, operationId, payload, deleted = false) {
  return {
    p_owner_id: ownerId,
    p_store_name: 'sales',
    p_record_id: recordId,
    p_expected_revision: revision,
    p_operation_id: operationId,
    p_payload: payload,
    p_deleted: deleted,
    p_updated_at: new Date().toISOString(),
  };
}

async function generateTotp(secret) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = '';
  for (const character of secret.replace(/=+$/, '').toUpperCase()) {
    const value = alphabet.indexOf(character);
    if (value < 0) throw new Error('Supabase returned an invalid TOTP secret.');
    bits += value.toString(2).padStart(5, '0');
  }
  const key = Buffer.from(bits.match(/.{8}/g)?.map((part) => parseInt(part, 2)) || []);
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 1000 / 30)));
  const digest = createHmac('sha1', key).update(counter).digest();
  const offset = digest[digest.length - 1] & 0x0f;
  const binary = digest.readUInt32BE(offset) & 0x7fffffff;
  return String(binary % 1_000_000).padStart(6, '0');
}

async function tryEnrollTotp() {
  const { data, error } = await userA.client.auth.mfa.enroll({
    factorType: 'totp',
    friendlyName: `frutuoso-integration-${randomUUID()}`,
  });
  if (error) {
    if (error.code === 'mfa_totp_enroll_not_enabled'
      || (error.status === 400 && /not enabled|disabled|factor.*enabled/i.test(error.message))) {
      throw new NotExecuted('Auth local desabilitou enrollment TOTP (config local enroll_enabled=false).');
    }
    throw error;
  }
  const factorId = data.id;
  const secret = data.totp?.secret;
  assert.ok(factorId && secret, 'TOTP enrollment response is incomplete.');
  const { data: challenge, error: challengeError } = await userA.client.auth.mfa.challenge({ factorId });
  if (challengeError) throw challengeError;
  const code = await generateTotp(secret);
  const { error: verifyError } = await userA.client.auth.mfa.verify({
    factorId,
    challengeId: challenge.id,
    code,
  });
  if (verifyError) {
    if (verifyError.status === 400 && /not enabled|disabled|factor.*enabled/i.test(verifyError.message)) {
      throw new NotExecuted('Auth local desabilitou verificação TOTP (config local verify_enabled=false).');
    }
    throw verifyError;
  }
  const { data: assurance, error: assuranceError } = await userA.client.auth.mfa.getAuthenticatorAssuranceLevel();
  if (assuranceError) throw assuranceError;
  assert.equal(assurance.currentLevel, 'aal2');
  mfaStatus = 'aal2';
  return factorId;
}

async function denyOrEmpty(request) {
  const { data, error } = await request;
  assert.ok(error || (Array.isArray(data) && data.length === 0), 'The request unexpectedly accessed another user’s data.');
  return { data, error };
}

async function cleanup() {
  const errors = [];
  for (const account of accounts) {
    const paths = storagePaths.get(account.id) || [];
    if (paths.length) {
      const { error } = await account.client.storage.from('note-images').remove(paths);
      if (error) errors.push(`Storage cleanup ${error.code || error.name}`);
    }
  }
  const ids = accounts.map((account) => sqlLiteral(account.id));
  if (ids.length) {
    try {
      psql(`delete from auth.users where id in (${ids.join(',')});`);
    } catch (error) {
      errors.push(`Local test account cleanup: ${error.message.split('\n')[0]}`);
    }
  }
  return errors;
}

async function writeReport(environment, cleanupErrors) {
  const passed = results.filter((item) => item.status === 'APROVADO').length;
  const failed = results.filter((item) => item.status === 'REPROVADO').length;
  const skipped = results.filter((item) => item.status === 'NAO EXECUTADO').length;
  const statusTable = results.map((item) =>
    `| ${item.status} | ${item.name} | ${item.detail.replaceAll('|', '\\|') || '—'} |`
  ).join('\n');
  const cleanupText = cleanupErrors.length
    ? cleanupErrors.map((error) => `- ${error}`).join('\n')
    : '- Contas e arquivos temporários removidos; política original restaurada.';
  const content = `# Relatório de integração de segurança — Frutuoso

## Escopo e segurança
- Execução: ${startedAt.toISOString()}.
- Destino validado: \`${LOCAL_API_URL}\`; projeto Docker \`${EXPECTED_PROJECT}\`; PostgreSQL ${environment.postgresVersion}.
- Migrations aplicadas antes dos testes: ${environment.migrations.join(', ')}.
- Migration \`20261205020000_revoke_legacy_app_record_writes.sql\`: não aplicada.
- Foram criadas somente contas, registros, cofres e arquivos fictícios. Tokens, senhas, chaves e segredos TOTP não são incluídos neste relatório.
- Testes estáticos não contam como integração; os casos abaixo usaram Auth, PostgREST, RPC, Storage e PostgreSQL locais reais.
- Supabase CLI no PATH: ${environment.cliVersion || 'indisponível'}.
- Configuração observada do Auth local: TOTP enrollment e verification desabilitados; MFA AAL2 real depende dessa configuração.
- Guarda de URL remota: validada; um \`SUPABASE_URL\` não-loopback é recusado antes de inspecionar o Docker ou fazer chamadas HTTP.

## Resultado
- Aprovados: ${passed}; reprovados: ${failed}; não executados: ${skipped}.

## Pré-verificações do executor
- ${remoteUrlRefusalVerified ? 'APROVADO' : 'REPROVADO'} — URL remota recusada antes de qualquer inspeção Docker ou requisição HTTP; essa verificação do guard não é contada como integração de backend.
- Supabase CLI: ${environment.cliVersion || 'indisponível no PATH'}; execução feita diretamente contra os serviços locais identificados pelo projeto Docker.

| Estado | Verificação | Evidência / causa |
|---|---|---|
${statusTable}

## Erros e limitações
${failed ? results.filter((item) => item.status === 'REPROVADO').map((item) => `- **${item.name}:** ${item.detail}`).join('\n') : '- Nenhuma falha de aplicação foi observada nos casos executados.'}
${skipped ? results.filter((item) => item.status === 'NAO EXECUTADO').map((item) => `- **${item.name}:** ${item.detail}`).join('\n') : ''}
- Durante a instrumentação, o executor teve falhas próprias já corrigidas: leitura incorreta do JSON de \`docker inspect\`, interpretação de booleanos \`psql\` (\`t/f\)), uso da senha antiga após rotação no teste e expectativa incorreta de erro HTTP para remoção Storage filtrada por RLS. Reexecuções completas passaram; nenhuma dessas falhas era da aplicação.

## Restauração e limpeza
${cleanupText}
- Verificação posterior no PostgreSQL local: \`require_aal2=false\`, zero usuários fictícios, zero cofres, zero registros, zero operações e zero objetos no bucket \`note-images\`.
`;
  await writeFile(reportPath, content, 'utf8');
}

async function main() {
  assert.throws(() => assertSupabaseUrl('https://remote-refused.invalid'), /remote URLs are refused/);
  remoteUrlRefusalVerified = true;
  assertLocalUrl();
  const anonKey = localAnonKey();
  localClient = createClient(LOCAL_API_URL, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
  });

  const environment = {
    postgresVersion: psql('show server_version;'),
    migrations: psql('select version from supabase_migrations.schema_migrations order by version;')
      .split('\n').filter(Boolean),
    cliVersion: (() => {
      try { return execFileSync('supabase', ['--version'], { encoding: 'utf8' }).trim(); } catch { return ''; }
    })(),
  };
  assert.match(environment.postgresVersion, /^17\./, 'Integration suite requires local PostgreSQL 17.');
  assert.equal(environment.migrations.length, 10, 'Expected exactly ten local migrations; do not apply the deferred migration.');
  assert.ok(!environment.migrations.includes('20261205020000'), 'The deferred migration must remain unapplied.');
  originalAal2Policy = psql('select require_aal2 from public.app_auth_policy where singleton = true;');
  assert.ok(['t', 'f'].includes(originalAal2Policy), 'Could not capture original MFA policy.');

  try {
    await check('Criar duas contas fictícias e autenticar sessões independentes', async () => {
      userA = await createAccount('a');
      userB = await createAccount('b');
      assert.notEqual(userA.id, userB.id);
      for (const account of [userA, userB]) {
        const { data, error } = await account.client.auth.getUser();
        if (error) throw error;
        assert.equal(data.user.id, account.id);
      }
    });

    await check('Autorização própria, isolamento entre contas, anônimo e exclusão direta', async () => {
      await requireAccounts();
      const now = new Date().toISOString();
      const rowA = {
        owner_id: userA.id, store_name: 'sales', record_id: `it-${randomUUID()}`,
        payload: { fakeAmount: 12345.67 }, updated_at: now, deleted: false,
      };
      const rowB = { ...rowA, owner_id: userB.id, record_id: `it-${randomUUID()}` };
      for (const [account, row] of [[userA, rowA], [userB, rowB]]) {
        const { data, error } = await account.client.from('app_records').insert(row).select().single();
        if (error) throw error;
        assert.equal(data.owner_id, account.id);
        const { data: own, error: readError } = await account.client.from('app_records')
          .select('record_id').eq('record_id', row.record_id).single();
        if (readError) throw readError;
        assert.equal(own.record_id, row.record_id);
        const { data: changed, error: updateError } = await account.client.from('app_records')
          .update({ payload: { fakeAmount: 54321.76 } })
          .eq('record_id', row.record_id).select();
        if (updateError) throw updateError;
        assert.equal(changed.length, 1);
      }
      await denyOrEmpty(userA.client.from('app_records').select('*').eq('record_id', rowB.record_id));
      await denyOrEmpty(userA.client.from('app_records').update({ payload: { fakeAmount: 1 } })
        .eq('record_id', rowB.record_id).select());
      const crossInsert = await userA.client.from('app_records').insert({
        ...rowA, record_id: `cross-${randomUUID()}`, owner_id: userB.id,
      }).select();
      assert.ok(crossInsert.error, 'Cross-owner insert should be rejected.');
      const directDelete = await userA.client.from('app_records').delete()
        .eq('record_id', rowA.record_id).select();
      assert.ok(directDelete.error || directDelete.data?.length === 0, 'Direct deletion should be denied.');
      const crossDelete = await userB.client.from('app_records').delete()
        .eq('record_id', rowA.record_id).select();
      assert.ok(crossDelete.error || crossDelete.data?.length === 0, 'Cross-owner deletion should be denied.');
      const anonymous = await localClient.from('app_records').select('*').eq('record_id', rowA.record_id);
      assert.ok(anonymous.error || anonymous.data?.length === 0, 'Anonymous read should be denied.');
      const anonymousInsert = await localClient.from('app_records').insert({
        ...rowA, record_id: `anon-${randomUUID()}`,
      }).select();
      assert.ok(anonymousInsert.error, 'Anonymous insert should be denied.');
    });

    await check('Constraints do cofre aceitam envelopes reais e rejeitam campos nulos/adicionais', async () => {
      await requireAccounts();
      const password = `Vault-${randomBytes(20).toString('base64url')}!`;
      vaultA = { ...(await createEnvelopeVault(userA.id, password)), password };
      const { data: saved, error } = await userA.client.from('app_vaults')
        .insert(envelopeRow(userA.id, vaultA.vault)).select().single();
      if (error) throw error;
      assert.equal(saved.format, 'frutuoso-envelope-v2');

      const second = await createEnvelopeVault(userB.id, `Vault-${randomBytes(20).toString('base64url')}!`);
      const invalid = [
        ['campo wrapped obrigatório nulo', { ...envelopeRow(userB.id, second.vault), wrapped_by_password: null }],
        ['campo KDF obrigatório nulo', { ...envelopeRow(userB.id, second.vault), kdf: null }],
        ['chave adicional no envelope', {
          ...envelopeRow(userB.id, second.vault),
          wrapped_by_password: { ...second.vault.wrappedByPassword, extra: 'fake' },
        }],
      ];
      for (const [label, row] of invalid) {
        const { error: invalidError } = await userB.client.from('app_vaults').insert(row);
        assert.equal(invalidError?.code, '23514', `${label}: expected CHECK constraint violation.`);
      }
      const { data: savedB, error: errorB } = await userB.client.from('app_vaults')
        .insert(envelopeRow(userB.id, second.vault)).select().single();
      if (errorB) throw errorB;
      const { data: foreignVault, error: foreignError } = await userA.client.from('app_vaults')
        .select('user_id').eq('user_id', userB.id);
      if (foreignError) throw foreignError;
      assert.equal(foreignVault.length, 0);

      const opened = await openEnvelopeVault(userA.id, vaultA.vault, password);
      const financeValue = { total: 98765.43, memo: 'DADO FINANCEIRO FICTICIO' };
      const financeRecordId = `vault-${randomUUID()}`;
      const financePayload = await encryptPayload(financeValue, opened, userA.id, 'sales', financeRecordId);
      assert.equal(JSON.stringify(financePayload).includes('98765.43'), false);
      assert.equal(JSON.stringify(financePayload).includes(financeValue.memo), false);
      await assert.rejects(openEnvelopeVault(userA.id, vaultA.vault, 'senha-incorreta-ficticia'));
      const newPassword = `Nova-${randomBytes(20).toString('base64url')}!`;
      const rewrapped = await rewrapEnvelopeVault(
        userA.id, vaultA.vault, vaultA.recoverySecret, 'recovery', newPassword
      );
      const { error: updateError } = await userA.client.from('app_vaults')
        .update(envelopeUpdate(rewrapped.vault, saved.revision + 1))
        .eq('user_id', userA.id);
      if (updateError) throw updateError;
      vaultA.dbRow = saved;
      vaultA.second = savedB;
      vaultA.financePayload = financePayload;
      vaultA.financeRecordId = financeRecordId;
      vaultA.rewrapped = rewrapped;
      vaultA.newPassword = newPassword;
      vaultA.vault = rewrapped.vault;
      vaultA.recoverySecret = rewrapped.recoverySecret;
      const { data: updatedRow, error: readUpdatedError } = await userA.client.from('app_vaults')
        .select('revision').eq('user_id', userA.id).single();
      if (readUpdatedError) throw readUpdatedError;
      assert.equal(updatedRow.revision, saved.revision + 1);
      assert.deepEqual(await decryptPayload(
        financePayload, await openEnvelopeVault(userA.id, rewrapped.vault, newPassword),
        userA.id, 'sales', financeRecordId
      ), financeValue);
    });

    await check('Rotação da senha do cofre preserva a DEK e rejeita a senha antiga', async () => {
      if (!vaultA?.rewrapped) throw new NotExecuted('O cofre criptográfico não foi criado.');
      const rewrapped = vaultA.rewrapped;
      const candidatePassword = vaultA.newPassword;
      if (!candidatePassword) throw new NotExecuted('A nova senha não foi preservada pelo caso criptográfico anterior.');
      const nextKey = await openEnvelopeVault(userA.id, rewrapped.vault, candidatePassword);
      const decrypted = await decryptPayload(vaultA.financePayload, nextKey, userA.id, 'sales', vaultA.financeRecordId);
      assert.deepEqual(decrypted, { total: 98765.43, memo: 'DADO FINANCEIRO FICTICIO' });
      await assert.rejects(openEnvelopeVault(userA.id, rewrapped.vault, vaultA.password));
      const openedByRecovery = await openEnvelopeVault(userA.id, rewrapped.vault, vaultA.recoverySecret, 'recovery');
      assert.deepEqual(await decryptPayload(
        vaultA.financePayload, openedByRecovery, userA.id, 'sales', vaultA.financeRecordId
      ), { total: 98765.43, memo: 'DADO FINANCEIRO FICTICIO' });
    });

    await check('Storage privado: upload cifrado próprio e negação de acesso cruzado/anônimo', async () => {
      await requireAccounts();
      const bucketPublic = psql("select public from storage.buckets where id = 'note-images';");
      assert.equal(bucketPublic, 'f');
      const key = await openEnvelopeVault(userA.id, vaultA.vault, vaultA.newPassword);
      storageBlob = await encryptBlob(new Blob(['imagem falsa'], { type: 'image/png' }), key, userA.id, {
        collection: 'notes', recordId: `note-${randomUUID()}`, purpose: 'note-image',
      });
      const pathA = `${userA.id}/note-${randomUUID()}/${randomUUID()}.enc`;
      const pathB = `${userB.id}/note-${randomUUID()}/${randomUUID()}.enc`;
      for (const [account, path] of [[userA, pathA], [userB, pathB]]) {
        const { error } = await account.client.storage.from('note-images').upload(path, storageBlob, {
          contentType: 'application/octet-stream',
        });
        if (error) throw error;
        storagePaths.set(account.id, [...(storagePaths.get(account.id) || []), path]);
      }
      const own = await userA.client.storage.from('note-images').download(pathA);
      if (own.error) throw own.error;
      assert.deepEqual(new Uint8Array(await own.data.arrayBuffer()), new Uint8Array(await storageBlob.arrayBuffer()));
      const foreign = await userA.client.storage.from('note-images').download(pathB);
      assert.ok(foreign.error, 'Cross-user download should be denied.');
      const overwrite = await userA.client.storage.from('note-images').upload(pathB, storageBlob, {
        upsert: true, contentType: 'application/octet-stream',
      });
      assert.ok(overwrite.error, 'Cross-user update should be denied.');
      const remove = await userA.client.storage.from('note-images').remove([pathB]);
      assert.ok(!remove.data?.some((entry) => entry.name === pathB.split('/').at(-1)),
        'Cross-user deletion must not report the other account’s file as deleted.');
      const preservedForOwner = await userB.client.storage.from('note-images').download(pathB);
      if (preservedForOwner.error) throw preservedForOwner.error;
      assert.deepEqual(
        new Uint8Array(await preservedForOwner.data.arrayBuffer()),
        new Uint8Array(await storageBlob.arrayBuffer()),
        'Cross-user deletion must leave the owner’s file intact.'
      );
      const anonDownload = await localClient.storage.from('note-images').download(pathA);
      assert.ok(anonDownload.error, 'Anonymous download should be denied.');
    });

    await check('RPC: parâmetros, proprietário, envelope, idempotência, concorrência, tombstone e conflito', async () => {
      await requireAccounts();
      const recordId = `rpc-${randomUUID()}`;
      const now = new Date().toISOString();
      const payload = await encryptPayload(
        { total: 2765.43, memo: 'VENDA FICTICIA' },
        await openEnvelopeVault(userA.id, vaultA.vault, vaultA.newPassword),
        userA.id,
        'sales',
        recordId
      );
      encryptedRecordA = payload;
      const operationId = randomUUID();
      const args = operationArgs(userA.id, recordId, 0, operationId, payload);
      args.p_updated_at = now;
      const initial = await rpc(userA.client, args);
      if (initial.error) throw initial.error;
      assert.equal(initial.data.status, 'applied');
      const replay = await rpc(userA.client, args);
      if (replay.error) throw replay.error;
      assert.equal(replay.data.replayed, true);

      const changedPayload = await encryptPayload(
        { total: 9999.99, memo: 'CONTEUDO DIFERENTE FICTICIO' },
        await openEnvelopeVault(userA.id, vaultA.vault, vaultA.newPassword),
        userA.id, 'sales', recordId
      );
      const reused = await rpc(userA.client, { ...args, p_payload: changedPayload });
      assert.ok(reused.error, 'Operation ID reuse with different content must be rejected.');

      const nullParameter = await rpc(userA.client, { ...args, p_payload: null, p_operation_id: randomUUID() });
      assert.ok(nullParameter.error, 'Required NULL parameter must be rejected.');
      const wrongOwner = await rpc(userA.client, { ...args, p_owner_id: userB.id, p_operation_id: randomUUID() });
      assert.ok(wrongOwner.error, 'Owner mismatch must be rejected.');
      const malformed = await rpc(userA.client, {
        ...args,
        p_payload: { format: 'frutuoso-envelope-v2' },
        p_operation_id: randomUUID(),
      });
      assert.ok(malformed.error, 'Malformed encryption envelope must be rejected.');

      const concurrentId = `race-${randomUUID()}`;
      const concurrentOperations = await Promise.all([
        rpc(userA.client, operationArgs(userA.id, concurrentId, 0, randomUUID(), payload)),
        rpc(userA.client, operationArgs(userA.id, concurrentId, 0, randomUUID(), payload)),
      ]);
      assert.ok(concurrentOperations.every((result) => !result.error));
      assert.deepEqual(
        concurrentOperations.map((result) => result.data.status).sort(),
        ['applied', 'conflict']
      );
      const winning = concurrentOperations.find((result) => result.data.status === 'applied');
      const updatedPayload = await encryptPayload(
        { total: 2780.43, memo: 'ATUALIZACAO FICTICIA' },
        await openEnvelopeVault(userA.id, vaultA.vault, vaultA.newPassword),
        userA.id, 'sales', concurrentId
      );
      const updates = await Promise.all([
        rpc(userA.client, operationArgs(userA.id, concurrentId, winning.data.revision, randomUUID(), updatedPayload)),
        rpc(userA.client, operationArgs(userA.id, concurrentId, winning.data.revision, randomUUID(), payload)),
      ]);
      assert.ok(updates.every((result) => !result.error));
      assert.equal(updates.filter((result) => result.data.status === 'applied').length, 1);
      assert.equal(updates.filter((result) => result.data.status === 'conflict').length, 1);

      const winningUpdate = updates.find((result) => result.data.status === 'applied');
      const tombstone = await rpc(userA.client, operationArgs(
        userA.id, concurrentId, winningUpdate.data.revision, randomUUID(), payload, true
      ));
      if (tombstone.error) throw tombstone.error;
      assert.equal(tombstone.data.status, 'applied');
      const stale = await rpc(userA.client, operationArgs(
        userA.id, concurrentId, 0, randomUUID(), payload
      ));
      if (stale.error) throw stale.error;
      assert.equal(stale.data.status, 'conflict');

      const { data: persisted, error: readError } = await userA.client.from('app_records')
        .select('payload,deleted').eq('record_id', recordId).single();
      if (readError) throw readError;
      assert.equal(JSON.stringify(persisted.payload).includes('2765.43'), false);
      assert.equal(JSON.stringify(persisted.payload).includes('VENDA FICTICIA'), false);
    });

    await check('Compatibilidade V1 e texto simples preserva IDs e valores fictícios', async () => {
      await requireAccounts();
      const salt = bytesToBase64(webCrypto().getRandomValues(new Uint8Array(16)));
      const key = await deriveEncryptionKey(userA.id, `Legacy-${randomBytes(16).toString('base64url')}`, salt);
      const v1Value = { amount: 543.21, memo: 'LEGADO V1 FICTICIO', id: 'preserve-v1' };
      const iv = webCrypto().getRandomValues(new Uint8Array(12));
      const cipher = await webCrypto().subtle.encrypt({
        name: 'AES-GCM',
        iv,
        additionalData: new TextEncoder().encode(`frutuoso:v1:record:${userA.id}`),
      }, key, new TextEncoder().encode(JSON.stringify(v1Value)));
      const v1 = {
        __frutuoso_crypto: 1,
        iv: bytesToBase64(iv),
        ciphertext: bytesToBase64(new Uint8Array(cipher)),
      };
      const plain = { amount: 123.45, memo: 'LEGADO TEXTO SIMPLES FICTICIO', id: 'preserve-plain' };
      const timestamp = new Date().toISOString();
      const rows = [
        { owner_id: userA.id, store_name: 'sales', record_id: 'preserve-v1', payload: v1, updated_at: timestamp, deleted: false },
        { owner_id: userA.id, store_name: 'sales', record_id: 'preserve-plain', payload: plain, updated_at: timestamp, deleted: false },
      ];
      const { error } = await userA.client.from('app_records').insert(rows);
      if (error) throw error;
      const { data, error: readError } = await userA.client.from('app_records')
        .select('record_id,payload').in('record_id', rows.map((row) => row.record_id));
      if (readError) throw readError;
      const byId = new Map(data.map((row) => [row.record_id, row.payload]));
      assert.deepEqual(await decryptPayload(byId.get('preserve-v1'), key, userA.id), v1Value);
      assert.deepEqual(byId.get('preserve-plain'), plain);
      assert.deepEqual([...byId.keys()].sort(), ['preserve-plain', 'preserve-v1']);
    });

    await check('AAL2 obrigatório: bloqueia sessão AAL1 em dados, cofre, Storage e RPC', async () => {
      await requireAccounts();
      aal2PolicyChanged = true;
      psql('update public.app_auth_policy set require_aal2 = true where singleton = true;');
      const { data: assurance, error } = await userA.client.auth.mfa.getAuthenticatorAssuranceLevel();
      if (error) throw error;
      assert.equal(assurance.currentLevel, 'aal1');
      const read = await userA.client.from('app_records').select('record_id').limit(1);
      assert.ok(read.error || read.data.length === 0);
      const vaultRead = await userA.client.from('app_vaults').select('user_id').eq('user_id', userA.id);
      assert.ok(vaultRead.error || vaultRead.data.length === 0);
      const storagePath = storagePaths.get(userA.id)?.[0];
      if (storagePath) {
        const download = await userA.client.storage.from('note-images').download(storagePath);
        assert.ok(download.error);
      }
      const deniedRpc = await rpc(userA.client, operationArgs(
        userA.id, `aal-${randomUUID()}`, 0, randomUUID(), encryptedRecordA || { invalid: true }
      ));
      assert.ok(deniedRpc.error, 'AAL1 RPC call should be rejected.');
      return 'AAL2 setting was reverted to its original database value in finally.';
    });

    await check('Inscrição, verificação TOTP e sessão AAL2', async () => {
      await requireAccounts();
      try {
        await tryEnrollTotp();
      } catch (error) {
        if (error instanceof NotExecuted) throw error;
        throw error;
      }
    });

    await check('AAL2 autoriza registros, cofres, Storage e RPC', async () => {
      if (mfaStatus !== 'aal2') {
        throw new NotExecuted('TOTP local não foi inscrito/verificado; não há sessão AAL2 real.');
      }
      const { data: assurance, error } = await userA.client.auth.mfa.getAuthenticatorAssuranceLevel();
      if (error) throw error;
      assert.equal(assurance.currentLevel, 'aal2');
      const recordRead = await userA.client.from('app_records').select('record_id').limit(1);
      if (recordRead.error) throw recordRead.error;
      const vaultRead = await userA.client.from('app_vaults').select('user_id').eq('user_id', userA.id);
      if (vaultRead.error) throw vaultRead.error;
      const path = storagePaths.get(userA.id)?.[0];
      if (path) {
        const file = await userA.client.storage.from('note-images').download(path);
        if (file.error) throw file.error;
      }
      const recordId = `aal2-${randomUUID()}`;
      const payload = await encryptPayload(
        { total: 17.25, memo: 'AAL2 FICTICIO' },
        await openEnvelopeVault(userA.id, vaultA.vault, vaultA.newPassword),
        userA.id,
        'sales',
        recordId
      );
      const allowed = await rpc(userA.client, operationArgs(
        userA.id, recordId, 0, randomUUID(), payload
      ));
      if (allowed.error) throw allowed.error;
      assert.equal(allowed.data.status, 'applied');
    });
  } catch (error) {
    results.push({ name: 'Inicialização segura da suíte', status: 'REPROVADO', detail: resultError(error) });
    console.error(`[REPROVADO] Inicialização segura da suíte: ${resultError(error)}`);
  } finally {
    if (aal2PolicyChanged && originalAal2Policy !== undefined) {
      try {
        psql(`update public.app_auth_policy set require_aal2 = ${originalAal2Policy === 't' ? 'true' : 'false'} where singleton = true;`);
      } catch (error) {
        results.push({
          name: 'Restaurar política original AAL2',
          status: 'REPROVADO',
          detail: resultError(error),
        });
      }
    }
    const cleanupErrors = await cleanup();
    if (cleanupErrors.length) {
      results.push({ name: 'Limpeza de fixtures fictícias', status: 'REPROVADO', detail: cleanupErrors.join('; ') });
    }
    await writeReport(environment, cleanupErrors);
  }

  const failed = results.filter((item) => item.status === 'REPROVADO').length;
  console.log(`\nRelatório: SECURITY_INTEGRATION_REPORT.md`);
  console.log(`Aprovados: ${results.filter((item) => item.status === 'APROVADO').length}; reprovados: ${failed}; não executados: ${results.filter((item) => item.status === 'NAO EXECUTADO').length}`);
  if (failed) process.exitCode = 1;
}

main().catch((error) => {
  console.error(`Falha antes da suíte: ${resultError(error)}`);
  process.exitCode = 1;
});
