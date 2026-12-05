import { database } from './database.js';
import { closeModal, openModal } from './modal.js';
import { createIcons } from './icons.js';
import { escapeHTML, formatDate, formatMoney, todayISO } from './utils.js';
import { toast } from './toast.js';

const categories = ['Supermercado', 'Moradia', 'Transporte', 'Saúde', 'Contas', 'Lazer', 'Outros'];

export async function renderExpenses(container, sheetId = '', action = '') {
  if (sheetId === 'services') {
    await renderServiceRecords(container);
    if (action === 'new') showServiceForm(null, container);
    return;
  }
  const sheets = await database.getAll('expense_sheets');
  if (sheetId === 'new') {
    if (sheets.length) showExpenseForm(null, null, container, sheets);
    else await renderSheetList(container, sheets);
    return;
  }
  if (sheetId) {
    const sheet = sheets.find((item) => item.id === sheetId);
    if (!sheet) {
      container.innerHTML = `
        <div class="page-heading"><div><h1>Planilha não encontrada</h1><p>Ela pode ter sido excluída ou não estar sincronizada.</p></div></div>
        <button class="btn btn-secondary" data-expense-back><i data-lucide="arrow-left"></i> Voltar às planilhas</button>`;
      container.querySelector('[data-expense-back]').addEventListener('click', () => { location.hash = '/expenses'; });
      createIcons();
      return;
    }
    renderSheet(container, sheet);
    return;
  }

  await renderSheetList(container, sheets);
}

