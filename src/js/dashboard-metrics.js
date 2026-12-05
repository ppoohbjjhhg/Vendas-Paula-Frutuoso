export function toCents(value) {
  const amount = Number(value);
  return Number.isFinite(amount) ? Math.round(amount * 100) : 0;
}

export function sumInCents(records, selectAmount = (record) => record?.amount) {
  return records.reduce((sum, record) => sum + toCents(selectAmount(record)), 0);
}

export function getDashboardPeriodRange(period, today) {
  const parsedDate = /^\d{4}-\d{2}-\d{2}$/.test(today)
    ? new Date(`${today}T00:00:00Z`)
    : null;
  if (!parsedDate || Number.isNaN(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== today) {
    throw new Error('A data de referência deve estar no formato AAAA-MM-DD.');
  }
  if (period === 'today') return { start: today, end: today };
  if (period === 'month') return { start: `${today.slice(0, 7)}-01`, end: today };
  if (period !== 'week') throw new Error('Período financeiro desconhecido.');

  const mondayOffset = (parsedDate.getUTCDay() + 6) % 7;
  const monday = new Date(parsedDate.getTime() - mondayOffset * 86_400_000);
  return {
    start: monday.toISOString().slice(0, 10),
    end: today,
  };
}

export function outstandingSalesCents(sales) {
  return sales.reduce((sum, sale) => {
    if (sale.status === 'paid' || sale.status === 'cancelled') return sum;
    return sum + Math.max(0, toCents(sale.total) - toCents(sale.paid));
  }, 0);
}
