# Arquitetura e limites de notificações

## Estado atual

O monitor existente verifica lembretes operacionais enquanto o aplicativo está ativo. O service worker lida com cliques em notificações, mas não implementa agendamento confiável de notificações com a aplicação fechada. A interface de configurações ativa/desativa permissões; ela não representa uma agenda nativa completa.

## Requisitos para evolução

- Preferências explícitas por categoria, horário, dias, silêncio e frequência; consentimento antes de pedir permissão.
- Web Push requer servidor, chave VAPID, assinatura e um fluxo de inscrição; mensagens devem ser genéricas e não conter nome, valor, cliente ou descrição financeira.
- Para Android, avaliar notificações locais nativas e reagendamento pelo ciclo de vida; WebView/Capacitor e fabricante podem impor limites de execução em background.
- Não usar `setTimeout`/`setInterval` como garantia com o app suspenso/encerrado.
- Deduplicar por evento, dispositivo, vencimento e janela; suportar cancelamento e fuso.
- Recomendações determinísticas executadas no dispositivo com cofre desbloqueado; não transportar dados descriptografados ao servidor.
- Respeitar a frequência máxima pedida pelo usuário; nenhum envio de cobrança sem confirmação explícita.

## Pendências

Escolher e documentar plugin/capacidade nativa, fluxo de permissão, persistência mínima de agendamento e cenários de reinstalação/troca de fuso. Não há servidor Web Push nem agendamento local implementado nesta etapa.