async function renderSheetList(container, sheets) {
  const orderedSheets = [...sheets].sort((a, b) => (b.updatedAt || b.createdAt || '').localeCompare(a.updatedAt || a.createdAt || ''));
  const [cashEntries, investmentEntries] = await Promise.all([
    database.getAll('cash_entries'),
    database.getAll('investments'),
  ]);
  cashEntries
    .sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.createdAt || '').localeCompare(a.createdAt || ''));
  const totalInvested = sheetTotal(investmentEntries.filter((entry) => entry.id !== 'investment-plan'));
  const selectedSheetIds = new Set(orderedSheets.map((sheet) => sheet.id));
  const cashTotal = sheetTotal(cashEntries);
  container.innerHTML = `
    <div class="page-heading">
      <div><h1>Gastos e caixa</h1><p>Veja suas entradas, gastos e saldo em um só lugar.</p></div>
      <div class="expense-actions">
        <button class="btn btn-secondary" id="open-service-register"><i data-lucide="scissors"></i> Serviços prestados</button>
        <button class="btn btn-primary" id="create-expense-sheet"><i data-lucide="plus"></i> Nova planilha</button>
      </div>
    </div>
    <section class="expense-overview">
      <div class="expense-overview-heading">
        <div><h2>Resumo financeiro</h2><p>Selecione as planilhas que deseja somar.</p></div>
        <div class="expense-selection-actions">
          <button class="btn btn-ghost" id="select-all-expense-sheets" ${orderedSheets.length ? '' : 'disabled'}>Selecionar todas</button>
          <button class="btn btn-ghost" id="clear-expense-sheets" ${orderedSheets.length ? '' : 'disabled'}>Limpar seleção</button>
        </div>
      </div>
      ${orderedSheets.length ? `<div class="expense-sheet-selectors" aria-label="Planilhas incluídas no resumo">
        ${orderedSheets.map((sheet) => `<label class="expense-sheet-selector">
          <input type="checkbox" data-select-expense-sheet="${escapeHTML(sheet.id)}" checked />
          <span>${escapeHTML(sheet.name || 'Planilha de gastos')}</span>
          <strong>${formatMoney(sheetTotal(Array.isArray(sheet.entries) ? sheet.entries : []))}</strong>
        </label>`).join('')}
      </div>` : '<p class="expense-selection-empty">Crie uma planilha para começar a consolidar seus gastos.</p>'}
      <p class="expense-selection-note">A soma considera somente as planilhas marcadas. Evite selecionar planilhas com os mesmos gastos duplicados.</p>
      <div class="expense-overview-metrics">
        <article class="card expense-overview-metric"><small>Entradas no caixa</small><strong id="cash-total">${formatMoney(cashTotal)}</strong><span>Salário e outras entradas</span></article>
        <article class="card expense-overview-metric expense-invested"><small>Dinheiro investido em gastos</small><strong id="selected-expense-total">${formatMoney(sheetTotal(orderedSheets.flatMap((sheet) => Array.isArray(sheet.entries) ? sheet.entries : [])))}</strong><span id="selected-sheet-count">${orderedSheets.length} planilha(s) selecionada(s)</span></article>
        <article class="card expense-overview-metric expense-invested"><small>Investido</small><strong id="cash-invested">${formatMoney(totalInvested)}</strong><span>Aportes já abatidos do caixa</span></article>
        <article class="card expense-overview-metric"><small>Saldo do caixa</small><strong id="cash-balance">${formatMoney(cashTotal - sheetTotal(orderedSheets.flatMap((sheet) => Array.isArray(sheet.entries) ? sheet.entries : [])) - totalInvested)}</strong><span>Entradas menos gastos e investimentos</span></article>
      </div>
      <p class="expense-selection-note">Todos os aportes registrados em Investimentos são abatidos automaticamente do saldo do caixa, sem precisar selecionar uma planilha.</p>
      <div class="expense-charts">
        <article class="card panel"><div class="panel-header"><h3>Gastos por planilha</h3></div><div class="expense-chart"><canvas id="expense-sheets-chart" aria-label="Gráfico de gastos por planilha"></canvas></div></article>
        <article class="card panel"><div class="panel-header"><h3>Gastos por tópico</h3></div><div class="expense-chart"><canvas id="expense-categories-chart" aria-label="Gráfico de gastos por tópico"></canvas></div></article>
      </div>
      <section class="card panel expense-category-panel">
        <div class="panel-header"><h3>Gastos por tópico</h3><small id="expense-category-count"></small></div>
        <div id="expense-category-breakdown"></div>
      </section>
    </section>
    <section class="card panel cash-register">
      <div class="panel-header"><div><h2>Caixa</h2><p>Registre o salário e qualquer outro dinheiro que entrar.</p></div><button class="btn btn-primary" id="add-cash-entry"><i data-lucide="plus"></i> Registrar entrada</button></div>
      ${cashEntries.length ? `<div class="cash-entry-list">
        ${cashEntries.map((entry) => `<div class="list-row cash-entry-row">
          <div class="list-main"><strong>${escapeHTML(entry.description || entry.source || 'Entrada')}</strong><small>${escapeHTML(entry.source || 'Outra entrada')} · ${formatDate(entry.date)}</small></div>
          <strong class="amount-positive">${formatMoney(entry.amount)}</strong>
          <button class="icon-button" data-delete-cash-entry="${escapeHTML(entry.id)}" aria-label="Excluir entrada ${escapeHTML(entry.description || entry.source || '')}"><i data-lucide="trash-2"></i></button>
        </div>`).join('')}
      </div>` : '<div class="empty-state cash-empty"><i data-lucide="wallet"></i><div>Nenhuma entrada registrada</div><small>Adicione seu salário ou qualquer outro valor que entrar.</small></div>'}
    </section>
    <section class="expense-sheet-section">
      <div class="panel-header"><div><h2>Minhas planilhas</h2><p>Abra uma planilha para adicionar ou editar gastos.</p></div></div>
    ${orderedSheets.length ? `<section class="expense-sheet-list" aria-label="Suas planilhas">
      ${orderedSheets.map((sheet) => {
        const entries = Array.isArray(sheet.entries) ? sheet.entries : [];
        return `<button class="card expense-sheet-card" data-open-expense-sheet="${escapeHTML(sheet.id)}">
          <span class="expense-sheet-icon"><i data-lucide="table-2"></i></span>
          <span class="expense-sheet-copy"><strong>${escapeHTML(sheet.name || 'Planilha de gastos')}</strong><small>${entries.length} ${entries.length === 1 ? 'lançamento' : 'lançamentos'} · Atualizada ${formatDate(sheet.updatedAt || sheet.createdAt)}</small></span>
          <span class="expense-sheet-total">${formatMoney(sheetTotal(entries))}</span>
          <i class="expense-sheet-arrow" data-lucide="chevron-right"></i>
        </button>`;
      }).join('')}
    </section>` : `
      <section class="card panel expense-empty">
        <div class="empty-state"><i data-lucide="receipt-text"></i><div>Nenhuma planilha criada</div><small>Crie uma planilha para separar seus gastos por tipo.</small></div>
        <div class="expense-actions">
          <button class="btn btn-secondary" id="open-service-register-empty"><i data-lucide="scissors"></i> Serviços prestados</button>
          <button class="btn btn-primary" data-create-first-sheet><i data-lucide="plus"></i> Criar primeira planilha</button>
        </div>
      </section>`}
    </section>`;

  container.querySelector('#create-expense-sheet')?.addEventListener('click', () => showCreateSheet(sheets));
  container.querySelector('[data-create-first-sheet]')?.addEventListener('click', () => showCreateSheet(sheets));
  container.querySelector('#open-service-register, #open-service-register-empty')?.addEventListener('click', () => { location.hash = '/expenses/services'; });
  container.querySelector('#add-cash-entry')?.addEventListener('click', () => showCashEntryForm(container));
  container.querySelectorAll('[data-delete-cash-entry]').forEach((button) => {
    button.addEventListener('click', () => deleteCashEntry(button.dataset.deleteCashEntry, container));
  });
  container.querySelectorAll('[data-open-expense-sheet]').forEach((button) => {
    button.addEventListener('click', () => { location.hash = `/expenses/${encodeURIComponent(button.dataset.openExpenseSheet)}`; });
  });
  const updateSelection = () => {
    selectedSheetIds.clear();
    container.querySelectorAll('[data-select-expense-sheet]:checked').forEach((checkbox) => selectedSheetIds.add(checkbox.dataset.selectExpenseSheet));
    updateExpenseOverview(container, orderedSheets, selectedSheetIds, cashTotal, totalInvested);
  };
  container.querySelectorAll('[data-select-expense-sheet]').forEach((checkbox) => checkbox.addEventListener('change', updateSelection));
  container.querySelector('#select-all-expense-sheets')?.addEventListener('click', () => {
    container.querySelectorAll('[data-select-expense-sheet]').forEach((checkbox) => { checkbox.checked = true; });
    updateSelection();
  });
  container.querySelector('#clear-expense-sheets')?.addEventListener('click', () => {
    container.querySelectorAll('[data-select-expense-sheet]').forEach((checkbox) => { checkbox.checked = false; });
    updateSelection();
  });
  await updateExpenseOverview(container, orderedSheets, selectedSheetIds, cashTotal, totalInvested);
  createIcons();
}

