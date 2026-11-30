import { logout } from '../js/auth.js';

const items = [
  ['dashboard', 'layout-dashboard', 'Início'],
  ['clients', 'users', 'Clientes'],
  ['products', 'package', 'Produtos'],
  ['sales', 'shopping-bag', 'Vendas'],
  ['finance', 'wallet-cards', 'Financeiro'],
  ['reminders', 'bell', 'Lembretes'],
  ['reports', 'chart-column', 'Relatórios'],
];

export function shellTemplate(active) {
  return `
    <div class="app-shell">
      <aside class="sidebar">
        <div class="brand"><img class="profile-photo" src="/images/paula-profile.jpg" alt="Foto de Paula Frutuoso" /><div><div class="brand-name">PAULA FRUTUOSO</div><div class="brand-sub">Gestão de Vendas</div></div></div>
        <nav class="nav-list">${items.map(([route, icon, label]) => `<button class="nav-item ${active === route ? 'active' : ''}" data-route="${route}"><i data-lucide="${icon}"></i><span>${label}</span></button>`).join('')}</nav>
        <div class="sidebar-bottom"><button class="nav-item" data-route="settings"><i data-lucide="settings"></i><span>Configurações</span></button></div>
      </aside>
      <main class="main">
        <header class="topbar">
          <div class="topbar-title" id="topbar-title"></div>
          <div class="topbar-actions"><button class="icon-button" id="theme-button" aria-label="Alterar tema"><i data-lucide="palette"></i></button><img class="profile-photo profile-photo-small" src="/images/paula-profile.jpg" alt="Paula Frutuoso" /><button class="icon-button" id="logout-button" aria-label="Sair"><i data-lucide="log-out"></i></button></div>
        </header>
        <header class="mobile-header">
          <div class="mobile-brand"><img class="profile-photo profile-photo-mobile" src="/images/paula-profile.jpg" alt="Foto de Paula Frutuoso" /><span>PAULA FRUTUOSO</span></div>
          <button class="icon-button" id="mobile-theme-button" aria-label="Alterar tema"><i data-lucide="palette"></i></button>
        </header>
        <section class="content" id="page-content"></section>
        <nav class="bottom-nav">
          ${[
            ['dashboard','layout-dashboard','Início'], ['clients','users','Clientes'], ['sales','plus','Venda'],
            ['finance','wallet-cards','Finanças'], ['reports','chart-column','Relatórios']
          ].map(([route, icon, label]) => `<button class="${active === route ? 'active' : ''}" data-route="${route}"><i data-lucide="${icon}"></i><span>${label}</span></button>`).join('')}
        </nav>
      </main>
    </div>`;
}
