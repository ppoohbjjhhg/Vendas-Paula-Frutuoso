import { database } from './database.js';
import { formatMoney, todayISO } from './utils.js';

export async function renderReports(container) {
  const [sales,payments,products] = await Promise.all([database.getAll('sales'),database.getAll('payments'),database.getAll('products')]);
  const month=todayISO().slice(0,7);
  const monthSales=sales.filter((sale)=>(sale.date||'').startsWith(month));
  const billed=monthSales.reduce((s,x)=>s+Number(x.total||0),0);
  const received=payments.filter((p)=>(p.date||'').startsWith(month)).reduce((s,x)=>s+Number(x.amount||0),0);
  const costs=monthSales.reduce((sum,sale)=>{
    const product=products.find((item)=>item.id===sale.productId);
    return sum+Number(product?.cost||0)*Number(sale.quantity||1);
  },0);
  container.innerHTML=`
    <div class="page-heading"><div><h1>Relatórios</h1><p>Visão financeira do mês atual.</p></div></div>
    <section class="metrics-grid reports-metrics" aria-label="Indicadores do mês">
      ${metric('Faturamento',formatMoney(billed))}
      ${metric('Recebimentos',formatMoney(received))}
      ${metric('Pendente',formatMoney(sales.reduce((s,x)=>s+Math.max(0,Number(x.total)-Number(x.paid||0)),0)))}
      ${metric('Lucro estimado',formatMoney(received-costs))}
    </section>
    <section class="card panel"><div class="panel-header"><h2>Resumo mensal</h2></div><div class="reports-chart"><canvas id="reports-chart"></canvas></div></section>`;
  const {Chart}=await import('chart.js/auto');
  const canvas=container.querySelector('#reports-chart');
  const styles=getComputedStyle(document.body);
  if(canvas)new Chart(canvas,{
    type:'doughnut',
    data:{labels:['Recebido','Pendente'],datasets:[{data:[received,Math.max(0,billed-received)],backgroundColor:[styles.getPropertyValue('--success').trim(),styles.getPropertyValue('--brand-soft').trim()],borderColor:styles.getPropertyValue('--surface').trim(),borderWidth:2}]},
    options:{responsive:true,maintainAspectRatio:false,cutout:'68%',plugins:{legend:{position:'bottom'},tooltip:{callbacks:{label:(context)=>`${context.label}: ${formatMoney(context.raw)}`}}}},
  });
}
function metric(label,value){return `<article class="metric"><div class="metric-label">${label}</div><div class="metric-value">${value}</div></article>`;}
