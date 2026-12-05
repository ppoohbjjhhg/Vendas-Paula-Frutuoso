import { database } from './database.js';
import { formatDate, escapeHTML, formatMoney, phoneMask, todayISO } from './utils.js';
import { openModal, closeModal } from './modal.js';
import { toast } from './toast.js';
import { createIcons, icons } from 'lucide';
import { transcribeHandwrittenNote } from './ai-notes.js';

const noteImageUrls = new Set();

function createNoteImageURL(blob) {
  const url = URL.createObjectURL(blob);
  noteImageUrls.add(url);
  return url;
}

function revokeNoteImageURL(url) {
  URL.revokeObjectURL(url);
  noteImageUrls.delete(url);
}

export function clearNoteImageUrls() {
  for (const url of noteImageUrls) URL.revokeObjectURL(url);
  noteImageUrls.clear();
}

window.addEventListener('pf-page-change', clearNoteImageUrls);
window.addEventListener('pf-vault-lock', clearNoteImageUrls);

export function captureNote() {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'image/*';
  input.setAttribute('capture', 'environment');
  input.setAttribute('aria-label', 'Fotografar anotação');
  input.style.position = 'fixed';
  input.style.left = '-10000px';
  input.style.opacity = '0';
  input.addEventListener('change', () => {
    const image = input.files?.[0];
    input.remove();
    if (!image) return;
    if (!image.type.startsWith('image/')) {
      toast('Selecione uma imagem para registrar a anotação.');
      return;
    }
    showCapturePreview(image);
  }, { once: true });
  input.addEventListener('cancel', () => input.remove(), { once: true });
  document.body.append(input);
  input.click();
}

function showCapturePreview(image) {
  const imageUrl = createNoteImageURL(image);
  openModal('Registrar anotação', `
    <div class="note-capture-preview">
      <img id="note-preview-image" alt="Foto da anotação no caderno" />
    </div>
    <p class="note-helper">Confira a foto. A imagem ficará guardada nas suas anotações até ser transcrita.</p>
    <div class="field"><label for="note-caption">Lembrete opcional</label><textarea class="textarea" id="note-caption" placeholder="Ex.: anotações de clientes desta semana"></textarea></div>
    <div class="modal-footer note-capture-actions">
      <button class="btn btn-ghost" id="cancel-note">Cancelar</button>
      <button class="btn btn-primary" id="save-note"><i data-lucide="save"></i> Guardar anotação</button>
      <button class="btn btn-secondary" id="save-and-read-note"><i data-lucide="scan-text"></i> Guardar e ler com IA</button>
    </div>`);
  const preview = document.querySelector('#note-preview-image');
  preview.src = imageUrl;
  createIcons({ icons });
  const cancel = () => {
    revokeNoteImageURL(imageUrl);
    closeModal();
  };
  document.querySelector('#modal-close')?.addEventListener('click', () => revokeNoteImageURL(imageUrl), { once: true });
  document.querySelector('#modal-backdrop')?.addEventListener('click', (event) => {
    if (event.target.id === 'modal-backdrop') revokeNoteImageURL(imageUrl);
  }, { once: true });
  document.querySelector('#cancel-note')?.addEventListener('click', cancel);
  const saveButtons = [...document.querySelectorAll('#save-note, #save-and-read-note')];
  const saveNote = async (event) => {
    const processWithAI = event.currentTarget.id === 'save-and-read-note';
    saveButtons.forEach((button) => { button.disabled = true; });
    const caption = document.querySelector('#note-caption').value.trim();
    const capturedAt = new Date().toISOString();
    let savedNote;
    try {
      savedNote = await database.put('notes', {
        image,
        imageType: image.type,
        caption,
        status: 'awaiting-transcription',
        capturedAt,
      });
    } catch (error) {
      saveButtons.forEach((button) => { button.disabled = false; });
      toast(`Não foi possível guardar a foto: ${error.message}`);
      return;
    }
    try {
      await database.put('activities', {
        title: 'Anotação fotografada',
        detail: caption || 'Aguardando transcrição',
        createdAt: capturedAt,
      });
    } catch (activityError) {
      toast(`A foto foi guardada, mas não foi possível registrar a atividade: ${activityError.message}`);
    }
    revokeNoteImageURL(imageUrl);
    closeModal();
    toast('Anotação guardada neste dispositivo');
    if (location.hash === '#/notes') {
      await renderNotes(document.querySelector('#page-content'));
    } else {
      location.hash = '/notes';
    }
    if (processWithAI) await confirmTranscription(savedNote.id);
  };
  saveButtons.forEach((button) => button.addEventListener('click', saveNote));
}

