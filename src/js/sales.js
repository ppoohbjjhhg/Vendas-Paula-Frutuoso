import { database } from './database.js';
import { formatMoney, formatDate, todayISO, escapeHTML } from './utils.js';
import { openModal, closeModal } from './modal.js';
import { toast } from './toast.js';

export async function renderSales(container) {
  const [sales, clients, products] = await Promise.all([database.getAll('sales'), database.getAll('clients'), database.getAll('products')]);
  container.innerHTML = `
    <div class="page-heading"><div><h1>Vendas</h1><p>Registre e acompanhe suas vendas.</p></div><button class="btn btn-primary" id="add-sale"><i data-lucide="plus"></i> Nova venda</button></div>
    <section class="card panel"><div class="table-wrap"><table class="data-table"><thead><tr><th>Data</th><th>Cliente</th><th>Total</th><th>Pago</th><th>Saldo</th><th>Situação</th></tr></thead><tbody>
      ${sales.length ? [...sales].reverse().map((sale) => {
        const client = clients.find((item) => item.id === sale.clientId);
        const balance = Math.max(0, Number(sale.total) - Number(sale.paid));
        return `<tr><td>${formatDate(sale.date)}</td><td>${escapeHTML(client?.name || 'Cliente excluído')}</td><td>${formatMoney(sale.total)}</td><td>${formatMoney(sale.paid)}</td><td class="${balance?'amount-negative':''}">${formatMoney(balance)}</td><td><span class="badge ${sale.status==='paid'?'badge-success':'badge-warning'}">${sale.status==='paid'?'Quitada':'Pendente'}</span></td></tr>`;
      }).join('') : '<tr><td colspan="6"><div class="empty-state">Nenhuma venda registrada</div></td></tr>'}
    </tbody></table></div></section>`;
  container.querySelector('#add-sale').addEventListener('click', () => saleForm());
}

export async function saleForm(onSaved, preselectedClientId) {
  const [clients, products] = await Promise.all([database.getAll('clients'), database.getAll('products')]);
  openModal('Nova venda', `
    <form id="sale-form" class="form-grid">
      <div class="field full"><label>Cliente *</label><select class="select" name="clientId" required><option value="">Selecione um cliente</option>${clients.map((client)=>`<option value="${escapeHTML(client.id)}" ${client.id===preselectedClientId?'selected':''}>${escapeHTML(client.name)}</option>`).join('')}</select></div>
      <div class="field"><label>Data</label><input class="input" type="date" name="date" value="${todayISO()}"></div>
      <div class="field"><label>Vencimento</label><input class="input" type="date" name="dueDate" value="${todayISO()}"></div>
      <div class="field"><label>Produto</label><select class="select" id="sale-product"><option value="">Venda manual / outros</option>${products.map((product)=>`<option value="${escapeHTML(product.id)}" data-price="${Number.isFinite(Number(product.salePrice)) && Number(product.salePrice) >= 0 ? Number(product.salePrice) : 0}">${escapeHTML(product.name)} — ${formatMoney(product.salePrice)}</option>`).join('')}</select></div>
      <div class="field"><label>Quantidade</label><input class="input" type="number" id="sale-quantity" min="1" value="1"></div>
      <div class="field"><label>Valor total *</label><input class="input" name="total" inputmode="decimal" required></div>
      <div class="field"><label>Valor pago</label><input class="input" name="paid" inputmode="decimal" value="0"></div>
      <div class="field full"><label>Observações</label><textarea class="textarea" name="notes"></textarea></div>
    </form>
    <div class="modal-footer"><button class="btn btn-ghost" id="cancel-sale">Cancelar</button><button class="btn btn-primary" id="save-sale">Registrar venda</button></div>`);
  const product = document.querySelector('#sale-product');
  const quantity = document.querySelector('#sale-quantity');
  const total = document.querySelector('[name="total"]');
  const updateTotal = () => {
    const option = product.selectedOptions[0];
    if (option?.dataset.price) total.value = (Number(option.dataset.price) * Number(quantity.value || 1)).toFixed(2).replace('.', ',');
  };
  product.addEventListener('change', updateTotal); quantity.addEventListener('input', updateTotal);
  document.querySelector('#cancel-sale').addEventListener('click', closeModal);
  document.querySelector('#save-sale').addEventListener('click', async () => {
    const form = document.querySelector('#sale-form');
    if (!form.reportValidity()) return;
    const data = Object.fromEntries(new FormData(form));
    data.total = Number(String(data.total).replace(/\./g,'').replace(',','.')) || 0;
    data.paid = Number(String(data.paid).replace(/\./g,'').replace(',','.')) || 0;
    if (!Number.isFinite(data.total) || !Number.isFinite(data.paid) || data.total <= 0 || data.paid < 0 || data.paid > data.total) {
      toast('Confira os valores: a venda deve ser positiva e o pagamento não pode ultrapassar o total.');
      return;
    }
    data.status = data.paid >= data.total ? 'paid' : 'pending';
    data.createdAt = new Date().toISOString();
    await database.put('sales', data);
    await database.put('activities', { title: data.status==='paid'?'Venda quitada':'Venda realizada', detail: `${formatMoney(data.total)}`, createdAt: data.createdAt });
    if (product.value) {
      const item = await database.get('products', product.value);
      if (item && item.stock != null) { item.stock = Math.max(0, Number(item.stock) - Number(quantity.value || 1)); await database.put('products', item); }
    }
    closeModal(); toast('Venda registrada'); onSaved?.();
  });
}
