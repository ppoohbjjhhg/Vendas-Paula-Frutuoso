# Auditoria de seguranca

## Diagnostico inicial
- Cofre legado derivava diretamente da senha da conta; senha de autenticacao podia derivar a chave dos dados.
- Dados sensiveis eram persistidos em IndexedDB sem criptografia local.
- O banco e o Storage ja possuiam RLS basica, mas o cofre nao possuia envelope encryption e recuperacao independente.
- A fila persistia payloads em texto e podia remover operacoes sem confirmar revisao.
- O service worker fazia cache generico de respostas GET.
- Havia uso amplo de templates HTML, exigindo validacao de IDs e atributos.

## Correcoes aplicadas nesta etapa
- AES-256-GCM com AAD por usuario, colecao e registro.
- Cofre DEK/KEK de envelope, PBKDF2-SHA-256 com 600.000 iteracoes versionado.
- Segredo de recuperacao aleatorio de 256 bits e segunda copia cifrada da DEK.
- Persistencia local cifrada para registros de nuvem.
- Payload da sync_queue cifrado localmente.
- Migracao legada explicita e verificavel; nenhum registro antigo e apagado antes da verificacao local.
- Headers CSP/HSTS e restricao de cache PWA.
- Retentativas com backoff, jitter e cancelamento por logout.
- Migrations aditivas para vaults e revisao de registros.

## Vulnerabilidades restantes
- MFA TOTP requer configuracao manual no painel Supabase e incorporacao final da tela.
- Rotacao completa da senha de cofres apos redefinicao da senha Supabase requer fluxo adicional.
- A arquitetura nao elimina risco de XSS ou dispositivo comprometido enquanto o cofre esta desbloqueado.
- Verificacao de conflitos financeiros deve exigir confirmacao humana em casos ambiguos.
- Revisao automatica de historico Git e secret scanning depende do CI.
- Restauracao, isolamento RLS com duas contas e testes de navegador nao podem ser executados neste ambiente sem credenciais.
