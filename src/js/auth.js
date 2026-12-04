import { getSupabaseClient, supabaseConfigured } from './supabase.js';
import { escapeHTML } from './utils.js';
import { clearVaultKey, isVaultUnlocked, unlockVault } from './vault.js';

function explainAuthError(error) {
  const message = String(error?.message || '');
  if (/invalid login credentials/i.test(message)) return 'E-mail ou senha incorretos.';
  if (/user already registered/i.test(message)) return 'Este e-mail já possui uma conta. Entre com sua senha.';
  if (/email not confirmed/i.test(message)) return 'Confirme seu e-mail pelo link enviado antes de entrar.';
  if (/password should be at least/i.test(message)) return 'A senha precisa ter pelo menos 8 caracteres.';
  return message || 'Não foi possível concluir o acesso. Tente novamente.';
}

export async function registerAccount(email, password) {
  if (!supabaseConfigured) throw new Error('O cadastro de contas ainda não está configurado.');
  if (password.length < 8) throw new Error('Use uma senha com pelo menos 8 caracteres.');
  const supabase = await getSupabaseClient();
  const { data, error } = await supabase.auth.signUp({
    email: email.trim().toLowerCase(),
    password,
  });
  if (error) throw new Error(explainAuthError(error));
  if (data.session && data.user) await unlockVault(data.user.id, password);
  return { requiresEmailConfirmation: !data.session };
}

export async function login(email, password) {
  if (!supabaseConfigured) throw new Error('O acesso por conta ainda não está configurado.');
  const supabase = await getSupabaseClient();
  const { data, error } = await supabase.auth.signInWithPassword({
    email: email.trim().toLowerCase(),
    password,
  });
  if (error) throw new Error(explainAuthError(error));
  if (data.user) await unlockVault(data.user.id, password);
  return true;
}

export async function getCurrentUser() {
  if (!supabaseConfigured) return null;
  const supabase = await getSupabaseClient();
  const { data, error } = await supabase.auth.getSession();
  if (error) throw error;
  return data.session?.user || null;
}

export async function unlockCurrentVault(password) {
  const user = await getCurrentUser();
  if (!user) throw new Error('Entre na sua conta antes de desbloquear os dados.');
  await unlockVault(user.id, password);
}

export async function isCurrentVaultUnlocked() {
  const user = await getCurrentUser();
  return Boolean(user && isVaultUnlocked(user.id));
}

export async function isAuthenticated() {
  return Boolean(await getCurrentUser());
}

export async function logout() {
  if (!supabaseConfigured) return;
  const supabase = await getSupabaseClient();
  const { error } = await supabase.auth.signOut();
  if (error) throw error;
  clearVaultKey();
}

export function loginTemplate(mode = 'login', configured = true, notice = '', email = '') {
  const creatingAccount = mode === 'register';
  const unlocking = mode === 'unlock';
  return `
    <main class="login-page">
      <section class="login-card login-glass">
        <button class="login-back" id="back-to-home" type="button"><i data-lucide="${unlocking ? 'log-out' : 'arrow-left'}"></i><span>${unlocking ? 'Sair da conta' : 'Voltar ao início'}</span></button>
        <div class="login-brand">
          <img class="profile-photo" src="/icons/novalogoazul.png" alt="" />
          <div><strong>FRUTUOSO</strong><small>GESTÃO FINANCEIRA</small></div>
        </div>
        <div class="login-intro">
          <span class="login-kicker">${unlocking ? 'DADOS CRIPTOGRAFADOS' : creatingAccount ? 'NOVA CONTA' : 'BEM-VINDA(O)'}</span>
          <h1>${unlocking ? 'Seus dados,<br>protegidos.' : creatingAccount ? 'Seu negócio,<br>mais organizado.' : 'Gestão simples<br>para seu dia.'}</h1>
          <p>${unlocking ? 'Digite a senha da conta para desbloquear os dados neste aparelho.' : creatingAccount ? 'Crie sua conta para guardar seus registros com segurança.' : 'Entre para acompanhar clientes, serviços e finanças.'}</p>
        </div>
        ${configured ? `
          <form id="login-form" data-mode="${mode}">
            <div class="field">
              <label for="email">E-mail</label>
              <input id="email" name="email" class="input" type="email" autocomplete="email" value="${escapeHTML(email)}" ${unlocking ? 'readonly' : ''} required />
            </div>
            <div class="field">
              <label for="password">Senha ${unlocking ? 'da conta' : ''}</label>
              <div class="password-wrap">
                <input id="password" name="password" class="input" type="password" placeholder="${creatingAccount ? 'Pelo menos 8 caracteres' : unlocking ? 'Senha da conta Supabase' : 'Digite sua senha'}" autocomplete="${creatingAccount ? 'new-password' : 'current-password'}" minlength="${creatingAccount ? 8 : 1}" required />
                <button type="button" id="toggle-password" aria-label="Mostrar senha"><i data-lucide="eye"></i></button>
              </div>
            </div>
            ${creatingAccount ? '<div class="field"><label for="password-confirm">Confirme a senha</label><input id="password-confirm" name="passwordConfirm" class="input" type="password" autocomplete="new-password" minlength="8" required /></div>' : ''}
            <p id="login-error" class="login-error" role="alert">${escapeHTML(notice)}</p>
            <button class="btn btn-primary login-submit" type="submit"><span>${unlocking ? 'Desbloquear dados' : creatingAccount ? 'Criar minha conta' : 'Entrar'}</span><i data-lucide="arrow-right"></i></button>
          </form>
          ${unlocking ? '' : `<button class="auth-mode-toggle" id="toggle-auth-mode" type="button">${creatingAccount ? 'Já tem uma conta? Entrar' : 'Ainda não tem conta? Criar conta'}</button>`}
          <div class="login-security"><i data-lucide="lock-keyhole"></i><span>${unlocking ? 'A senha deriva a chave localmente e não é armazenada pelo app.' : 'Seus dados ficam associados à sua conta.'}</span></div>
        ` : `
          <div class="login-unavailable" role="status">
            <i data-lucide="cloud-off"></i>
            <div><strong>Acesso ainda não configurado</strong><p>O login e o cadastro serão habilitados quando o responsável conectar o Supabase neste ambiente.</p></div>
          </div>
        `}
      </section>
      <div class="login-caption">FRUTUOSO <span>•</span> GESTÃO FINANCEIRA</div>
    </main>`;
}