async function updateExpenseOverview(container, sheets, selectedIds, cashTotal, totalInvested) {
  const selectedSheets = sheets.filter((sheet) => selectedIds.has(sheet.id));
  const selectedEntries = selectedSheets.flatMap((sheet) => Array.isArray(sheet.entries) ? sheet.entries : []);
  const expenseTotal = sheetTotal(selectedEntries);
  const categories = selectedEntries.reduce((totals, entry) => {
    const category = String(entry.category || 'Outros');
    totals.set(category, (totals.get(category) || 0) + safeAmount(entry.amount));
    return totals;
  }, new Map());
  const categoryRows = [...categories.entries()].sort((a, b) => b[1] - a[1]);
  const totalNode = container.querySelector('#selected-expense-total');
  if (!totalNode) return;
  totalNode.textContent = formatMoney(expenseTotal);
  container.querySelector('#cash-invested').textContent = formatMoney(totalInvested);
  container.querySelector('#cash-balance').textContent = formatMoney(cashTotal - expenseTotal - totalInvested);
  container.querySelector('#selected-sheet-count').textContent = `${selectedSheets.length} ${selectedSheets.length === 1 ? 'planilha selecionada' : 'planilhas selecionadas'}`;
  container.querySelector('#expense-category-count').textContent = `${categoryRows.length} ${categoryRows.length === 1 ? 'tópico' : 'tópicos'}`;
  container.querySelector('#expense-category-breakdown').innerHTML = categoryRows.length
    ? categoryRows.map(([category, amount]) => `<div class="list-row"><div class="list-main"><strong>${escapeHTML(category)}</strong></div><strong>${formatMoney(amount)}</strong></div>`).join('')
    : '<div class="empty-state expense-category-empty"><div>Nenhum gasto nas planilhas selecionadas</div></div>';

  const { Chart } = await import('chart.js/auto');
  const labels = ['#3677F5', '#8FB0FF', '#CAD9FF', '#155EEF', '#73A4FF', '#A9C6FF', '#62B8D7', '#7F91C9'];
  const sheetsCanvas = container.querySelector('#expense-sheets-chart');
  const categoriesCanvas = container.querySelector('#expense-categories-chart');
  if (!sheetsCanvas || !categoriesCanvas) return;
  Chart.getChart(sheetsCanvas)?.destroy();
  Chart.getChart(categoriesCanvas)?.destroy();
  const chartOptions = { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: 'bottom' }, tooltip: { callbacks: { label: (context) => `${context.label}: ${formatMoney(context.raw)}` } } } };
  new Chart(sheetsCanvas, {
    type: 'bar',
    data: { labels: selectedSheets.map((sheet) => sheet.name || 'Planilha de gastos'), datasets: [{ label: 'Gastos', data: selectedSheets.map((sheet) => sheetTotal(Array.isArray(sheet.entries) ? sheet.entries : [])), backgroundColor: '#3677F5', borderRadius: 8 }] },
    options: { ...chartOptions, plugins: { ...chartOptions.plugins, legend: { display: false } }, scales: { y: { beginAtZero: true, ticks: { callback: (value) => formatMoney(value) } } } },
  });
  new Chart(categoriesCanvas, {
    type: 'doughnut',
    data: { labels: categoryRows.map(([category]) => category), datasets: [{ data: categoryRows.map(([, amount]) => amount), backgroundColor: labels, borderWidth: 0 }] },
    options: { ...chartOptions, cutout: '62%' },
  });
}

