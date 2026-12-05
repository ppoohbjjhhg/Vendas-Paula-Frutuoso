# Backup e restauração

## Exportação implementada
- Configurações → Dados gera um arquivo `.pfbackup` criptografado com AES-256-GCM e senha independente escolhida pelo usuário.
- A exportação serializa Blob/File em bytes e preserva MIME e metadados suportados.
- Guarde a senha do backup separadamente. Ela não pode ser recuperada pelo aplicativo.
- O arquivo não deve conter dados reais em repositórios, issues ou serviços de terceiros.

## Restauração pendente
A interface não importa nem restaura `.pfbackup`. Não tente renomear o arquivo para JSON ou editar seus campos. Até que o fluxo de restauração seja implementado e testado, mantenha a exportação como cópia de contingência, não como procedimento de recuperação validado.

## Backup operacional do Supabase
- Faça backup separado do schema, dados, Storage e metadados antes de qualquer migração remota.
- Restaure somente em ambiente isolado; valide IDs, relacionamentos, valores financeiros e descriptografia antes de substituir qualquer cópia.
- Não execute migrations históricas em produção sem reconciliação do schema.
