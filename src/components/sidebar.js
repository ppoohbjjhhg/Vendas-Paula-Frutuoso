const sections = [
  {
    label: 'Cadastros',
    icon: 'users-round',
    items: [['clients', 'users', 'Clientes'], ['products', 'package', 'Produtos']],
  },
  {
    label: 'Movimentações',
    icon: 'arrow-left-right',
    items: [
      ['sales', 'shopping-bag', 'Vendas'],
      ['expenses', 'receipt-text', 'Gastos'],
      ['finance', 'wallet-cards', 'Contas a receber'],
      ['notes', 'notebook-pen', 'Anotações'],
    ],
  },
  {
    label: 'Acompanhamento',
    icon: 'chart-no-axes-column-increasing',
    items: [['reminders', 'bell', 'Lembretes'], ['reports', 'chart-column', 'Relatórios']],
  },
];

function isActive(active, route) {
  return active.split('/')[0] === route;
}

function navItem([route, icon, label], active) {
  return `<button class="nav-item ${isActive(active, route) ? 'active' : ''}" data-route="${route}"><i data-lucide="${icon}"></i><span>${label}</span></button>`;
}

function sectionMenu(active) {
  return `
    ${navItem(['dashboard', 'house', 'Início'], active)}
    ${sections.map(({ label, icon, items }) => {
      const sectionActive = items.some(([route]) => isActive(active, route));
      return `<details class="nav-section" ${sectionActive ? 'open' : ''}>
        <summary><i data-lucide="${icon}"></i><span>${label}</span><i class="nav-chevron" data-lucide="chevron-down"></i></summary>
        <div class="nav-section-items">${items.map((item) => navItem(item, active)).join('')}</div>
      </details>`;
    }).join('')}
    ${navItem(['settings', 'settings', 'Configurações'], active)}`;
}

function headerMenu() {
  return `<details class="header-menu">
    <summary class="icon-button" aria-label="Mais opções"><i data-lucide="ellipsis"></i></summary>
    <div class="header-menu-panel">
      <button data-action="open-guide"><i data-lucide="circle-help"></i><span>Como usar</span></button>
      <button data-route="settings"><i data-lucide="settings"></i><span>Configurações</span></button>
      <button data-action="cycle-theme"><i data-lucide="palette"></i><span>Alterar tema</span></button>
      <button data-action="logout"><i data-lucide="log-out"></i><span>Sair</span></button>
    </div>
  </details>`;
}

export function shellTemplate(active) {
  const quickRoutes = [
    ['dashboard', 'house', 'Início'],
    ['sales', 'shopping-bag', 'Vendas'],
    ['expenses', 'receipt-text', 'Gastos'],
    ['finance', 'wallet-cards', 'Contas'],
  ];
  return `
    <div class="app-shell">
      <aside class="sidebar">
        <div class="brand"><img class="profile-photo" src="/images/paula-profile.jpg" alt="Foto de Paula Frutuoso" /><div><div class="brand-name">PAULA FRUTUOSO</div><div class="brand-sub">Gestão de Vendas</div></div></div>
        <nav class="nav-list" aria-label="Navegação principal">${sectionMenu(active)}</nav>
      </aside>
      <main class="main">
        <header class="topbar">
          <div class="topbar-title" id="topbar-title"></div>
          <div class="topbar-actions"><button class="btn btn-primary note-capture-button" data-action="capture-note"><i data-lucide="camera"></i> Registrar anotação</button>${headerMenu()}</div>
        </header>
        <header class="mobile-header">
          <div class="mobile-brand"><img class="profile-photo profile-photo-mobile" src="/images/paula-profile.jpg" alt="Foto de Paula Frutuoso" /><span>PAULA FRUTUOSO</span></div>
          <div class="mobile-header-actions"><button class="icon-button note-capture-icon" data-action="capture-note" aria-label="Registrar anotação"><i data-lucide="camera"></i></button>${headerMenu()}</div>
        </header>
        <div class="mobile-menu-panel" id="mobile-menu" hidden>
          <div class="mobile-menu-heading"><strong>Menu</strong><button class="icon-button" data-action="close-mobile-menu" aria-label="Fechar menu"><i data-lucide="x"></i></button></div>
          <nav class="nav-list" aria-label="Todas as seções">${sectionMenu(active)}</nav>
        </div>
        <section class="content" id="page-content"></section>
        <nav class="bottom-nav" aria-label="Acesso rápido">
          ${quickRoutes.map((item) => navItem(item, active)).join('')}
          <button class="mobile-menu-trigger" data-action="toggle-mobile-menu" aria-expanded="false"><i data-lucide="menu"></i><span>Menu</span></button>
        </nav>
      </main>
    </div>`;
}
