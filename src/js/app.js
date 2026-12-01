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
    app.querySelectorAll('[data-route]').forEach((item) => item.classList.toggle('active', item.dataset.route === route));
    document.querySelector('#topbar-title').textContent = titleFor(route);
    page.innerHTML = '<div class="empty-state">Carregando...</div>';
    switch (route) {
      case 'clients': await renderClients(page); break;
      case 'products': await renderProducts(page); break;
      case 'sales': await renderSales(page); break;
      case 'notes': await renderNotes(page); break;
      case 'finance': await renderFinance(page); break;
      case 'reminders': await renderReminders(page); break;
      case 'reports': await renderReports(page); break;
      case 'settings': renderSettings(page); break;
      default: await renderDashboard(page);
    }
    createIcons({ icons });
  });

  app.querySelectorAll('[data-route]').forEach((item) => item.addEventListener('click', () => {
    router.navigate(`/${item.dataset.route}`);
  }));
  document.querySelector('#logout-button')?.addEventListener('click', async () => {
    try {
      await logout();
      await boot();
    } catch (error) {
      toast(`Não foi possível sair: ${error.message}`);
    }
  });
  document.querySelector('#theme-button')?.addEventListener('click', () => cycleTheme());
  document.querySelector('#mobile-theme-button')?.addEventListener('click', () => cycleTheme());
  app.onclick = (event) => {
    if (event.target.closest('[data-action="capture-note"]')) captureNote();
    if (event.target.closest('[data-action="open-guide"]')) openGuide();
  };
  router.start();
  createIcons({ icons });
  startNotificationMonitor();
}

function titleFor(route) {
  return ({dashboard:'Visão geral',clients:'Clientes',products:'Produtos',sales:'Vendas',notes:'Anotações',finance:'Financeiro',reminders:'Lembretes',reports:'Relatórios',settings:'Configurações'})[route] || 'Paula Frutuoso';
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
