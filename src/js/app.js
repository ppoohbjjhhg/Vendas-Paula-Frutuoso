import '../css/global.css';
import '../css/layout.css';
import '../css/components.css';
import '../css/responsive.css';
import '../css/themes.css';
import { createIcons, icons } from 'lucide';

import { hasPassword, setupPassword, login, isAuthenticated, logout, loginTemplate } from './auth.js';
import { Router } from './router.js';
import { shellTemplate } from '../components/sidebar.js';
import { renderDashboard } from './dashboard.js';
import { renderClients } from './clients.js';
import { renderProducts } from './products.js';
import { renderSales } from './sales.js';
import { renderFinance } from './finance.js';
import { renderReminders } from './reminders.js';
import { renderReports } from './reports.js';
import { renderSettings, applyTheme } from './settings.js';
import { renderExpenses } from './expenses.js';
import { startNotificationMonitor } from './notifications.js';
import { captureNote, renderNotes } from './notes.js';
import { initializeAnalyticsIfSupported } from './firebase.js';
import { openGuide } from './guide.js';
import { syncWithSupabase } from './database.js';
import { supabaseConfigured } from './supabase.js';
import { toast } from './toast.js';

const app = document.querySelector('#app');
applyTheme(localStorage.getItem('pf-theme') || 'classic');
initializeAnalyticsIfSupported().catch((error) => {
  console.warn('Firebase Analytics não pôde ser inicializado.', error);
});
window.addEventListener('pf-supabase-sync-error', (event) => {
  toast(`Falha na sincronização com Supabase. Os dados continuam neste aparelho. ${event.detail.message}`);
});

async function boot() {
  if (!(await isAuthenticated())) {
    await renderLogin();
    return;
  }
  if (supabaseConfigured) {
    try {
      await syncWithSupabase();
    } catch (error) {
      console.error('Não foi possível sincronizar com Supabase.', error);
    }
  }
  renderApp();
}

async function renderLogin() {
  const isSetup = !(await hasPassword());
  app.innerHTML = loginTemplate(isSetup);
  createIcons({ icons });

  document.querySelector('#toggle-password')?.addEventListener('click', () => {
    const input = document.querySelector('#password');
    input.type = input.type === 'password' ? 'text' : 'password';
  });
  document.querySelector('#login-form')?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const password = document.querySelector('#password').value;
    const error = document.querySelector('#login-error');
    try {
      if (isSetup) {
        const confirmation = document.querySelector('#password-confirm').value;
        if (password !== confirmation) throw new Error('As senhas não coincidem.');
        await setupPassword(password);
      } else {
        await login(password);
      }
      await boot();
    } catch (err) {
      error.textContent = err.message;
    }
  });
}

function renderApp() {
  app.innerHTML = shellTemplate('dashboard');
  const page = document.querySelector('#page-content');
  const router = new Router(async (path) => {
    const route = path.replace(/^\/|\/$/g,'') || 'dashboard';
    const baseRoute = route.split('/')[0];
    app.querySelectorAll('[data-route]').forEach((item) => item.classList.toggle('active', item.dataset.route === baseRoute));
    app.querySelectorAll('.nav-section').forEach((section) => {
      if (section.querySelector(`[data-route="${CSS.escape(baseRoute)}"]`)) section.open = true;
    });
    const mobileMenuButton = app.querySelector('[data-action="toggle-mobile-menu"]');
    mobileMenuButton?.classList.toggle('active', !['dashboard', 'sales', 'expenses', 'finance'].includes(baseRoute));
    document.querySelector('#topbar-title').textContent = titleFor(route);
    page.innerHTML = '<div class="empty-state">Carregando...</div>';
    switch (baseRoute) {
      case 'clients': await renderClients(page); break;
      case 'products': await renderProducts(page); break;
      case 'sales': await renderSales(page); break;
      case 'notes': await renderNotes(page); break;
      case 'finance': await renderFinance(page); break;
      case 'reminders': await renderReminders(page); break;
      case 'reports': await renderReports(page); break;
      case 'expenses': await renderExpenses(page, route.split('/')[1] ? decodeURIComponent(route.split('/')[1]) : ''); break;
      case 'settings': renderSettings(page); break;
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
    const action = event.target.closest('[data-action]')?.dataset.action;
    if (action === 'capture-note') captureNote();
    if (action === 'open-guide') {
      openGuide();
      app.querySelectorAll('.header-menu').forEach((menu) => { menu.open = false; });
    }
    if (action === 'cycle-theme') {
      cycleTheme();
      app.querySelectorAll('.header-menu').forEach((menu) => { menu.open = false; });
    }
    if (action === 'logout') handleLogout();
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

function titleFor(route) {
  const baseRoute = route.split('/')[0];
  return ({dashboard:'Visão geral',clients:'Clientes',products:'Produtos',sales:'Vendas',notes:'Anotações',finance:'Contas a receber',expenses:'Gastos',reminders:'Lembretes',reports:'Relatórios',settings:'Configurações'})[baseRoute] || 'Paula Frutuoso';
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
  const themes=['classic','soft','minimal','lilac','dark'];
  const current=localStorage.getItem('pf-theme')||'classic';
  applyTheme(themes[(themes.indexOf(current)+1)%themes.length]);
}

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('/service-worker.js').catch(() => {}));
}

boot();
