import { database } from './database.js';
import { formatMoney, formatDate, phoneMask, todayISO, escapeHTML } from './utils.js';
import { openModal, closeModal } from './modal.js';
import { toast } from './toast.js';
import { saleForm } from './sales.js';
import { createIcons } from './icons.js';

export async function renderClients(container) {
  const clients = await database.getAll('clients');
  const sales = await database.getAll('sales');
  container.innerHTML = `
    <div class="page-heading"><div><h1>Clientes</h1><p>Cadastre e acompanhe seus clientes.</p></div><button class="btn btn-primary" id="add-client"><i data-lucide="user-plus"></i> Novo cliente</button></div>
    <section class="card panel">
      <div class="search-row"><div class="search-box"><i data-lucide="search"></i><input id="client-search" class="input" placeholder="Buscar por nome ou telefone"></div></div>
      <div class="filter-tabs">
        ${['Todos','Sem pendências','Com pendências','Atrasados','Inativos'].map((label, i) => `<button class="filter-tab ${i===0?'active':''}" data-filter="${i}">${label}</button>`).join('')}
      </div>
      <div id="clients-table"></div>
    </section>`;

  const search = container.querySelector('#client-search');
  let filter = 0;
  const render = () => renderTable(container.querySelector('#clients-table'), clients, sales, search.value, filter);
  search.addEventListener('input', render);
  container.querySelectorAll('.filter-tab').forEach((tab) => tab.addEventListener('click', () => {
    container.querySelectorAll('.filter-tab').forEach((item) => item.classList.remove('active'));
    tab.classList.add('active'); filter = Number(tab.dataset.filter); render();
  }));
  container.querySelector('#add-client').addEventListener('click', () => clientForm(render));
  render();
}

function renderTable(target, clients, sales, search, filter) {
  let rows = clients.filter((client) => {
    const text = `${client.name} ${client.phone}`.toLowerCase();
    return text.includes(search.toLowerCase());
  }).map((client) => {
    const customerSales = sales.filter((sale) => sale.clientId === client.id);
    const bought = customerSales.reduce((sum, sale) => sum + Number(sale.total || 0), 0);
    const paid = customerSales.reduce((sum, sale) => sum + Number(sale.paid || 0), 0);
    const pending = Math.max(0, bought - paid);
    const overdue = customerSales.some((sale) => sale.status !== 'paid' && sale.dueDate && sale.dueDate < todayISO());
    return { ...client, bought, paid, pending, overdue };
  });
  if (filter === 1) rows = rows.filter((row) => row.pending === 0);
  if (filter === 2) rows = rows.filter((row) => row.pending > 0);
  if (filter === 3) rows = rows.filter((row) => row.overdue);
  if (filter === 4) rows = rows.filter((row) => row.active === false);

  target.innerHTML = rows.length ? `<div class="table-wrap"><table class="data-table"><thead><tr><th>Cliente</th><th>Telefone</th><th>Total comprado</th><th>Saldo devedor</th><th>Situação</th></tr></thead><tbody>${rows.map((row) => `
    <tr data-id="${escapeHTML(row.id)}"><td><strong>${escapeHTML(row.name)}</strong></td><td>${escapeHTML(row.phone || '-')}</td><td>${formatMoney(row.bought)}</td><td class="${row.pending ? 'amount-negative' : ''}">${formatMoney(row.pending)}</td><td><span class="badge ${row.overdue ? 'badge-danger' : row.pending ? 'badge-warning' : 'badge-success'}">${row.overdue ? 'Atrasado' : row.pending ? 'Pendente' : 'Em dia'}</span></td></tr>`).join('')}</tbody></table></div>` :
    '<div class="empty-state"><i data-lucide="users"></i><div>Nenhum cliente encontrado</div></div>';
  createIcons();
  target.querySelectorAll('tbody tr').forEach((tr) => tr.addEventListener('click', () => clientProfile(tr.dataset.id)));
}

