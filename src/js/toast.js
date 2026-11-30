export function toast(message) {
  let container = document.querySelector('.toast-container');
  if (!container) {
    container = document.createElement('div');
    container.className = 'toast-container';
    document.body.append(container);
  }
  const item = document.createElement('div');
  item.className = 'toast';
  item.textContent = message;
  container.append(item);
  setTimeout(() => item.remove(), 3200);
}
