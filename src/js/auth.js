import { database } from './database.js';
import { escapeHTML } from './utils.js';

const SESSION_KEY = 'pf_session';

function bytesToHex(bytes) {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function derive(password, salt) {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations: 210000, hash: 'SHA-256' },
    key,
    256
  );
  return bytesToHex(new Uint8Array(bits));
}

export async function hasPassword() {
  return Boolean(await database.get('auth', 'admin'));
}

export async function setupPassword(password) {
  if (password.length < 8) throw new Error('Use pelo menos 8 caracteres.');
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await derive(password, salt);
  await database.put('auth', { id: 'admin', salt: bytesToHex(salt), hash });
  sessionStorage.setItem(SESSION_KEY, '1');
  return true;
}

export async function login(password) {
  const record = await database.get('auth', 'admin');
  if (!record) throw new Error('Configuração da senha não encontrada.');
  const salt = new Uint8Array(record.salt.match(/.{2}/g).map((byte) => parseInt(byte, 16)));
  const hash = await derive(password, salt);
  if (hash !== record.hash) throw new Error('Senha incorreta.');
  sessionStorage.setItem(SESSION_KEY, '1');
  return true;
}

export function isAuthenticated() {
  return sessionStorage.getItem(SESSION_KEY) === '1';
}

export function logout() {
  sessionStorage.removeItem(SESSION_KEY);
}

export function loginTemplate(isSetup) {
  return `
    <main class="login-page">
      <section class="login-card card">
        <div class="login-brand">
          <img class="profile-photo" src="/images/paula-profile.jpg" alt="Foto de Paula Frutuoso" />
          <div><strong>PAULA FRUTUOSO</strong><small>Gestão de Vendas</small></div>
        </div>
        <h1>${isSetup ? 'Configure seu acesso' : 'Bem-vinda, Paula!'}</h1>
        <p>${isSetup ? 'Crie uma senha única para proteger seu ERP.' : 'Digite sua senha para continuar.'}</p>
        <form id="login-form">
          <div class="field">
            <label for="password">Senha</label>
            <div class="password-wrap">
              <input id="password" class="input" type="password" autocomplete="${isSetup ? 'new-password' : 'current-password'}" minlength="${isSetup ? 8 : 1}" required />
              <button type="button" id="toggle-password" aria-label="Mostrar senha"><i data-lucide="eye"></i></button>
            </div>
          </div>
          ${isSetup ? '<div class="field"><label for="password-confirm">Confirme a senha</label><input id="password-confirm" class="input" type="password" autocomplete="new-password" minlength="8" required /></div>' : ''}
          <p id="login-error" class="login-error"></p>
          <button class="btn btn-primary login-submit" type="submit">${isSetup ? 'Criar acesso seguro' : 'Entrar'} <i data-lucide="arrow-right"></i></button>
        </form>
      </section>
    </main>`;
}
