import { database } from './database.js';
import { getSupabaseClient, supabaseConfigured, supabaseLoginEmail } from './supabase.js';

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
  if (supabaseConfigured) return true;
  return Boolean(await database.get('auth', 'admin'));
}

export async function setupPassword(password) {
  if (supabaseConfigured) {
    throw new Error('Crie a conta de acesso no Supabase Authentication e configure o e-mail de login no app.');
  }
  if (password.length < 8) throw new Error('Use pelo menos 8 caracteres.');
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await derive(password, salt);
  await database.put('auth', { id: 'admin', salt: bytesToHex(salt), hash });
  sessionStorage.setItem(SESSION_KEY, '1');
  return true;
}

export async function login(password) {
  if (supabaseConfigured) {
    if (!supabaseLoginEmail) {
      throw new Error('Configure VITE_SUPABASE_LOGIN_EMAIL no arquivo .env.local.');
    }
    const supabase = await getSupabaseClient();
    const { error } = await supabase.auth.signInWithPassword({ email: supabaseLoginEmail, password });
    if (error) throw new Error('Não foi possível entrar. Verifique a senha e a conta configurada no Supabase.');
    sessionStorage.setItem(SESSION_KEY, '1');
    return true;
  }
  const record = await database.get('auth', 'admin');
  if (!record) throw new Error('Configuração da senha não encontrada.');
  const salt = new Uint8Array(record.salt.match(/.{2}/g).map((byte) => parseInt(byte, 16)));
  const hash = await derive(password, salt);
  if (hash !== record.hash) throw new Error('Senha incorreta.');
  sessionStorage.setItem(SESSION_KEY, '1');
  return true;
}

export async function isAuthenticated() {
  if (supabaseConfigured) {
    const supabase = await getSupabaseClient();
    const { data, error } = await supabase.auth.getSession();
    if (error) throw error;
    return Boolean(data.session);
  }
  return sessionStorage.getItem(SESSION_KEY) === '1';
}

export async function logout() {
  if (supabaseConfigured) {
    const supabase = await getSupabaseClient();
    const { error } = await supabase.auth.signOut();
    if (error) throw error;
  }
  sessionStorage.removeItem(SESSION_KEY);
}

export function loginTemplate(isSetup) {
  return `
    <main class="login-page">
      <section class="login-card login-glass">
        <div class="login-brand">
          <img class="profile-photo" src="/images/paula-profile.jpg" alt="Foto de Paula Frutuoso" />
          <div><strong>PAULA FRUTUOSO</strong><small>GESTÃO DE VENDAS</small></div>
        </div>
        <div class="login-intro">
          <span class="login-kicker">${isSetup ? 'PRIMEIRO ACESSO' : 'BEM-VINDA DE VOLTA'}</span>
          <h1>${isSetup ? 'Vamos preparar<br>seu espaço.' : 'Seu negócio,<br>em boas mãos.'}</h1>
          <p>${isSetup ? 'Crie uma senha para acessar sua gestão pessoal.' : 'Entre para acompanhar suas vendas e cuidar de cada detalhe.'}</p>
        </div>
        <form id="login-form">
          <div class="field">
            <label for="password">${isSetup ? 'Crie uma senha' : 'Senha de acesso'}</label>
            <div class="password-wrap">
              <input id="password" class="input" type="password" placeholder="${isSetup ? 'Mínimo de 8 caracteres' : 'Digite sua senha'}" autocomplete="${isSetup ? 'new-password' : 'current-password'}" minlength="${isSetup ? 8 : 1}" required />
              <button type="button" id="toggle-password" aria-label="Mostrar senha"><i data-lucide="eye"></i></button>
            </div>
          </div>
          ${isSetup ? '<div class="field"><label for="password-confirm">Confirme sua senha</label><input id="password-confirm" class="input" type="password" placeholder="Digite novamente" autocomplete="new-password" minlength="8" required /></div>' : ''}
          <p id="login-error" class="login-error"></p>
          <button class="btn btn-primary login-submit" type="submit"><span>${isSetup ? 'Criar acesso seguro' : 'Entrar na minha conta'}</span><i data-lucide="arrow-right"></i></button>
        </form>
        <div class="login-security"><i data-lucide="lock-keyhole"></i><span>${supabaseConfigured ? 'Acesso protegido pelo Supabase' : 'Acesso local; configure o Supabase para sincronizar'}</span></div>
      </section>
      <div class="login-caption">PAULA FRUTUOSO <span>•</span> ORGANIZAÇÃO COM LEVEZA</div>
    </main>`;
}
