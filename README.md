# Paula Frutuoso | Gestão de Vendas

ERP pessoal em PWA para gestão de clientes, produtos, vendas, pagamentos e pendências.

## Executar

```bash
npm install
npm run dev
```

## Produção

```bash
npm run build
npm run preview
```

## Primeiro acesso

Na primeira abertura, a aplicação solicita a criação de uma senha única. Esta senha é protegida com PBKDF2-SHA256 e nunca é armazenada em texto claro.

Os dados são armazenados localmente no navegador por IndexedDB. Use a opção de exportação em Configurações para criar uma cópia de segurança.

## Recursos

- Clientes, produtos e catálogo com pesquisa
- Vendas com atualização opcional de estoque
- Contas a receber, pagamentos e vencimentos
- Lembretes com abertura direta no WhatsApp
- Dashboard e relatórios com Chart.js
- Cinco temas personalizáveis
- Interface Liquid Glass com superfícies translúcidas, brilho sutil e suporte ao tema escuro
- PWA instalável com service worker

## Fotografar anotações

Use **Registrar anotação** no cabeçalho ou no início. Em celulares compatíveis, o botão abre a câmera traseira; depois da foto, confira a prévia e escolha **Guardar anotação**. As imagens ficam no IndexedDB deste navegador, aparecem na página **Anotações** e entram no JSON de exportação. O acesso à câmera requer HTTPS (ou `localhost`) e permissão do navegador.

### Configurar a transcrição com IA

O botão **Ler com IA** usa Firebase AI Logic e Gemini. Antes do primeiro uso, configure no Firebase Console:

1. Abra Firebase Console → projeto → **AI Logic** → **Get started** e habilite **Gemini Developer API**. Confira termos, cotas e preços exibidos pelo Console.
2. Em **App Check**, registre o app Web com reCAPTCHA v3, cadastre os domínios de desenvolvimento e produção e copie a site key.
3. Adicione a site key a `VITE_FIREBASE_APP_CHECK_SITE_KEY` no `.env.local` local e às variáveis do ambiente de deploy; reinicie o Vite depois de editar o arquivo. Ative enforcement do App Check para Firebase AI Logic depois de validar o token no app.
4. No site, abra **Anotações → Ler com IA**, leia o aviso e marque a autorização. A foto é enviada ao Google Gemini para processamento.
5. Confira e corrija os campos sugeridos. Uma data sem ano explícito exige que a pessoa escolha o ano. Marque a confirmação e clique **Confirmar e salvar** para criar cliente/dívida.

**Atenção a dados pessoais:** fotos de caderno podem conter dados pessoais. O original permanece no armazenamento local; quando a pessoa autoriza a transcrição, uma cópia é enviada ao Google Gemini via Firebase AI Logic para processamento. Revise as políticas e condições do serviço no Console antes de ativá-lo.

O cadastro confirmado também é local por enquanto — a foto não é copiada para Storage e os dados não são gravados no Firestore. Para usar vários dispositivos, ainda é necessária autenticação real, regras Firestore/Storage e sincronização. O login atual por senha é local e não deve ser tratado como proteção de uma aplicação pública.

### Guia no aplicativo

Use **Como usar** no cabeçalho (ícone de ajuda no celular) para abrir o guia rápido e ir diretamente para cada área.

## Lembretes no celular

Em **Lembretes**, escolha **Definir lembrete** para selecionar data e horário. No Android, a opção abre o app Relógio para alarmes do mesmo dia; para datas futuras, abre o formulário do Calendário — confira o aviso e salve o evento. Em iPhone e computador, o app gera um arquivo `.ics` com aviso para adicionar ao calendário. Revise e salve o alarme/evento no app nativo; o sistema operacional não permite que um site crie alarmes silenciosamente.

## Firebase

O SDK Web Firebase está configurado em `src/js/firebase.js` com Auth, Firestore, Storage, Analytics, App Check e Firebase AI Logic. As configurações locais ficam em `.env.local` (ignorado pelo Git); use `.env.example` como referência para outros ambientes. As variáveis `VITE_*` são incluídas no código entregue ao navegador: são configurações do cliente, não segredos. A proteção real depende de regras Firestore/Storage e autenticação.

Authentication, Firestore e Storage estão disponíveis no SDK, mas os cadastros ainda usam IndexedDB e não sincronizam entre dispositivos. A transcrição usa Firebase AI Logic no navegador após ativá-lo no Console e configurar App Check; não requer chave de modelo em código ou Cloud Function. A proteção do app também precisa de uma conta Firebase Auth real antes de publicar para uso com dados de clientes.