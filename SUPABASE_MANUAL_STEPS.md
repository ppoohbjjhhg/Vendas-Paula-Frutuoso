# Passo a passo manual do Supabase

## Ambiente de teste
1. Acesse Authentication -> Policies/URL Configuration e registre somente URLs de teste.
2. Acesse Authentication -> Multi-factor -> TOTP e habilite a inspecao/uso do fator.
3. Crie dois usuarios ficticios em Authentication -> Users.
4. Abra SQL Editor e execute, separadamente:
   - `supabase/migrations/20261205000000_harden_zero_knowledge_vault.sql`
   - `supabase/migrations/20261205010000_add_record_revision_sync.sql`
5. Em Storage -> Buckets, confirme que `note-images` existe e esta privado.
6. Em Table Editor, confirme RLS ativo em `app_vaults` e `app_records`.
7. Execute os testes com dois usuarios de teste e confirme que nenhum usuario consulta dados do outro.

## Producao
Nao executar scripts automaticamente. Fazer backup do schema e dados, aplicar em janela planejada e usar SQL Editor em uma conta administrativa. Manter o plano de rollback sem executar delecoes ou truncates.

## Rate limiting
Configuracao efetiva depende do plano e do painel de Authentication -> Attack Protection/Rate Limits. Habilitar limites de login e signup segundo o volume real.
