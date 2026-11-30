import { database } from './database.js';
import { formatDate, formatMoney, todayISO, escapeHTML } from './utils.js';
import { openModal, closeModal } from './modal.js';
import { toast } from './toast.js';

export async function renderReminders(container) {
  const [sales, clients] = await Promise.all([database.getAll('sales'), database.getAll('clients')]);
  const clientById = new Map(clients.map((client) => [client.id, client]));
  const saleById = new Map(sales.map((sale) => [sale.id, sale]));
  const reminders = sales.filter((sale) => sale.status !== 'paid' && sale.dueDate)
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));

  container.innerHTML = `
    <div class="page-heading"><div><h1>Lembretes</h1><p>Cobranças de hoje e dos próximos dias.</p></div></div>
    <section class="card panel">${reminders.length ? reminders.map((sale) => {
      const client = clientById.get(sale.clientId);
      const late = sale.dueDate < todayISO();
      const balance = Math.max(0, Number(sale.total || 0) - Number(sale.paid || 0));
      return `<div class="list-row reminder-row">
        <div class="list-main"><strong>${escapeHTML(client?.name || 'Cliente')}</strong><small>${late ? 'Vencida em' : 'Vence em'} ${formatDate(sale.dueDate)} · ${formatMoney(balance)}</small></div>
        <div class="reminder-actions">
          <button class="btn btn-secondary reminder-set" data-sale-id="${escapeHTML(sale.id)}"><i data-lucide="alarm-clock"></i> Definir lembrete</button>
          ${client?.phone ? `<button class="btn btn-ghost reminder-whatsapp" data-sale-id="${escapeHTML(sale.id)}"><i data-lucide="message-circle"></i> Cobrar</button>` : ''}
        </div>
      </div>`;
    }).join('') : '<div class="empty-state"><i data-lucide="bell-check"></i><div>Nenhum lembrete pendente</div></div>'}</section>`;

  container.querySelectorAll('.reminder-set').forEach((button) => {
    button.addEventListener('click', () => {
      const sale = saleById.get(button.dataset.saleId);
      if (sale) showReminderForm(sale, clientById.get(sale.clientId));
    });
  });
  container.querySelectorAll('.reminder-whatsapp').forEach((button) => {
    button.addEventListener('click', () => {
      const sale = saleById.get(button.dataset.saleId);
      const client = sale && clientById.get(sale.clientId);
      if (!client?.phone) return;
      const phone = String(client.phone).replace(/\D/g, '');
      const message = encodeURIComponent(`Olá, ${client.name.split(' ')[0]}! Gostaria de lembrar sobre o pagamento pendente.`);
      window.open(`https://wa.me/55${phone}?text=${message}`, '_blank', 'noopener,noreferrer');
    });
  });
}

function showReminderForm(sale, client) {
  const today = todayISO();
  const nextSlot = nextRecifeSlot();
  const defaultDate = sale.dueDate && sale.dueDate > nextSlot.date ? sale.dueDate : nextSlot.date;
  const defaultTime = defaultDate === nextSlot.date ? nextSlot.time : '09:00';
  const customerName = client?.name || 'Cliente';
  const amount = Math.max(0, Number(sale.total || 0) - Number(sale.paid || 0));
  const title = `Cobrança: ${customerName} · ${formatMoney(amount)}`;

  openModal('Definir lembrete', `
    <p class="reminder-help">Escolha quando quer ser avisada. No Android, o app Relógio abre para alarmes de hoje; para outra data, abre o Calendário — confira o aviso e salve o evento. Em iPhone e computador, será criado um arquivo para adicionar ao calendário.</p>
    <form id="native-reminder-form" class="form-grid">
      <div class="field"><label for="native-reminder-date">Data</label><input class="input" type="date" id="native-reminder-date" name="date" min="${today}" value="${defaultDate}" required /></div>
      <div class="field"><label for="native-reminder-time">Horário</label><input class="input" type="time" id="native-reminder-time" name="time" value="${defaultTime}" required /></div>
      <p class="reminder-privacy full">O evento inclui nome e valor da pendência. O app de calendário pode sincronizar esses dados conforme as configurações do celular.</p>
    </form>
    <div class="modal-footer">
      <button class="btn btn-ghost" id="cancel-native-reminder">Cancelar</button>
      <button class="btn btn-primary" id="confirm-native-reminder"><i data-lucide="alarm-clock"></i> Abrir app</button>
    </div>`);

  document.querySelector('#cancel-native-reminder').addEventListener('click', closeModal);
  document.querySelector('#confirm-native-reminder').addEventListener('click', () => {
    const form = document.querySelector('#native-reminder-form');
    if (!form.reportValidity()) return;
    const { date, time } = Object.fromEntries(new FormData(form));
    const start = new Date(`${date}T${time}:00-03:00`);
    if (!Number.isFinite(start.getTime()) || start.getTime() <= Date.now()) {
      toast('Escolha um horário futuro para o lembrete.');
      return;
    }

    const event = {
      title,
      description: `Lembrete de pagamento para ${customerName}. Valor pendente: ${formatMoney(amount)}. Vencimento: ${formatDate(sale.dueDate)}.`,
      start,
      date,
      time,
    };
    closeModal();
    if (/Android/i.test(navigator.userAgent)) {
      if (date === todayISO()) openAndroidAlarm(event);
      else openAndroidCalendar(event);
      return;
    }
    downloadCalendarEvent(event);
    toast('Arquivo do lembrete criado. Abra-o para adicionar ao Calendário.');
  });
}

