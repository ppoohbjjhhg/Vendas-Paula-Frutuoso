import { getSupabaseClient, supabaseConfigured } from './supabase.js';
import { escapeHTML } from './utils.js';
import { clearVaultKey, isVaultUnlocked, unlockVault } from './vault.js';
import { cancelPendingSync } from './database.js';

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
  if (password.length < 12 || !/[a-z]/i.test(password) || !/[0-9]/.test(password)) {
    throw new Error('Use uma senha forte com pelo menos 12 caracteres, incluindo letra e número.');
  }
  const supabase = await getSupabaseClient();
  const { data, error } = await supabase.auth.signUp({
    email: email.trim().toLowerCase(),
    password,
  });
  if (error) throw new Error(explainAuthError(error));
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
  const assurance = await getAuthenticationAssuranceLevel();
  return {
    user: data.user,
    mfaRequired: assurance.nextLevel === 'aal2' && assurance.currentLevel !== 'aal2',
  };
}

export async function requestAuthenticationPasswordReset(email) {
  const supabase = await getSupabaseClient();
  const { error } = await supabase.auth.resetPasswordForEmail(email.trim().toLowerCase(), {
    redirectTo: `${location.origin}/`,
  });
  if (error) throw new Error('Se a conta puder receber uma redefinição, enviaremos as instruções por e-mail.');
  return true;
}

export async function updateAuthenticationPassword(newPassword) {
  if (newPassword.length < 12 || !/[a-z]/i.test(newPassword) || !/[0-9]/.test(newPassword)) {
    throw new Error('Use uma senha forte com pelo menos 12 caracteres, incluindo letra e número.');
  }
  const supabase = await getSupabaseClient();
  const { error } = await supabase.auth.updateUser({ password: newPassword });
  if (error) throw new Error('Não foi possível atualizar a senha de autenticação.');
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

export async function getAuthenticationAssuranceLevel() {
  if (!supabaseConfigured) return { currentLevel: 'aal1', nextLevel: 'aal1' };
  const supabase = await getSupabaseClient();
  const { data, error } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (error) throw error;
  return data;
}

export async function enrollTotp(friendlyName = 'Frutuoso') {
  const supabase = await getSupabaseClient();
  const { data, error } = await supabase.auth.mfa.enroll({
    factorType: 'totp',
    friendlyName,
  });
  if (error) throw error;
  return data;
}

export async function challengeTotp(factorId, code) {
  const supabase = await getSupabaseClient();
  const { data: challenge, error: challengeError } =
    await supabase.auth.mfa.challenge({ factorId });
  if (challengeError) throw challengeError;
  const { data, error } = await supabase.auth.mfa.verify({
    factorId,
    challengeId: challenge.id,
    code,
  });
  if (error) throw error;
  return data;
}

export async function listMfaFactors() {
  const supabase = await getSupabaseClient();
  const { data, error } = await supabase.auth.mfa.listFactors();
  if (error) throw error;
  return data;
}

export async function unenrollTotp(factorId) {
  const supabase = await getSupabaseClient();
  const { error } = await supabase.auth.mfa.unenroll({ factorId });
  if (error) throw error;
  return true;
}

export async function logout() {
  cancelPendingSync();
  clearVaultKey();
  if (supabaseConfigured) {
    const supabase = await getSupabaseClient();
    const { error } = await supabase.auth.signOut();
    if (error) throw error;
  }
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
          <p>${unlocking ? 'Digite a senha criptográfica do cofre, independente da senha da conta.' : creatingAccount ? 'Crie sua conta para guardar seus registros com segurança.' : 'Entre para acompanhar clientes, serviços e finanças.'}</p>
        </div>
        ${configured ? `
          <form id="login-form" data-mode="${mode}">
            <div class="field">
              <label for="email">E-mail</label>
              <input id="email" name="email" class="input" type="email" autocomplete="email" value="${escapeHTML(email)}" ${unlocking ? 'readonly' : ''} required />
            </div>
            <div class="field">
              <label for="password">${unlocking ? 'Senha criptográfica do cofre' : 'Senha da conta'}</label>
              <div class="password-wrap">
                <input id="password" name="password" class="input" type="password" placeholder="${creatingAccount ? 'Pelo menos 12 caracteres' : unlocking ? 'Senha criptográfica do cofre' : 'Digite sua senha da conta'}" autocomplete="${creatingAccount ? 'new-password' : unlocking ? 'off' : 'current-password'}" minlength="${creatingAccount ? 12 : 1}" required />
                <button type="button" id="toggle-password" aria-label="Mostrar senha"><i data-lucide="eye"></i></button>
              </div>
            </div>
            ${creatingAccount ? '<div class="field"><label for="password-confirm">Confirme a senha</label><input id="password-confirm" name="passwordConfirm" class="input" type="password" autocomplete="new-password" minlength="12" required /></div>' : ''}
            <p id="login-error" class="login-error" role="alert">${escapeHTML(notice)}</p>
            <button class="btn btn-primary login-submit" type="submit"><span>${unlocking ? 'Desbloquear dados' : creatingAccount ? 'Criar minha conta' : 'Entrar'}</span><i data-lucide="arrow-right"></i></button>
          </form>
          ${unlocking ? '' : `<button class="auth-mode-toggle" id="toggle-auth-mode" type="button">${creatingAccount ? 'Já tem uma conta? Entrar' : 'Ainda não tem conta? Criar conta'}</button>`}
          ${mode === 'login' ? '<button class="auth-mode-toggle" id="request-password-reset" type="button">Esqueci a senha da conta</button>' : ''}
          <div class="login-security"><i data-lucide="lock-keyhole"></i><span>${unlocking ? 'Use sua senha criptográfica, independente da conta.' : 'A senha da conta e a senha criptográfica do cofre são diferentes.'}</span></div>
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
