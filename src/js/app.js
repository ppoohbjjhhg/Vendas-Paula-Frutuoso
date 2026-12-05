import '../css/global.css';
import '../css/layout.css';
import '../css/components.css';
import '../css/responsive.css';
import '../css/themes.css';
import { createIcons } from './icons.js';

import {
  login,
  registerAccount,
  requestAuthenticationPasswordReset,
  updateAuthenticationPassword,
  getAuthenticationAssuranceLevel,
  listMfaFactors,
  challengeTotp,
  isAuthenticated,
  getCurrentUser,
  isCurrentVaultUnlocked,
  logout,
  loginTemplate,
} from './auth.js';
import { Router } from './router.js';
import { shellTemplate, updateShellProfile } from '../components/sidebar.js';
import { renderDashboard } from './dashboard.js';
import { renderClients } from './clients.js';
import { renderProducts } from './products.js';
import { renderSales } from './sales.js';
import { renderFinance } from './finance.js';
import { renderReminders } from './reminders.js';
import { renderReports } from './reports.js';
import { renderSettings } from './settings.js';
import { applyTheme, getSavedThemePreference, themeOptions } from './theme.js';
import { renderExpenses } from './expenses.js';
import { renderInvestments } from './investments.js';
import { startNotificationMonitor } from './notifications.js';
import { openGuide } from './guide.js';
import { cancelPendingSync, database, syncWithSupabase } from './database.js';
import { getSupabaseClient, supabaseConfigured } from './supabase.js';
import { toast } from './toast.js';
import { landingTemplate } from './landing.js';
import { closeModal, openModal } from './modal.js';
import { escapeHTML } from './utils.js';
import {
  clearVaultKey,
  createVault,
  getVaultMetadata,
  migrateLegacyVault,
  recoverVaultWithSecret,
  unlockVault,
} from './vault.js';

const app = document.querySelector('#app');
let lifecycleGeneration = 0;
let activeRouter = null;

function resetNavigation() {
  activeRouter?.destroy();
  activeRouter = null;
  app.onclick = null;
}

applyTheme(getSavedThemePreference(), false);
window.addEventListener('pf-supabase-sync-error', (event) => {
  toast(`Falha na sincronização com Supabase. Os dados continuam neste aparelho. ${event.detail.message}`);
});
window.addEventListener('pf-sync-conflict', async (event) => {
  try {
    const conflicts = await database.getSyncConflicts();
    const conflict = conflicts.find((item) =>
      item.storeName === event.detail.storeName && item.recordId === event.detail.recordId
    );
    if (!conflict) return;
    const summary = (value) => {
      if (!value) return 'Registro excluído nesta versão.';
      const fields = ['name', 'description', 'date', 'amount', 'total', 'paid', 'balance', 'quantity', 'stock'];
      const lines = fields.filter((field) => value[field] !== undefined && ['string', 'number', 'boolean'].includes(typeof value[field]))
        .map((field) => `${field}: ${value[field]}`);
      return lines.length ? lines.map(escapeHTML).join('<br>') : 'Os dados diferem. Revise cuidadosamente antes de escolher.';
    };
    openModal(
      'Conflito entre dispositivos',
      `<p>Este registro mudou em mais de um dispositivo. Nenhuma versão foi descartada.</p><div class="form-grid"><div class="field"><strong>Neste aparelho</strong><p>${summary(conflict.localValue)}</p></div><div class="field"><strong>Na nuvem</strong><p>${summary(conflict.remoteValue)}</p></div></div>`,
      '<button class="btn btn-ghost" id="keep-cloud-version" type="button">Usar versão da nuvem</button><button class="btn btn-primary" id="keep-local-version" type="button">Manter versão deste aparelho</button>'
    );
    document.querySelector('#keep-cloud-version').addEventListener('click', async () => {
      try {
        await database.resolveSyncConflict(conflict.id, 'remote');
        closeModal();
        await syncWithSupabase();
      } catch (error) {
        toast(`Não foi possível aplicar a versão da nuvem: ${error.message}`);
      }
    });
    document.querySelector('#keep-local-version').addEventListener('click', async () => {
      try {
        await database.resolveSyncConflict(conflict.id, 'local');
        closeModal();
        await syncWithSupabase();
      } catch (error) {
        toast(`Não foi possível manter a versão local: ${error.message}`);
      }
    });
  } catch (error) {
    toast(`Não foi possível carregar o conflito: ${error.message}`);
  }
});

