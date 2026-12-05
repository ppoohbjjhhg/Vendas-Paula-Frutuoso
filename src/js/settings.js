import { openModal, closeModal } from './modal.js';
import { toast } from './toast.js';
import { database, getCloudStatus, syncWithSupabase } from './database.js';
import { supabaseConfigured } from './supabase.js';
import { notificationsSupported, notificationsEnabled, notificationPermission, requestNotifications, disableNotifications } from './notifications.js';
import { createIcons } from './icons.js';
import { escapeHTML, safeImageSource } from './utils.js';
import { challengeTotp, enrollTotp, getAuthenticationAssuranceLevel, getCurrentUser, listMfaFactors, unenrollTotp } from './auth.js';
import { rotateRecoverySecret } from './vault.js';
import { encryptBackup } from './crypto.js';
import { applyTheme, getSavedThemePreference, normalizeThemePreference, themeOptions } from './theme.js';

export { applyTheme, themeOptions } from './theme.js';

export async function renderSettings(container){
  let profile=await database.get('profiles','profile');
  const active=normalizeThemePreference(profile?.themePreference || getSavedThemePreference());
  const legacyData=await database.getLegacyDataSummary();
  const legacyCount=legacyData.quarantined || 0;
  const notificationStatus = notificationPermission();
  const notificationLabel = !notificationsSupported()
    ? 'Navegador não compatível'
    : notificationsEnabled()
      ? 'Ativas'
      : notificationStatus === 'denied'
        ? 'Bloqueadas pelo navegador'
        : 'Desativadas';
  const { totp = [] } = await listMfaFactors();
  const verifiedTotp = totp.find((factor) => factor.status === 'verified');
  const assurance = await getAuthenticationAssuranceLevel();
  container.innerHTML=`
    <div class="page-heading"><div><h1>Configurações</h1><p>Personalize sua experiência.</p></div></div>
    <section class="card panel settings-profile">
      <div class="panel-header"><h2>Meu perfil</h2></div>
      <form id="profile-form">
        <div class="profile-editor">
          <div class="profile-avatar-control">
            <div class="profile-avatar-wrap">
              <img class="profile-editor-avatar ${profile?.avatarDataUrl ? '' : 'hidden'}" id="profile-avatar-preview" src="${escapeHTML(safeImageSource(profile?.avatarDataUrl))}" alt="Foto de perfil" />
              <span class="profile-avatar-initials ${profile?.avatarDataUrl ? 'hidden' : ''}" id="profile-avatar-initials">${escapeHTML(profileInitials(profile?.name))}</span>
              <button class="profile-avatar-trigger" id="profile-photo-trigger" type="button" aria-label="Alterar foto de perfil"><i data-lucide="camera" aria-hidden="true"></i></button>
            </div>
            <input class="visually-hidden" id="profile-photo" name="photo" type="file" accept="image/jpeg,image/png,image/webp" aria-label="Selecionar foto de perfil" tabindex="-1" />
            <div class="profile-editor-fields">
              <p class="profile-photo-title">Foto de perfil</p>
              <p class="profile-photo-help">Opcional. JPEG, PNG ou WebP, até 10 MB. A imagem é reduzida antes de ser salva.</p>
              <button class="btn btn-ghost profile-photo-remove" id="remove-profile-photo" type="button" ${profile?.avatarDataUrl ? '' : 'hidden'}>Remover foto</button>
              <p class="profile-photo-status" id="profile-photo-status" role="status" aria-live="polite"></p>
            </div>
          </div>
        </div>
        <div class="form-grid">
          <div class="field"><label for="profile-name">Nome</label><input class="input" id="profile-name" name="name" maxlength="80" autocomplete="name" value="${escapeHTML(profile?.name || '')}" required /></div>
          <div class="field"><label for="profile-age">Idade <span class="field-optional">(opcional)</span></label><input class="input" id="profile-age" name="age" type="number" min="1" max="120" value="${profile?.age ? escapeHTML(profile.age) : ''}" /></div>
        </div>
        <div class="modal-footer settings-profile-actions"><button class="btn btn-primary" type="submit"><i data-lucide="check"></i> Salvar perfil</button></div>
      </form>
    </section>
    <section class="card panel">
        <div class="panel-header"><h2>Autenticação em duas etapas</h2><span class="badge ${assurance.currentLevel === 'aal2' ? 'badge-success' : 'badge-neutral'}">${assurance.currentLevel === 'aal2' ? 'AAL2 nesta sessão' : verifiedTotp ? 'Configurada' : 'Não configurada'}</span></div>
        <p style="color:var(--text-secondary);font-size:13px">Um aplicativo autenticador adiciona uma etapa de verificação à sua conta.</p>
        ${verifiedTotp
          ? '<button class="btn btn-secondary" id="remove-totp" type="button">Remover fator TOTP</button>'
          : '<button class="btn btn-secondary" id="setup-totp" type="button">Configurar TOTP</button>'}
    </section>
    <section class="card panel">
      <div class="panel-header"><h2>Segredo de recuperação do cofre</h2></div>
      <p style="color:var(--text-secondary);font-size:13px">A rotação invalida o segredo anterior somente após o novo envelope ser validado e persistido.</p>
      <button class="btn btn-secondary" id="rotate-recovery-secret" type="button">Rotacionar segredo</button>
    </section>
    ${legacyCount ? `
      <section class="card panel">
        <div class="panel-header"><h2>Dados anteriores neste aparelho</h2><span class="badge badge-neutral">${legacyCount}</span></div>
        <p style="color:var(--text-secondary);font-size:13px">Há registros sem proprietário comprovado. Eles permanecem em quarentena e não serão associados à conta atual automaticamente.</p>
      </section>
    ` : ''}
    <section class="card panel settings-section" aria-labelledby="settings-appearance-heading">
      <div class="panel-header"><h2 id="settings-appearance-heading">Aparência</h2></div>
      <div class="theme-options" role="group" aria-label="Preferência de tema">${themeOptions.map(([key,label])=>`<button class="shortcut theme-option ${active===key?'active':''}" type="button" data-theme="${key}" aria-pressed="${active===key}"><span class="shortcut-icon"><i data-lucide="${key==='system'?'sun-moon':key==='dark'?'moon':'sun'}"></i></span><span>${label}${key==='system'?' (sistema)':''}</span></button>`).join('')}</div>
    </section>
    <section class="card panel settings-section" aria-labelledby="settings-notifications-heading">
      <div class="panel-header"><h2 id="settings-notifications-heading">Notificações</h2><span class="badge ${notificationsEnabled()?'badge-success':'badge-neutral'}">${notificationLabel}</span></div>
      <p class="settings-description">Receba um aviso diário sobre cobranças vencidas, vencimentos de hoje e pendências dos próximos três dias.</p>
      ${notificationsEnabled()
        ? '<button class="btn btn-ghost" id="disable-notifications"><i data-lucide="bell-off"></i> Desativar notificações</button>'
        : '<button class="btn btn-primary" id="enable-notifications"><i data-lucide="bell"></i> Ativar notificações</button>'}
    </section>
    <section class="card panel settings-section" aria-labelledby="settings-sync-heading">
      <div class="panel-header"><h2 id="settings-sync-heading">Sincronização na nuvem</h2><span class="badge badge-neutral" id="cloud-sync-badge">Verificando</span></div>
      <p class="settings-description" id="cloud-sync-detail">Consultando o estado da sua conexão segura.</p>
      <button class="btn btn-secondary" id="sync-now" ${supabaseConfigured ? '' : 'disabled'}><i data-lucide="cloud"></i> Sincronizar agora</button>
    </section>
    <section class="card panel settings-section" aria-labelledby="settings-data-heading">
      <div class="panel-header"><h2 id="settings-data-heading">Dados e privacidade</h2></div>
      <div class="settings-data-actions">
      <button class="btn btn-secondary" id="export-data"><i data-lucide="download"></i> Exportar dados</button>
      <button class="btn btn-secondary" id="cleanup-orphaned-images" type="button">Verificar imagens órfãs</button>
      <button class="btn btn-danger" id="reset-data"><i data-lucide="trash-2"></i> Limpar dados</button>
      </div>
    </section>`;
  updateCloudPanel(container);
  container.querySelector('#setup-totp')?.addEventListener('click', async () => {
    try {
      const { id, totp: factor } = await enrollTotp();
      openModal(
        'Configure seu aplicativo autenticador',
        `<p>Adicione esta chave no aplicativo autenticador e digite o código de seis dígitos.</p><div class="field"><label>Chave de configuração</label><textarea class="textarea" readonly>${escapeHTML(factor.secret)}</textarea></div><div class="field"><label for="totp-enroll-code">Código TOTP</label><input class="input" id="totp-enroll-code" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" /></div>`,
        '<button class="btn btn-primary" id="verify-totp-enrollment" type="button">Verificar e ativar</button>'
      );
      document.querySelector('#verify-totp-enrollment').addEventListener('click', async () => {
        try {
          await challengeTotp(id, document.querySelector('#totp-enroll-code').value);
          closeModal();
          toast('Autenticação em duas etapas ativada.');
          await renderSettings(container);
          createIcons();
        } catch {
          toast('Não foi possível verificar o código. Tente novamente.');
        }
      });
    } catch (error) {
      toast(`Não foi possível configurar MFA: ${error.message}`);
    }
  });
  container.querySelector('#remove-totp')?.addEventListener('click', async () => {
    try {
      await unenrollTotp(verifiedTotp.id);
      toast('Fator TOTP removido.');
      await renderSettings(container);
      createIcons();
    } catch (error) {
      toast(`Não foi possível remover MFA: ${error.message}`);
    }
  });
  container.querySelector('#rotate-recovery-secret')?.addEventListener('click', () => {
    openModal(
      'Rotacionar segredo de recuperação',
      '<p>Informe sua senha criptográfica atual. A senha de autenticação não será usada.</p><div class="field"><label for="current-vault-password">Senha criptográfica</label><input class="input" type="password" id="current-vault-password" autocomplete="current-password" /></div>',
      '<button class="btn btn-ghost" id="cancel-recovery-rotation" type="button">Cancelar</button><button class="btn btn-primary" id="confirm-recovery-rotation" type="button">Continuar</button>'
    );
    document.querySelector('#cancel-recovery-rotation').addEventListener('click', closeModal);
    document.querySelector('#confirm-recovery-rotation').addEventListener('click', async (event) => {
      const currentPassword = document.querySelector('#current-vault-password').value;
      event.currentTarget.disabled = true;
      try {
        const user = await getCurrentUser();
        const result = await rotateRecoverySecret(user.id, currentPassword);
        closeModal();
        openModal(
          'Guarde o novo segredo de recuperação',
          `<p>O segredo anterior foi substituído. Guarde este segredo fora do aparelho.</p><div class="field"><label>Novo segredo</label><textarea class="textarea" readonly>${escapeHTML(result.recoverySecret)}</textarea></div>`,
          '<label><input type="checkbox" id="rotated-secret-confirm" /> Guardei o novo segredo</label><button class="btn btn-primary" id="rotated-secret-done" type="button" disabled>Concluir</button>'
        );
        const checkbox = document.querySelector('#rotated-secret-confirm');
        const done = document.querySelector('#rotated-secret-done');
        checkbox.addEventListener('change', () => { done.disabled = !checkbox.checked; });
        done.addEventListener('click', async () => {
          closeModal();
          await renderSettings(container);
          createIcons();
        });
      } catch (error) {
        toast(`Não foi possível rotacionar o segredo: ${error.message}`);
        event.currentTarget.disabled = false;
      }
    });
  });
  const photoInput=container.querySelector('#profile-photo');
  const avatarPreview=container.querySelector('#profile-avatar-preview');
  const avatarInitials=container.querySelector('#profile-avatar-initials');
  const photoStatus=container.querySelector('#profile-photo-status');
  const removePhotoButton=container.querySelector('#remove-profile-photo');
  let selectedPhotoDataUrl='';
  let removePhoto=false;
  container.querySelector('#profile-photo-trigger').addEventListener('click',()=>photoInput.click());
  photoInput.addEventListener('change',async()=>{
    const file=photoInput.files?.[0];
    if(!file)return;
    const trigger=container.querySelector('#profile-photo-trigger');
    trigger.disabled=true;
    trigger.setAttribute('aria-busy','true');
    photoStatus.textContent='Preparando prévia da foto…';
    try{
      selectedPhotoDataUrl=await resizeProfilePhoto(file);
      removePhoto=false;
      avatarPreview.src=selectedPhotoDataUrl;
      avatarPreview.classList.remove('hidden');
      avatarInitials.classList.add('hidden');
      removePhotoButton.hidden=false;
      photoStatus.textContent='Prévia pronta. Salve o perfil para aplicar a foto.';
    }catch(error){
      photoInput.value='';
      photoStatus.textContent=error.message;
      toast(`Não foi possível preparar a foto: ${error.message}`);
    }finally{
      trigger.disabled=false;
      trigger.removeAttribute('aria-busy');
    }
  });
  removePhotoButton.addEventListener('click',()=>{
    selectedPhotoDataUrl='';
    removePhoto=true;
    photoInput.value='';
    avatarPreview.classList.add('hidden');
    avatarPreview.removeAttribute('src');
    avatarInitials.classList.remove('hidden');
    avatarInitials.textContent=profileInitials(container.querySelector('#profile-name').value);
    removePhotoButton.hidden=true;
    photoStatus.textContent='A foto será removida ao salvar o perfil.';
  });
  container.querySelector('#profile-name').addEventListener('input',(event)=>{
    if(!avatarPreview.classList.contains('hidden')&&!removePhoto)return;
    avatarInitials.textContent=profileInitials(event.currentTarget.value);
  });
  container.querySelector('#profile-form').addEventListener('submit',async(event)=>{
    event.preventDefault();
    const form=event.currentTarget;
    if(!form.reportValidity())return;
    const button=form.querySelector('[type="submit"]');
    const fields=new FormData(form);
    const name=String(fields.get('name')||'').trim();
    const ageValue=String(fields.get('age')||'').trim();
    const age=Number(ageValue);
    if(!name||(ageValue&&(!Number.isInteger(age)||age<1||age>120))){
      toast('Informe seu nome e, se desejar, uma idade entre 1 e 120.');
      return;
    }
    button.disabled=true;
    try{
      const avatarDataUrl=removePhoto?'':selectedPhotoDataUrl||profile?.avatarDataUrl||'';
      const updatedProfile={...(profile||{}),id:'profile',name,avatarDataUrl};
      if(ageValue)updatedProfile.age=age;
      else delete updatedProfile.age;
      const saved=await database.put('profiles',{
        ...updatedProfile,
      });
      profile=saved;
      selectedPhotoDataUrl='';
      removePhoto=false;
      photoStatus.textContent='Perfil salvo.';
      removePhotoButton.hidden=!saved.avatarDataUrl;
      window.dispatchEvent(new CustomEvent('pf-profile-updated',{detail:saved}));
      toast('Perfil salvo');
    }catch(error){
      toast(`Não foi possível salvar o perfil: ${error.message}`);
    }finally{
      button.disabled=false;
    }
  });
  container.querySelectorAll('.theme-option').forEach((button)=>button.addEventListener('click',async()=>{
    const preference=button.dataset.theme;
    applyTheme(preference);
    container.querySelectorAll('.theme-option').forEach((item)=>{
      const isActive=item===button;
      item.classList.toggle('active',isActive);
      item.setAttribute('aria-pressed',String(isActive));
    });
    try{
      profile=await database.put('profiles',{...(profile||{}),id:'profile',themePreference:preference});
    }catch(error){
      toast(`O tema foi aplicado neste aparelho, mas não foi sincronizado com a conta: ${error.message}`);
    }
  }));
  container.querySelector('#export-data').addEventListener('click',async()=>{
    try{
      await exportData();
    }catch(error){
      toast(`Não foi possível criar o backup criptografado: ${error.message}`);
    }
  });
  container.querySelector('#cleanup-orphaned-images').addEventListener('click',async(event)=>{
    event.currentTarget.disabled=true;
    try{
      const count=await database.cleanupOrphanedImages();
      toast(count?`${count} arquivo(s) órfão(s) removido(s).`:'Nenhum arquivo órfão antigo encontrado.');
    }catch(error){
      toast(`Não foi possível verificar imagens órfãs: ${error.message}`);
    }finally{
      event.currentTarget.disabled=false;
    }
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
      createIcons();
    } catch (error) { toast(error.message); }
  });
  container.querySelector('#disable-notifications')?.addEventListener('click',async()=>{
    disableNotifications();
    toast('Notificações desativadas');
    await renderSettings(container);
    createIcons();
  });
  container.querySelector('#reset-data').addEventListener('click',()=>{
    openModal('Limpar todos os dados','Esta ação excluirá clientes, produtos, vendas, pagamentos, serviços prestados, entradas do caixa, investimentos, perfil e planilhas de gastos.','<button class="btn btn-ghost" id="cancel-reset">Cancelar</button><button class="btn btn-danger" id="confirm-reset">Excluir dados</button>');
    document.querySelector('#cancel-reset').addEventListener('click',closeModal);
    document.querySelector('#confirm-reset').addEventListener('click',async()=>{for(const store of ['clients','products','sales','payments','activities','notes','expense_sheets','service_records','profiles','cash_entries','investments']){const rows=await database.getAll(store);for(const row of rows)await database.delete(store,row.id);}closeModal();toast('Dados locais apagados');location.reload();});
  });
}