export async function renderNotes(container) {
  clearNoteImageUrls();
  const notes = (await database.getAll('notes')).sort((a, b) => b.capturedAt.localeCompare(a.capturedAt));
  container.innerHTML = `
    <div class="page-heading">
      <div><h1>Anotações</h1><p>Fotos do caderno guardadas para organizar.</p></div>
      <button class="btn btn-primary" data-action="capture-note"><i data-lucide="camera"></i> Fotografar anotação</button>
    </div>
    ${notes.length ? `<section class="notes-grid">${notes.map((note) => `
      <article class="card note-card" data-note-id="${escapeHTML(note.id)}">
        <button class="note-image-button" data-view-note="${escapeHTML(note.id)}" aria-label="Abrir foto da anotação">
          <img data-note-image="${escapeHTML(note.id)}" alt="Foto da anotação" />
        </button>
        <div class="note-card-body">
          <div class="note-card-meta"><span class="badge ${note.status === 'reviewed' ? 'badge-success' : 'badge-warning'}">${note.status === 'reviewed' ? 'Transcrita e revisada' : 'Aguardando transcrição'}</span><time>${formatDate(note.capturedAt)}</time></div>
          <p>${escapeHTML(note.caption || 'Foto do caderno')}</p>
          ${note.status !== 'reviewed' ? `<button class="btn btn-secondary note-transcribe" data-transcribe-note="${escapeHTML(note.id)}"><i data-lucide="scan-text"></i> Ler com IA</button>` : ''}
          <button class="btn btn-ghost note-delete" data-delete-note="${escapeHTML(note.id)}"><i data-lucide="trash-2"></i> Excluir foto</button>
        </div>
      </article>`).join('')}</section>` : `
      <section class="card panel"><div class="empty-state"><i data-lucide="notebook-pen"></i><div>Nenhuma anotação fotografada</div><small>Use “Fotografar anotação” para guardar uma foto do caderno.</small></div></section>`}`;

  for (const note of notes) {
    if (!note.image) continue;
    const url = createNoteImageURL(note.image);
    const image = container.querySelector(`[data-note-image="${CSS.escape(note.id)}"]`);
    if (image) image.src = url;
  }

  container.querySelectorAll('[data-view-note]').forEach((button) => button.addEventListener('click', () => showNote(button.dataset.viewNote, notes)));
  container.querySelectorAll('[data-transcribe-note]').forEach((button) => button.addEventListener('click', () => confirmTranscription(button.dataset.transcribeNote, button)));
  container.querySelectorAll('[data-delete-note]').forEach((button) => button.addEventListener('click', async () => {
    if (!window.confirm('Excluir esta foto de anotação?')) return;
    try {
      await database.delete('notes', button.dataset.deleteNote);
      toast('Foto excluída');
      renderNotes(container);
    } catch (error) {
      toast(`Não foi possível excluir a foto: ${error.message}`);
    }
  }));
  createIcons({ icons });
}

async function confirmTranscription(id, button) {
  const note = await database.get('notes', id);
  if (!note?.image) {
    toast('A foto desta anotação não está disponível.');
    return;
  }
  openModal('Ler anotação com IA', `
    <div class="ai-consent">
      <div class="ai-consent-icon"><i data-lucide="scan-text"></i></div>
      <p>A foto será enviada ao <strong>Google Gemini</strong> pelo Firebase AI Logic para ler a escrita e sugerir dados. Ela pode conter dados pessoais.</p>
      <p>A IA não salvará nada sozinha. Você poderá conferir e corrigir cada campo antes de cadastrar.</p>
      <label class="ai-consent-check"><input id="ai-consent-confirm" type="checkbox" /><span>Entendo que a imagem será processada pelo serviço de IA do Google e autorizo este envio.</span></label>
    </div>
    <div class="modal-footer">
      <button class="btn btn-ghost" id="cancel-ai">Cancelar</button>
      <button class="btn btn-primary" id="start-ai" disabled><i data-lucide="sparkles"></i> Enviar e transcrever</button>
    </div>`);
  createIcons({ icons });
  const confirm = document.querySelector('#ai-consent-confirm');
  const start = document.querySelector('#start-ai');
  confirm.addEventListener('change', () => { start.disabled = !confirm.checked; });
  document.querySelector('#cancel-ai').addEventListener('click', closeModal);
  start.addEventListener('click', async () => {
    start.disabled = true;
    start.innerHTML = '<i data-lucide="loader-circle"></i> Lendo a anotação...';
    start.classList.add('is-loading');
    createIcons({ icons });
    try {
      const result = await transcribeHandwrittenNote(note.image);
      closeModal();
      await showTranscriptionReview(note, result);
    } catch (error) {
      closeModal();
      openModal('Não foi possível transcrever', `
        <div class="ai-error"><i data-lucide="triangle-alert"></i><p>${escapeHTML(error.message)}</p></div>
        <p class="note-helper">A foto original continua guardada no aparelho. Você pode tentar novamente depois de configurar o Firebase AI Logic.</p>
        <div class="modal-footer"><button class="btn btn-primary" id="close-ai-error">Entendi</button></div>`);
      document.querySelector('#close-ai-error').addEventListener('click', closeModal);
      createIcons({ icons });
    }
  });
}