let lastActivityAt = Date.now();
let inactivityLocked = false;
let inactivityTimer;
['pointerdown', 'keydown', 'touchstart'].forEach((eventName) => {
  window.addEventListener(eventName, () => {
    lastActivityAt = Date.now();
    if (app.querySelector('#page-content')) inactivityLocked = false;
  }, { passive: true });
});
inactivityTimer = setInterval(async () => {
  if (inactivityLocked || Date.now() - lastActivityAt < 15 * 60 * 1000 || !app.querySelector('#page-content')) return;
  inactivityLocked = true;
  window.dispatchEvent(new Event('pf-vault-lock'));
  cancelPendingSync();
  clearVaultKey();
  resetNavigation();
  closeModal();
  app.innerHTML = '';
  await boot();
}, 60 * 1000);

if (supabaseConfigured) {
  getSupabaseClient().then((supabase) => {
    supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY') {
        void renderAuthenticationPasswordUpdate();
      } else if (event === 'SIGNED_OUT' || (!session && event === 'TOKEN_REFRESHED')) {
        lifecycleGeneration += 1;
        window.dispatchEvent(new Event('pf-vault-lock'));
        cancelPendingSync();
        clearVaultKey();
        resetNavigation();
        closeModal();
        app.replaceChildren();
        void renderHome();
      }
    });
  }).catch(() => {});
}

async function boot() {
  const generation = ++lifecycleGeneration;
  const stillCurrent = () => generation === lifecycleGeneration;
  if (!supabaseConfigured) {
    await renderHome();
    return;
  }
  const authenticated = await isAuthenticated();
  if (!stillCurrent()) return;
  if (!authenticated) {
    clearVaultKey();
    await renderHome();
    return;
  }
  const user = await getCurrentUser();
  if (!stillCurrent()) return;
  const assurance = await getAuthenticationAssuranceLevel();
  if (!stillCurrent()) return;
  if (assurance.nextLevel === 'aal2' && assurance.currentLevel !== 'aal2') {
    await renderMfaChallenge(user?.email || '');
    return;
  }
  if (!user) {
    clearVaultKey();
    await renderHome();
    return;
  }
  const vault = await getVaultMetadata(user.id);
  if (!stillCurrent()) return;
  if (!vault) {
    await renderVaultStage('create', user.email || '');
    return;
  }
  if (vault.format !== 'frutuoso-envelope-v2') {
    await renderVaultStage('legacy', user.email || '');
    return;
  }
  if (!(await isCurrentVaultUnlocked())) {
    await renderVaultStage('unlock', user.email || '');
    return;
  }
  const legacySummary = await database.getLegacyDataSummary();
  if (!stillCurrent()) return;
  if (legacySummary.ownedPlain) {
    await renderLocalMigration(legacySummary.ownedPlain, user.email || '');
    return;
  }
  if (supabaseConfigured) {
    try {
      await syncWithSupabase();
    } catch (error) {
      console.error('Não foi possível sincronizar com Supabase.', error);
    }
  }
  if (!stillCurrent()) return;
  await renderApp();
}

