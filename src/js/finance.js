import { database } from './database.js';
import { formatMoney, formatDate, todayISO, parseMoney, escapeHTML } from './utils.js';
import { openModal, closeModal } from './modal.js';
import { toast } from './toast.js';

export async function renderFinance(container) {
  const [sales, clients, payments] = await Promise.all([database.getAll('sales'),database.getAll('clients'),database.getAll('payments')]);
  const pending = sales.filter((sale)=>sale.status !== 'paid').map((sale)=>({...sale,balance:Number(sale.total)-Number(sale.paid||0)})).filter((sale)=>sale.balance>0);
  const overdue = pending.filter((sale)=>sale.dueDate && sale.dueDate < todayISO());
  container.innerHTML = `
    <div class="page-heading"><div><h1>Financeiro</h1><p>Contas a receber e pendências.</p></div><button class="btn btn-primary" id="add-payment"><i data-lucide="circle-dollar-sign"></i> Registrar pagamento</button></div>
    <section class="metrics-grid" style="grid-template-columns:repeat(3,1fr)">
      ${metricCard('A receber',formatMoney(pending.reduce((s,x)=>s+x.balance,0)),'clock-3')}
      ${metricCard('Atrasado',formatMoney(overdue.reduce((s,x)=>s+x.balance,0)),'triangle-alert')}
      ${metricCard('Recebido',formatMoney(payments.reduce((s,x)=>s+Number(x.amount||0),0)),'hand-coins')}
    </section>
    <section class="card panel"><div class="panel-header"><h2>Pendências</h2></div>
      ${pending.length ? pending.map((sale)=>{
        const client=clients.find((x)=>x.id===sale.clientId);
        const isLate=sale.dueDate && sale.dueDate<todayISO();
        return `<div class="list-row"><div class="list-main"><strong>${escapeHTML(client?.name||'Cliente')}</strong><small>Vence ${formatDate(sale.dueDate)} ${isLate?'• em atraso':''}</small></div><div style="display:flex;align-items:center;gap:10px"><strong class="${isLate?'amount-negative':''}">${formatMoney(sale.balance)}</strong><button class="btn btn-secondary pay-one" data-sale="${escapeHTML(sale.id)}">Receber</button></div></div>`;
      }).join('') : '<div class="empty-state"><i data-lucide="circle-check"></i><div>Nenhuma pendência</div></div>'}
    </section>`;
  container.querySelector('#add-payment').addEventListener('click',()=>paymentForm());
  container.querySelectorAll('.pay-one').forEach((button)=>button.addEventListener('click',()=>paymentForm(button.dataset.sale)));
}

function metricCard(label,value,icon){return `<article class="card metric"><div class="metric-top"><div class="metric-label">${label}</div><div class="metric-icon"><i data-lucide="${icon}"></i></div></div><div class="metric-value">${value}</div></article>`;}

export async function paymentForm(preselectedSaleId) {
  const [sales, clients] = await Promise.all([database.getAll('sales'), database.getAll('clients')]);
  const pending = sales.filter((sale)=>sale.status!=='paid');
  openModal('Registrar pagamento',`
    <form id="payment-form" class="form-grid">
      <div class="field full"><label>Cliente *</label><select class="select" name="clientId" required><option value="">Selecione</option>${clients.map((c)=>`<option value="${escapeHTML(c.id)}">${escapeHTML(c.name)}</option>`).join('')}</select></div>
      <div class="field full"><label>Venda pendente</label><select class="select" name="saleId"><option value="">Pagamento geral</option>${pending.map((sale)=>`<option value="${escapeHTML(sale.id)}" ${sale.id===preselectedSaleId?'selected':''}>${formatMoney(sale.total)} — ${formatDate(sale.date)}</option>`).join('')}</select></div>
      <div class="field"><label>Valor *</label><input class="input" name="amount" inputmode="decimal" required></div>
      <div class="field"><label>Data</label><input class="input" type="date" name="date" value="${todayISO()}"></div>
      <div class="field full"><label>Observações</label><textarea class="textarea" name="notes"></textarea></div>
    </form>
    <div class="modal-footer"><button class="btn btn-ghost" id="cancel-payment">Cancelar</button><button class="btn btn-primary" id="save-payment">Confirmar pagamento</button></div>`);
  document.querySelector('#cancel-payment').addEventListener('click',closeModal);
  document.querySelector('#save-payment').addEventListener('click',async()=>{
    const form=document.querySelector('#payment-form');
    if(!form.reportValidity())return;
    const data=Object.fromEntries(new FormData(form)); data.amount=parseMoney(data.amount); data.createdAt=new Date().toISOString();
    await database.put('payments',data);
    if(data.saleId){
      const sale=await database.get('sales',data.saleId);
      if(sale){sale.paid=Number(sale.paid||0)+data.amount;sale.status=sale.paid>=Number(sale.total)?'paid':'pending';await database.put('sales',sale);}
    }
    await database.put('activities',{title:data.saleId?'Pagamento registrado':'Pagamento registrado',detail:formatMoney(data.amount),createdAt:data.createdAt});
    closeModal();toast('Pagamento registrado');location.reload();
  });
}
