# Relatório de responsividade

## Cobertura disponível

Breakpoints CSS encontrados: 1100, 900, 760, 480 e 400 px. A navegação inferior e o menu móvel entram até 760 px; o dashboard reduz a grade de métricas e ações; o conteúdo respeita a safe area inferior no shell móvel. Modais usam limite de altura dinâmica e passam para apresentação inferior em telas móveis.

## Testes executados nesta etapa

| Larguras exigidas | Resultado |
|---|---|
| 320, 360, 375, 390, 412, 768, 1024, 1440 e 1920 px | Não executados em viewport real. Nenhum navegador nem Playwright/Puppeteer está instalado no workspace. |

Foi feita revisão estática de breakpoints e da barra inferior. Isso não prova ausência de rolagem horizontal ou sobreposição em cada viewport. Não foram produzidas screenshots nem utilizados dados de teste visuais.

## Próximos testes

Quando houver browser de automação disponível, capturar landing, painel, vendas, clientes, gastos e perfil em tema claro/escuro nas larguras acima; verificar navegação por teclado, safe area, abertura de modal, scroll, overflow horizontal e estados sem dados. Usar conta e dados exclusivamente fictícios.
