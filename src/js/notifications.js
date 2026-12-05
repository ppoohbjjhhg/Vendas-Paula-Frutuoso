import { database } from './database.js';
import { todayISO } from './utils.js';

const ENABLED_KEY = 'pf-notifications-enabled';
const LAST_KEY = 'pf-notifications-last-date';

export function notificationsSupported() {
  return 'Notification' in window && 'serviceWorker' in navigator;
}

export function notificationsEnabled() {
  return notificationsSupported() && Notification.permission === 'granted' && localStorage.getItem(ENABLED_KEY) === '1';
}

export function notificationPermission() {
  return notificationsSupported() ? Notification.permission : 'unsupported';
}

export async function requestNotifications() {
  if (!notificationsSupported()) throw new Error('Este navegador não suporta notificações.');
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') throw new Error('A permissão de notificação foi negada.');
  localStorage.setItem(ENABLED_KEY, '1');
  await checkPendingNotifications(true);
  return true;
}

export function disableNotifications() {
  localStorage.removeItem(ENABLED_KEY);
  localStorage.removeItem(LAST_KEY);
}

export function startNotificationMonitor() {
  if (!notificationsEnabled()) return;
  checkPendingNotifications();
  window.setInterval(() => checkPendingNotifications(), 15 * 60 * 1000);
}

export async function checkPendingNotifications(force = false) {
  if (!notificationsEnabled() && !force) return;
  if (force) localStorage.setItem(ENABLED_KEY, '1');
  if (!notificationsSupported() || Notification.permission !== 'granted') return;

  const today = todayISO();
  if (!force && localStorage.getItem(LAST_KEY) === today) return;

  const [sales, clients] = await Promise.all([
    database.getAll('sales'),
    database.getAll('clients'),
  ]);

  const overdue = [];
  const dueToday = [];
  const dueSoon = [];

  sales.filter((sale) => sale.status !== 'paid' && sale.dueDate).forEach((sale) => {
    const balance = Math.max(0, Number(sale.total || 0) - Number(sale.paid || 0));
    if (balance <= 0) return;
    const client = clients.find((item) => item.id === sale.clientId);
    const item = { ...sale, balance, clientName: client?.name || 'Cliente' };
    if (sale.dueDate < today) overdue.push(item);
    else if (sale.dueDate === today) dueToday.push(item);
    else if (sale.dueDate <= addDays(today, 3)) dueSoon.push(item);
  });

  if (overdue.length || dueToday.length || dueSoon.length) {
    const count = overdue.length + dueToday.length + dueSoon.length;
    let title = 'Pendências em aberto';
    let body;
    if (overdue.length) body = `${overdue.length} cobrança(s) atrasada(s). Toque para conferir.`;
    else if (dueToday.length) body = `${dueToday.length} cobrança(s) vence hoje.`;
    else body = `${dueSoon.length} cobrança(s) vence nos próximos dias.`;

    await showNotification(title, {
      body,
      tag: `pending-${today}`,
      data: { url: '/#reminders' },
      actions: [{ action: 'open', title: 'Ver pendências' }],
      badge: '/icons/novalogoazul.png',
      icon: '/icons/novalogoazul.png',
    });
  }
  localStorage.setItem(LAST_KEY, today);
}

function addDays(dateISO, days) {
  const date = new Date(`${dateISO}T12:00:00`);
  date.setDate(date.getDate() + days);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

async function showNotification(title, options) {
  const registration = await navigator.serviceWorker?.getRegistration?.();
  if (registration?.showNotification) {
    await registration.showNotification(title, options);
    return;
  }
  new Notification(title, {
    body: options.body,
    icon: options.icon,
    tag: options.tag,
  });
}
