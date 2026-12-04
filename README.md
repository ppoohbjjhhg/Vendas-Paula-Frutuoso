# Frutuoso Gestão Financeira

Aplicativo universal em PWA para gestão de clientes, produtos, vendas, serviços, pagamentos e finanças. A página inicial apresenta o produto e direciona para acesso ou criação de conta; depois da autenticação, cada pessoa acessa sua área de gestão.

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

Cada pessoa cria sua própria conta com e-mail e senha pela tela inicial. O Supabase autentica as contas; a senha nunca é salva pelo app. Se a confirmação de e-mail estiver habilitada no Supabase, a pessoa confirma o endereço antes de entrar.

Os dados são salvos localmente em um espaço separado por conta e sincronizados com Supabase quando conectado. Antes do envio, os registros e imagens de anotações são criptografados no navegador; a chave é derivada da senha da conta e não é enviada ao Supabase. Ao reabrir uma sessão autenticada, informe a senha para desbloquear os dados. O banco restringe cada conta aos próprios registros por RLS. Use **Configurações → Dados → Exportar dados** para manter um backup independente.

Registros locais criados antes da atualização e ainda não sincronizados não são associados automaticamente a uma conta, para evitar que outra pessoa no mesmo aparelho receba esses dados. Se existirem, **Configurações** mostrará a opção de transferi-los para a conta atual após confirmação.

## Recursos

- Clientes, produtos e catálogo com pesquisa
- Vendas com atualização opcional de estoque
- Contas a receber, pagamentos e vencimentos
- Planilhas de gastos separadas, soma seletiva, gráficos por planilha/tópico e Caixa para salário e outras entradas
- Registro de aportes e projeções ilustrativas de investimentos configuráveis
- Registro de serviços prestados com clientes, valores, pagamentos e pendências
- Lembretes com abertura direta no WhatsApp
- Dashboard e relatórios com Chart.js
- Quatro temas: azul e branco (padrão), rosa e branco, verde e branco e escuro
- Interface Liquid Glass com superfícies translúcidas, brilho sutil e suporte ao tema escuro
- PWA instalável com service worker

## Serviços prestados e gastos

Na aba **Gastos**, crie planilhas para despesas domésticas/comerciais, marque as que deseja somar e veja os totais por tópico e em gráficos. Evite selecionar planilhas que contenham os mesmos gastos, pois a soma inclui todos os valores marcados. Em **Caixa**, registre o salário e outras entradas; os aportes registrados em **Investimentos** são abatidos automaticamente do saldo, junto aos gastos selecionados. Use **Serviços prestados** para registrar data, cliente, descrição do atendimento e valor. Todo novo serviço começa como **Pendente**; use **Dar baixa** quando receber. O resumo mostra o total dos serviços, o valor recebido e o saldo a receber. É possível editar, excluir e filtrar os registros por situação.

Na aba **Investimentos**, registre os aportes feitos e configure o valor mensal que pretende investir, o prazo e uma taxa anual estimada. Os gráficos comparam o total aportado com o saldo projetado; essa simulação é ilustrativa, não garante rentabilidade e não considera impostos ou taxas.

Os registros são salvos localmente e sincronizados com Supabase quando configurado. No Supabase, execute todas as migrações em ordem para habilitar serviços prestados e perfis.

### Guia no aplicativo

Use **Como usar** no cabeçalho (ícone de ajuda no celular) para abrir o guia rápido e ir diretamente para cada área.

## Lembretes no celular

Em **Lembretes**, escolha **Definir lembrete** para selecionar data e horário. No Android, a opção abre o app Relógio para alarmes do mesmo dia; para datas futuras, abre o formulário do Calendário — confira o aviso e salve o evento. Em iPhone e computador, o app gera um arquivo `.ics` com aviso para adicionar ao calendário. Revise e salve o alarme/evento no app nativo; o sistema operacional não permite que um site crie alarmes silenciosamente.

## Configurar o Supabase

Consulte [SUPABASE_SETUP.md](./SUPABASE_SETUP.md) para instruções de instalação, migração segura de uma produção existente, RLS e criptografia.

1. Crie um projeto no [Supabase](https://supabase.com/dashboard).
2. Em **Authentication → Providers**, habilite o provedor de e-mail e senha. Configure a URL do site e as URLs de redirecionamento em **Authentication → URL Configuration** para desenvolvimento e produção.
3. Em um projeto novo, no **SQL Editor**, execute os arquivos SQL em `supabase/migrations` em ordem. Em uma produção existente, siga primeiro [SUPABASE_SETUP.md](./SUPABASE_SETUP.md); não reaplique as migrações antigas sem verificar o esquema.
4. Copie a URL do projeto e a chave pública (anon/publishable) para `.env.local`, usando `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` conforme `.env.example`. Nunca use a chave `service_role` no app.
5. Reinicie `npm run dev`. Cada pessoa poderá escolher **Criar conta** na tela inicial; depois do primeiro acesso, configure nome, idade e foto em **Configurações → Meu perfil**.

As gravações são locais primeiro e aguardam sincronização quando estiver sem rede. As alterações são enviadas automaticamente quando o Supabase está configurado; ao voltar à conexão ou ao aplicativo, registros pendentes são tentados novamente. Se a migration do Supabase ainda não foi aplicada, os registros permanecem salvos no aparelho até a próxima tentativa bem-sucedida. Em **Configurações → Sincronização na nuvem**, confira o estado. Planilhas, gastos, serviços prestados, entradas do caixa, investimentos e perfil entram na exportação JSON. Mantenha exportações periódicas de backup.

O conteúdo novo e migrado é criptografado no cliente com AES-256-GCM; o backend mantém metadados de sincronização e ciphertext. O armazenamento local do navegador não é criptografado por esta funcionalidade. A senha da conta é necessária para reabrir dados criptografados; uma redefinição de senha sem acesso à senha anterior pode tornar esses dados irrecuperáveis.

## Firebase AI Logic

A tela de digitalização/leitura por IA foi removida da interface. Os módulos relacionados (`src/js/notes.js`, `src/js/ai-notes.js`, `src/js/firebase.js`) e as variáveis de configuração foram mantidos no projeto para uma possível retomada futura; eles não são acessíveis pela navegação atual.