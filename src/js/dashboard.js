import { database } from './database.js';
import { formatMoney, formatDate, greeting, todayISO, escapeHTML } from './utils.js';
import { clientForm } from './clients.js';
import { saleForm } from './sales.js';
import { paymentForm } from './finance.js';
import { getDashboardPeriodRange, outstandingSalesCents, sumInCents, toCents } from './dashboard-metrics.js';
import { applyFinancialVisibility } from './financial-visibility.js';
import { createIcons } from './icons.js';

const periodLabels = {
  today: 'hoje',
  week: 'nesta semana',
  month: 'neste mês',
};

export async function renderDashboard(container) {
  const [clients, sales, payments, activities, profile] = await Promise.all([
    database.getAll('clients'),
    database.getAll('sales'),
    database.getAll('payments'),
    database.getAll('activities'),
    database.get('profiles', 'profile'),
  ]);
  const today = todayISO();
  const pendingCents = outstandingSalesCents(sales);
  const unpaidSales = sales.filter((sale) =>
    sale.status !== 'paid' && sale.status !== 'cancelled' && sale.dueDate
  );
  const overdueSales = unpaidSales.filter((sale) => sale.dueDate < today);
  const upcoming = unpaidSales
    .filter((sale) => sale.dueDate >= today)
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  const trackedSales = [...overdueSales, ...upcoming]
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
    .slice(0, 5);
  const recent = [...activities]
    .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''))
    .slice(0, 6);

  container.innerHTML = `
    <div class="page-heading">
      <div><h1>${greeting()}${profile?.name ? `, ${escapeHTML(profile.name)}` : ''}!</h1><p>O que está acontecendo com seu dinheiro?</p></div>
      <time class="dashboard-heading-meta" datetime="${today}">${formatDate(today, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'America/Recife' })}</time>
    </div>
    <section class="card panel dashboard-summary" aria-labelledby="dashboard-summary-heading">
      <div class="dashboard-period-heading">
        <div class="dashboard-summary-heading">
          <div><h2 id="dashboard-summary-heading">Resumo financeiro</h2><small class="metric-label" data-period-label>Movimentações ${periodLabels.month}</small></div>
          <button class="icon-button financial-visibility-toggle" type="button" aria-label="Valores financeiros visíveis" aria-pressed="false" aria-controls="dashboard-metrics"><i data-lucide="eye" aria-hidden="true"></i></button>
        </div>
        <div class="period-switch" role="group" aria-label="Período do resumo financeiro">
          ${[['today', 'Hoje'], ['week', 'Semana'], ['month', 'Mês']].map(([key, label]) => `<button type="button" data-period="${key}" aria-pressed="${key === 'month'}">${label}</button>`).join('')}
        </div>
      </div>
      <div class="metrics-grid" id="dashboard-metrics">
        ${metric('badge-dollar-sign', 'Vendido', 'period-sales')}
        ${metric('hand-coins', 'Recebido', 'period-received')}
        ${metric('clock-3', 'A receber', 'pending')}
        ${metric('triangle-alert', 'Cobranças atrasadas', 'overdue')}
      </div>
    </section>
    <section class="card panel dashboard-actions" aria-labelledby="dashboard-actions-heading">
      <div class="panel-header"><h2 id="dashboard-actions-heading">Ações rápidas</h2></div>
      <div class="shortcuts">
        <button class="shortcut" data-action="new-sale" type="button"><span class="shortcut-icon"><i data-lucide="shopping-bag" aria-hidden="true"></i></span><span>Nova venda</span></button>
        <button class="shortcut" data-action="new-client" type="button"><span class="shortcut-icon"><i data-lucide="user-plus" aria-hidden="true"></i></span><span>Novo cliente</span></button>
        <button class="shortcut" data-action="new-expense" type="button"><span class="shortcut-icon"><i data-lucide="receipt-text" aria-hidden="true"></i></span><span>Novo gasto</span></button>
        <button class="shortcut" data-action="payment" type="button"><span class="shortcut-icon"><i data-lucide="circle-dollar-sign" aria-hidden="true"></i></span><span>Registrar recebimento</span></button>
      </div>
    </section>
    <section class="card panel" style="margin-top:18px" aria-labelledby="dashboard-due-heading">
      <div class="panel-header"><h2 id="dashboard-due-heading">Cobranças para acompanhar</h2><button class="btn btn-ghost dashboard-view-all" data-route="finance" type="button">Ver todas</button></div>
      ${trackedSales.length ? trackedSales.map((sale) => {
        const client = clients.find((item) => item.id === sale.clientId);
        const balance = Math.max(0, toCents(sale.total) - toCents(sale.paid)) / 100;
        const overdue = sale.dueDate < today;
        return `<div class="list-row"><div class="list-main"><strong>${escapeHTML(client?.name || 'Cliente')}</strong><small class="${overdue ? 'dashboard-overdue' : ''}">${overdue ? 'Atrasada desde' : 'Vence'} ${formatDate(sale.dueDate)}</small></div><strong data-financial-value>${formatMoney(balance)}</strong></div>`;
      }).join('') : '<div class="empty-state"><i data-lucide="calendar-check"></i><div>Nenhuma cobrança próxima</div></div>'}
    </section>
    <section class="card panel" style="margin-top:18px" aria-labelledby="dashboard-activity-heading">
      <div class="panel-header"><h2 id="dashboard-activity-heading">Atividade recente</h2></div>
      ${recent.length ? recent.map((activity) => {
        const detail = String(activity.detail || '');
        const containsAmount = /R\$\s*[\d.]+,\d{2}/.test(detail);
        const detailValue = containsAmount ? `<small data-financial-value>${escapeHTML(detail)}</small>` : `<small>${escapeHTML(detail)}</small>`;
        return `<div class="list-row"><div class="list-main"><strong>${escapeHTML(activity.title || '')}</strong>${detailValue}</div><small>${formatDate(activity.createdAt)}</small></div>`;
      }).join('') : '<div class="empty-state"><i data-lucide="sparkles"></i><div>As novas movimentações aparecerão aqui</div></div>'}
    </section>`;

  container.querySelector('[data-action="new-client"]')?.addEventListener('click', () => clientForm());
  container.querySelector('[data-action="new-sale"]')?.addEventListener('click', () => saleForm());
  container.querySelector('[data-action="new-expense"]')?.addEventListener('click', () => { location.hash = '/expenses/new'; });
  container.querySelector('[data-action="payment"]')?.addEventListener('click', () => paymentForm());

  let valuesVisible = true;
  const financialValues = new Map(
    [...container.querySelectorAll('[data-financial-value]')].map((element) => [element, element.textContent])
  );
  const updateFinancialValues = () => applyFinancialVisibility(financialValues, valuesVisible);
  const setFinancialMetric = (key, value) => {
    const element = container.querySelector(`[data-metric="${key}"]`);
    financialValues.set(element, value);
    updateFinancialValues();
  };
  const visibilityButton = container.querySelector('.financial-visibility-toggle');
  visibilityButton.addEventListener('click', () => {
    valuesVisible = !valuesVisible;
    visibilityButton.setAttribute('aria-pressed', String(!valuesVisible));
    visibilityButton.setAttribute('aria-label', valuesVisible ? 'Valores financeiros visíveis' : 'Valores financeiros ocultos');
    visibilityButton.querySelector('[data-lucide]').setAttribute('data-lucide', valuesVisible ? 'eye' : 'eye-off');
    createIcons();
    updateFinancialValues();
  });

  const updatePeriod = (period) => {
    const { start, end } = getDashboardPeriodRange(period, today);
    const inRange = (value) => value >= start && value <= end;
    const periodSales = sales.filter((sale) => inRange(sale.date || ''));
    const periodPayments = payments.filter((payment) => inRange(payment.date || ''));
    container.querySelector('[data-period-label]').textContent = `Movimentações ${periodLabels[period]}`;
    setFinancialMetric('period-sales', formatMoney(sumInCents(periodSales, (sale) => sale.total) / 100));
    setFinancialMetric('period-received', formatMoney(sumInCents(periodPayments) / 100));
    setFinancialMetric('pending', formatMoney(pendingCents / 100));
    container.querySelector('[data-metric="overdue"]').textContent = String(overdueSales.length);
    container.querySelectorAll('[data-period]').forEach((button) => {
      button.setAttribute('aria-pressed', String(button.dataset.period === period));
    });
  };

  container.querySelectorAll('[data-period]').forEach((button) => {
    button.addEventListener('click', () => updatePeriod(button.dataset.period));
  });
  updatePeriod('month');
}

function metric(icon, label, key) {
  return `<article class="card metric"><div class="metric-top"><div class="metric-label">${label}</div><div class="metric-icon"><i data-lucide="${icon}" aria-hidden="true"></i></div></div><div class="metric-value" data-metric="${key}" aria-live="polite"></div></article>`;
}
