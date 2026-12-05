# Relatório de diagnóstico e testes do produto

**Data:** 5 de dezembro de 2026  
**Escopo entregue:** diagnóstico inicial e melhorias incrementais em tema, perfil, navegação móvel e dashboard. Não é declaração de conclusão da reformulação integral.

## Mudanças verificadas

- Preferência de tema Automático/Claro/Escuro, com `system` como padrão, media query dinâmica, migração de preferências antigas, persistência local e no registro `profiles` já existente, além de `color-scheme` e `theme-color`.
- Perfil sem idade obrigatória; foto com input visualmente oculto, controle acionável, prévia recodificada/redimensionada, remoção e fallback por iniciais.
- Dashboard com resumo antes das ações, filtro Hoje/Semana/Mês, agregação de centavos, lista de cobranças em atraso/próximas e ocultação temporária dos valores.
- Ação “Novo gasto” abre o formulário com escolha da planilha existente; sem planilhas, preserva a criação inicial. Cobranças incluem atalho para visualizar a lista completa.
- Navegação móvel com Início, Vendas, Financeiro, Clientes e Mais; rota atual comunicada por `aria-current`.
- Superfícies base simplificadas; fontes externas removidas para preservar uso offline e evitar chamada de terceiros.
- O service worker inclui o script local de bootstrap do tema. Nenhuma migration ou novo serviço externo foi adicionado.

## Testes executados

| Tipo | Verificação | Resultado |
|---|---|---|
| Unitário | `npm test` | 23 testes aprovados, 0 falhas. |
| Build estático | `npm run build` | Concluído; 1.633 módulos transformados. Nenhum chunk ultrapassa 500 kB (maior: 233,16 kB). |
| Dependências | `npm audit` | 0 vulnerabilidades. |
| Higiene Git | `git diff --check` | Aprovado. |
| Contraste de tokens | Pares representativos de tema claro/escuro | Todos acima de 4,5:1; o maior contraste de texto de ação testado foi 4,90:1. Não substitui auditoria completa. |
| Capacitor | `npx cap sync android` | Sincronização concluída com sucesso após os ajustes. |
| APK Android | `cd android && ./gradlew assembleDebug` | `BUILD SUCCESSFUL`; APK debug regenerado para `com.frutuoso.app`, com 7.973.512 bytes. |
| Interface visual | Browser/Playwright em 320–1920 px, temas claro/escuro | Não executado: não há browser nem Playwright/Puppeteer instalados no workspace. Revisão estática registrada separadamente. |
| Integração real | PWA, Supabase de homologação e aparelho Android | Não executado; não inventar sucesso. |

## Pendências e limitações

Não foram entregues nesta etapa o onboarding, modelo universal de produto/serviço/assinatura, despesas recorrentes, caixinhas com movimentações, recomendações, agendamento real de notificações, PDF, ledger canônico ou reorganização completa da navegação. O armazenamento financeiro continua distribuído nos modelos atuais; portanto o dashboard não afirma saldo disponível nem lucro líquido. A auditoria WCAG e a validação de overflow permanecem estáticas, não de browser. O Gradle reporta uso de recursos depreciados que podem ser incompatíveis com Gradle 10; a compilação atual com Gradle 9.8.2 passou. Não foram feitas alterações remotas no Supabase, deploy, commit ou push.

## Segurança e desempenho

`themePreference` e perfil continuam no store já existente e seguem o fluxo atual de criptografia/sincronização de `profiles`; nenhuma credencial ou chamada externa nova foi introduzida. A foto é JPEG recodificada a 512 px antes de persistir, limitando tipo e tamanho de origem; uma seleção inválida agora preserva a prévia anterior. O bootstrap local respeita a CSP sem inline script. Os ícones Lucide usam um registro explícito dos ícones necessários, evitando empacotar o catálogo completo. A ocultação de valores só mascara o texto na tela ativa e não protege contra inspeção do DOM. Fontes externas foram removidas. A remoção de Chart.js do dashboard reduz trabalho inicial dessa tela, mas outras telas ainda carregam charts sob demanda. A verificação completa de contraste, CSP e acessibilidade permanece pendente.

**APK:** [app-debug.apk](./android/app/build/outputs/apk/debug/app-debug.apk) — `android/app/build/outputs/apk/debug/app-debug.apk` (7.973.512 bytes; aproximadamente 7,6 MiB).
