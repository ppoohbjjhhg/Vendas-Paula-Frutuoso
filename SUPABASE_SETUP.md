# Configuração segura do Supabase

Este guia cobre projetos novos e a produção existente do Frutuoso. A aplicação não executa migrações automaticamente e nenhuma instrução abaixo deve ser interpretada como uma operação já executada no projeto de produção.

## Arquitetura e limites

- O Supabase Auth autentica cada conta. `public.app_records` continua separado por `owner_id` e suas políticas RLS devem limitar SELECT, INSERT e UPDATE a `auth.uid()`.
- O navegador deriva uma chave AES-256-GCM usando PBKDF2-SHA-256 (310.000 iterações), um salt aleatório por conta e a senha da conta. A senha e a chave não são persistidas pelo app; a chave permanece somente em memória enquanto a sessão está desbloqueada.
- Cada payload e imagem de anotação é criptografado no navegador antes de ser enviado. Os registros antigos em texto puro continuam legíveis pelo cliente e são regravados cifrados gradualmente quando cada proprietário sincroniza.
- `app_vaults` guarda somente o salt e um verificador cifrado, sob RLS por proprietário. A migration não altera, apaga nem reescreve linhas de `app_records`.
- `owner_id`, `store_name`, `record_id`, timestamps, estado de exclusão, caminhos/tamanhos de arquivos e metadados de autenticação não são criptografados. RLS continua necessária.
- IndexedDB mantém os registros locais em formato legível para preservar o funcionamento offline. Proteja os dispositivos e use **Exportar dados** para backups.
- A senha atual da conta é necessária para abrir os dados criptografados em outro aparelho. Alterar ou redefinir a senha sem a senha anterior pode impedir a recuperação dos registros já cifrados. Faça backup exportado antes de alterações de credenciais.
- O modelo atual isola dados por usuário, não por organização/equipe. A migration não implementa cobrança, planos ou compartilhamento multiusuário.

## Projeto novo

1. Crie o projeto Supabase e habilite e-mail/senha em **Authentication → Providers**. Configure as URLs de site e redirecionamento para desenvolvimento e produção.
2. No **SQL Editor**, execute as migrations de `supabase/migrations` em ordem cronológica, incluindo `20261204000000_add_zero_knowledge_vault.sql`.
3. Configure `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` no ambiente de build. A chave `service_role` nunca deve ir para o navegador.
4. Publique o app em HTTPS e teste login, criação de conta, sincronização, novo login e dados em mais de um aparelho.

## Produção existente sem histórico de migrations

O projeto atual já possui `public.app_records`, dados de usuários e RLS, mas não tem histórico de migrations registrado. **Não execute em produção a cadeia antiga de sete migrations nem `supabase db push` sem uma reconciliação de schema revisada.** Os arquivos antigos descrevem a criação e mudanças históricas de tabelas e policies; não são um baseline seguro para um banco já existente.

Procedimento manual sugerido:

1. Faça um backup do banco e uma exportação independente dos dados antes de qualquer implantação.
2. No SQL Editor, confira somente leitura que `app_records` existe, RLS está habilitada, as policies de SELECT/INSERT/UPDATE comparam `owner_id` a `auth.uid()`, e o número de registros/proprietários esperado permanece igual.
3. Revise o conteúdo de `supabase/migrations/20261204000000_add_zero_knowledge_vault.sql`. Essa migration cria apenas `app_vaults`, ativa RLS, concede acesso mínimo e cria policies de proprietário; ela não modifica `app_records`.
4. Aplique manualmente **somente essa migration aditiva** depois da revisão e do backup. Não a aplicamos por esta alteração de código.
5. Publique o cliente atualizado. Cada usuário precisa entrar e desbloquear com a senha atual; as linhas antigas serão cifradas gradualmente na sincronização. A contagem e os proprietários de registros não devem mudar.
6. Valide login, leitura dos dados e sincronização com uma conta de teste antes da liberação geral. Mantenha o backup/exportação original até verificar os dados migrados.

Para registrar esse SQL no sistema de migrations em uma etapa futura, reconcilie primeiro o histórico com o schema real, usando um dump e revisão operacional. Não marque as migrations antigas como aplicadas sem verificar cada objeto e policy no projeto.

## RLS e grants esperados

A migration nova cria `app_vaults.user_id` como chave estrangeira para `auth.users`, com remoção em cascata quando a conta é removida. As policies permitem SELECT e INSERT somente quando `user_id = auth.uid()` e o grant não concede UPDATE ou DELETE. `app_records` permanece sujeito às policies existentes; não remova nem amplie essas policies.

As imagens novas são cifradas como blobs antes de serem enviadas ao bucket privado `note-images`. Mantenha suas policies de Storage restritas ao primeiro diretório correspondente ao ID autenticado. O bucket não deve ser tornado público.

## Validação local

```bash
npm test
npm run build
```

Esses comandos validam a criptografia no cliente, a leitura transitória de payloads antigos, as condições principais da migration e o build. Eles não conectam nem fazem alterações no projeto Supabase.