async function renderHome() {
  resetNavigation();
  applyTheme(getSavedThemePreference(), false);
  app.innerHTML = landingTemplate();
  createIcons();
  app.querySelectorAll('[data-auth-mode]').forEach((button) => {
    button.addEventListener('click', () => renderLogin(button.dataset.authMode));
  });
  app.querySelectorAll('a[href^="#"]').forEach((link) => {
    link.addEventListener('click', (event) => {
      const target = document.getElementById(link.hash.slice(1));
      if (!target) return;
      event.preventDefault();
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  });
}

async function renderLogin(mode = 'login', notice = '', email = '') {
  resetNavigation();
  applyTheme(getSavedThemePreference(), false);
  app.innerHTML = mode === 'reset'
    ? authenticationResetRequestTemplate(notice, email)
    : loginTemplate(mode, supabaseConfigured, notice, email);
  createIcons();
  document.querySelector('#back-to-home')?.addEventListener('click', mode === 'unlock' ? handleLogout : renderHome);
  if (!supabaseConfigured) return;

  document.querySelector('#request-password-reset')?.addEventListener('click', () => renderLogin('reset', '', document.querySelector('#email')?.value || ''));
  document.querySelector('#back-to-login')?.addEventListener('click', () => renderLogin('login'));
  document.querySelector('#request-reset-form')?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const email = String(new FormData(event.currentTarget).get('email') || '');
    try {
      await requestAuthenticationPasswordReset(email);
      await renderLogin('login', 'Se a conta puder receber uma redefinição, enviaremos as instruções por e-mail.');
    } catch {
      await renderLogin('login', 'Se a conta puder receber uma redefinição, enviaremos as instruções por e-mail.');
    }
  });
  document.querySelector('#toggle-password')?.addEventListener('click', () => {
    const input = document.querySelector('#password');
    input.type = input.type === 'password' ? 'text' : 'password';
  });
  document.querySelector('#toggle-auth-mode')?.addEventListener('click', () => {
    renderLogin(mode === 'register' ? 'login' : 'register');
  });
  document.querySelector('#login-form')?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    const email = String(fields.get('email') || '');
    const password = String(fields.get('password') || '');
    const error = document.querySelector('#login-error');
    try {
      if (mode === 'register') {
        if (password !== fields.get('passwordConfirm')) throw new Error('As senhas não coincidem.');
        const result = await registerAccount(email, password);
        if (result.requiresEmailConfirmation) {
          await renderLogin('login', 'Conta criada. Confirme seu e-mail pelo link enviado antes de entrar.');
          return;
        }
      } else {
        const loginResult = await login(email, password);
        if (loginResult.mfaRequired) {
          await renderMfaChallenge(email);
          return;
        }
      }
      await boot();
    } catch (err) {
      error.textContent = err.message || 'Não foi possível concluir. Tente novamente.';
    }
  });
}

function authenticationResetRequestTemplate(notice, email) {
  return `<main class="login-page"><section class="login-card login-glass">
    <button class="login-back" id="back-to-login" type="button">Voltar</button>
    <div class="login-brand"><img class="profile-photo" src="/icons/novalogoazul.png" alt="" /><div><strong>FRUTUOSO</strong><small>GESTÃO FINANCEIRA</small></div></div>
    <div class="login-intro"><span class="login-kicker">REDEFINIR ACESSO</span><h1>Senha da conta</h1><p>A senha de autenticação é independente da senha criptográfica do seu cofre.</p></div>
    <form id="request-reset-form"><div class="field"><label for="email">E-mail</label><input id="email" name="email" class="input" type="email" value="${escapeHTML(email)}" required /></div>
    <p class="login-error" role="status">${escapeHTML(notice)}</p><button class="btn btn-primary" type="submit">Enviar instruções</button></form>
  </section></main>`;
}

function renderAuthenticationPasswordUpdate() {
  resetNavigation();
  app.innerHTML = `<main class="login-page"><section class="login-card login-glass">
    <div class="login-brand"><img class="profile-photo" src="/icons/novalogoazul.png" alt="" /><div><strong>FRUTUOSO</strong><small>GESTÃO FINANCEIRA</small></div></div>
    <div class="login-intro"><span class="login-kicker">REDEFINIÇÃO</span><h1>Nova senha da conta</h1><p>Isso altera somente sua senha de autenticação. O cofre e sua senha criptográfica não serão modificados.</p></div>
    <form id="auth-password-update"><div class="field"><label for="new-auth-password">Nova senha de autenticação</label><input id="new-auth-password" name="password" class="input" type="password" minlength="12" autocomplete="new-password" required /></div><div class="field"><label for="confirm-auth-password">Confirme a senha</label><input id="confirm-auth-password" name="confirm" class="input" type="password" minlength="12" autocomplete="new-password" required /></div><p class="login-error" id="auth-password-error" role="alert"></p><button class="btn btn-primary" type="submit">Atualizar senha da conta</button></form>
  </section></main>`;
  createIcons();
  document.querySelector('#auth-password-update').addEventListener('submit', async (event) => {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const password = String(values.get('password') || '');
    if (password !== values.get('confirm')) {
      document.querySelector('#auth-password-error').textContent = 'As senhas não coincidem.';
      return;
    }
    try {
      await updateAuthenticationPassword(password);
      await boot();
    } catch (error) {
      document.querySelector('#auth-password-error').textContent = error.message || 'Não foi possível atualizar a senha.';
    }
  });
}

