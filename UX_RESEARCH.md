# Pesquisa de UX — fontes e observações

**Consulta:** 5 de dezembro de 2026. A pesquisa é uma amostra qualitativa, não um estudo representativo nem uma auditoria dos concorrentes.

## Fontes consultadas

- [Mobills — página oficial](https://www.mobills.com.br/): apresenta consolidação de despesas, metas/orçamentos, dashboard configurável e acesso web/mobile como benefícios. São afirmações de marketing do fornecedor, não validação independente.
- [Mobills — Google Play](https://play.google.com/store/apps/details?id=br.com.gerenciadorfinanceiro.controller&hl=pt_BR): a página exibiu 288 mil avaliações no momento da consulta e avaliações sobre exclusão de histórico e divergências de saldo/sincronização. Os relatos são anedóticos e alguns são antigos; não se pode inferir frequência nem estado atual do produto.
- [Organizze — página oficial](https://www.organizze.com.br/): enfatiza um saldo consolidado, contas conectadas e manuais, lançamentos atrasados e acesso sincronizado entre web e celular. A página informa 4,8 e mais de 98 mil avaliações, alegações próprias do fornecedor.
- [WCAG 2.2 — Target Size (Minimum)](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html): critério AA de alvos de ponteiro de pelo menos 24 × 24 CSS px, com exceções e regra de espaçamento; alvos principais do Frutuoso devem ser maiores para uso por toque.
- [WCAG 2.2 Quick Reference](https://www.w3.org/WAI/WCAG22/quickref/): alternativas textuais, teclado e critérios de acessibilidade usados como referência.
- [web.dev — instalação PWA](https://web.dev/learn/pwa/installation/): instalação varia por navegador/plataforma; manifest e display mode descrevem a experiência instalada.

## Limites da coleta

As páginas da Google Play de Mobills e Organizze não forneceram conteúdo legível nesta consulta. A página Google Play do Mobills foi acessível via o identificador encontrado no site oficial; avaliações e respostas visíveis ali foram lidas. A página do Organizze informa contagem agregada, mas não permite concluir os temas recorrentes das avaliações. Trustpilot bloqueou a leitura automatizada. Não foi possível confirmar avaliações atuais de Conta Azul, QuickBooks, YNAB, Wallet, Square, Nubank, Mercado Pago ou Stripe. Nenhuma avaliação ou tendência foi inventada.

## Implicações para o Frutuoso

1. De relatos isolados sobre perda de histórico e discrepância de saldo, derivar requisitos de confirmação destrutiva, reconciliação clara, prevenção de duplicidade e testes de sincronização — não reproduzir texto nem presumir prevalência.
2. Tornar as métricas do dashboard rastreáveis e distinguir “vendido” de “recebido”; saldo em caixa só deve ser mostrado quando todas as entradas/saídas relevantes forem conciliadas.
3. Expor vencimentos e pendências com ação contextual, sem sobrecarregar a tela com indicadores redundantes.
4. Manter alvos grandes, navegação por teclado, estados de foco e rótulos acessíveis.
5. Não adotar conexão bancária como requisito: o app deve continuar útil com lançamentos manuais e funcionamento local.

## Próxima pesquisa recomendada

Entrevistar usuários reais do público-alvo, testar tarefas de registrar venda/recebimento e revisar avaliações atuais diretamente nos aplicativos/lojas. Registrar data, amostra, tarefa e evidências antes de transformar observações em prioridades.
