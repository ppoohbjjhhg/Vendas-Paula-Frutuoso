# Design system — base de evolução

## Identidade e tokens

Preservar a marca azul existente, a tipografia e os ícones Lucide. Cores de interface devem usar tokens CSS globais (`--background`, `--surface`, `--border`, `--text-primary`, `--text-secondary`, estados e tokens de marca); páginas não devem escolher paletas próprias para métricas e controles.

Base tipográfica: pilha de sistema, sem download de fontes externas, para manter disponibilidade offline e evitar uma chamada de terceiros. O serifado de exibição usa alternativas locais do sistema. Tokens compartilhados de espaçamento usam incrementos de 4 px (`--space-1` a `--space-6`); bordas, altura de controles, transições e sombras usam propriedades comuns. Breakpoints continuam em media queries CSS (1100, 900, 760, 480 e 400 px em navegação/layout).

Superfícies usam fundos opacos, borda neutra e sombra discreta. `--glass-*` permanece temporariamente como alias compatível para estilos legados, mas passa a apontar para tokens sólidos; novos componentes não devem depender de transparência ou blur.

## Tema

Preferências: **Automático**, **Claro** e **Escuro**. Automático é o padrão para quem ainda não escolheu. No automático, acompanhar `prefers-color-scheme`; preferência explícita sempre tem precedência. O armazenamento de perfil já existente é criptografado no cliente antes da sincronização, então `themePreference` pode ser associado ao perfil sem schema remoto novo. A cópia local permite aplicar o tema antes da inicialização do app.

`data-theme` representa a preferência; `data-effective-theme` representa a paleta efetiva. `color-scheme` e `meta theme-color` são atualizados juntos. A preferência do perfil sincroniza quando a conta e a sincronização estão disponíveis; erros de gravação devem ser informados. O shell Android nativo não muda a cor da barra de status em tempo real sem integração nativa específica; a WebView recebe o tema CSS e a meta cor.

## Componentes e interação

- Controles com rótulo, foco visível, estado `aria-pressed`/`aria-expanded` e área de toque adequada.
- Formulários curtos, erros próximos ao campo e feedback anunciado por `aria-live`.
- Foto de perfil circular; controles usam botões visíveis e input acessível, sem exibir o seletor nativo.
- Respeitar `prefers-reduced-motion`.
- Evitar duplicar o mesmo resumo numérico em métricas e gráfico decorativo.
- Navegação inferior para Início, Vendas, Financeiro e Clientes; as demais rotas ficam em “Mais”.
- Oculte valores do painel apenas durante a visualização atual; não grave essa escolha em armazenamento compartilhado entre contas.

## Implementado nesta etapa

O tema foi reduzido às três opções previstas, com inicialização anterior ao app, atualização do tema do sistema, persistência no perfil criptografado e fallback local. O perfil agora aceita idade opcional, preview, remoção, iniciais, validação e recodificação da foto. O dashboard apresenta resumo antes das ações, filtro temporal inclusivo e controle acessível para ocultar valores, reiniciado quando o painel é renderizado. Isso não constitui auditoria completa de contraste, acessibilidade ou uniformização de todas as cores hard-coded.
