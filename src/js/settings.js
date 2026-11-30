import { openModal, closeModal } from './modal.js';
import { toast } from './toast.js';
import { database } from './database.js';
import { notificationsSupported, notificationsEnabled, notificationPermission, requestNotifications, disableNotifications } from './notifications.js';
import { createIcons, icons } from 'lucide';

const themes=[
  ['classic','Rosa clássico'],['soft','Rosa suave'],['minimal','Branco minimalista'],['lilac','Lilás delicado'],['dark','Escuro elegante']
];

export function applyTheme(theme){
  document.body.classList.remove('theme-soft','theme-minimal','theme-lilac','theme-dark');
  if(theme&&theme!== 'classic')document.body.classList.add(`theme-${theme}`);
  localStorage.setItem('pf-theme',theme||'classic');
}

export function renderSettings(container){
  const active=localStorage.getItem('pf-theme')||'classic';
  const notificationStatus = notificationPermission();
  const notificationLabel = !notificationsSupported()
    ? 'Navegador não compatível'
    : notificationsEnabled()
      ? 'Ativas'
      : notificationStatus === 'denied'
        ? 'Bloqueadas pelo navegador'
        : 'Desativadas';
  container.innerHTML=`
    <div class="page-heading"><div><h1>Configurações</h1><p>Personalize sua experiência.</p></div></div>
    <section class="card panel">
      <div class="panel-header"><h2>Tema</h2></div>
      <div class="shortcuts">${themes.map(([key,label])=>`<button class="shortcut theme-option ${active===key?'active':''}" data-theme="${key}"><span class="shortcut-icon"><i data-lucide="palette"></i></span><span>${label}</span></button>`).join('')}</div>
      <div class="panel-header" style="margin-top:24px"><h2>Notificações</h2><span class="badge ${notificationsEnabled()?'badge-success':'badge-neutral'}">${notificationLabel}</span></div>
      <p style="color:var(--text-secondary);font-size:13px;margin-top:-8px">Receba um aviso diário sobre cobranças vencidas, vencimentos de hoje e pendências dos próximos três dias.</p>
      ${notificationsEnabled()
        ? '<button class="btn btn-ghost" id="disable-notifications"><i data-lucide="bell-off"></i> Desativar notificações</button>'
        : '<button class="btn btn-primary" id="enable-notifications"><i data-lucide="bell"></i> Ativar notificações</button>'}
      <div class="panel-header" style="margin-top:24px"><h2>Dados</h2></div>
      <button class="btn btn-secondary" id="export-data"><i data-lucide="download"></i> Exportar dados</button>
      <button class="btn btn-danger" id="reset-data" style="margin-left:8px"><i data-lucide="trash-2"></i> Limpar dados</button>
    </section>`;
  container.querySelectorAll('.theme-option').forEach((button)=>button.addEventListener('click',()=>{applyTheme(button.dataset.theme);container.querySelectorAll('.theme-option').forEach((item)=>item.classList.remove('active'));button.classList.add('active');}));
  container.querySelector('#export-data').addEventListener('click',exportData);
  container.querySelector('#enable-notifications')?.addEventListener('click',async()=>{
    try {
      await requestNotifications();
      toast('Notificações ativadas');
      renderSettings(container);
      createIcons({ icons });
    } catch (error) { toast(error.message); }
  });
  container.querySelector('#disable-notifications')?.addEventListener('click',()=>{
    disableNotifications();
    toast('Notificações desativadas');
    renderSettings(container);
    createIcons({ icons });
  });
  container.querySelector('#reset-data').addEventListener('click',()=>{
    openModal('Limpar todos os dados','Esta ação excluirá clientes, produtos, vendas, pagamentos e atividades.','<button class="btn btn-ghost" id="cancel-reset">Cancelar</button><button class="btn btn-danger" id="confirm-reset">Excluir dados</button>');
    document.querySelector('#cancel-reset').addEventListener('click',closeModal);
    document.querySelector('#confirm-reset').addEventListener('click',async()=>{for(const store of ['clients','products','sales','payments','activities','notes']){const rows=await database.getAll(store);for(const row of rows)await database.delete(store,row.id);}closeModal();toast('Dados locais apagados');location.reload();});
  });
}

async function exportData(){
  const stores=['clients','products','sales','payments','activities','notes'];
  const data={};
  for(const store of stores)data[store]=await database.getAll(store);
  data.notes = await Promise.all(data.notes.map(async (note) => ({
    ...note,
    imageDataUrl: note.image ? await blobToDataURL(note.image) : null,
    image: undefined,
  })));
  const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'});
  const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=`paula-frutuoso-${new Date().toISOString().slice(0,10)}.json`;a.click();URL.revokeObjectURL(url);toast('Exportação criada');
}

function blobToDataURL(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}
