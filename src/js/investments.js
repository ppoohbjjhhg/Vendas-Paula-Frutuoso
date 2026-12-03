import { database } from './database.js';
import { closeModal, openModal } from './modal.js';
import { createIcons, icons } from 'lucide';
import { escapeHTML, formatDate, formatMoney, todayISO } from './utils.js';
import { toast } from './toast.js';

const PLAN_ID = 'investment-plan';

export async function renderInvestments(container) {
  const previousCanvas = container.querySelector('#investment-projection-chart');
  if (previousCanvas) {
    const { Chart } = await import('chart.js/auto');
    Chart.getChart(previousCanvas)?.destroy();
  }
  const records = await database.getAll('investments');
  const plan = records.find((record) => record.id === PLAN_ID) || {
    monthlyContribution: 0,
    annualRate: 5,
    years: 10,
  };
  const contributions = records
    .filter((record) => record.id !== PLAN_ID)
    .sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.createdAt || '').localeCompare(a.createdAt || ''));
  const invested = contributions.reduce((sum, record) => sum + positiveAmount(record.amount), 0);
  const monthlyContribution = positiveAmount(plan.monthlyContribution);
  const annualRate = positiveAmount(plan.annualRate);
  const years = Number.isInteger(Number(plan.years)) && Number(plan.years) > 0 ? Number(plan.years) : 10;
  const finalProjection = projectInvestment(invested, monthlyContribution, annualRate, years * 12);
  const totalContributions = invested + monthlyContribution * years * 12;

  container.innerHTML = `
    <div class="page-heading">
      <div><h1>Investimentos</h1><p>Acompanhe seus aportes e visualize uma projeção para o futuro.</p></div>
      <button class="btn btn-primary" id="add-investment"><i data-lucide="plus"></i> Registrar aporte</button>
    </div>
    <section class="investment-metrics" aria-label="Resumo dos investimentos">
      <article class="card investment-metric"><small>Já investido</small><strong>${formatMoney(invested)}</strong><span>${contributions.length} ${contributions.length === 1 ? 'aporte registrado' : 'aportes registrados'}</span></article>
      <article class="card investment-metric"><small>Projeção em ${years} ${years === 1 ? 'ano' : 'anos'}</small><strong>${formatMoney(finalProjection)}</strong><span>Com aportes mensais de ${formatMoney(monthlyContribution)}</span></article>
      <article class="card investment-metric"><small>Rendimento estimado</small><strong>${formatMoney(Math.max(0, finalProjection - totalContributions))}</strong><span>Estimativa sobre o total aportado</span></article>
    </section>
    <section class="investment-layout">
      <article class="card panel investment-plan-card">
        <div class="panel-header"><div><h2>Planeje seus aportes</h2><p>Defina quanto pretende investir por mês.</p></div><i data-lucide="target"></i></div>
        <form id="investment-plan-form">
          <div class="form-grid">
            <div class="field full"><label for="investment-monthly">Aporte mensal planejado (R$)</label><input class="input" id="investment-monthly" name="monthlyContribution" type="number" min="0" step="0.01" inputmode="decimal" value="${escapeHTML(monthlyContribution)}" required /></div>
            <div class="field"><label for="investment-rate">Rentabilidade anual estimada (%)</label><input class="input" id="investment-rate" name="annualRate" type="number" min="0" max="100" step="0.1" inputmode="decimal" value="${escapeHTML(annualRate)}" required /></div>
            <div class="field"><label for="investment-years">Prazo (anos)</label><input class="input" id="investment-years" name="years" type="number" min="1" max="50" step="1" value="${escapeHTML(years)}" required /></div>
          </div>
          <button class="btn btn-secondary investment-simulate" type="submit"><i data-lucide="refresh-cw"></i> Atualizar projeção</button>
        </form>
        <p class="investment-disclaimer">Projeção ilustrativa: considera o total já investido como saldo inicial de hoje, aportes no fim de cada mês e rentabilidade anual constante convertida para taxa mensal; não inclui impostos ou taxas. O resultado real pode ser diferente.</p>
      </article>
      <article class="card panel investment-projection-card">
        <div class="panel-header"><div><h2>Projeção visual</h2><p>Valor investido e saldo estimado ao longo do tempo.</p></div></div>
        <div class="investment-chart"><canvas id="investment-projection-chart" aria-label="Gráfico de projeção dos investimentos"></canvas></div>
      </article>
    </section>
    <section class="card panel investment-milestones">
      <div class="panel-header"><h2>Marcos da projeção</h2></div>
      ${milestones(invested, monthlyContribution, annualRate, years)}
    </section>
    <section class="card panel investment-history">
      <div class="panel-header"><div><h2>Meus aportes</h2><p>Registre cada valor que você realmente investiu.</p></div></div>
      ${contributions.length ? `<div class="expense-table-scroll"><table class="expense-table investment-table">
        <thead><tr><th>Data</th><th>Descrição</th><th>Valor investido</th><th><span class="visually-hidden">Ações</span></th></tr></thead>
        <tbody>${contributions.map((record) => `<tr>
          <td>${formatDate(record.date)}</td><td class="expense-description">${escapeHTML(record.description || 'Aporte')}</td>
          <td class="expense-amount">${formatMoney(record.amount)}</td>
          <td class="expense-row-actions"><button class="icon-button" data-delete-investment="${escapeHTML(record.id)}" aria-label="Excluir aporte ${escapeHTML(record.description || '')}"><i data-lucide="trash-2"></i></button></td>
        </tr>`).join('')}</tbody>
      </table></div>` : '<div class="empty-state investment-empty"><i data-lucide="landmark"></i><div>Nenhum aporte registrado</div><small>Registre um aporte para acompanhar o total já investido.</small></div>'}
    </section>`;

  container.querySelector('#add-investment').addEventListener('click', () => showContributionForm(container));
  container.querySelector('#investment-plan-form').addEventListener('submit', (event) => savePlan(event, container));
  container.querySelectorAll('[data-delete-investment]').forEach((button) => {
    button.addEventListener('click', () => deleteContribution(button.dataset.deleteInvestment, container));
  });
  createIcons({ icons });
  await renderProjectionChart(container, invested, monthlyContribution, annualRate, years);
}

