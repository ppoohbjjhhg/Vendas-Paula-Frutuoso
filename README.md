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

Quando Supabase estiver configurado, crie a conta da administradora em **Authentication → Users** no painel Supabase. O app usa o e-mail guardado em `VITE_SUPABASE_LOGIN_EMAIL` sem exibi-lo na tela; a pessoa entra somente com a senha. Sem configuração Supabase, o app mantém o acesso local por senha.

Os dados são salvos primeiro no IndexedDB deste aparelho. Com Supabase configurado e conectado, alterações são sincronizadas à nuvem; a cópia local permite continuar trabalhando sem conexão. Use **Configurações → Dados → Exportar dados** para manter um backup independente.

## Recursos

- Clientes, produtos e catálogo com pesquisa
- Vendas com atualização opcional de estoque
- Contas a receber, pagamentos e vencimentos
- Planilhas de gastos separadas com categorias e total automático
- Lembretes com abertura direta no WhatsApp
- Dashboard e relatórios com Chart.js
- Cinco temas personalizáveis
- Interface Liquid Glass com superfícies translúcidas, brilho sutil e suporte ao tema escuro
- PWA instalável com service worker

## Fotografar anotações

Use **Registrar anotação** no cabeçalho ou no início. Em celulares compatíveis, o botão abre a câmera traseira; depois da foto, confira a prévia e escolha **Guardar anotação** ou **Guardar e ler com IA**. A leitura pede autorização explícita antes de enviar a foto ao Gemini e permite revisar os dados antes de salvar. As imagens ficam no IndexedDB deste navegador e, com Supabase configurado, também sincronizam no bucket privado; aparecem na página **Anotações** e entram no JSON de exportação. O acesso à câmera requer HTTPS (ou `localhost`) e permissão do navegador.

### Configurar a transcrição com IA

O botão **Ler com IA** usa Firebase AI Logic e Gemini. Antes do primeiro uso, configure no Firebase Console:

1. Abra Firebase Console → projeto → **AI Logic** → **Get started** e habilite **Gemini Developer API**. Confira termos, cotas e preços exibidos pelo Console.
2. No Google Cloud Console, abra **Fraud Defense → reCAPTCHA** e crie uma chave Web baseada em pontuação (reCAPTCHA Enterprise) para os domínios de desenvolvimento e produção. Deixe o desafio com caixa desmarcado.
3. No Firebase Console, abra **App Check**, registre o app Web usando o provedor **reCAPTCHA Enterprise** e informe a chave criada no Google Cloud.
4. Adicione a site key a `VITE_FIREBASE_APP_CHECK_SITE_KEY` no `.env.local` local e às variáveis do ambiente de deploy; reinicie o Vite depois de editar o arquivo. Ative enforcement do App Check para Firebase AI Logic depois de validar o token no app.
5. No site, depois de fotografar, escolha **Guardar e ler com IA** ou, para uma foto já salva, abra **Anotações → Ler com IA**. Leia o aviso e marque a autorização antes do envio ao Google Gemini.
6. Confira e corrija os campos sugeridos. Uma data sem ano explícito exige que a pessoa escolha o ano. Marque a confirmação e clique **Confirmar e salvar** para criar cliente/dívida.

**Atenção a dados pessoais:** com Supabase configurado, dados de clientes, vendas e fotos de anotações são sincronizados para o projeto Supabase em uma tabela protegida por RLS e um bucket privado. Quando a pessoa também autoriza a transcrição, uma cópia da foto é enviada ao Google Gemini via Firebase AI Logic. Revise as políticas dos serviços antes de ativá-los.

Sem a configuração do Supabase, os dados permanecem apenas neste navegador e não aparecem em outros aparelhos. O app combina autenticação e sincronização Supabase com a IA do Firebase AI Logic.

### Guia no aplicativo

Use **Como usar** no cabeçalho (ícone de ajuda no celular) para abrir o guia rápido e ir diretamente para cada área.

## Lembretes no celular

Em **Lembretes**, escolha **Definir lembrete** para selecionar data e horário. No Android, a opção abre o app Relógio para alarmes do mesmo dia; para datas futuras, abre o formulário do Calendário — confira o aviso e salve o evento. Em iPhone e computador, o app gera um arquivo `.ics` com aviso para adicionar ao calendário. Revise e salve o alarme/evento no app nativo; o sistema operacional não permite que um site crie alarmes silenciosamente.

## Configurar o Supabase

1. Crie um projeto no [Supabase](https://supabase.com/dashboard).
2. No **SQL Editor**, execute os arquivos SQL em `supabase/migrations` em ordem. Eles criam a tabela, as políticas RLS, o bucket privado para fotos e habilitam a sincronização das planilhas de gastos.
3. Em **Authentication → Users**, crie a conta de Paula com e-mail e senha. Confirme a conta se o projeto exigir.
4. Copie a URL do projeto, a chave pública (anon/publishable) e o e-mail da conta para `.env.local`, usando os nomes de `.env.example`. Nunca use a chave `service_role` no app.
5. Reinicie `npm run dev`. Entre com a senha configurada no usuário Supabase; o e-mail é lido da configuração e não aparece na tela. A primeira sincronização combina os dados locais existentes com a nuvem.

As gravações são locais primeiro e aguardam sincronização quando estiver sem rede. Em **Configurações → Sincronização na nuvem**, confira o estado e tente novamente. Cada conta só acessa os próprios registros; as fotos ficam no bucket privado `note-images`. Planilhas e lançamentos de gastos entram na exportação JSON. Mantenha exportações periódicas de backup.

## Firebase AI Logic

O Firebase é mantido somente para Analytics e a transcrição opcional com Gemini em `src/js/firebase.js`. Para habilitar a IA, siga a seção de transcrição acima e configure `VITE_FIREBASE_*` conforme `.env.example`.