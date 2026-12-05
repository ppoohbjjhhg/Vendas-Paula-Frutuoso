# Visão de produto — Frutuoso

## Proposta

O Frutuoso deve ajudar autônomos, microempreendedores e pessoas que organizam as próprias finanças a registrar o essencial sem exigir conhecimento contábil. O produto prioriza compreensão do dinheiro disponível, recebimentos, compromissos e histórico confiável — não a quantidade de módulos.

## Princípios

- **Ação rápida:** iniciar uma venda, registrar um recebimento ou localizar um compromisso sem navegar por fluxos longos.
- **Números explicáveis:** distinguir valor vendido, dinheiro recebido, valores pendentes, custos e saldo; não exibir saldo disponível se os dados não sustentarem o cálculo.
- **Controle do usuário:** confirmar ações destrutivas, manter histórico e preservar exportação de backup.
- **Privacidade por padrão:** cálculos financeiros no dispositivo; não enviar conteúdo descriptografado para serviços externos.
- **Mobile-first e inclusivo:** alvos confortáveis, conteúdo legível, teclado e leitor de tela, adaptação a movimento reduzido e estados vazios úteis.
- **Evolução incremental:** compatibilidade com os registros atuais antes de introduzir novos modelos.

## Público e escopo

Atender vendas de produtos e serviços, recebimentos, gastos e reservas acompanhadas manualmente. O Frutuoso não deve custodiar dinheiro, executar transferências, oferecer recomendação de ativos nem exigir integração bancária.

## Situação atual

O projeto oferece PWA com módulos de clientes, produtos, vendas, pagamentos, planilhas de gastos, serviços prestados, investimentos, lembretes, relatórios e configurações. A sincronização Supabase e o cofre criptográfico são elementos de segurança existentes e não devem ser simplificados para acelerar novas telas. A integração financeira ainda está distribuída por modelos diferentes; portanto, o painel deve nomear apenas métricas que consegue calcular com segurança.

## Fora do escopo sem autorização

Migrações ou mudanças em produção, alteração do modelo de segurança, Open Finance, custódia/transferências, cobrança comercial, publicidade, notificações remotas com dados financeiros e atualizações OTA.
