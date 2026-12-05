# Compatibilidade Android e PWA

## Base do projeto

PWA Vite com IndexedDB, Service Worker e Supabase opcional; wrapper Android com Capacitor 9.1.0, Java 25, Gradle 9.8.2, AGP 9.4.1, compile/target SDK 37 e min SDK 26. O APK debug previamente gerado tem `applicationId` `com.frutuoso.app`.

## Tema e estado offline

O tema usa CSS e `prefers-color-scheme` e atualiza `meta theme-color`; o bootstrap é um script local permitido pela CSP e incluído no cache estático do Service Worker. O modo escuro se aplica à WebView. A cor da barra de status Android nativa não é garantida por `meta theme-color`; falta plugin/ponte nativa de status bar para sincronização dinâmica.

## Limites de PWA e notificações

Instalação e APIs variam por navegador/sistema. O service worker atual armazena assets públicos; não torna todas as operações de dados offline automaticamente sincronizadas. Notificações web com app fechado exigem suporte e infraestrutura Web Push; o monitor atual ativo não equivale a agendamento confiável.

## Validações pendentes em aparelho

Login/cadastro, MFA, cofre e recuperação, upload de imagem, IndexedDB sob pressão, sincronização após desconexão, exportar/compartilhar arquivos, navegação voltar/teclado, safe area/status bar, PWA instalado, tamanho mínimo, acessibilidade e comportamento ao suspender/encerrar o app. Nenhum teste em dispositivo físico/emulador é afirmado por este relatório.

## Distribuição

O APK debug anterior foi construído com variáveis Supabase/Firebase vazias para modo local de teste. Ele não aponta para homologação compartilhada; autenticação, sincronização remota e recursos que dependem de Firebase não ficam disponíveis sem configuração específica. Não ativar OTA ou carregamento remoto de código.
