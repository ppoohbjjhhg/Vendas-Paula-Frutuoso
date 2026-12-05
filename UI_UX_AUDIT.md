# Auditoria UI/UX — estado incremental

## Escopo e método

Inspeção estática dos estilos globais e de navegação, do shell, do dashboard, do perfil e dos fluxos existentes. Foram considerados também os requisitos do briefing e as restrições de segurança e armazenamento. Não foram usados dados reais. Esta auditoria de código não substitui sessões de usabilidade ou validação visual em navegador.

## Achados e ajustes desta iteração

| Achado | Ação |
|---|---|
| Superfícies com blur, transparência, gradientes e sombras competiam com os dados e aumentavam o custo visual. | Base dos cards, atalhos, barras e menu móvel alterada para superfícies opacas, bordas neutras e sombras discretas. Aliases `--glass-*` mantidos para estilos legados. |
| A folha global baixava fontes do Google Fonts, criando dependência de rede sem necessidade funcional. | Removido o `@import`; a interface usa pilha tipográfica do sistema e alternativas serifadas locais. |
| Ações rápidas apareciam antes do resumo financeiro. | Resumo agora precede as ações, sem alterar cálculos ou rotas. |
| Valores financeiros ficavam sempre expostos na tela do painel. | Adicionado controle acessível de visibilidade, temporário à renderização atual e sem persistência entre contas. |
| Navegação móvel desviava de Financeiro e Clientes, embora sejam rotas frequentes no produto. | A barra inferior passa a oferecer Início, Vendas, Financeiro e Clientes, além de “Mais”. |
| A arquitetura não sustenta um saldo disponível consolidado confiável. | Mantidos os indicadores existentes; não foi inventado saldo, lucro ou caixa unificado. |
| “Novo gasto” exigia abrir o módulo e localizar uma planilha. | Atalho agora abre um formulário direto com seleção da planilha; sem planilhas, a tela mantém o fluxo para criar a primeira. |

## Limitações ainda abertas

- Não há screenshots comparativas nem teste de usabilidade em aparelho nesta iteração.
- A barra de navegação usa `Mais` para gastos, investimentos e rotas secundárias; a adequação deve ser validada com usuários.
- O fluxo de novo gasto exige uma planilha porque o modelo atual armazena despesas agrupadas por planilha.
- Há estilos legados específicos que ainda usam gradientes, blur ou raios maiores, especialmente na página pública e no login.
- A auditoria de contraste e os dados da aplicação não foram exercitados com tecnologia assistiva.

## Segurança e produto

Não houve alteração de autenticação, autorização, CSP, criptografia, Supabase ou modelo financeiro. Ocultar valores no painel altera somente o texto exibido nos nós atuais; não é uma fronteira de segurança contra inspeção do DOM. Ao trocar de rota, sair ou bloquear o cofre, o fluxo existente substitui a tela autenticada. Não introduziram-se dados demonstrativos.