async function savePlan(event, container) {
  event.preventDefault();
  const form = event.currentTarget;
  if (!form.reportValidity()) return;
  const fields = Object.fromEntries(new FormData(form));
  const monthlyContribution = Number(fields.monthlyContribution);
  const annualRate = Number(fields.annualRate);
  const years = Number(fields.years);
  if (!Number.isFinite(monthlyContribution) || monthlyContribution < 0
    || !Number.isFinite(annualRate) || annualRate < 0 || annualRate > 100
    || !Number.isInteger(years) || years < 1 || years > 50) {
    toast('Confira o aporte, a rentabilidade e um prazo entre 1 e 50 anos.');
    return;
  }
  const button = form.querySelector('[type="submit"]');
  button.disabled = true;
  try {
    await database.put('investments', {
      id: PLAN_ID,
      type: 'plan',
      monthlyContribution,
      annualRate,
      years,
    });
  } catch (error) {
    button.disabled = false;
    toast(`Não foi possível salvar o plano: ${error.message}`);
    return;
  }
  toast('Projeção atualizada');
  try {
    await renderInvestments(container);
  } catch (error) {
    toast(`Plano salvo, mas a projeção não pôde ser atualizada: ${error.message}`);
  }
}

function showContributionForm(container) {
  openModal('Registrar aporte', `
    <form id="investment-contribution-form">
      <div class="form-grid">
        <div class="field"><label for="contribution-date">Data do aporte</label><input class="input" id="contribution-date" name="date" type="date" value="${todayISO()}" required /></div>
        <div class="field"><label for="contribution-amount">Valor investido (R$)</label><input class="input" id="contribution-amount" name="amount" type="number" min="0.01" step="0.01" inputmode="decimal" placeholder="0,00" required /></div>
        <div class="field full"><label for="contribution-description">Descrição</label><input class="input" id="contribution-description" name="description" maxlength="100" placeholder="Ex.: aporte mensal, CDB, reserva" required /></div>
      </div>
      <div class="modal-footer">
        <button class="btn btn-ghost" type="button" id="cancel-investment">Cancelar</button>
        <button class="btn btn-primary" type="submit"><i data-lucide="check"></i> Salvar aporte</button>
      </div>
    </form>`);
  createIcons({ icons });
  document.querySelector('#cancel-investment').addEventListener('click', closeModal);
  document.querySelector('#investment-contribution-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    if (!form.reportValidity()) return;
    const fields = Object.fromEntries(new FormData(form));
    const amount = Number(fields.amount);
    const description = String(fields.description || '').trim();
    if (!description || !Number.isFinite(amount) || amount <= 0) {
      toast('Informe uma descrição e um valor maior que zero.');
      return;
    }
    const button = form.querySelector('[type="submit"]');
    button.disabled = true;
    try {
      await database.put('investments', { type: 'contribution', date: fields.date, amount, description });
    } catch (error) {
      button.disabled = false;
      toast(`Não foi possível salvar o aporte: ${error.message}`);
      return;
    }
    closeModal();
    toast('Aporte registrado');
    try {
      await renderInvestments(container);
    } catch (error) {
      toast(`Aporte salvo, mas a tela não pôde ser atualizada: ${error.message}`);
    }
  });
}

