import '../css/global.css';
import '../css/layout.css';
import '../css/components.css';
import '../css/responsive.css';
import '../css/themes.css';
import { createIcons, icons } from 'lucide';

import {
  login,
  registerAccount,
  isAuthenticated,
  getCurrentUser,
  isCurrentVaultUnlocked,
  unlockCurrentVault,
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
import { renderSettings, applyTheme, themeOptions } from './settings.js';
import { renderExpenses } from './expenses.js';
import { renderInvestments } from './investments.js';
import { startNotificationMonitor } from './notifications.js';
import { initializeAnalyticsIfSupported } from './firebase.js';
import { openGuide } from './guide.js';
import { database, syncWithSupabase } from './database.js';
import { supabaseConfigured } from './supabase.js';
import { toast } from './toast.js';
import { landingTemplate } from './landing.js';

const app = document.querySelector('#app');
applyTheme('classic', false);
initializeAnalyticsIfSupported().catch((error) => {
  console.warn('Firebase Analytics não pôde ser inicializado.', error);
});
window.addEventListener('pf-supabase-sync-error', (event) => {
  toast(`Falha na sincronização com Supabase. Os dados continuam neste aparelho. ${event.detail.message}`);
});

async function boot() {
  if (!supabaseConfigured) {
    await renderHome();
    return;
  }
  if (!(await isAuthenticated())) {
    await renderHome();
    return;
  }
  const user = await getCurrentUser();
  if (user && !(await isCurrentVaultUnlocked())) {
    await renderLogin('unlock', '', user.email || '');
    return;
  }
  if (supabaseConfigured) {
    try {
      await syncWithSupabase();
    } catch (error) {
      console.error('Não foi possível sincronizar com Supabase.', error);
    }
  }
  await renderApp();
}

async function renderHome() {
  applyTheme('classic', false);
  app.innerHTML = landingTemplate();
  createIcons({ icons });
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
  applyTheme('classic', false);
  app.innerHTML = loginTemplate(mode, supabaseConfigured, notice, email);
  createIcons({ icons });
  document.querySelector('#back-to-home')?.addEventListener('click', mode === 'unlock' ? handleLogout : renderHome);
  if (!supabaseConfigured) return;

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
      } else if (mode === 'unlock') {
        await unlockCurrentVault(password);
      } else {
        await login(email, password);
      }
      await boot();
    } catch (err) {
      error.textContent = err.message || 'Não foi possível concluir. Tente novamente.';
    }
  });
}

async function renderApp() {
  const profile = await database.get('profiles', 'profile');
  app.innerHTML = shellTemplate('dashboard', profile);
  const page = document.querySelector('#page-content');
  const router = new Router(async (path) => {
    const route = path.replace(/^\/|\/$/g,'') || 'dashboard';
    const baseRoute = route.split('/')[0];
    applyTheme(baseRoute === 'dashboard' ? 'classic' : getSavedTheme(), false);
    app.querySelectorAll('[data-action="cycle-theme"]').forEach((button) => { button.hidden = baseRoute === 'dashboard'; });
    app.querySelectorAll('[data-route]').forEach((item) => item.classList.toggle('active', item.dataset.route === baseRoute));
    app.querySelectorAll('.nav-section').forEach((section) => {
      if (section.querySelector(`[data-route="${CSS.escape(baseRoute)}"]`)) section.open = true;
    });
    const mobileMenuButton = app.querySelector('[data-action="toggle-mobile-menu"]');
    mobileMenuButton?.classList.toggle('active', !['dashboard', 'sales', 'expenses', 'investments'].includes(baseRoute));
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
    createIcons({ icons });
  });

  app.onclick = (event) => {
    const route = event.target.closest('[data-route]')?.dataset.route;
    if (route) {
      router.navigate(`/${route}`);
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
  router.start();
  createIcons({ icons });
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
  try {
    await logout();
    await boot();
  } catch (error) {
    toast(`Não foi possível sair: ${error.message}`);
  }
}

function cycleTheme() {
  const themes=themeOptions.map(([key])=>key);
  const current=getSavedTheme();
  applyTheme(themes[(themes.indexOf(current)+1)%themes.length]);
}

function getSavedTheme() {
  const theme=localStorage.getItem('pf-theme')||'classic';
  if(themeOptions.some(([key])=>key===theme))return theme;
  localStorage.setItem('pf-theme','classic');
  return 'classic';
}

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('/service-worker.js').catch(() => {}));
}

boot();
