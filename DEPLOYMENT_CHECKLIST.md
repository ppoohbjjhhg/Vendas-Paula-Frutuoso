# Checklist de implantacao

- [ ] Executar `npm test`.
- [ ] Executar `npm run build`.
- [ ] Executar `npm audit`.
- [ ] Revisar CSP em Report-Only antes da politica definitiva.
- [ ] Nao habilitar HSTS preload sem revisao.
- [ ] Nao executar migrations historicas nem `supabase db push` em producao sem reconciliar o schema.
- [ ] Configurar MFA TOTP no Supabase.
- [ ] Configurar App Check em producao sem debug tokens.
- [ ] Confirmar buckets privados e RLS.
- [ ] Confirmar backup do ambiente antes da migration.
- [ ] Aplicar primeiro as migrations da RPC e testar o frontend atualizado mantendo temporariamente INSERT/UPDATE legados.
- [ ] Confirmar que clientes/Service Workers antigos foram atualizados e que filas offline foram drenadas.
- [ ] Aplicar `20261205020000_revoke_legacy_app_record_writes.sql` somente apos a confirmacao acima.
- [ ] Habilitar `app_auth_policy.require_aal2` somente apos validar TOTP/AAL2 no frontend.
- [ ] Fazer rollback pela migration ou restauracao somente apos teste isolado.
