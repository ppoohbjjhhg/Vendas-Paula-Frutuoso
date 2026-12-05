import { escapeHTML } from './utils.js';
import { createIcons } from './icons.js';

export function openModal(title, body, footer = '') {
  closeModal();
  document.body.insertAdjacentHTML('beforeend', `
    <div class="modal-backdrop" id="modal-backdrop">
      <section class="modal" role="dialog" aria-modal="true">
        <header class="modal-header"><h2>${escapeHTML(title)}</h2><button class="icon-button" id="modal-close" aria-label="Fechar"><i data-lucide="x"></i></button></header>
        <div class="modal-body">${body}${footer ? `<div class="modal-footer">${footer}</div>` : ''}</div>
      </section>
    </div>`);
  createIcons();
  document.querySelector('#modal-close')?.addEventListener('click', closeModal);
  document.querySelector('#modal-backdrop')?.addEventListener('click', (event) => {
    if (event.target.id === 'modal-backdrop') closeModal();
  });
}

export function closeModal() {
  document.querySelector('#modal-backdrop')?.remove();
}
