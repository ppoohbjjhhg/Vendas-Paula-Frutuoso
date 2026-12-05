# Auditoria de seguranca

## Correcoes desta revisao
- CHECKs do cofre agora rejeitam resultados SQL `NULL` e validam campos obrigatorios, tipos, nomes/quantidade de chaves e tamanhos Base64 dos envelopes V2 produzidos por `crypto.js`.
- A compatibilidade legada permanece explicita: linhas com `format IS NULL` precisam dos metadados legados validos; a migration nao reescreve nem apaga registros. A conversao ocorre somente pelo fluxo de migracao iniciado pelo usuario.
- A RPC `apply_app_record_operation` rejeita parametros obrigatorios nulos, exige AAL2 quando a politica pede e valida a estrutura do envelope antes de gravar.
- A idempotencia compara todos os dados originais da operacao e conserva o resultado de conflitos. O envelope criptografado de cada operacao fica persistido na fila local para retries repetirem exatamente o mesmo payload.
- As policies conhecidas de `app_records`, `app_vaults` e do bucket privado `note-images` foram revistas. Policies RESTRICTIVE reforcam proprietario e AAL2 contra permissoes permissivas adicionais; o Storage mantem os caminhos isolados pelo primeiro diretorio do ID autenticado.
- Exclusao de registros continua sendo soft delete pela RPC. A migration revoga exclusao direta; a revogacao de INSERT/UPDATE foi separada para uma migration posterior, condicionada a atualizacao dos clientes.

## Publicacao coordenada
1. Em homologacao, reconcilie o schema e aplique, em ordem, as migrations de hardening e da RPC. Nao aplique a migration posterior de revogacao de escrita nesta fase.
2. Publique o frontend que sincroniza pela RPC e confirme funcionamento, filas pendentes drenadas e uso de MFA nos fluxos aplicaveis. A compatibilidade depende de clientes em producao que ainda possam escrever diretamente.
3. Atualize/retire clientes antigos, incluindo sessoes e Service Workers ativos; acompanhe filas offline ate confirmar que nao ha gravacoes legadas pendentes.
4. Somente depois dessa verificacao, avalie aplicar `20261205020000_revoke_legacy_app_record_writes.sql`. Ative `app_auth_policy.require_aal2` separadamente, apos validar TOTP e AAL2 no cliente.
5. Em cada etapa, faca backup, ensaio de restauracao e validacao RLS/Storage com contas de teste. Nenhuma migration remota foi executada nesta revisao.

## Validacao e pendencias
- Testes locais de criptografia e verificacoes estaticas das migrations: ver [SECURITY_TEST_REPORT.md](./SECURITY_TEST_REPORT.md).
- Nao foram executadas migrations PostgreSQL, testes remotos de RLS/Storage com duas contas, TOTP/AAL2 real ou testes de navegador. As migrations precisam de revisao e ensaio em homologacao antes de producao.
- A exigencia global de AAL2 permanece opt-in (`app_auth_policy.require_aal2` inicia em `false`).
- Continua pendente a restauracao pela interface do backup `.pfbackup`; XSS, extensoes, malware e comprometimento do dispositivo podem expor dados enquanto o cofre estiver aberto. O modelo nao e Zero Knowledge absoluto e nao declara conformidade automatica com a LGPD.
