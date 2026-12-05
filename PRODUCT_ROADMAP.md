# Roadmap do produto

O roadmap preserva as nove fases pedidas e diferencia trabalho feito nesta iteração de trabalho ainda necessário.

| Fase | Estado | Escopo |
|---|---|---|
| 1. Diagnóstico e planejamento | Concluída nesta etapa | Mapa de módulos, persistência, fluxos, PWA e pontos de segurança; pesquisa limitada e documentada em `UX_RESEARCH.md`. |
| 2. Design System | Parcial | Tema automático/claro/escuro, inicialização sem flash, perfil/foto, tokens tipográficos/espaciais, superfícies mais simples e revisão estática; falta auditar todas as telas, medir contraste e validar tema nativo Android. |
| 3. Experiência inicial | Parcial | Resumo antes das ações, filtro temporal, ocultação de valores, gasto rápido com seleção de planilha e navegação móvel com rotas principais; onboarding, personalização de módulos, alertas e saldo consolidado ainda não implementados. |
| 4. Operações comerciais | Planejada | Modelo aditivo de itens/vendas/serviços/assinaturas, pagamentos parciais, renovação e histórico. Exige contrato e migração testados antes de dados de usuário. |
| 5. Gestão financeira | Planejada | Livro de caixa consistente, recorrências idempotentes, caixinhas e regras em centavos; primeiro resolver duplicidade entre planilhas, caixa, investimentos e recebimentos. |
| 6. Notificações | Planejada | Agendamento local/push por capacidade real da plataforma, preferências e privacidade; não simular entrega em background. |
| 7. Relatórios | Parcial existente | Há resumo mensal gráfico; filtros por intervalo e PDF local ainda não implementados. |
| 8. Compatibilidade | Parcial | PWA e APK Capacitor existentes; faltam cenários reais de dispositivo, acessibilidade, exportação/compartilhamento e ciclo de vida Android. |
| 9. Segurança e qualidade | Em andamento | Testes unitários de temas e métricas, testes de regressão existentes; faltam integração ponta a ponta e validação em dispositivos. |

## Dependências de implementação

- Definir o modelo canônico de transação antes de agregar saldo ou emitir recomendação.
- Especificar campos universais e regras de migração compatíveis com registros antigos antes de adicionar recorrência/assinaturas.
- Provar idempotência e isolamento com dados de teste antes de qualquer migração de homologação.
- Nenhuma migration remota, deploy ou mudança em Supabase de produção é autorizada por este roadmap.

## Próxima fatia recomendada

Validar o tema e o fluxo de perfil em navegadores/PWA e em Android; em paralelo, especificar um ledger de vendas, pagamentos, despesas e transferências com invariantes em centavos. Só depois de aprovação implementar modelo e UI de assinatura/recorrência.