function showCashEntryForm(container) {
  openModal('Registrar entrada no caixa', `
    <form id="cash-entry-form">
      <div class="form-grid">
        <div class="field"><label for="cash-source">Tipo de entrada</label><select class="select" id="cash-source" name="source" required><option>Salário</option><option>Outra entrada</option></select></div>
        <div class="field"><label for="cash-date">Data</label><input class="input" id="cash-date" name="date" type="date" value="${todayISO()}" required /></div>
        <div class="field full"><label for="cash-description">Descrição</label><input class="input" id="cash-description" name="description" maxlength="100" placeholder="Ex.: salário de dezembro, venda extra" required /></div>
        <div class="field full"><label for="cash-amount">Valor (R$)</label><input class="input" id="cash-amount" name="amount" type="number" min="0.01" step="0.01" inputmode="decimal" placeholder="0,00" required /></div>
      </div>
      <div class="modal-footer">
        <button class="btn btn-ghost" type="button" id="cancel-cash-entry">Cancelar</button>
        <button class="btn btn-primary" type="submit"><i data-lucide="check"></i> Salvar entrada</button>
      </div>
    </form>`);
  createIcons();
  document.querySelector('#cancel-cash-entry').addEventListener('click', closeModal);
  document.querySelector('#cash-entry-form').addEventListener('submit', async (event) => {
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
      await database.put('cash_entries', { source: fields.source, description, date: fields.date, amount });
    } catch (error) {
      button.disabled = false;
      toast(`Não foi possível registrar a entrada: ${error.message}`);
      return;
    }
    closeModal();
    toast('Entrada registrada no caixa');
    try {
      await renderExpenses(container);
    } catch (error) {
      toast(`Entrada salva, mas o caixa não pôde ser atualizado: ${error.message}`);
    }
  });
}

async function deleteCashEntry(entryId, container) {
  if (!window.confirm('Excluir esta entrada do caixa?')) return;
  try {
    await database.delete('cash_entries', entryId);
  } catch (error) {
    toast(`Não foi possível excluir a entrada: ${error.message}`);
    return;
  }
  toast('Entrada excluída do caixa');
  try {
    await renderExpenses(container);
  } catch (error) {
    toast(`Entrada excluída, mas o caixa não pôde ser atualizado: ${error.message}`);
  }
}

function renderSheet(container, sheet) {
  const entries = Array.isArray(sheet.entries) ? sheet.entries : [];
  const orderedEntries = [...entries].sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  container.innerHTML = `
    <div class="page-heading expense-page-heading">
      <div class="expense-sheet-title">
        <button class="icon-button expense-back" data-expense-back aria-label="Voltar às planilhas"><i data-lucide="arrow-left"></i></button>
        <div><h1>${escapeHTML(sheet.name || 'Planilha de gastos')}</h1><p>Registre e acompanhe suas despesas.</p></div>
      </div>
      <button class="btn btn-primary" id="add-expense-entry"><i data-lucide="plus"></i> Adicionar gasto</button>
    </div>
    <section class="card expense-summary">
      <span class="expense-summary-icon"><i data-lucide="wallet"></i></span>
      <span><small>Total desta planilha</small><strong>${formatMoney(sheetTotal(entries))}</strong></span>
      <span class="expense-entry-count">${entries.length} ${entries.length === 1 ? 'gasto' : 'gastos'}</span>
    </section>
    <section class="card expense-table-card" aria-label="Lançamentos da planilha">
      ${orderedEntries.length ? `<div class="expense-table-scroll"><table class="expense-table">
        <thead><tr><th>Data</th><th>Descrição</th><th>Categoria</th><th>Valor</th><th><span class="visually-hidden">Ações</span></th></tr></thead>
        <tbody>${orderedEntries.map((entry) => `<tr>
          <td>${formatDate(entry.date)}</td>
          <td class="expense-description">${escapeHTML(entry.description)}</td>
          <td><span class="expense-category">${escapeHTML(entry.category)}</span></td>
          <td class="expense-amount">${formatMoney(entry.amount)}</td>
          <td class="expense-row-actions">
            <button class="icon-button" data-edit-expense="${escapeHTML(entry.id)}" aria-label="Editar ${escapeHTML(entry.description)}"><i data-lucide="pencil"></i></button>
            <button class="icon-button" data-delete-expense="${escapeHTML(entry.id)}" aria-label="Excluir ${escapeHTML(entry.description)}"><i data-lucide="trash-2"></i></button>
          </td>
        </tr>`).join('')}</tbody>
        <tfoot><tr><th colspan="3">Total</th><th>${formatMoney(sheetTotal(entries))}</th><th></th></tr></tfoot>
      </table></div>` : `<div class="empty-state expense-table-empty"><i data-lucide="receipt"></i><div>Esta planilha ainda está vazia</div><small>Adicione o primeiro gasto para ver o total aqui.</small></div>`}
    </section>
    <div class="expense-sheet-footer">
      <button class="btn btn-secondary" data-expense-back><i data-lucide="arrow-left"></i> Voltar às planilhas</button>
      <button class="btn btn-ghost expense-delete-sheet" id="delete-expense-sheet"><i data-lucide="trash-2"></i> Excluir planilha</button>
    </div>`;

  container.querySelectorAll('[data-expense-back]').forEach((button) => button.addEventListener('click', () => { location.hash = '/expenses'; }));
  container.querySelector('#add-expense-entry').addEventListener('click', () => showExpenseForm(sheet, null, container));
  container.querySelectorAll('[data-edit-expense]').forEach((button) => {
    const entry = entries.find((item) => item.id === button.dataset.editExpense);
    button.addEventListener('click', () => showExpenseForm(sheet, entry, container));
  });
  container.querySelectorAll('[data-delete-expense]').forEach((button) => {
    button.addEventListener('click', () => deleteExpense(sheet, button.dataset.deleteExpense, container));
  });
  container.querySelector('#delete-expense-sheet').addEventListener('click', () => deleteSheet(sheet));
  createIcons();
}

