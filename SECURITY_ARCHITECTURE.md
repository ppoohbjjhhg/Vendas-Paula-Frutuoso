# Arquitetura de criptografia do cliente

## Envelope encryption
- DEK: 256 bits aleatórios por usuário.
- KEK da senha criptográfica do cofre: PBKDF2-SHA-256, salt aleatório e 600.000 iterações.
- KEK de recuperação: derivada de segredo aleatório independente.
- AES-256-GCM protege registros, arquivos e os envelopes da DEK.
- Arquivos V2 vinculam versão, proprietário, finalidade, coleção e identificador do registro no AAD. Há leitura de compatibilidade para os arquivos V1 originais.
- A senha de autenticação Supabase não é usada como senha do cofre nem enviada ao serviço de criptografia.

## Ciclo de vida
1. Após autenticação e MFA exigido pela conta, a aplicação apresenta uma etapa separada para criar, desbloquear ou recuperar o cofre.
2. Ao criar ou migrar o cofre, o cliente exibe o segredo de recuperação e exige confirmação de guarda.
3. Recuperar com o segredo permite envolver a mesma DEK com uma nova senha criptográfica e gera um novo segredo de recuperação.
4. A DEK permanece em memória apenas enquanto o cofre está desbloqueado.
5. Logout local, troca de usuário e inatividade limpam a chave em memória.

## Status e limites
- **Implementado:** fluxo de senha criptográfica independente, envelope DEK/KEK, leitura V1, exportação criptografada e MFA TOTP/AAL2 no cliente.
- **Testado:** testes unitários de criptografia com dados fictícios; ver `SECURITY_TEST_REPORT.md`.
- **Não testado:** execução real de SQL/RLS, MFA no Supabase, concorrência entre dispositivos, browser/IndexedDB, Storage e compatibilidade CSP.
- **Dependente de configuração manual:** migrations em homologação e ativação gradual de AAL2 no banco.
- **Pendente:** interface de restauração do backup exportado e testes end-to-end em homologação.

Um administrador que controla o JavaScript entregue ao navegador pode alterar o cliente e obter dados/chaves durante uma sessão desbloqueada. XSS, extensões maliciosas, malware e comprometimento do aparelho também podem expor dados em uso. A criptografia do cliente não é Zero Knowledge absoluto e não implica conformidade automática com a LGPD. Metadados de sincronização e autenticação continuam visíveis ao servidor.
