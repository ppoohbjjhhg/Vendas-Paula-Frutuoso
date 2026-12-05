# Plano de migracao

## Regras
- Nao executar migracao historica automaticamente.
- Nunca apagar registros antigos antes de validar uma copia cifrada recuperavel.
- Preservar IDs, relacionamentos, valores financeiros, datas e owner original.
- Dados sem proprietario comprovado ficam em quarentena.
- Dados sem proprietário comprovado não podem ser associados pela aplicação nesta etapa; ficam em quarentena. Não há fluxo implementado de associação manual.

## Fluxo
1. A aplicação identifica registros sem `ownerId` local e os mantém inacessíveis em quarentena.
2. Registros que já têm proprietário comprovado podem ser migrados explicitamente para cópias criptografadas.
3. A aplicação valida a cópia criptografada antes de remover ou substituir o registro antigo.
4. Em caso de falha, a cópia antiga permanece intacta e a migração pode ser retomada.
5. A sincronização de registros migrados exige sessão autenticada e cofre desbloqueado.
