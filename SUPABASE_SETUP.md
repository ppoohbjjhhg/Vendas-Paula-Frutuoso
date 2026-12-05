# Configuração segura do Supabase

Este guia cobre projetos novos e a produção existente do Frutuoso. A aplicação não executa migrações automaticamente e nenhuma instrução abaixo deve ser interpretada como uma operação já executada no projeto de produção.

## Arquitetura e limites

- O Supabase Auth autentica cada conta. `public.app_records` continua separado por `owner_id` e suas políticas RLS devem limitar SELECT, INSERT e UPDATE a `auth.uid()`.
- O navegador usa DEK aleatoria de 256 bits protegida por duas KEKs: uma derivada da senha com PBKDF2-SHA-256 (600.000 iteracoes) e outra derivada de segredo de recuperacao independente com 256 bits de entropia. A senha da autenticacao nao precisa ser suficiente para recuperar os dados quando o segredo de recuperacao esta guardado.
- Cada payload e imagem de anotação é criptografado no navegador antes de ser enviado. A compatibilidade V1 é de leitura; dados locais legados exigem migração explícita e permanecem em quarentena quando não há proprietário comprovado.
- `app_vaults` guarda salts, parâmetros e envelopes cifrados sob RLS por proprietário. A migration não apaga nem reescreve linhas de `app_records`.
- `owner_id`, `store_name`, `record_id`, timestamps, estado de exclusão, caminhos/tamanhos de arquivos e metadados de autenticação não são criptografados. RLS continua necessária.
- IndexedDB criptografa os registros em cofres locais por usuario. Protetores em memoria sao removidos em logout, troca de usuario e inatividade.
- A senha de autenticação Supabase e a senha criptográfica do cofre são independentes. Redefinir a senha de autenticação não troca a chave de dados; a recuperação do cofre usa o segredo de recuperação. A exportação `.pfbackup` é criptografada, mas a interface de restauração ainda está pendente.
- O modelo atual isola dados por usuário, não por organização/equipe. A migration não implementa cobrança, planos ou compartilhamento multiusuário.

## Projeto novo

1. Crie o projeto Supabase e habilite e-mail/senha em **Authentication → Providers**. Configure as URLs de site e redirecionamento para desenvolvimento e produção.
2. Em homologação, revise e aplique as migrations de `supabase/migrations` em ordem cronológica. A aplicação não as executa automaticamente.
3. Configure `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` no ambiente de build. A chave `service_role` nunca deve ir para o navegador.
4. Publique o app em HTTPS e teste login, criação de conta, sincronização, novo login e dados em mais de um aparelho.

## Produção existente sem histórico de migrations

O projeto atual já possui `public.app_records`, dados de usuários e RLS, mas não tem histórico de migrations registrado. **Não execute em produção a cadeia antiga de sete migrations nem `supabase db push` sem uma reconciliação de schema revisada.** Os arquivos antigos descrevem a criação e mudanças históricas de tabelas e policies; não são um baseline seguro para um banco já existente.

Procedimento manual sugerido:

1. Faça um backup do banco e uma exportação independente dos dados antes de qualquer implantação.
2. No SQL Editor, confira somente leitura que `app_records` existe, RLS está habilitada, as policies de SELECT/INSERT/UPDATE comparam `owner_id` a `auth.uid()`, e o número de registros/proprietários esperado permanece igual.
3. Revise e teste em homologação `20261205000000_harden_zero_knowledge_vault.sql` e `20261205010000_add_record_revision_sync.sql`. Elas endurecem restrições/RLS e instalam a RPC; os testes locais são estáticos e não substituem validação PostgreSQL.
4. Não aplicamos nenhuma migration remota nesta etapa. Não aplique em produção sem ensaio de restauração, revisão SQL/RLS e aprovação operacional.
5. Valide em homologação login, MFA, criação/recuperação do cofre, sincronização com conflito e acesso com duas contas fictícias. Verifique que contagens, proprietários, IDs e valores financeiros permanecem corretos.
6. Mantenha backups operacionais até confirmar a integridade. O backup `.pfbackup` exportado pelo app ainda não tem fluxo de restauração.

### Publicacao coordenada do frontend e das permissoes

- A migration `20261205010000_add_record_revision_sync.sql` instala a RPC, mas preserva temporariamente INSERT/UPDATE diretos para clientes antigos.
- Primeiro aplique as migrations aditivas em homologacao, publique o frontend que usa a RPC e monitore sincronizacao e filas offline.
- Atualize/retire os clientes e Service Workers antigos e confirme que todas as filas legadas foram drenadas antes de aplicar `20261205020000_revoke_legacy_app_record_writes.sql`.
- A revogacao final deve ser uma etapa operacional separada. Nao execute essa migration enquanto clientes antigos ou offline ainda puderem gravar diretamente.
- A politica de AAL2 segue opt-in; habilite-a separadamente somente depois de validar TOTP/AAL2 e o frontend atualizado.

Para registrar esse SQL no sistema de migrations em uma etapa futura, reconcilie primeiro o histórico com o schema real, usando um dump e revisão operacional. Não marque as migrations antigas como aplicadas sem verificar cada objeto e policy no projeto.

## RLS e grants esperados

A migration do cofre mantém isolamento por proprietário; as policies RESTRICTIVE de hardening aplicam proprietário e AAL2 a registros, cofres e Storage `note-images`, mesmo diante de policies permissivas adicionais. Exclusões de registros são soft deletes pela RPC. Verifique os grants e policies no schema real antes da implantação.

A exigência global de AAL2 fica desativada por padrão na tabela `app_auth_policy` para adesão gradual. Habilitá-la é configuração manual e deve ocorrer somente depois de cadastrar/testar TOTP para as contas afetadas; o cliente não deve ser implantado como se isso já estivesse ativo.

As imagens novas são cifradas como blobs antes de serem enviadas ao bucket privado `note-images`. Mantenha suas policies de Storage restritas ao primeiro diretório correspondente ao ID autenticado. O bucket não deve ser tornado público.

## Validação local

```bash
npm test
npm run build
```

Esses comandos validam a criptografia no cliente, a leitura transitória de payloads antigos, as condições principais da migration e o build. Eles não conectam nem fazem alterações no projeto Supabase.

## Migrations adicionais desta auditoria

Nao executadas e nao publicadas automaticamente:

- `20261205000000_harden_zero_knowledge_vault.sql`: adiciona metadados de envelope, recuperacao e restrictions aditivas.
- `20261205010000_add_record_revision_sync.sql`: adiciona revision e operation_id para concorrencia e idempotencia.
- `20261205020000_revoke_legacy_app_record_writes.sql`: revoga INSERT/UPDATE diretos; aplicar somente depois da migracao do frontend e drenagem das filas antigas.

Aplique somente em ambiente de teste depois de backup. Em producao, revise o SQL, coordene a sequencia com o frontend, aplique manualmente no SQL Editor e valide RLS antes de liberar o cliente.
