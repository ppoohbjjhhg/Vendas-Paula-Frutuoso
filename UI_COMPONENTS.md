# Componentes e padrões de interface

## Tokens compartilhados

Tokens CSS globais definidos em `src/css/global.css`:

- Cor: `--background`, `--surface`, `--surface-muted`, `--border`, `--text-primary`, `--text-secondary`, semânticos e marca.
- Tipografia: `--font-sans` com fontes locais do sistema e `--font-display` com alternativas serifadas locais.
- Espaçamento: `--space-1` até `--space-6`, em passos de 4 px.
- Forma e interação: `--radius-sm`, `--radius-md`, `--radius-lg`, `--control-height`, `--transition-fast`.
- Elevação: `--shadow`; `--glass-*` são aliases temporários de compatibilidade e não recomendados para novos componentes.

## Componentes existentes e refinados

| Componente | Local | Uso/estado |
|---|---|---|
| `.card`, `.panel` | `src/css/components.css` | Superfície opaca, borda neutra e elevação mínima; os painéis mantêm padding do padrão existente. |
| `.metric` | `src/css/components.css` | Indicador financeiro com números tabulares; no resumo do painel usa fundo neutro sem borda/sombra interna. |
| `.shortcut` | `src/css/components.css` | Ação rápida com hover discreto e foco global visível. |
| `.icon-button` | `src/css/layout.css` | Botão de ícone com foco, hover e tamanho de toque consistente. |
| `.period-switch` | `src/css/components.css` | Grupo Hoje/Semana/Mês expõe seleção com `aria-pressed`. |
| `.bottom-nav` | `src/components/sidebar.js`, `src/css/responsive.css` | Acesso móvel a Início, Vendas, Financeiro, Clientes e Mais; respeita safe area. |
| Foto de perfil | `src/js/settings.js`, `src/css/components.css` | Upload oculto, prévia, remoção, estado e iniciais; validação e redimensionamento mantidos. |
| Visibilidade de valores | `src/js/dashboard.js`, `src/js/financial-visibility.js` | Botão alterna texto mascarado e valor real com rótulo e estado acessíveis; preferência não persiste. |
| Lançamento rápido de gasto | `src/js/dashboard.js`, `src/js/expenses.js` | Atalho abre formulário com escolha de planilha; se não houver uma, mantém o fluxo de criação existente. |

## Regras

- Usar controles HTML nativos e tokens existentes antes de criar estilos de página.
- Não usar cor isolada para comunicar estado.
- Toda ação deve ter texto acessível, foco visível e área acionável suficiente.
- Não introduzir dependências visuais ou fontes remotas sem justificativa.
- Tratar `--glass-*` como compatibilidade legada e substituir progressivamente por tokens semânticos.
