import { database } from './database.js';
import { formatMoney, formatDate, greeting, todayISO, escapeHTML } from './utils.js';
import { openModal } from './modal.js';
import { clientForm } from './clients.js';
import { saleForm } from './sales.js';
import { paymentForm } from './finance.js';

export async function renderDashboard(container) {
  const [clients, sales, payments, activities, profile] = await Promise.all([
    database.getAll('clients'), database.getAll('sales'), database.getAll('payments'), database.getAll('activities'), database.get('profiles', 'profile')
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
    <header class="dashboard-welcome">
      <div><p class="dashboard-eyebrow">Visão geral</p><h1>${greeting()}${profile?.name ? `, ${escapeHTML(profile.name)}` : ''}</h1><p>Seu negócio, em perspectiva.</p></div>
      <time datetime="${todayISO()}">${formatDate(todayISO(), { day: 'numeric', month: 'long', year: 'numeric' })}</time>
    </header>
    <details class="quick-actions">
      <summary><i data-lucide="plus"></i><span>Ações rápidas</span><small>Atalhos para o dia a dia</small><i class="quick-actions-chevron" data-lucide="chevron-down"></i></summary>
      <section class="shortcuts">
        <button class="shortcut" data-action="new-client"><span class="shortcut-icon"><i data-lucide="user-plus"></i></span><span>Novo cliente</span></button>
        <button class="shortcut" data-action="new-sale"><span class="shortcut-icon"><i data-lucide="shopping-bag"></i></span><span>Nova venda</span></button>
        <button class="shortcut" data-action="payment"><span class="shortcut-icon"><i data-lucide="circle-dollar-sign"></i></span><span>Registrar pagamento</span></button>
        <button class="shortcut" data-route="expenses/services/new"><span class="shortcut-icon"><i data-lucide="scissors"></i></span><span>Novo serviço</span></button>
        <button class="shortcut" data-route="expenses"><span class="shortcut-icon"><i data-lucide="receipt-text"></i></span><span>Planilha de gastos</span></button>
      </section>
    </details>
    <section class="metrics-grid" aria-label="Indicadores financeiros">
      ${metric('badge-dollar-sign','Vendido no mês',formatMoney(billed),'primary')}
      ${metric('hand-coins','Recebido no mês',formatMoney(received),'positive')}
      ${metric('clock-3','Total pendente',formatMoney(pending),'')}
      ${metric('users','Clientes',clients.length,'')}
      ${metric('triangle-alert','Pagamentos atrasados',overdue,overdue ? 'warning' : 'positive')}
    </section>
    <section class="dashboard-grid">
      <section class="card panel dashboard-chart-panel">
        <div class="panel-header"><div><h2>Panorama financeiro</h2><p>Faturamento, recebimentos e valores em aberto</p></div><span class="dashboard-period">${new Intl.DateTimeFormat('pt-BR', { month: 'long' }).format(new Date(`${currentMonth}-15T12:00:00`))}</span></div>
        <div class="dashboard-chart"><canvas id="finance-chart" role="img" aria-label="Gráfico comparativo de faturamento, recebimentos e valores em aberto"></canvas></div>
      </section>
      <section class="card panel dashboard-upcoming">
        <div class="panel-header"><div><h2>Próximos vencimentos</h2><p>Contas a receber</p></div><i data-lucide="calendar-clock"></i></div>
        ${upcoming.length ? upcoming.map((sale) => {
          const client = clients.find((item) => item.id === sale.clientId);
          return `<div class="list-row"><div class="list-main"><strong>${escapeHTML(client?.name || 'Cliente')}</strong><small>Vence em ${formatDate(sale.dueDate)}</small></div><strong>${formatMoney(sale.total - sale.paid)}</strong></div>`;
        }).join('') : '<div class="empty-state"><i data-lucide="calendar-check"></i><div>Nenhum vencimento próximo</div></div>'}
      </section>
    </section>
    <section class="card panel dashboard-activity">
      <div class="panel-header"><div><h2>Atividades recentes</h2><p>Últimas movimentações do negócio</p></div></div>
      ${recent.length ? recent.map((activity) => `<div class="list-row"><div class="list-main"><strong>${escapeHTML(activity.title || '')}</strong><small>${escapeHTML(activity.detail || '')}</small></div><time>${formatDate(activity.createdAt)}</time></div>`).join('') : '<div class="empty-state"><i data-lucide="activity"></i><div>As movimentações aparecerão aqui</div></div>'}
    </section>`;

  container.querySelector('[data-action="new-client"]')?.addEventListener('click', () => clientForm());
  container.querySelector('[data-action="new-sale"]')?.addEventListener('click', () => saleForm());
  container.querySelector('[data-action="payment"]')?.addEventListener('click', () => paymentForm());

  const { Chart } = await import('chart.js/auto');
  const canvas = container.querySelector('#finance-chart');
  const styles = getComputedStyle(document.body);
  const chartColors = {
    brand: styles.getPropertyValue('--brand-strong').trim(),
    positive: styles.getPropertyValue('--success').trim(),
    border: styles.getPropertyValue('--border').trim(),
    text: styles.getPropertyValue('--text-secondary').trim(),
  };
  if (canvas) new Chart(canvas, {
    type: 'bar',
    data: {
      labels: ['Faturamento', 'Recebido', 'Em aberto'],
      datasets: [{
        data: [billed, received, pending],
        backgroundColor: [chartColors.brand, chartColors.positive, chartColors.border],
        borderRadius: 4,
        barThickness: 18,
      }],
    },
    options: {
      indexAxis: 'y',
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { display: false }, tooltip: { callbacks: { label: (context) => formatMoney(context.parsed.x) } } },
      scales: {
        x: {
          beginAtZero: true,
          grid: { color: chartColors.border, drawTicks: false },
          border: { display: false },
          ticks: { color: chartColors.text, maxTicksLimit: 5, callback: (value) => `R$ ${new Intl.NumberFormat('pt-BR', { notation: 'compact', maximumFractionDigits: 1 }).format(value)}` },
        },
        y: { grid: { display: false }, border: { display: false }, ticks: { color: chartColors.text, font: { family: 'DM Sans', size: 12 } } },
      },
    },
  });
}

function metric(icon, label, value, tone) {
  return `<article class="metric ${tone ? `metric-${tone}` : ''}"><div class="metric-top"><div class="metric-label">${label}</div><div class="metric-icon"><i data-lucide="${icon}"></i></div></div><div class="metric-value">${value}</div></article>`;
}
