import { database } from './database.js';
import { formatDate, todayISO, escapeHTML } from './utils.js';

export async function renderReminders(container) {
  const [sales, clients] = await Promise.all([database.getAll('sales'), database.getAll('clients')]);
  const reminders = sales.filter((sale) => sale.status !== 'paid' && sale.dueDate)
    .sort((a,b)=>a.dueDate.localeCompare(b.dueDate));
  container.innerHTML = `
    <div class="page-heading"><div><h1>Lembretes</h1><p>Cobranças de hoje e dos próximos dias.</p></div></div>
    <section class="card panel">${reminders.length ? reminders.map((sale)=>{
      const client=clients.find((item)=>item.id===sale.clientId);
      const late=sale.dueDate<todayISO();
      const message=encodeURIComponent(`Olá, ${client?.name?.split(' ')[0]||''}! Gostaria de lembrar sobre o pagamento pendente.`);
      return `<div class="list-row"><div class="list-main"><strong>${escapeHTML(client?.name||'Cliente')}</strong><small>${late?'Vencida em':'Vence em'} ${formatDate(sale.dueDate)}</small></div>${client?.phone?`<button class="btn btn-secondary reminder-whatsapp" data-phone="${client.phone}" data-message="${message}"><i data-lucide="message-circle"></i> Cobrar</button>`:''}</div>`;
    }).join('') : '<div class="empty-state"><i data-lucide="bell-check"></i><div>Nenhum lembrete pendente</div></div>'}</section>`;
  container.querySelectorAll('.reminder-whatsapp').forEach((button)=>button.addEventListener('click',()=>{
    window.open(`https://wa.me/55${button.dataset.phone.replace(/\D/g,'')}?text=${button.dataset.message}`,'_blank','noopener');
  }));
}