async function renderMfaChallenge(email = '') {
  resetNavigation();
  const { totp = [] } = await listMfaFactors();
  const factor = totp.find((item) => item.status === 'verified');
  if (!factor) {
    await renderLogin('login', 'A conta exige MFA, mas não há fator TOTP verificado. Configure-o com o administrador.', email);
    return;
  }
  app.innerHTML = `<main class="login-page"><section class="login-card login-glass">
    <div class="login-brand"><img class="profile-photo" src="/icons/novalogoazul.png" alt="" /><div><strong>FRUTUOSO</strong><small>GESTÃO FINANCEIRA</small></div></div>
    <div class="login-intro"><span class="login-kicker">VERIFICAÇÃO EM DUAS ETAPAS</span><h1>Confirme sua identidade</h1><p>Digite o código do seu aplicativo autenticador para alcançar o nível de sessão AAL2.</p></div>
    <form id="mfa-form"><div class="field"><label for="totp-code">Código TOTP</label><input class="input" id="totp-code" name="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" minlength="6" maxlength="6" required /></div>
    <p class="login-error" id="mfa-error" role="alert"></p><button class="btn btn-primary" type="submit">Verificar código</button></form>
  </section></main>`;
  createIcons();
  document.querySelector('#mfa-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const code = String(new FormData(event.currentTarget).get('code') || '');
    try {
      await challengeTotp(factor.id, code);
      const assurance = await getAuthenticationAssuranceLevel();
      if (assurance.currentLevel !== 'aal2') throw new Error('A sessão não atingiu o nível AAL2.');
      await boot();
    } catch {
      document.querySelector('#mfa-error').textContent = 'Não foi possível validar o código. Confira-o e tente novamente.';
    }
  });
}

