export function formatMoney(value) {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(value) || 0);
}

export function formatDate(value, options = {}) {
  if (!value) return '-';
  const date = typeof value === 'string' ? new Date(`${value.length === 10 ? value + 'T12:00:00' : value}`) : new Date(value);
  return new Intl.DateTimeFormat('pt-BR', options.year ? options : { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'America/Recife' }).format(date);
}

export function todayISO() {
  const now = new Date();
  const local = new Date(now.toLocaleString('en-US', { timeZone: 'America/Recife' }));
  return `${local.getFullYear()}-${String(local.getMonth() + 1).padStart(2, '0')}-${String(local.getDate()).padStart(2, '0')}`;
}

export function phoneMask(value) {
  return value.replace(/\D/g, '').replace(/^(\d{2})(\d)/, '($1) $2').replace(/(\d{5})(\d)/, '$1-$2').slice(0, 15);
}

export function parseMoney(value) {
  if (typeof value === 'number') return value;
  return Number(String(value).replace(/\./g, '').replace(',', '.')) || 0;
}

export function greeting() {
  const hour = Number(new Intl.DateTimeFormat('pt-BR', { hour: 'numeric', hour12: false, timeZone: 'America/Recife' }).format(new Date()));
  if (hour < 12) return 'Bom dia';
  if (hour < 18) return 'Boa tarde';
  return 'Boa noite';
}

export function escapeHTML(value = '') {
  return String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' }[char]));
}

export function safeImageSource(value, fallback = '/icons/novalogoazul.png') {
  if (typeof value !== 'string' || value.length > 2_000_000) return fallback;
  if (/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/.test(value)) return value;
  if (value.startsWith('/') && !value.startsWith('//') && !value.includes('\\')) return value;
  try {
    const url = new URL(value);
    if (url.protocol === 'blob:' && url.origin === globalThis.location?.origin) return value;
  } catch {
    return fallback;
  }
  return fallback;
}

export function isValidRecordId(value) {
  return typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9:_-]{0,199}$/.test(value);
}
