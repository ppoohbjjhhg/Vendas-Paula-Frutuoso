# Relatório de integração de segurança — Frutuoso

## Escopo e segurança
- Execução: 2026-12-05T16:24:15.068Z.
- Destino validado: `http://127.0.0.1:54321`; projeto Docker `frutuoso-homologacao`; PostgreSQL 17.12.
- Migrations aplicadas antes dos testes: 20261130000000, 20261202000000, 20261202010000, 20261202020000, 20261203000000, 20261203000100, 20261203000200, 20261204000000, 20261205000000, 20261205010000.
- Migration `20261205020000_revoke_legacy_app_record_writes.sql`: não aplicada.
- Foram criadas somente contas, registros, cofres e arquivos fictícios. Tokens, senhas, chaves e segredos TOTP não são incluídos neste relatório.
- Testes estáticos não contam como integração; os casos abaixo usaram Auth, PostgREST, RPC, Storage e PostgreSQL locais reais.
- Supabase CLI no PATH: indisponível.
- Configuração observada do Auth local: TOTP enrollment e verification desabilitados; MFA AAL2 real depende dessa configuração.
- Guarda de URL remota: validada; um `SUPABASE_URL` não-loopback é recusado antes de inspecionar o Docker ou fazer chamadas HTTP.

## Resultado
- Aprovados: 8; reprovados: 0; não executados: 2.

## Pré-verificações do executor
- APROVADO — URL remota recusada antes de qualquer inspeção Docker ou requisição HTTP; essa verificação do guard não é contada como integração de backend.
- Supabase CLI: indisponível no PATH; execução feita diretamente contra os serviços locais identificados pelo projeto Docker.

| Estado | Verificação | Evidência / causa |
|---|---|---|
| APROVADO | Criar duas contas fictícias e autenticar sessões independentes | — |
| APROVADO | Autorização própria, isolamento entre contas, anônimo e exclusão direta | — |
| APROVADO | Constraints do cofre aceitam envelopes reais e rejeitam campos nulos/adicionais | — |
| APROVADO | Rotação da senha do cofre preserva a DEK e rejeita a senha antiga | — |
| APROVADO | Storage privado: upload cifrado próprio e negação de acesso cruzado/anônimo | — |
| APROVADO | RPC: parâmetros, proprietário, envelope, idempotência, concorrência, tombstone e conflito | — |
| APROVADO | Compatibilidade V1 e texto simples preserva IDs e valores fictícios | — |
| APROVADO | AAL2 obrigatório: bloqueia sessão AAL1 em dados, cofre, Storage e RPC | AAL2 setting was reverted to its original database value in finally. |
| NAO EXECUTADO | Inscrição, verificação TOTP e sessão AAL2 | Auth local desabilitou enrollment TOTP (config local enroll_enabled=false). |
| NAO EXECUTADO | AAL2 autoriza registros, cofres, Storage e RPC | TOTP local não foi inscrito/verificado; não há sessão AAL2 real. |

## Erros e limitações
- Nenhuma falha de aplicação foi observada nos casos executados.
- **Inscrição, verificação TOTP e sessão AAL2:** Auth local desabilitou enrollment TOTP (config local enroll_enabled=false).
- **AAL2 autoriza registros, cofres, Storage e RPC:** TOTP local não foi inscrito/verificado; não há sessão AAL2 real.
- Durante a instrumentação, o executor teve falhas próprias já corrigidas: leitura incorreta do JSON de `docker inspect`, interpretação de booleanos do `psql` (`t/f`), uso da senha antiga após rotação no teste e expectativa incorreta de erro HTTP para remoção Storage filtrada por RLS. Reexecuções completas passaram; nenhuma dessas falhas era da aplicação.

## Restauração e limpeza
- Contas e arquivos temporários removidos; política original restaurada.
- Verificação posterior no PostgreSQL local: `require_aal2=false`, zero usuários fictícios, zero cofres, zero registros, zero operações e zero objetos no bucket `note-images`.