function showCreateSheet(sheets) {
  let number = sheets.length + 1;
  const names = new Set(sheets.map((sheet) => String(sheet.name || '').toLocaleLowerCase()));
  while (names.has(`planilha de gastos ${number}`)) number += 1;
  openModal('Nova planilha', `
    <form id="expense-sheet-form">
      <div class="field"><label for="expense-sheet-name">Nome da planilha</label><input class="input" id="expense-sheet-name" name="name" maxlength="60" value="Planilha de gastos ${number}" required /></div>
      <div class="modal-footer">
        <button class="btn btn-ghost" type="button" id="cancel-expense-sheet">Cancelar</button>
        <button class="btn btn-primary" type="submit"><i data-lucide="plus"></i> Criar planilha</button>
      </div>
    </form>`);
  createIcons();
  document.querySelector('#cancel-expense-sheet').addEventListener('click', closeModal);
  document.querySelector('#expense-sheet-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const button = event.currentTarget.querySelector('[type="submit"]');
    const name = String(new FormData(event.currentTarget).get('name') || '').trim();
    if (!name) {
      toast('Informe um nome para a planilha.');
      return;
    }
    button.disabled = true;
    try {
      const sheet = await database.put('expense_sheets', { name, entries: [], createdAt: new Date().toISOString() });
      closeModal();
      toast('Planilha criada');
      location.hash = `/expenses/${encodeURIComponent(sheet.id)}`;
    } catch (error) {
      button.disabled = false;
      toast(`Não foi possível criar a planilha: ${error.message}`);
    }
  });
}