async function showTranscriptionReview(note, result) {
  const clients = await database.getAll('clients');
  const normalizedName = normalizeName(result.clientName);
  const possibleDuplicate = normalizedName && clients.find((client) => normalizeName(client.name) === normalizedName);
  const dateNeedsConfirmation = Boolean(result.debtDueDateText && !result.debtDueDateISO);
  openModal('Revise os dados lidos', `
    <div class="ai-review-notice"><i data-lucide="sparkles"></i><span>A IA pode errar. Corrija os campos e confirme antes de salvar.</span></div>
    ${result.transcription ? `<details class="transcription-original"><summary>Texto lido pela IA</summary><p>${escapeHTML(result.transcription)}</p></details>` : ''}
    ${result.notes ? `<p class="ai-uncertainty"><strong>Observação:</strong> ${escapeHTML(result.notes)}</p>` : ''}
    ${possibleDuplicate ? `<p class="ai-duplicate-warning">Já existe um cliente chamado ${escapeHTML(possibleDuplicate.name)}. Se for a mesma pessoa, escolha o cadastro existente abaixo.</p>` : ''}
    <form id="ai-review-form" class="form-grid">
      <div class="field full"><label for="ai-client-name">Nome do cliente</label><input class="input" id="ai-client-name" name="clientName" value="${escapeHTML(result.clientName)}" autocomplete="name" /></div>
      <div class="field"><label for="ai-client-age">Idade</label><input class="input" id="ai-client-age" name="age" type="number" min="1" max="120" value="${result.age || ''}" /></div>
      <div class="field"><label for="ai-client-phone">Telefone</label><input class="input" id="ai-client-phone" name="phone" value="${escapeHTML(result.phone)}" inputmode="tel" /></div>
      <div class="field full"><label for="ai-client-address">Endereço</label><input class="input" id="ai-client-address" name="address" value="${escapeHTML(result.address)}" /></div>
      <div class="field"><label for="ai-client-district">Bairro</label><input class="input" id="ai-client-district" name="district" value="${escapeHTML(result.district)}" /></div>
      <div class="field"><label for="ai-client-city">Cidade</label><input class="input" id="ai-client-city" name="city" value="${escapeHTML(result.city)}" /></div>
      ${possibleDuplicate ? `<div class="field full"><label for="ai-existing-client">Vincular cliente existente (opcional)</label><select class="select" id="ai-existing-client" name="existingClientId"><option value="">Criar novo cadastro</option>${clients.map((client) => `<option value="${escapeHTML(client.id)}" ${client.id === possibleDuplicate.id ? 'selected' : ''}>${escapeHTML(client.name)}${client.phone ? ` · ${escapeHTML(client.phone)}` : ''}</option>`).join('')}</select></div>` : ''}
      <div class="ai-debt-section full">
        <label class="ai-debt-toggle"><input type="checkbox" name="debtMentioned" ${result.debtMentioned ? 'checked' : ''} /><span>Esta anotação registra uma dívida</span></label>
        <div id="ai-debt-fields" class="${result.debtMentioned ? '' : 'hidden'}">
          <div class="form-grid">
            <div class="field"><label for="ai-debt-amount">Valor devido (R$)</label><input class="input" id="ai-debt-amount" name="debtAmount" type="number" min="0.01" step="0.01" value="${result.debtAmount || ''}" /></div>
            <div class="field"><label for="ai-debt-date">Vencimento</label><input class="input" id="ai-debt-date" name="dueDate" type="date" value="${escapeHTML(result.debtDueDateISO)}" ${dateNeedsConfirmation ? 'required' : ''} /></div>
            ${result.debtDueDateText ? `<p class="ai-date-warning full">${dateNeedsConfirmation ? 'A anotação diz' : 'Data lida'} “${escapeHTML(result.debtDueDateText)}”. ${dateNeedsConfirmation ? 'Confirme o ano e selecione a data correta.' : 'Confira se a data está correta.'}</p>` : ''}
          </div>
        </div>
      </div>
      <label class="ai-review-confirm full"><input type="checkbox" name="reviewConfirmed" required /><span>Revisei e confirmo que os dados estão corretos.</span></label>
    </form>
    <div class="modal-footer">
      <button class="btn btn-ghost" id="cancel-review">Cancelar</button>
      <button class="btn btn-primary" id="save-ai-record"><i data-lucide="check"></i> Confirmar e salvar</button>
    </div>`);
  createIcons({ icons });

  const debtToggle = document.querySelector('[name="debtMentioned"]');
  const phone = document.querySelector('#ai-client-phone');
  const debtFields = document.querySelector('#ai-debt-fields');
  const debtAmount = document.querySelector('#ai-debt-amount');
  const dateInput = document.querySelector('#ai-debt-date');
  phone?.addEventListener('input', () => { phone.value = phoneMask(phone.value); });
  debtToggle?.addEventListener('change', () => {
    debtFields.classList.toggle('hidden', !debtToggle.checked);
    debtAmount.required = debtToggle.checked;
    dateInput.required = debtToggle.checked && dateNeedsConfirmation;
  });
  document.querySelector('#cancel-review').addEventListener('click', closeModal);
  document.querySelector('#save-ai-record').addEventListener('click', async (event) => {
    const form = document.querySelector('#ai-review-form');
    if (!form.reportValidity()) return;
    const saveButton = event.currentTarget;
    saveButton.disabled = true;
    try {
      await saveReviewedData(note, result, new FormData(form));
      closeModal();
      toast('Dados revisados e salvos');
      renderNotes(document.querySelector('#page-content'));
    } catch (error) {
      saveButton.disabled = false;
      toast(`Não foi possível salvar os dados: ${error.message}`);
    }
  });
}