function nextRecifeSlot() {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Recife',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date());
  const value = (type) => parts.find((part) => part.type === type)?.value;
  const today = `${value('year')}-${value('month')}-${value('day')}`;
  const minutes = Number(value('hour')) * 60 + Number(value('minute'));
  const nextMinutes = Math.ceil((minutes + 1) / 15) * 15;
  const dayOffset = Math.floor(nextMinutes / (24 * 60));
  const slotMinutes = nextMinutes % (24 * 60);
  const slotDate = new Date(`${today}T00:00:00Z`);
  slotDate.setUTCDate(slotDate.getUTCDate() + dayOffset);
  return {
    date: slotDate.toISOString().slice(0, 10),
    time: `${String(Math.floor(slotMinutes / 60)).padStart(2, '0')}:${String(slotMinutes % 60).padStart(2, '0')}`,
  };
}

function openAndroidAlarm({ title, time }) {
  const [hour, minute] = time.split(':').map(Number);
  const intent = [
    'intent:#Intent',
    'action=android.intent.action.SET_ALARM',
    `i.android.intent.extra.alarm.HOUR=${hour}`,
    `i.android.intent.extra.alarm.MINUTES=${minute}`,
    `S.android.intent.extra.alarm.MESSAGE=${encodeURIComponent(title)}`,
    'b.android.intent.extra.alarm.SKIP_UI=false',
    'end',
  ].join(';');
  window.location.href = intent;
}

function openAndroidCalendar({ title, description, start }) {
  const end = new Date(start.getTime() + 15 * 60 * 1000);
  const intent = [
    'intent:#Intent',
    'action=android.intent.action.INSERT',
    'type=vnd.android.cursor.item/event',
    `S.title=${encodeURIComponent(title)}`,
    `S.description=${encodeURIComponent(description)}`,
    `l.beginTime=${start.getTime()}`,
    `l.endTime=${end.getTime()}`,
    'end',
  ].join(';');
  window.location.href = intent;
}

function downloadCalendarEvent({ title, description, start }) {
  const end = new Date(start.getTime() + 15 * 60 * 1000);
  const stamp = (date) => date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const escapeICSText = (text) => String(text).replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;');
  const alarmText = escapeICSText(title);
  const calendar = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Paula Frutuoso//Lembretes//PT-BR',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:${crypto.randomUUID()}@paula-frutuoso.local`,
    `DTSTAMP:${stamp(new Date())}`,
    `DTSTART:${stamp(start)}`,
    `DTEND:${stamp(end)}`,
    `SUMMARY:${escapeICSText(title)}`,
    `DESCRIPTION:${escapeICSText(description)}`,
    'BEGIN:VALARM',
    'TRIGGER:PT0M',
    'ACTION:DISPLAY',
    `DESCRIPTION:${alarmText}`,
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');
  const url = URL.createObjectURL(new Blob([calendar], { type: 'text/calendar;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `lembrete-paula-${start.toISOString().slice(0, 10)}.ics`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