function showExpenseForm(sheet, entry = null, container, availableSheets = []) {
  if (!sheet && !availableSheets.length) {
    toast('Crie uma planilha antes de adicionar um gasto.');
    return;
  }
  const existingCategories = entry?.category && !categories.includes(entry.category) ? [entry.category] : [];
  const options = [...new Set([...categories, ...existingCategories])];
  openModal(entry ? 'Editar gasto' : 'Adicionar gasto', `
    <form id="expense-entry-form">
      <div class="form-grid">
        ${availableSheets.length ? `<div class="field full"><label for="expense-sheet-select">Planilha</label><select class="select" id="expense-sheet-select" name="sheetId" required>${availableSheets.map((item) => `<option value="${escapeHTML(item.id)}">${escapeHTML(item.name || 'Planilha de gastos')}</option>`).join('')}</select></div>` : ''}
        <div class="field"><label for="expense-date">Data</label><input class="input" id="expense-date" name="date" type="date" value="${escapeHTML(entry?.date || todayISO())}" required /></div>
        <div class="field"><label for="expense-amount">Valor (R$)</label><input class="input" id="expense-amount" name="amount" type="number" min="0.01" step="0.01" inputmode="decimal" value="${entry ? escapeHTML(entry.amount) : ''}" placeholder="0,00" required /></div>
        <div class="field full"><label for="expense-description">Descrição</label><input class="input" id="expense-description" name="description" maxlength="100" value="${escapeHTML(entry?.description || '')}" placeholder="Ex.: compras da semana" required /></div>
        <div class="field full"><label for="expense-category">Categoria</label><select class="select" id="expense-category" name="category" required>
          ${options.map((category) => `<option value="${escapeHTML(category)}" ${category === (entry?.category || 'Supermercado') ? 'selected' : ''}>${escapeHTML(category)}</option>`).join('')}
        </select></div>
      </div>
      <div class="modal-footer">
        <button class="btn btn-ghost" type="button" id="cancel-expense-entry">Cancelar</button>
        <button class="btn btn-primary" type="submit"><i data-lucide="check"></i> ${entry ? 'Salvar alteração' : 'Adicionar gasto'}</button>
      </div>
    </form>`);
  createIcons();
  document.querySelector('#cancel-expense-entry').addEventListener('click', closeModal);
  document.querySelector('#expense-entry-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    if (!form.reportValidity()) return;
    const button = form.querySelector('[type="submit"]');
    const fields = Object.fromEntries(new FormData(form));
    const amount = Number(fields.amount);
    const description = String(fields.description || '').trim();
    if (!description) {
      toast('Informe uma descrição para o gasto.');
      return;
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      toast('Informe um valor maior que zero.');
      return;
    }
    button.disabled = true;
    try {
      const targetSheet = sheet || availableSheets.find((item) => item.id === fields.sheetId);
      if (!targetSheet) throw new Error('Selecione uma planilha disponível.');
      const current = await database.get('expense_sheets', targetSheet.id);
      if (!current) throw new Error('Esta planilha não está mais disponível.');
      const updatedEntries = Array.isArray(current.entries) ? [...current.entries] : [];
      const updatedEntry = {
        id: entry?.id || crypto.randomUUID(),
        date: fields.date,
        description,
        category: fields.category,
        amount,
      };
      const index = updatedEntries.findIndex((item) => item.id === updatedEntry.id);
      if (index < 0) updatedEntries.push(updatedEntry);
      else updatedEntries[index] = updatedEntry;
      await database.put('expense_sheets', { ...current, entries: updatedEntries });
      if (!sheet) {
        closeModal();
        toast('Gasto adicionado');
        location.hash = `/expenses/${encodeURIComponent(targetSheet.id)}`;
        return;
      }
    } catch (error) {
      button.disabled = false;
      toast(`Não foi possível salvar o gasto: ${error.message}`);
      return;
    }
    closeModal();
    toast(entry ? 'Gasto atualizado' : 'Gasto adicionado');
    try {
      await renderExpenses(container, sheet.id);
    } catch (error) {
      toast(`Gasto salvo, mas a planilha não pôde ser atualizada na tela: ${error.message}`);
    }
  });
}

async function deleteExpense(sheet, entryId, container) {
  if (!window.confirm('Excluir este gasto da planilha?')) return;
  try {
    const current = await database.get('expense_sheets', sheet.id);
    if (!current) throw new Error('Esta planilha não está mais disponível.');
    const entries = (Array.isArray(current.entries) ? current.entries : []).filter((entry) => entry.id !== entryId);
    await database.put('expense_sheets', { ...current, entries });
  } catch (error) {
    toast(`Não foi possível excluir o gasto: ${error.message}`);
    return;
  }
  toast('Gasto excluído');
  try {
    await renderExpenses(container, sheet.id);
  } catch (error) {
    toast(`Gasto excluído, mas a planilha não pôde ser atualizada na tela: ${error.message}`);
  }
}

async function deleteSheet(sheet) {
  if (!window.confirm(`Excluir “${sheet.name || 'Planilha de gastos'}” e todos os gastos dela?`)) return;
  try {
    await database.delete('expense_sheets', sheet.id);
    toast('Planilha excluída');
    location.hash = '/expenses';
  } catch (error) {
    toast(`Não foi possível excluir a planilha: ${error.message}`);
  }
}

function sheetTotal(entries) {
  return entries.reduce((sum, entry) => sum + safeAmount(entry.amount), 0);
}

function safeAmount(value) {
  const amount = Number(value);
  return Number.isFinite(amount) && amount > 0 ? amount : 0;
}