async function saveReviewedData(note, result, formData) {
  const fields = Object.fromEntries(formData);
  const isDebt = fields.debtMentioned === 'on';
  const existingClientId = fields.existingClientId || '';
  const existingClient = existingClientId ? await database.get('clients', existingClientId) : null;
  if (existingClientId && !existingClient) throw new Error('O cliente selecionado não está mais disponível.');
  if ((result.clientMentioned || isDebt) && !String(fields.clientName || '').trim() && !existingClient) {
    throw new Error('Informe ou selecione o cliente antes de salvar.');
  }
  if (isDebt && (!(Number(fields.debtAmount) > 0) || !Number.isFinite(Number(fields.debtAmount)))) {
    throw new Error('Informe um valor válido para a dívida.');
  }

  const now = new Date().toISOString();
  const clientName = String(fields.clientName || '').trim();
  const age = fields.age ? Number(fields.age) : '';
  if (age !== '' && (!Number.isInteger(age) || age < 1 || age > 120)) throw new Error('Confira a idade informada.');
  const clientId = existingClient?.id || (clientName ? crypto.randomUUID() : '');
  const operations = [];
  if (!existingClient && clientName) {
    operations.push({
      store: 'clients',
      value: {
        id: clientId,
        name: clientName,
        age,
        phone: String(fields.phone || '').trim(),
        address: String(fields.address || '').trim(),
        district: String(fields.district || '').trim(),
        city: String(fields.city || '').trim(),
        registeredAt: todayISO(),
        active: true,
        notes: `Cadastrado após revisão de anotação: ${String(result.notes || '').trim()}`.trim(),
        createdAt: now,
      },
    });
  }
  if (isDebt) {
    if (!clientId) throw new Error('Selecione ou informe um cliente para associar à dívida.');
    operations.push({
      store: 'sales',
      value: {
        clientId,
        date: todayISO(),
        dueDate: fields.dueDate || '',
        total: Number(fields.debtAmount),
        paid: 0,
        status: 'pending',
        notes: `Dívida cadastrada após revisão de anotação${result.transcription ? `: ${result.transcription}` : ''}`,
        createdAt: now,
      },
    });
  }
  operations.push({
    store: 'notes',
    value: { ...note, status: 'reviewed', transcription: result, reviewedAt: now },
  });
  operations.push({
    store: 'activities',
    value: {
      title: 'Anotação transcrita e revisada',
      detail: isDebt ? `${existingClient?.name || clientName} · ${formatMoney(fields.debtAmount)}` : existingClient?.name || clientName || 'Dados revisados',
      createdAt: now,
    },
  });
  await database.batch(operations);
}

function normalizeName(name) {
  return String(name || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
}

function showNote(id, notes) {
  const note = notes.find((item) => item.id === id);
  if (!note?.image) return;
  const imageUrl = createNoteImageURL(note.image);
  openModal('Foto da anotação', `
    <div class="note-capture-preview"><img id="note-detail-image" alt="Foto da anotação do caderno" /></div>
    <p class="note-helper">${escapeHTML(note.caption || 'Aguardando transcrição')} · ${formatDate(note.capturedAt)}</p>`);
  document.querySelector('#note-detail-image').src = imageUrl;
  createIcons({ icons });
  document.querySelector('#modal-close')?.addEventListener('click', () => revokeNoteImageURL(imageUrl), { once: true });
  document.querySelector('#modal-backdrop')?.addEventListener('click', (event) => {
    if (event.target.id === 'modal-backdrop') revokeNoteImageURL(imageUrl);
  }, { once: true });
}