function renderVaultStage(mode, email = '', notice = '') {
  resetNavigation();
  const headings = {
    create: ['CRIAR COFRE', 'Defina a senha criptográfica', 'Esta senha é exclusiva do cofre e nunca é enviada ao servidor.'],
    unlock: ['COFRE BLOQUEADO', 'Desbloqueie seus dados', 'Use a senha criptográfica, que é diferente da senha da conta.'],
    recover: ['RECUPERAÇÃO', 'Recupere seu cofre', 'O segredo de recuperação permite trocar a senha criptográfica sem alterar os dados.'],
    legacy: ['MIGRAÇÃO DO COFRE', 'Atualize seu cofre', 'Informe a senha criptográfica antiga e crie uma nova senha independente da autenticação.'],
  }[mode];
  const passwordFields = (prefix = 'vault') => `<div class="field"><label for="${prefix}-password">Senha criptográfica nova</label><input class="input" id="${prefix}-password" name="newPassword" type="password" minlength="12" autocomplete="new-password" required /></div><div class="field"><label for="${prefix}-confirm">Confirme a senha criptográfica</label><input class="input" id="${prefix}-confirm" name="confirmPassword" type="password" minlength="12" autocomplete="new-password" required /></div>`;
  const body = mode === 'create'
    ? passwordFields()
    : mode === 'unlock'
      ? `<div class="field"><label for="vault-password">Senha criptográfica</label><input class="input" id="vault-password" name="vaultPassword" type="password" autocomplete="off" required /></div><button class="auth-mode-toggle" type="button" id="open-vault-recovery">Usar segredo de recuperação</button>`
      : mode === 'recover'
        ? `<div class="field"><label for="recovery-secret">Segredo de recuperação</label><textarea class="textarea" id="recovery-secret" name="recoverySecret" required></textarea></div>${passwordFields('recovery')}`
        : `<div class="field"><label for="legacy-password">Senha criptográfica antiga</label><input class="input" id="legacy-password" name="legacyPassword" type="password" required /></div>${passwordFields('legacy')}`;
  app.innerHTML = `<main class="login-page"><section class="login-card login-glass">
    <button class="login-back" type="button" id="vault-signout">Sair da conta</button>
    <div class="login-brand"><img class="profile-photo" src="/icons/novalogoazul.png" alt="" /><div><strong>FRUTUOSO</strong><small>GESTÃO FINANCEIRA</small></div></div>
    <div class="login-intro"><span class="login-kicker">${headings[0]}</span><h1>${headings[1]}</h1><p>${headings[2]}</p></div>
    <form id="vault-form">${email ? `<p>${escapeHTML(email)}</p>` : ''}${body}<p class="login-error" id="vault-error" role="alert">${escapeHTML(notice)}</p><button class="btn btn-primary" type="submit">${mode === 'create' ? 'Criar cofre' : mode === 'recover' ? 'Recuperar e trocar senha' : mode === 'legacy' ? 'Migrar e proteger' : 'Desbloquear cofre'}</button></form>
    ${mode === 'recover' ? '<button class="auth-mode-toggle" id="back-to-vault-unlock" type="button">Voltar ao desbloqueio</button>' : ''}
    <p class="login-security">Perder todos os segredos criptográficos pode tornar seus dados irrecuperáveis.</p>
  </section></main>`;
  createIcons();
  document.querySelector('#vault-signout').addEventListener('click', handleLogout);
  document.querySelector('#open-vault-recovery')?.addEventListener('click', () => renderVaultStage('recover', email));
  document.querySelector('#back-to-vault-unlock')?.addEventListener('click', () => renderVaultStage('unlock', email));
  document.querySelector('#vault-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    try {
      let result;
      if (mode === 'unlock') {
        await unlockVault((await getCurrentUser()).id, String(values.get('vaultPassword') || ''));
        await boot();
        return;
      }
      const newPassword = String(values.get('newPassword') || '');
      if (newPassword.length < 12 || !/[a-z]/i.test(newPassword) || !/[0-9]/.test(newPassword)) {
        throw new Error('Use pelo menos 12 caracteres, incluindo letras e números.');
      }
      if (newPassword !== values.get('confirmPassword')) throw new Error('As senhas criptográficas não coincidem.');
      const userId = (await getCurrentUser()).id;
      if (mode === 'create') result = await createVault(userId, newPassword);
      if (mode === 'recover') result = await recoverVaultWithSecret(userId, String(values.get('recoverySecret') || '').trim(), newPassword);
      if (mode === 'legacy') result = await migrateLegacyVault(userId, String(values.get('legacyPassword') || ''), newPassword);
      await showRecoverySecret(result.recoverySecret, email);
    } catch (error) {
      document.querySelector('#vault-error').textContent = error.message || 'Não foi possível concluir a operação.';
    }
  });
}

async function showRecoverySecret(secret, email) {
  openModal(
    'Guarde seu segredo de recuperação',
    `<p>Este segredo é independente das senhas da conta e do cofre. Guarde-o fora deste aparelho.</p><div class="field"><label>Segredo de recuperação</label><textarea class="textarea" readonly>${escapeHTML(secret)}</textarea></div><p><strong>Sem a senha do cofre ou este segredo, os dados podem ser irrecuperáveis.</strong></p>`,
    '<label><input type="checkbox" id="recovery-secret-confirm" /> Guardei o segredo em local seguro</label><button class="btn btn-primary" id="recovery-secret-done" type="button" disabled>Continuar</button>'
  );
  const checkbox = document.querySelector('#recovery-secret-confirm');
  const done = document.querySelector('#recovery-secret-done');
  checkbox.addEventListener('change', () => { done.disabled = !checkbox.checked; });
  done.addEventListener('click', async () => {
    closeModal();
    await boot();
  });
}