async function resizeProfilePhoto(file){
  if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>10*1024*1024)throw new Error('Selecione uma imagem JPEG, PNG ou WebP de até 10 MB.');
  const bitmap=await createImageBitmap(file);
  if(bitmap.width<1||bitmap.height<1||bitmap.width>10000||bitmap.height>10000){bitmap.close();throw new Error('As dimensões da imagem não são válidas.');}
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

function profileInitials(name=''){
  const words=String(name).trim().split(/\s+/).filter(Boolean);
  return words.length>1
    ? `${words[0][0]}${words.at(-1)[0]}`.toLocaleUpperCase('pt-BR')
    : (words[0]?.slice(0,2)||'F').toLocaleUpperCase('pt-BR');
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
      conflict:'Conflito entre dispositivos',
      syncing:'Sincronizando',
      synced:'Sincronizado',
      ready:'Pronto para sincronizar',
      error:'Falha na sincronização',
    };
    badge.textContent=labels[status.state]||'Estado desconhecido';
    badge.className=`badge ${status.state==='synced'?'badge-success':status.state==='error'||status.state==='conflict'?'badge-danger':'badge-neutral'}`;
    if(status.state==='not-configured'){
      detail.textContent='Configure URL, chave pública e conta Supabase para manter uma cópia segura na nuvem.';
    }else if(status.state==='signed-out'){
      detail.textContent='Entre na conta Supabase para sincronizar seus registros.';
    }else if(status.state==='pending'){
      detail.textContent=`${status.pending} alteração(ões) aguardam envio. Verifique a conexão e tente sincronizar.`;
    }else if(status.state==='conflict'){
      detail.textContent=`${status.conflicts} conflito(s) precisam de resolução. As alterações locais permanecem na fila.`;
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
  const password=prompt('Crie uma senha forte para criptografar o backup (mínimo 12 caracteres).');
  if(password===null)return;
  const confirmation=prompt('Confirme a senha do backup.');
  if(confirmation===null)return;
  if(password!==confirmation){toast('As senhas do backup não coincidem.');return;}
  const stores=['clients','products','sales','payments','activities','notes','expense_sheets','service_records','profiles','cash_entries','investments'];
  const data={};
  for(const store of stores)data[store]=await database.getAll(store);
  const backup=await encryptBackup(data,password);
  const blob=new Blob([JSON.stringify(backup)],{type:'application/vnd.frutuoso.encrypted-backup+json'});
  const url=URL.createObjectURL(blob);
  const a=document.createElement('a');
  a.href=url;
  a.download=`gestao-pf-${new Date().toISOString().slice(0,10)}.pfbackup`;
  a.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
  toast('Backup criptografado criado.');
}
