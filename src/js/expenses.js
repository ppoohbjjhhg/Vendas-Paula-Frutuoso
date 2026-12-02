import { database } from './database.js';
import { closeModal, openModal } from './modal.js';
import { createIcons, icons } from 'lucide';
import { escapeHTML, formatDate, formatMoney, todayISO } from './utils.js';
import { toast } from './toast.js';

const categories = ['Supermercado', 'Moradia', 'Transporte', 'Saúde', 'Contas', 'Lazer', 'Outros'];

export async function renderExpenses(container, sheetId = '') {
  const sheets = await database.getAll('expense_sheets');
  if (sheetId) {
    const sheet = sheets.find((item) => item.id === sheetId);
    if (!sheet) {
      container.innerHTML = `
        <div class="page-heading"><div><h1>Planilha não encontrada</h1><p>Ela pode ter sido excluída ou não estar sincronizada.</p></div></div>
        <button class="btn btn-secondary" data-expense-back><i data-lucide="arrow-left"></i> Voltar às planilhas</button>`;
      container.querySelector('[data-expense-back]').addEventListener('click', () => { location.hash = '/expenses'; });
      createIcons({ icons });
      return;
    }
    renderSheet(container, sheet);
    return;
  }

  renderSheetList(container, sheets);
}

function renderSheetList(container, sheets) {
  const orderedSheets = [...sheets].sort((a, b) => (b.updatedAt || b.createdAt || '').localeCompare(a.updatedAt || a.createdAt || ''));
  container.innerHTML = `
    <div class="page-heading">
      <div><h1>Gastos</h1><p>Organize despesas em planilhas separadas.</p></div>
      <button class="btn btn-primary" id="create-expense-sheet"><i data-lucide="plus"></i> Nova planilha</button>
    </div>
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
        <div class="empty-state"><i data-lucide="receipt-text"></i><div>Nenhuma planilha criada</div><small>Crie uma planilha para começar a registrar supermercado e outras despesas.</small></div>
        <button class="btn btn-primary" data-create-first-sheet><i data-lucide="plus"></i> Criar primeira planilha</button>
      </section>`}`;

  container.querySelector('#create-expense-sheet')?.addEventListener('click', () => showCreateSheet(sheets));
  container.querySelector('[data-create-first-sheet]')?.addEventListener('click', () => showCreateSheet(sheets));
  container.querySelectorAll('[data-open-expense-sheet]').forEach((button) => {
    button.addEventListener('click', () => { location.hash = `/expenses/${encodeURIComponent(button.dataset.openExpenseSheet)}`; });
  });
  createIcons({ icons });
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
  createIcons({ icons });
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
  createIcons({ icons });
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

function showExpenseForm(sheet, entry = null, container) {
  const existingCategories = entry?.category && !categories.includes(entry.category) ? [entry.category] : [];
  const options = [...new Set([...categories, ...existingCategories])];
  openModal(entry ? 'Editar gasto' : 'Adicionar gasto', `
    <form id="expense-entry-form">
      <div class="form-grid">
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
  createIcons({ icons });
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
      const current = await database.get('expense_sheets', sheet.id);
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
  return entries.reduce((sum, entry) => {
    const amount = Number(entry.amount);
    return sum + (Number.isFinite(amount) && amount > 0 ? amount : 0);
  }, 0);
}
