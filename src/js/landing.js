export function landingTemplate() {
  return `
    <main class="landing-page">
      <header class="landing-header">
        <a class="landing-brand" href="/" aria-label="Frutuoso Gestão Financeira, início">
          <img src="/icons/frutuoso-mark.svg" alt="" />
          <span>Frutuoso<small>GESTÃO FINANCEIRA</small></span>
        </a>
        <nav class="landing-nav" aria-label="Navegação da página">
          <a href="#recursos">Recursos</a>
          <a href="#como-funciona">Como funciona</a>
          <button class="btn btn-ghost" data-auth-mode="login">Acessar conta</button>
        </nav>
      </header>

      <section class="landing-hero">
        <div class="landing-copy">
          <span class="landing-eyebrow"><i data-lucide="sparkles"></i> Gestão simples para o seu negócio</span>
          <h1>Clareza para cuidar do seu negócio <span>e do seu dinheiro.</span></h1>
          <p>Organize clientes, vendas, gastos e recebimentos em um só lugar. Acompanhe sua rotina financeira com mais tranquilidade, no computador ou no celular.</p>
          <div class="landing-actions">
            <button class="btn btn-primary" data-auth-mode="register">Começar agora <i data-lucide="arrow-up-right"></i></button>
            <a class="landing-secondary" href="#recursos">Conhecer recursos <i data-lucide="arrow-down"></i></a>
          </div>
          <div class="landing-reassurance"><i data-lucide="smartphone"></i><span>Uma experiência leve, feita para acompanhar você.</span></div>
        </div>

        <div class="landing-preview-wrap" aria-label="Prévia ilustrativa do painel financeiro">
          <div class="landing-orb landing-orb-one"></div>
          <div class="landing-orb landing-orb-two"></div>
          <article class="landing-preview">
            <div class="preview-top">
              <div><span class="preview-caption">VISÃO GERAL</span><strong>Seu negócio em foco</strong></div>
              <span class="preview-avatar"><i data-lucide="user-round"></i></span>
            </div>
            <div class="preview-balance">
              <span>Saldo acompanhado</span>
              <strong>R$ 8.420,00</strong>
              <small><i data-lucide="arrow-up-right"></i> Prévia ilustrativa</small>
            </div>
            <div class="preview-stats">
              <div><span><i data-lucide="trending-up"></i> Recebimentos</span><strong>R$ 5.280</strong></div>
              <div><span><i data-lucide="receipt-text"></i> Gastos</span><strong>R$ 1.940</strong></div>
            </div>
            <div class="preview-chart">
              <div class="preview-chart-heading"><strong>Movimentação</strong><span>Últimos meses</span></div>
              <div class="preview-bars" aria-hidden="true">
                <i style="--bar-height:38%"></i><i style="--bar-height:58%"></i><i style="--bar-height:46%"></i>
                <i style="--bar-height:74%"></i><i style="--bar-height:62%"></i><i style="--bar-height:92%"></i>
                <i style="--bar-height:78%"></i>
              </div>
              <div class="preview-months" aria-hidden="true"><span>JAN</span><span>FEV</span><span>MAR</span><span>ABR</span><span>MAI</span><span>JUN</span><span>JUL</span></div>
            </div>
          </article>
          <div class="preview-float"><span><i data-lucide="check"></i></span><div><strong>Mais organização</strong><small>Tudo em um só lugar</small></div></div>
        </div>
      </section>

      <section class="landing-benefits" id="recursos">
        <div class="landing-section-heading">
          <span class="landing-eyebrow">O essencial para sua rotina</span>
          <h2>Menos tempo procurando. Mais tempo fazendo seu negócio crescer.</h2>
          <p>Ferramentas práticas para você registrar o dia a dia e entender melhor seus números.</p>
        </div>
        <div class="landing-feature-grid">
          <article class="landing-feature"><span class="feature-icon"><i data-lucide="users-round"></i></span><h3>Clientes e vendas</h3><p>Tenha seus cadastros, produtos e vendas organizados para encontrar tudo com facilidade.</p></article>
          <article class="landing-feature"><span class="feature-icon"><i data-lucide="wallet-cards"></i></span><h3>Gastos e recebimentos</h3><p>Acompanhe despesas, entradas, contas a receber e pendências em uma rotina mais clara.</p></article>
          <article class="landing-feature"><span class="feature-icon"><i data-lucide="chart-no-axes-column-increasing"></i></span><h3>Visão do seu negócio</h3><p>Consulte resumos e relatórios para acompanhar as movimentações e planejar os próximos passos.</p></article>
        </div>
      </section>

      <section class="landing-flow" id="como-funciona">
        <div class="flow-copy">
          <span class="landing-eyebrow">Feito para simplificar</span>
          <h2>Comece pelo que importa. Evolua no seu ritmo.</h2>
          <p>Registre suas informações, acompanhe as movimentações e consulte seus resultados sempre que precisar. O Frutuoso também pode ser instalado como aplicativo no celular.</p>
          <button class="btn btn-primary" data-auth-mode="register">Organizar meu negócio <i data-lucide="arrow-right"></i></button>
        </div>
        <div class="flow-steps">
          <div><span>01</span><p><strong>Cadastre</strong><small>Clientes, produtos e serviços em um só espaço.</small></p></div>
          <div><span>02</span><p><strong>Acompanhe</strong><small>Vendas, gastos, recebimentos e investimentos.</small></p></div>
          <div><span>03</span><p><strong>Planeje</strong><small>Use seus resumos para decidir os próximos passos.</small></p></div>
        </div>
      </section>

      <footer class="landing-footer">
        <a class="landing-brand" href="/" aria-label="Frutuoso, voltar ao início"><img src="/icons/frutuoso-mark.svg" alt="" /><span>Frutuoso<small>GESTÃO FINANCEIRA</small></span></a>
        <span>Organização financeira para o dia a dia do seu negócio.</span>
      </footer>
    </main>`;
}