async function renderServiceRecords(container, filter = 'all') {
  const records = (await database.getAll('service_records'))
    .sort((a, b) => (b.serviceDate || '').localeCompare(a.serviceDate || ''));
  const total = sheetTotal(records);
  const received = sheetTotal(records.filter((record) => record.paid));
  const pending = total - received;
  const visibleRecords = records.filter((record) => (
    filter === 'paid' ? record.paid === true
      : filter === 'pending' ? record.paid !== true
        : true
  ));
  const filters = [
    ['all', 'Todos'],
    ['pending', 'Pendentes'],
    ['paid', 'Pagos'],
  ];

  container.innerHTML = `
    <div class="page-heading expense-page-heading">
      <div class="expense-sheet-title">
        <button class="icon-button expense-back" data-service-back aria-label="Voltar aos gastos"><i data-lucide="arrow-left"></i></button>
        <div><h1>Serviços prestados</h1><p>Registre atendimentos e acompanhe quem já pagou.</p></div>
      </div>
      <button class="btn btn-primary" id="add-service-record"><i data-lucide="plus"></i> Novo serviço</button>
    </div>
    <section class="service-summary-grid" aria-label="Resumo dos serviços">
      <article class="card service-summary"><small>Total dos serviços</small><strong>${formatMoney(total)}</strong><span>${records.length} ${records.length === 1 ? 'atendimento' : 'atendimentos'}</span></article>
      <article class="card service-summary"><small>Recebido</small><strong>${formatMoney(received)}</strong><span>Serviços pagos</span></article>
      <article class="card service-summary service-pending-summary"><small>A receber</small><strong>${formatMoney(pending)}</strong><span>${records.filter((record) => record.paid !== true).length} pendente(s)</span></article>
    </section>
    <div class="service-filters" aria-label="Filtrar serviços">
      ${filters.map(([value, label]) => `<button class="btn ${filter === value ? 'btn-primary' : 'btn-secondary'}" data-service-filter="${value}" aria-pressed="${filter === value}">${label}</button>`).join('')}
    </div>
    <section class="card expense-table-card" aria-label="Lista de serviços prestados">
      ${visibleRecords.length ? `<div class="expense-table-scroll"><table class="expense-table service-table">
        <thead><tr><th>Data</th><th>Cliente</th><th>Serviço prestado</th><th>Valor</th><th>Situação</th><th><span class="visually-hidden">Ações</span></th></tr></thead>
        <tbody>${visibleRecords.map((record) => `<tr>
          <td>${formatDate(record.serviceDate)}</td>
          <td class="expense-description">${escapeHTML(record.customerName)}</td>
          <td>${escapeHTML(record.description)}</td>
          <td class="expense-amount">${formatMoney(record.amount)}</td>
          <td><span class="badge ${record.paid ? 'badge-success' : 'badge-warning'}">${record.paid ? 'Pago' : 'Pendente'}</span></td>
          <td class="expense-row-actions">
            <button class="btn ${record.paid ? 'btn-secondary' : 'btn-primary'} service-payment-action" data-toggle-service-payment="${escapeHTML(record.id)}">${record.paid ? 'Desfazer baixa' : 'Dar baixa'}</button>
            <button class="icon-button" data-edit-service="${escapeHTML(record.id)}" aria-label="Editar serviço de ${escapeHTML(record.customerName)}"><i data-lucide="pencil"></i></button>
            <button class="icon-button" data-delete-service="${escapeHTML(record.id)}" aria-label="Excluir serviço de ${escapeHTML(record.customerName)}"><i data-lucide="trash-2"></i></button>
          </td>
        </tr>`).join('')}</tbody>
      </table></div>` : `<div class="empty-state expense-table-empty"><i data-lucide="${filter === 'all' ? 'scissors' : 'circle-check'}"></i><div>${records.length ? 'Nenhum serviço nesta lista' : 'Nenhum serviço registrado'}</div><small>${records.length ? 'Escolha outro filtro para ver os atendimentos.' : 'Adicione o primeiro serviço para acompanhar os valores recebidos e pendentes.'}</small></div>`}
    </section>`;

  container.querySelector('[data-service-back]').addEventListener('click', () => { location.hash = '/expenses'; });
  container.querySelector('#add-service-record').addEventListener('click', () => showServiceForm(null, container));
  container.querySelectorAll('[data-service-filter]').forEach((button) => {
    button.addEventListener('click', () => renderServiceRecords(container, button.dataset.serviceFilter));
  });
  container.querySelectorAll('[data-edit-service]').forEach((button) => {
    const record = records.find((item) => item.id === button.dataset.editService);
    button.addEventListener('click', () => showServiceForm(record, container));
  });
  container.querySelectorAll('[data-toggle-service-payment]').forEach((button) => {
    button.addEventListener('click', () => toggleServicePayment(button.dataset.toggleServicePayment, container, filter));
  });
  container.querySelectorAll('[data-delete-service]').forEach((button) => {
    button.addEventListener('click', () => deleteServiceRecord(button.dataset.deleteService, container, filter));
  });
  createIcons();
}

