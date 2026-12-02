import { database } from './database.js';
import { formatMoney, formatDate, greeting, todayISO } from './utils.js';
import { openModal } from './modal.js';
import { clientForm } from './clients.js';
import { saleForm } from './sales.js';
import { paymentForm } from './finance.js';

export async function renderDashboard(container) {
  const [clients, sales, payments, activities] = await Promise.all([
    database.getAll('clients'), database.getAll('sales'), database.getAll('payments'), database.getAll('activities')
  ]);
  const currentMonth = todayISO().slice(0, 7);
  const monthSales = sales.filter((sale) => (sale.date || '').startsWith(currentMonth));
  const monthPayments = payments.filter((payment) => (payment.date || '').startsWith(currentMonth));
  const billed = monthSales.reduce((sum, sale) => sum + Number(sale.total || 0), 0);
  const received = monthPayments.reduce((sum, payment) => sum + Number(payment.amount || 0), 0);
  const pending = sales.reduce((sum, sale) => sum + Math.max(0, Number(sale.total || 0) - Number(sale.paid || 0)), 0);
  const overdue = sales.filter((sale) => sale.status !== 'paid' && sale.dueDate && sale.dueDate < todayISO()).length;
  const recent = activities.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')).slice(0, 6);
  const upcoming = sales.filter((sale) => sale.status !== 'paid' && sale.dueDate && sale.dueDate >= todayISO())
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate)).slice(0, 5);

  container.innerHTML = `
    <div class="page-heading"><div><h1>${greeting()}, Paula!</h1><p>Acompanhe seu negócio em um só lugar.</p></div></div>
    <button class="card note-hero" data-action="capture-note"><span class="note-hero-icon"><i data-lucide="camera"></i></span><span class="note-hero-copy"><strong>Registrar anotação</strong><small>Fotografe suas notas para organizar depois</small></span><i class="note-hero-arrow" data-lucide="arrow-up-right"></i></button>
    <details class="card quick-actions">
      <summary><i data-lucide="zap"></i><span>Ações rápidas</span><small>Toque para abrir</small><i class="quick-actions-chevron" data-lucide="chevron-down"></i></summary>
      <section class="shortcuts">
        <button class="shortcut" data-action="new-client"><span class="shortcut-icon"><i data-lucide="user-plus"></i></span><span>Novo cliente</span></button>
        <button class="shortcut" data-action="new-sale"><span class="shortcut-icon"><i data-lucide="shopping-bag"></i></span><span>Nova venda</span></button>
        <button class="shortcut" data-action="payment"><span class="shortcut-icon"><i data-lucide="circle-dollar-sign"></i></span><span>Registrar pagamento</span></button>
        <button class="shortcut" data-route="expenses"><span class="shortcut-icon"><i data-lucide="receipt-text"></i></span><span>Planilha de gastos</span></button>
      </section>
    </details>
    <section class="metrics-grid">
      ${metric('badge-dollar-sign','Vendido no mês',formatMoney(billed))}
      ${metric('hand-coins','Recebido no mês',formatMoney(received))}
      ${metric('clock-3','Total pendente',formatMoney(pending))}
      ${metric('users','Clientes',clients.length)}
      ${metric('triangle-alert','Pagamentos atrasados',overdue)}
    </section>
    <section class="dashboard-grid">
      <div class="card panel">
        <div class="panel-header"><h2>Resumo financeiro</h2><small class="metric-label">Mês atual</small></div>
        ${[
          ['Faturamento', formatMoney(billed)],
          ['Recebimentos', formatMoney(received)],
          ['Valores em aberto', formatMoney(pending)],
        ].map(([label, value]) => `<div class="list-row"><div class="list-main"><strong>${label}</strong></div><strong>${value}</strong></div>`).join('')}
        <div style="height:220px;margin-top:18px"><canvas id="finance-chart"></canvas></div>
      </div>
      <div class="card panel">
        <div class="panel-header"><h2>Próximos vencimentos</h2></div>
        ${upcoming.length ? upcoming.map((sale) => {
          const client = clients.find((item) => item.id === sale.clientId);
          return `<div class="list-row"><div class="list-main"><strong>${client?.name || 'Cliente'}</strong><small>Vence em ${formatDate(sale.dueDate)}</small></div><strong>${formatMoney(sale.total - sale.paid)}</strong></div>`;
        }).join('') : '<div class="empty-state"><i data-lucide="calendar-check"></i><div>Nenhum vencimento próximo</div></div>'}
      </div>
    </section>
    <section class="card panel" style="margin-top:18px">
      <div class="panel-header"><h2>Atividades recentes</h2></div>
      ${recent.length ? recent.map((activity) => `<div class="list-row"><div class="list-main"><strong>${activity.title}</strong><small>${activity.detail || ''}</small></div><small>${formatDate(activity.createdAt)}</small></div>`).join('') : '<div class="empty-state"><i data-lucide="sparkles"></i><div>As novas movimentações aparecerão aqui</div></div>'}
    </section>`;

  container.querySelector('[data-action="new-client"]')?.addEventListener('click', () => clientForm());
  container.querySelector('[data-action="new-sale"]')?.addEventListener('click', () => saleForm());
  container.querySelector('[data-action="payment"]')?.addEventListener('click', () => paymentForm());

  const { Chart } = await import('chart.js/auto');
  const canvas = container.querySelector('#finance-chart');
  if (canvas) new Chart(canvas, {
    type: 'bar',
    data: { labels: ['Faturamento', 'Recebido', 'Pendente'], datasets: [{ data: [billed, received, pending], backgroundColor: ['#F8D7E3', '#D96B96', '#EBA7C0'], borderRadius: 8 }] },
    options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true, ticks: { callback: (v) => `R$ ${v}` } } } }
  });
}

function metric(icon, label, value) {
  return `<article class="card metric"><div class="metric-top"><div class="metric-label">${label}</div><div class="metric-icon"><i data-lucide="${icon}"></i></div></div><div class="metric-value">${value}</div></article>`;
}
