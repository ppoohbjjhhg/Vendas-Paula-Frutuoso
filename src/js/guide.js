import { openModal, closeModal } from './modal.js';
import { createIcons, icons } from 'lucide';

const guideSections = [
  {
    icon: 'layout-dashboard',
    title: '1. Início e visão geral',
    text: 'O painel resume vendas, recebimentos, valores pendentes, clientes e vencimentos. Os atalhos levam às ações mais usadas.',
    route: 'dashboard',
    action: 'Use “Registrar anotação” para fotografar uma página do caderno.',
  },
  {
    icon: 'users',
    title: '2. Clientes',
    text: 'Cadastre nome, telefone, idade e endereço. Toque em um cliente para ver o resumo, compras e saldo.',
    route: 'clients',
    action: 'Em “Novo cliente”, preencha o que souber; telefone pode ficar em branco.',
  },
  {
    icon: 'package',
    title: '3. Produtos',
    text: 'Mantenha catálogo, marca, custo, preço e estoque. Ao registrar venda com produto, o estoque é atualizado.',
    route: 'products',
    action: 'Cadastre produtos antes da venda se quiser usar catálogo e estoque.',
  },
  {
    icon: 'shopping-bag',
    title: '4. Vendas e dívidas',
    text: 'Uma venda pode ser paga, parcial ou ficar pendente. Informe valor recebido e vencimento para acompanhar o saldo.',
    route: 'sales',
    action: 'O saldo pendente é calculado pelo total da venda menos os pagamentos.',
  },
  {
    icon: 'wallet-cards',
    title: '5. Pagamentos e cobranças',
    text: 'Em Lembretes, use “Definir lembrete” para abrir o Relógio no Android ou preparar um evento no Calendário. Também é possível cobrar pelo WhatsApp.',
    route: 'finance',
    action: 'Ative notificações nas Configurações e permita notificações no navegador.',
  },
  {
    icon: 'camera',
    title: '6. Anotações e leitura por IA',
    text: 'Fotografe o caderno e abra Anotações. “Ler com IA” envia a foto ao Google Gemini pelo Firebase AI Logic. A IA sugere cliente e dívida; confira os campos, corrija e confirme antes de salvar.',
    route: 'notes',
    action: 'É preciso ativar Firebase AI Logic e App Check no Console. Após aceitar o aviso, a foto é enviada ao Google; o cadastro confirmado fica neste navegador.',
  },
  {
    icon: 'settings',
    title: '7. Aparência e cópia de segurança',
    text: 'Configurações oferece temas, exportação JSON e limpeza dos dados locais.',
    route: 'settings',
    action: 'Faça exportações periódicas e guarde o arquivo em local seguro.',
  },
];

export function openGuide() {
  openModal('Guia rápido do aplicativo', `
    <p class="guide-intro">Um passo a passo para organizar clientes, vendas e anotações.</p>
    <div class="guide-list">
      ${guideSections.map((section) => `
        <article class="guide-step">
          <div class="guide-icon"><i data-lucide="${section.icon}"></i></div>
          <div class="guide-copy">
            <h3>${section.title}</h3>
            <p>${section.text}</p>
            <small>${section.action}</small>
          </div>
          <button class="btn btn-ghost guide-open" data-guide-route="${section.route}" aria-label="Abrir ${section.title}"><i data-lucide="arrow-up-right"></i></button>
        </article>`).join('')}
    </div>
    <div class="guide-notice"><i data-lucide="info"></i><span>As informações deste app estão guardadas neste dispositivo. Firebase Auth/Firestore ainda não sincronizam os cadastros entre aparelhos. A IA requer Firebase AI Logic e App Check ativos no Console.</span></div>
    <div class="modal-footer"><button class="btn btn-primary" id="close-guide">Entendi</button></div>`);
  createIcons({ icons });
  document.querySelector('#close-guide').addEventListener('click', closeModal);
  document.querySelectorAll('[data-guide-route]').forEach((button) => button.addEventListener('click', () => {
    closeModal();
    location.hash = `/${button.dataset.guideRoute}`;
  }));
}