export function clientForm(onSaved) {
  openModal('Novo cliente', `
    <form id="client-form" class="form-grid">
      <div class="field full"><label>Nome completo *</label><input class="input" name="name" required></div>
      <div class="field"><label>Telefone</label><input class="input" name="phone" inputmode="tel"></div>
      <div class="field"><label>Idade</label><input class="input" name="age" type="number" min="0" max="120" inputmode="numeric"></div>
      <div class="field"><label>Data de cadastro</label><input class="input" type="date" name="registeredAt" value="${todayISO()}"></div>
      <div class="field full"><label>Endereço</label><input class="input" name="address"></div>
      <div class="field"><label>Bairro</label><input class="input" name="district"></div>
      <div class="field"><label>Cidade</label><input class="input" name="city"></div>
      <div class="field full"><label>Observações</label><textarea class="textarea" name="notes"></textarea></div>
    </form>
    <div class="modal-footer"><button class="btn btn-ghost" id="cancel-client">Cancelar</button><button class="btn btn-primary" id="save-client">Salvar cliente</button></div>`);
  const phone = document.querySelector('[name="phone"]');
  phone?.addEventListener('input', () => phone.value = phoneMask(phone.value));
  document.querySelector('#cancel-client').addEventListener('click', closeModal);
  document.querySelector('#save-client').addEventListener('click', async () => {
    const form = document.querySelector('#client-form');
    if (!form.reportValidity()) return;
    const data = Object.fromEntries(new FormData(form));
    data.active = true;
    data.createdAt = new Date().toISOString();
    await database.put('clients', data);
    await database.put('activities', { title: 'Cliente cadastrado', detail: data.name, createdAt: data.createdAt });
    closeModal(); toast('Cliente cadastrado');
    onSaved?.();
  });
}

async function clientProfile(id) {
  const [client, sales, payments] = await Promise.all([database.get('clients', id), database.getAll('sales'), database.getAll('payments')]);
  if (!client) return;
  const customerSales = sales.filter((sale) => sale.clientId === id);
  const customerPayments = payments.filter((payment) => payment.clientId === id);
  const bought = customerSales.reduce((sum, sale) => sum + Number(sale.total || 0), 0);
  const paid = customerPayments.reduce((sum, payment) => sum + Number(payment.amount || 0), 0);
  openModal(client.name, `
    <div class="form-grid">
      <div class="field"><label>Telefone</label><div>${escapeHTML(client.phone || '-')}</div></div>
      <div class="field"><label>Idade</label><div>${client.age ? `${escapeHTML(client.age)} anos` : '-'}</div></div>
      <div class="field"><label>Cadastro</label><div>${formatDate(client.registeredAt)}</div></div>
      <div class="field full"><label>Endereço</label><div>${escapeHTML([client.address, client.district, client.city].filter(Boolean).join(', ') || '-')}</div></div>
    </div>
    <div class="metrics-grid" style="grid-template-columns:repeat(4,1fr);margin-top:16px">
      ${['Comprado', 'Pago', 'Pendente', 'Compras'].map((label, i) => `<article class="card metric"><div class="metric-label">${label}</div><div class="metric-value">${i===0?formatMoney(bought):i===1?formatMoney(paid):i===2?formatMoney(Math.max(0,bought-paid)):customerSales.length}</div></article>`).join('')}
    </div>
    <div class="panel-header" style="margin-top:18px"><h2>Últimas movimentações</h2></div>
    ${customerSales.slice(-5).reverse().map((sale) => `<div class="list-row"><div class="list-main"><strong>Venda de ${formatMoney(sale.total)}</strong><small>${formatDate(sale.date)}</small></div><strong class="${sale.status==='paid'?'amount-positive':''}">${sale.status==='paid'?'Quitada':'Pendente'}</strong></div>`).join('') || '<div class="empty-state">Nenhuma venda</div>'}
    <div class="modal-footer">
      ${client.phone ? `<button class="btn btn-secondary" id="whatsapp-client"><i data-lucide="message-circle"></i> WhatsApp</button>` : ''}
      <button class="btn btn-primary" id="profile-sale"><i data-lucide="plus"></i> Nova venda</button>
    </div>`);
  document.querySelector('#profile-sale')?.addEventListener('click', () => { closeModal(); saleForm(null, id); });
  document.querySelector('#whatsapp-client')?.addEventListener('click', () => {
    const number = client.phone.replace(/\D/g, '');
    window.open(`https://wa.me/55${number}`, '_blank', 'noopener');
  });
}
