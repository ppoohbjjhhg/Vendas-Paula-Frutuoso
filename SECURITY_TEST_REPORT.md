# Relatório de segurança e validação

## Implementado nesta etapa
- Fluxos separados de autenticação Supabase, MFA e criação/desbloqueio/recuperação do cofre.
- Envelope DEK/KEK com AES-256-GCM; troca da senha criptográfica via segredo de recuperação sem recriptografar os registros.
- Exportação de dados em arquivo criptografado com senha independente; Blob e MIME preservados na serialização.
- Compatibilidade de leitura das fixtures V1 de payload e imagem e rejeição de versões criptográficas desconhecidas.
- RPC SQL proposta para revisão atômica e idempotência persistente; política de MFA com adesão configurável.
- Validação SQL da estrutura dos envelopes, parâmetros não nulos, AAL2, RLS restritiva para dados/Storage e revogação faseada das escritas diretas.
- Retries da RPC reutilizam o mesmo envelope cifrado persistido na fila local; a idempotência rejeita o mesmo ID com conteúdo diferente.
- Consentimento explícito por envio para Gemini e re-encode da imagem, removendo metadados EXIF antes do envio.
- Limpeza manual de imagens antigas órfãs, limitada ao caminho do proprietário e excluindo imagens mencionadas na fila pendente.

## Testado localmente
- `npm test`: 17 testes passaram.
- `npm run build`: build concluído.
- `npm audit`: nenhuma vulnerabilidade reportada.
- `git diff --check`: sem erros de whitespace.
- Fixtures fictícias usadas nos testes criptográficos.
- Testes unitários da forma/tamanho dos envelopes gerados por `crypto.js`, das condições relevantes das migrations, escaping e rejeição de URLs de imagem não confiáveis; não substituem validação PostgreSQL nem testes XSS end-to-end.

Os testes SQL são estáticos: nenhuma migration foi executada. O build emite avisos sobre `../../img/azul.jpg` não resolvida em build time e chunk maior que 500 kB.

## Não testado neste ambiente
- Supabase remoto, execução PostgreSQL das migrations, RLS com dois usuários ou corrida real em dois dispositivos.
- TOTP/AAL2 contra o Supabase, testes de navegador para IndexedDB, XSS, CSP ou Service Worker.
- Upload/remoção no Storage com interrupções reais de rede; a limpeza de órfãos não foi executada.
- Fluxo de restauração de backup criptografado: a exportação existe, mas importação/restauração pela interface continua pendente.
- Re-encode/EXIF em navegadores diferentes e integração real do Firebase AI Logic.

## Configuração manual / pendências
- As migrations `20261205000000_harden_zero_knowledge_vault.sql` e `20261205010000_add_record_revision_sync.sql` precisam ser revisadas e testadas em homologação. Não foram aplicadas remotamente.
- `20261205020000_revoke_legacy_app_record_writes.sql` só deve ser aplicada depois da publicação do frontend RPC, atualização de clientes/Service Workers antigos e drenagem de filas offline.
- Ativação obrigatória de AAL2 permanece opt-in pela linha única de política `app_auth_policy.require_aal2`, para permitir adoção gradual.
- CSP precisa de validação em homologação antes da publicação.
- A arquitetura não oferece Zero Knowledge absoluto: código JavaScript entregue/administrado pelo servidor, XSS ou dispositivo comprometido podem acessar dados enquanto o cofre está desbloqueado.
- Este trabalho não declara conformidade automática com a LGPD; avaliação jurídica, operacional e de fornecedores é separada.