async function deleteContribution(id, container) {
  if (!window.confirm('Excluir este aporte registrado?')) return;
  try {
    await database.delete('investments', id);
  } catch (error) {
    toast(`Não foi possível excluir o aporte: ${error.message}`);
    return;
  }
  toast('Aporte excluído');
  try {
    await renderInvestments(container);
  } catch (error) {
    toast(`Aporte excluído, mas a tela não pôde ser atualizada: ${error.message}`);
  }
}

function projectInvestment(current, monthly, annualRate, months) {
  const monthlyRate = (1 + annualRate / 100) ** (1 / 12) - 1;
  if (monthlyRate === 0) return current + monthly * months;
  const growth = (1 + monthlyRate) ** months;
  return current * growth + monthly * ((growth - 1) / monthlyRate);
}

function milestones(current, monthly, rate, years) {
  const yearsToShow = [...new Set([1, 3, 5, 10, years].filter((year) => year <= years))];
  return `<div class="investment-milestone-list">${yearsToShow.map((year) => {
    const contributed = current + monthly * year * 12;
    const projected = projectInvestment(current, monthly, rate, year * 12);
    return `<div class="investment-milestone"><div><strong>${year} ${year === 1 ? 'ano' : 'anos'}</strong><small>Investido: ${formatMoney(contributed)}</small></div><div><strong>${formatMoney(projected)}</strong><small>Saldo estimado</small></div></div>`;
  }).join('')}</div>`;
}

async function renderProjectionChart(container, invested, monthly, rate, years) {
  const { Chart } = await import('chart.js/auto');
  const canvas = container.querySelector('#investment-projection-chart');
  if (!canvas) return;
  Chart.getChart(canvas)?.destroy();
  const labels = [];
  const projectedValues = [];
  const contributionValues = [];
  for (let year = 0; year <= years; year += 1) {
    labels.push(year === 0 ? 'Hoje' : `${year} ${year === 1 ? 'ano' : 'anos'}`);
    contributionValues.push(invested + monthly * year * 12);
    projectedValues.push(projectInvestment(invested, monthly, rate, year * 12));
  }
  const styles = getComputedStyle(document.body);
  const brand = styles.getPropertyValue('--brand-strong').trim();
  const muted = styles.getPropertyValue('--text-secondary').trim();
  const border = styles.getPropertyValue('--border').trim();
  const surface = styles.getPropertyValue('--brand-tint').trim();
  new Chart(canvas, {
    type: 'line',
    data: {
      labels,
      datasets: [
        { label: 'Total aportado', data: contributionValues, borderColor: muted, backgroundColor: muted, borderWidth: 2, pointRadius: 2, tension: 0.25 },
        { label: 'Saldo projetado', data: projectedValues, borderColor: brand, backgroundColor: surface, borderWidth: 2, pointRadius: 3, tension: 0.25, fill: true },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { intersect: false, mode: 'index' },
      plugins: {
        legend: { position: 'bottom', labels: { color: muted, font: { family: 'DM Sans', size: 11 }, boxWidth: 10, boxHeight: 10, usePointStyle: true } },
        tooltip: { callbacks: { label: (context) => `${context.dataset.label}: ${formatMoney(context.raw)}` } },
      },
      scales: { y: { beginAtZero: true, grid: { color: border }, border: { display: false }, ticks: { color: muted, callback: (value) => formatMoney(value) } }, x: { grid: { display: false }, border: { display: false }, ticks: { color: muted } } },
    },
  });
}

function positiveAmount(value) {
  const amount = Number(value);
  return Number.isFinite(amount) && amount > 0 ? amount : 0;
}
