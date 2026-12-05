# Checklist de implantacao

- [ ] Executar `npm test`.
- [ ] Executar `npm run build`.
- [ ] Executar `npm audit`.
- [ ] Revisar CSP em Report-Only antes da politica definitiva.
- [ ] Nao habilitar HSTS preload sem revisao.
- [ ] Nao executar migrations ou `supabase db push` em producao.
- [ ] Configurar MFA TOTP no Supabase.
- [ ] Configurar App Check em producao sem debug tokens.
- [ ] Confirmar buckets privados e RLS.
- [ ] Confirmar backup do ambiente antes da migration.
- [ ] Fazer rollback pela migration ou restauracao somente apos teste isolado.