function showServiceForm(record, container) {
  openModal(record ? 'Editar serviço prestado' : 'Registrar serviço prestado', `
    <form id="service-record-form">
      <div class="form-grid">
        <div class="field"><label for="service-date">Data do serviço</label><input class="input" id="service-date" name="serviceDate" type="date" value="${escapeHTML(record?.serviceDate || todayISO())}" required /></div>
        <div class="field"><label for="service-amount">Valor (R$)</label><input class="input" id="service-amount" name="amount" type="number" min="0.01" step="0.01" inputmode="decimal" value="${record ? escapeHTML(record.amount) : ''}" placeholder="0,00" required /></div>
        <div class="field full"><label for="service-customer">Nome do cliente</label><input class="input" id="service-customer" name="customerName" maxlength="100" value="${escapeHTML(record?.customerName || '')}" autocomplete="name" required /></div>
        <div class="field full"><label for="service-description">Serviço prestado</label><input class="input" id="service-description" name="description" maxlength="120" value="${escapeHTML(record?.description || '')}" placeholder="Ex.: corte e escova" required /></div>
      </div>
      ${record?.paid ? '<p class="note-helper">Este serviço já está marcado como pago. A edição não altera a baixa.</p>' : ''}
      <div class="modal-footer">
        <button class="btn btn-ghost" type="button" id="cancel-service-record">Cancelar</button>
        <button class="btn btn-primary" type="submit"><i data-lucide="check"></i> ${record ? 'Salvar alteração' : 'Registrar serviço'}</button>
      </div>
    </form>`);
  createIcons();
  document.querySelector('#cancel-service-record').addEventListener('click', closeModal);
  document.querySelector('#service-record-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    if (!form.reportValidity()) return;
    const button = form.querySelector('[type="submit"]');
    const fields = Object.fromEntries(new FormData(form));
    const amount = Number(fields.amount);
    const customerName = String(fields.customerName || '').trim();
    const description = String(fields.description || '').trim();
    if (!customerName || !description || !Number.isFinite(amount) || amount <= 0) {
      toast('Preencha cliente, serviço e um valor maior que zero.');
      return;
    }
    button.disabled = true;
    let saved;
    try {
      saved = await database.put('service_records', {
        ...(record || {}),
        customerName,
        serviceDate: fields.serviceDate,
        description,
        amount,
        paid: record?.paid === true,
        paidAt: record?.paidAt || '',
        createdAt: record?.createdAt || new Date().toISOString(),
      });
    } catch (error) {
      button.disabled = false;
      toast(`Não foi possível salvar o serviço: ${error.message}`);
      return;
    }
    if (!record) {
      try {
        await database.put('activities', {
          title: 'Serviço registrado',
          detail: `${customerName} · ${description} · ${formatMoney(amount)}`,
          createdAt: saved.createdAt,
        });
      } catch (error) {
        toast(`O serviço foi salvo, mas não foi possível registrar a atividade: ${error.message}`);
      }
    }
    closeModal();
    toast(record ? 'Serviço atualizado' : 'Serviço registrado');
    try {
      if (location.hash === '#/expenses/services/new') location.hash = '/expenses/services';
      await renderServiceRecords(container);
    } catch (error) {
      toast(`Serviço salvo, mas a lista não pôde ser atualizada: ${error.message}`);
    }
  });
}

async function toggleServicePayment(recordId, container, filter) {
  try {
    const record = await database.get('service_records', recordId);
    if (!record) throw new Error('Este serviço não está mais disponível.');
    const paid = record.paid !== true;
    await database.put('service_records', {
      ...record,
      paid,
      paidAt: paid ? new Date().toISOString() : '',
    });
    toast(paid ? 'Pagamento registrado' : 'Baixa desfeita');
  } catch (error) {
    toast(`Não foi possível atualizar o pagamento: ${error.message}`);
    return;
  }
  try {
    await renderServiceRecords(container, filter);
  } catch (error) {
    toast(`Pagamento atualizado, mas a lista não pôde ser atualizada: ${error.message}`);
  }
}

async function deleteServiceRecord(recordId, container, filter) {
  if (!window.confirm('Excluir este serviço prestado?')) return;
  try {
    await database.delete('service_records', recordId);
    toast('Serviço excluído');
  } catch (error) {
    toast(`Não foi possível excluir o serviço: ${error.message}`);
    return;
  }
  try {
    await renderServiceRecords(container, filter);
  } catch (error) {
    toast(`Serviço excluído, mas a lista não pôde ser atualizada: ${error.message}`);
  }
}