function renderLocalMigration(count, email = '') {
  resetNavigation();
  app.innerHTML = `<main class="login-page"><section class="login-card login-glass">
    <button class="login-back" type="button" id="migration-signout">Sair da conta</button>
    <div class="login-brand"><img class="profile-photo" src="/icons/novalogoazul.png" alt="" /><div><strong>FRUTUOSO</strong><small>GESTÃO FINANCEIRA</small></div></div>
    <div class="login-intro"><span class="login-kicker">MIGRAÇÃO LOCAL SEGURA</span><h1>Proteger dados deste aparelho</h1><p>${count} registro(s) já vinculados a ${escapeHTML(email)} ainda estão em formato antigo neste navegador. A cópia criptografada será validada antes da substituição.</p></div>
    <p class="login-security">A migração é retomável. Se houver falha, os registros originais permanecem preservados. Dados sem proprietário comprovado ficam em quarentena.</p>
    <button class="btn btn-primary" id="migrate-owned-records" type="button">Criptografar e validar registros</button>
    <p id="migration-error" class="login-error" role="alert"></p>
  </section></main>`;
  createIcons();
  document.querySelector('#migration-signout').addEventListener('click', handleLogout);
  document.querySelector('#migrate-owned-records').addEventListener('click', async (event) => {
    event.currentTarget.disabled = true;
    try {
      await database.migrateOwnedLocalRecords(true);
      await boot();
    } catch (error) {
      document.querySelector('#migration-error').textContent = error.message || 'A migração não foi concluída.';
      event.currentTarget.disabled = false;
    }
  });
}

async function renderApp() {
  resetNavigation();
  const profile = await database.get('profiles', 'profile');
  applyTheme(profile?.themePreference || getSavedThemePreference(), false);
  window.dispatchEvent(new Event('pf-page-change'));
  app.innerHTML = shellTemplate('dashboard', profile);
  const page = document.querySelector('#page-content');
  activeRouter = new Router(async (path) => {
    if (!supabaseConfigured || !(await isAuthenticated()) || !(await isCurrentVaultUnlocked())) {
      resetNavigation();
      clearVaultKey();
      await renderHome();
      return;
    }
    window.dispatchEvent(new Event('pf-page-change'));
    const route = path.replace(/^\/|\/$/g,'') || 'dashboard';
    const baseRoute = route.split('/')[0];
    applyTheme(getSavedThemePreference(), false);
    app.querySelectorAll('[data-action="cycle-theme"]').forEach((button) => { button.hidden = baseRoute === 'dashboard'; });
    app.querySelectorAll('[data-route]').forEach((item) => {
      const current = item.dataset.route === baseRoute;
      item.classList.toggle('active', current);
      if (current) item.setAttribute('aria-current', 'page');
      else item.removeAttribute('aria-current');
    });
    app.querySelectorAll('.nav-section').forEach((section) => {
      if (section.querySelector(`[data-route="${CSS.escape(baseRoute)}"]`)) section.open = true;
    });
    const mobileMenuButton = app.querySelector('[data-action="toggle-mobile-menu"]');
    mobileMenuButton?.classList.toggle('active', !['dashboard', 'sales', 'finance', 'clients'].includes(baseRoute));
    document.querySelector('#topbar-title').textContent = titleFor(route);
    page.innerHTML = '<div class="empty-state">Carregando...</div>';
    switch (baseRoute) {
      case 'clients': await renderClients(page); break;
      case 'products': await renderProducts(page); break;
      case 'sales': await renderSales(page); break;
      case 'finance': await renderFinance(page); break;
      case 'investments': await renderInvestments(page); break;
      case 'reminders': await renderReminders(page); break;
      case 'reports': await renderReports(page); break;
      case 'expenses': {
        const [, subroute = '', action = ''] = route.split('/');
        await renderExpenses(page, decodeURIComponent(subroute), decodeURIComponent(action));
        break;
      }
      case 'settings': await renderSettings(page); break;
      default: await renderDashboard(page);
    }
    createIcons();
  });

  app.onclick = (event) => {
    const route = event.target.closest('[data-route]')?.dataset.route;
    if (route) {
      activeRouter?.navigate(`/${route}`);
      closeMobileMenu();
      app.querySelectorAll('.header-menu').forEach((menu) => { menu.open = false; });
      return;
    }
    const mobileMenu = app.querySelector('#mobile-menu');
    const menuTrigger = event.target.closest('[data-action="toggle-mobile-menu"]');
    if (!mobileMenu?.hidden && !mobileMenu.contains(event.target) && !menuTrigger) closeMobileMenu();
    const action = event.target.closest('[data-action]')?.dataset.action;
    if (action === 'open-guide') {
      closeMobileMenu();
      openGuide();
      app.querySelectorAll('.header-menu').forEach((menu) => { menu.open = false; });
    }
    if (action === 'cycle-theme') {
      closeMobileMenu();
      cycleTheme();
      app.querySelectorAll('.header-menu').forEach((menu) => { menu.open = false; });
    }
    if (action === 'logout') {
      closeMobileMenu();
      handleLogout();
    }
    if (action === 'toggle-mobile-menu') {
      const menu = app.querySelector('#mobile-menu');
      menu.hidden = !menu.hidden;
      event.target.closest('[data-action]').setAttribute('aria-expanded', String(!menu.hidden));
    }
    if (action === 'close-mobile-menu') closeMobileMenu();
  };
  activeRouter.start();
  createIcons();
  startNotificationMonitor();
}

