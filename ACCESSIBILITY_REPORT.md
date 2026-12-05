# Relatório de acessibilidade — revisão estática

## Verificações observadas

- O foco de teclado recebe contorno visível global em botões, links e controles de formulário.
- O CSS global respeita `prefers-reduced-motion`.
- A navegação tem nomes acessíveis e a barra inferior identifica uma região de navegação.
- Seletores de período e temas refletem a opção com `aria-pressed`.
- A ocultação de valores usa botão nativo, nome de estado, `aria-pressed` e atualização do texto visível.
- O perfil mantém rótulo acessível no input de arquivo oculto e feedback com `role=status`/`aria-live`.
- `input`, `select` e `textarea` têm altura/fonte móveis definidos nos estilos responsivos.
- Contrastes calculados para pares representativos dos tokens após ajustar o azul de ação:
  - Claro: texto primário/fundo 12,91:1; texto secundário/fundo 5,49:1; azul em destaque/superfície 4,78:1; branco/azul de ação 4,90:1.
  - Escuro: texto primário/fundo 16,75:1; texto secundário/fundo 9,26:1; azul em destaque/superfície 7,81:1; branco/azul de ação 4,90:1.

## Não verificado ou pendente

- Os pares de tokens amostrados não cobrem todos os componentes, estados, imagens ou textos pequenos; portanto não equivalem a uma declaração de conformidade WCAG 2.2 AA.
- Não foi feito teste com leitor de tela, apenas revisão de atributos e semântica no código amostrado.
- Ordem de foco, foco preso em modais, zoom de 200% e teclado virtual precisam de execução em navegador/dispositivo.
- Ícones Lucide e todos os estados vazios não foram revisados individualmente quanto a nome acessível.
- Este documento não declara conformidade AA; registra uma revisão estática parcial.

## Resultado

Melhorias específicas aplicadas nesta etapa: rótulo/estado semântico para ocultar valores e superfícies menos dependentes de distinção por sombra. A verificação completa de conformidade permanece pendente.
