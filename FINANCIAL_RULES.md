# Regras financeiras e limites conhecidos

## Vocabulário

- **Venda/faturamento:** total vendido no período, não é dinheiro recebido.
- **Recebimento:** pagamentos registrados no período.
- **A receber:** diferença não negativa entre venda e valor pago, excluídas vendas pagas/canceladas.
- **Atrasado:** cobrança em aberto cuja data de vencimento é anterior à data local de referência.
- **Custo/lucro:** devem ser mostrados apenas quando custo por item e abatimentos estiverem representados sem duplicidade.
- **Caixa disponível:** não é sinônimo de faturamento, lucro, valores futuros a receber ou projeção de investimento.

## Dashboard atual

O filtro Hoje/Semana/Mês afeta vendas e pagamentos pelas datas registradas; semana começa na segunda-feira e os limites são inclusivos. Valores agregados são convertidos em centavos antes da soma. “A receber” é calculado das vendas atuais. Cobranças vencidas/mais próximas são ordenadas por data. O painel **não** tenta calcular saldo disponível: o modelo atual combina `sales`, `payments`, `cash_entries`, `investments` e planilhas de despesas que podem ser selecionadas manualmente, portanto uma soma global arriscaria omissão e duplicidade.

## Invariantes para futuras operações

1. Guardar valores monetários em centavos inteiros na camada de domínio; converter apenas nas fronteiras de entrada/saída.
2. Registrar o evento de pagamento separado da venda; atualizar o saldo devido de forma idempotente.
3. Cancelamento/estorno preserva trilha histórica e não conta como receita recebida.
4. Transferência entre caixinhas é movimento interno, não receita nem despesa de consumo.
5. Despesa paga já reduziu o caixa; nunca subtraí-la outra vez no cálculo de disponibilidade.
6. Recebimento previsto não é caixa disponível; compromissos pendentes e reserva operacional reduzem o valor de planejamento.
7. Datas financeiras são datas civis; vencimento não deve variar por conversão UTC/fuso.
8. Não somar planilhas sobrepostas nem gerar ocorrências recorrentes sem uma chave/idempotência.

## Recomendação educativa

Só deve ser calculada localmente, com dados suficientes e explicação do motivo. Indicar incerteza quando compromissos/caixa não forem completos. Não recomendar ativos, prometer rentabilidade nem sugerir guardar dinheiro quando houver insuficiência ou contas essenciais pendentes.