window.addEventListener('pf-profile-updated', (event) => {
  updateShellProfile(app, event.detail);
});

function titleFor(route) {
  const baseRoute = route.split('/')[0];
  return ({dashboard:'Visão geral',clients:'Clientes',products:'Produtos',sales:'Vendas',finance:'Contas a receber',expenses:'Gastos',investments:'Investimentos',reminders:'Lembretes',reports:'Relatórios',settings:'Configurações'})[baseRoute] || 'Frutuoso Gestão Financeira';
}

function closeMobileMenu() {
  const menu = app.querySelector('#mobile-menu');
  if (!menu) return;
  menu.hidden = true;
  app.querySelector('[data-action="toggle-mobile-menu"]')?.setAttribute('aria-expanded', 'false');
}

async function handleLogout() {
  lifecycleGeneration += 1;
  window.dispatchEvent(new Event('pf-vault-lock'));
  cancelPendingSync();
  clearVaultKey();
  resetNavigation();
  closeModal();
  app.replaceChildren();
  await renderHome();
  try {
    await logout();
  } catch (error) {
    toast('O acesso local foi bloqueado. Não foi possível encerrar a sessão remota; tente novamente.');
  }
}

async function cycleTheme() {
  const themes=themeOptions.map(([key])=>key);
  const current=getSavedThemePreference();
  const preference=themes[(themes.indexOf(current)+1)%themes.length];
  applyTheme(preference);
  try{
    const profile=await database.get('profiles','profile');
    await database.put('profiles',{...(profile||{}),id:'profile',themePreference:preference});
  }catch(error){
    toast(`O tema foi aplicado neste aparelho, mas não foi sincronizado com a conta: ${error.message}`);
  }
}

async function configureServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  if (import.meta.env?.DEV) {
    try {
      const hadController = Boolean(navigator.serviceWorker.controller);
      const registrations = await navigator.serviceWorker.getRegistrations();
      let unregistered = false;
      for (const registration of registrations) {
        const urls = [
          registration.active?.scriptURL,
          registration.waiting?.scriptURL,
          registration.installing?.scriptURL,
        ].filter(Boolean);
        if (urls.some((url) => url.startsWith(window.location.origin) && url.endsWith('/service-worker.js'))) {
          if (await registration.unregister()) unregistered = true;
        }
      }
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.filter((key) => key.startsWith('frutuoso-')).map((key) => caches.delete(key)));
      }
      if (hadController && unregistered && !sessionStorage.getItem('pf-sw-dev-reloaded')) {
        sessionStorage.setItem('pf-sw-dev-reloaded', '1');
        window.location.reload();
        return;
      }
      sessionStorage.removeItem('pf-sw-dev-reloaded');
    } catch {
      // Ignora falhas de limpeza do Service Worker em ambiente sem suporte completo.
    }
    return;
  }
  window.addEventListener('load', () => navigator.serviceWorker.register('/service-worker.js').catch(() => {}));
}

configureServiceWorker();
boot().catch(async (error) => {
  console.error('Falha ao inicializar o aplicativo.', error);
  clearVaultKey();
  resetNavigation();
  await renderHome();
});
