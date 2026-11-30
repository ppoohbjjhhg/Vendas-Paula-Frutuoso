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
- PWA instalável com service worker

O arquivo `.env.example` documenta as credenciais opcionais para uma integração futura com Firebase.