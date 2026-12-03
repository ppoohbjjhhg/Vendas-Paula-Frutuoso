import { openModal, closeModal } from './modal.js';
import { toast } from './toast.js';
import { database, getCloudStatus, syncWithSupabase } from './database.js';
import { supabaseConfigured } from './supabase.js';
import { notificationsSupported, notificationsEnabled, notificationPermission, requestNotifications, disableNotifications } from './notifications.js';
import { createIcons, icons } from 'lucide';
import { escapeHTML } from './utils.js';

export const themeOptions=[
  ['classic','Azul Frutuoso'],
  ['soft','Rosa suave'],
  ['minimal','Branco minimalista'],
  ['lilac','Lilás delicado'],
  ['dark','Escuro elegante'],
  ['ocean','Azul oceano'],
  ['sage','Verde sálvia'],
  ['sunset','Pôr do sol'],
  ['sand','Areia dourada'],
];

export function applyTheme(theme){
  const selectedTheme=themeOptions.some(([key])=>key===theme)?theme:'classic';
  document.body.classList.remove(...themeOptions.map(([key])=>`theme-${key}`));
  if(selectedTheme!=='classic')document.body.classList.add(`theme-${selectedTheme}`);
  localStorage.setItem('pf-theme',selectedTheme);
}

export async function renderSettings(container){
  const active=localStorage.getItem('pf-theme')||'classic';
  let profile=await database.get('profiles','profile');
  const legacyData=await database.getLegacyDataSummary();
  const legacyCount=Object.values(legacyData).reduce((total,count)=>total+count,0);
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
    <section class="card panel settings-profile">
      <div class="panel-header"><h2>Meu perfil</h2></div>
      <form id="profile-form">
        <div class="profile-editor">
          <img class="profile-editor-avatar" id="profile-avatar-preview" src="${escapeHTML(profile?.avatarDataUrl || '/icons/frutuoso-mark.svg')}" alt="Prévia da foto do perfil" />
          <div class="profile-editor-fields">
            <div class="field"><label for="profile-photo">Foto de perfil</label><input class="input" id="profile-photo" name="photo" type="file" accept="image/*" /></div>
            <p class="profile-photo-help">Opcional. A foto será reduzida para guardar com seu perfil.</p>
          </div>
        </div>
        <div class="form-grid">
          <div class="field"><label for="profile-name">Nome</label><input class="input" id="profile-name" name="name" maxlength="80" autocomplete="name" value="${escapeHTML(profile?.name || '')}" required /></div>
          <div class="field"><label for="profile-age">Idade</label><input class="input" id="profile-age" name="age" type="number" min="1" max="120" value="${profile?.age ? escapeHTML(profile.age) : ''}" required /></div>
        </div>
        <div class="modal-footer settings-profile-actions"><button class="btn btn-primary" type="submit"><i data-lucide="check"></i> Salvar perfil</button></div>
      </form>
    </section>
    ${legacyCount ? `
      <section class="card panel">
        <div class="panel-header"><h2>Dados anteriores neste aparelho</h2><span class="badge badge-neutral">${legacyCount}</span></div>
        <p style="color:var(--text-secondary);font-size:13px">Encontramos registros antigos sem conta associada. Você pode transferi-los para a conta atual se reconhecer esses dados.</p>
        <button class="btn btn-secondary" id="claim-legacy-data"><i data-lucide="folder-input"></i> Revisar e transferir dados</button>
      </section>
    ` : ''}
    <section class="card panel">
      <div class="panel-header"><h2>Tema</h2></div>
      <div class="shortcuts">${themeOptions.map(([key,label])=>`<button class="shortcut theme-option ${active===key?'active':''}" data-theme="${key}"><span class="shortcut-icon"><i data-lucide="palette"></i></span><span>${label}</span></button>`).join('')}</div>
      <div class="panel-header" style="margin-top:24px"><h2>Notificações</h2><span class="badge ${notificationsEnabled()?'badge-success':'badge-neutral'}">${notificationLabel}</span></div>
      <p style="color:var(--text-secondary);font-size:13px;margin-top:-8px">Receba um aviso diário sobre cobranças vencidas, vencimentos de hoje e pendências dos próximos três dias.</p>
      ${notificationsEnabled()
        ? '<button class="btn btn-ghost" id="disable-notifications"><i data-lucide="bell-off"></i> Desativar notificações</button>'
        : '<button class="btn btn-primary" id="enable-notifications"><i data-lucide="bell"></i> Ativar notificações</button>'}
      <div class="panel-header" style="margin-top:24px"><h2>Sincronização na nuvem</h2><span class="badge badge-neutral" id="cloud-sync-badge">Verificando</span></div>
      <p id="cloud-sync-detail" style="color:var(--text-secondary);font-size:13px;margin-top:-8px">Consultando o estado da sua conexão segura.</p>
      <button class="btn btn-secondary" id="sync-now" ${supabaseConfigured ? '' : 'disabled'}><i data-lucide="cloud"></i> Sincronizar agora</button>
      <div class="panel-header" style="margin-top:24px"><h2>Dados</h2></div>
      <button class="btn btn-secondary" id="export-data"><i data-lucide="download"></i> Exportar dados</button>
      <button class="btn btn-danger" id="reset-data" style="margin-left:8px"><i data-lucide="trash-2"></i> Limpar dados</button>
    </section>`;
  updateCloudPanel(container);
  const photoInput=container.querySelector('#profile-photo');
  const avatarPreview=container.querySelector('#profile-avatar-preview');
  let previewUrl='';
  photoInput.addEventListener('change',()=>{
    if(previewUrl)URL.revokeObjectURL(previewUrl);
    const file=photoInput.files?.[0];
    if(!file)return;
    previewUrl=URL.createObjectURL(file);
    avatarPreview.src=previewUrl;
  });
  container.querySelector('#profile-form').addEventListener('submit',async(event)=>{
    event.preventDefault();
    const form=event.currentTarget;
    if(!form.reportValidity())return;
    const button=form.querySelector('[type="submit"]');
    const fields=new FormData(form);
    const name=String(fields.get('name')||'').trim();
    const age=Number(fields.get('age'));
    if(!name||!Number.isInteger(age)||age<1||age>120){
      toast('Informe seu nome e uma idade válida.');
      return;
    }
    button.disabled=true;
    try{
      const selectedPhoto=photoInput.files?.[0];
      const avatarDataUrl=selectedPhoto
        ? await resizeProfilePhoto(selectedPhoto)
        : profile?.avatarDataUrl||'';
      const saved=await database.put('profiles',{
        ...(profile||{}),
        id:'profile',
        name,
        age,
        avatarDataUrl,
      });
      profile=saved;
      window.dispatchEvent(new CustomEvent('pf-profile-updated',{detail:saved}));
      toast('Perfil salvo');
    }catch(error){
      toast(`Não foi possível salvar o perfil: ${error.message}`);
    }finally{
      button.disabled=false;
    }
  });
  container.querySelectorAll('.theme-option').forEach((button)=>button.addEventListener('click',()=>{applyTheme(button.dataset.theme);container.querySelectorAll('.theme-option').forEach((item)=>item.classList.remove('active'));button.classList.add('active');}));
  container.querySelector('#export-data').addEventListener('click',exportData);
  container.querySelector('#claim-legacy-data')?.addEventListener('click',()=>{
    openModal(
      'Transferir dados antigos?',
      `Esta ação vai associar ${legacyCount} registro(s) sem conta à conta conectada e sincronizá-los com segurança. Continue apenas se reconhecer esses dados.`,
      '<button class="btn btn-ghost" id="cancel-legacy-transfer">Cancelar</button><button class="btn btn-primary" id="confirm-legacy-transfer">Transferir dados</button>'
    );
    document.querySelector('#cancel-legacy-transfer').addEventListener('click',closeModal);
    document.querySelector('#confirm-legacy-transfer').addEventListener('click',async(event)=>{
      const button=event.currentTarget;
      button.disabled=true;
      try{
        const transferred=await database.claimLegacyDataForCurrentUser();
        closeModal();
        if(!transferred){
          toast('Não há dados antigos para transferir.');
          await renderSettings(container);
          createIcons({icons});
          return;
        }
        toast(`${transferred} registro(s) transferido(s) para sua conta.`);
        location.reload();
      }catch(error){
        toast(`Não foi possível transferir os dados: ${error.message}`);
        button.disabled=false;
      }
    });
  });
  container.querySelector('#sync-now').addEventListener('click',async(event)=>{
    const button=event.currentTarget;
    button.disabled=true;
    try {
      await syncWithSupabase();
      toast('Dados sincronizados com Supabase');
    } catch (error) {
      console.error('Sincronização manual com Supabase falhou.',error);
    } finally {
      button.disabled=!supabaseConfigured;
      await updateCloudPanel(container);
    }
  });
  container.querySelector('#enable-notifications')?.addEventListener('click',async()=>{
    try {
      await requestNotifications();
      toast('Notificações ativadas');
      await renderSettings(container);
      createIcons({ icons });
    } catch (error) { toast(error.message); }
  });
  container.querySelector('#disable-notifications')?.addEventListener('click',async()=>{
    disableNotifications();
    toast('Notificações desativadas');
    await renderSettings(container);
    createIcons({ icons });
  });
  container.querySelector('#reset-data').addEventListener('click',()=>{
    openModal('Limpar todos os dados','Esta ação excluirá clientes, produtos, vendas, pagamentos, serviços prestados, entradas do caixa, investimentos, perfil e planilhas de gastos.','<button class="btn btn-ghost" id="cancel-reset">Cancelar</button><button class="btn btn-danger" id="confirm-reset">Excluir dados</button>');
    document.querySelector('#cancel-reset').addEventListener('click',closeModal);
    document.querySelector('#confirm-reset').addEventListener('click',async()=>{for(const store of ['clients','products','sales','payments','activities','notes','expense_sheets','service_records','profiles','cash_entries','investments']){const rows=await database.getAll(store);for(const row of rows)await database.delete(store,row.id);}closeModal();toast('Dados locais apagados');location.reload();});
  });
}

async function resizeProfilePhoto(file){
  if(!file.type.startsWith('image/'))throw new Error('Selecione um arquivo de imagem.');
  const bitmap=await createImageBitmap(file);
  let blob;
  try{
    const scale=Math.min(1,512/Math.max(bitmap.width,bitmap.height));
    const canvas=document.createElement('canvas');
    canvas.width=Math.max(1,Math.round(bitmap.width*scale));
    canvas.height=Math.max(1,Math.round(bitmap.height*scale));
    const context=canvas.getContext('2d');
    if(!context)throw new Error('Não foi possível preparar a foto.');
    context.drawImage(bitmap,0,0,canvas.width,canvas.height);
    blob=await new Promise((resolve,reject)=>canvas.toBlob((value)=>value?resolve(value):reject(new Error('Não foi possível preparar a foto.')),'image/jpeg',0.78));
  }finally{
    bitmap.close();
  }
  return new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>resolve(String(reader.result));
    reader.onerror=()=>reject(reader.error||new Error('Não foi possível ler a foto.'));
    reader.readAsDataURL(blob);
  });
}

async function updateCloudPanel(container){
  const badge=container.querySelector('#cloud-sync-badge');
  const detail=container.querySelector('#cloud-sync-detail');
  if(!badge||!detail)return;
  try{
    const status=await getCloudStatus();
    const labels={
      'not-configured':'Somente neste aparelho',
      'signed-out':'Entre na sua conta',
      pending:'Aguardando envio',
      syncing:'Sincronizando',
      synced:'Sincronizado',
      ready:'Pronto para sincronizar',
      error:'Falha na sincronização',
    };
    badge.textContent=labels[status.state]||'Estado desconhecido';
    badge.className=`badge ${status.state==='synced'?'badge-success':status.state==='error'?'badge-danger':'badge-neutral'}`;
    if(status.state==='not-configured'){
      detail.textContent='Configure URL, chave pública e conta Supabase para manter uma cópia segura na nuvem.';
    }else if(status.state==='signed-out'){
      detail.textContent='Entre na conta Supabase para sincronizar seus registros.';
    }else if(status.state==='pending'){
      detail.textContent=`${status.pending} alteração(ões) aguardam envio. Verifique a conexão e tente sincronizar.`;
    }else if(status.state==='error'){
      detail.textContent=`${status.message||'Verifique sua conexão e as configurações do Supabase.'} Seus dados locais continuam preservados.`;
    }else if(status.lastSyncedAt){
      const time=new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeStyle:'short',timeZone:'America/Recife'}).format(new Date(status.lastSyncedAt));
      detail.textContent=`Última sincronização: ${time}.`;
    }else{
      detail.textContent='Os registros serão enviados ao Supabase assim que a conexão e a conta estiverem configuradas.';
    }
  }catch(error){
    badge.textContent='Estado indisponível';
    badge.className='badge badge-danger';
    detail.textContent=escapeHTML(error.message);
  }
}

async function exportData(){
  const stores=['clients','products','sales','payments','activities','notes','expense_sheets','service_records','profiles','cash_entries','investments'];
  const data={};
  for(const store of stores)data[store]=await database.getAll(store);
  data.notes = await Promise.all(data.notes.map(async (note) => ({
    ...note,
    imageDataUrl: note.image ? await blobToDataURL(note.image) : null,
    image: undefined,
  })));
  const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'});
  const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=`gestao-pf-${new Date().toISOString().slice(0,10)}.json`;a.click();URL.revokeObjectURL(url);toast('Exportação criada');
}

function blobToDataURL(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}
