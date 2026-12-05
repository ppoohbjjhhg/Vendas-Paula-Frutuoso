import { database } from './database.js';
import { formatMoney, parseMoney, escapeHTML } from './utils.js';
import { openModal, closeModal } from './modal.js';
import { toast } from './toast.js';
import { createIcons } from './icons.js';

export async function renderProducts(container) {
  const products = await database.getAll('products');
  container.innerHTML = `
    <div class="page-heading"><div><h1>Produtos</h1><p>Catálogo, preços e estoque.</p></div><button class="btn btn-primary" id="add-product"><i data-lucide="plus"></i> Novo produto</button></div>
    <section class="card panel">
      <div class="search-row"><div class="search-box"><i data-lucide="search"></i><input id="product-search" class="input" placeholder="Pesquisar produtos"></div></div>
      <div id="products-table"></div>
    </section>`;
  const search = container.querySelector('#product-search');
  const render = () => draw(products, container.querySelector('#products-table'), search.value);
  search.addEventListener('input', render);
  container.querySelector('#add-product').addEventListener('click', () => productForm(render));
  render();
}

function draw(products, target, search) {
  const rows = products.filter((product) => `${product.name} ${product.brand} ${product.category}`.toLowerCase().includes(search.toLowerCase()));
  target.innerHTML = rows.length ? `<div class="table-wrap"><table class="data-table"><thead><tr><th>Produto</th><th>Marca</th><th>Categoria</th><th>Custo</th><th>Venda</th><th>Margem</th><th>Estoque</th></tr></thead><tbody>${rows.map((product) => {
    const margin = product.salePrice ? ((product.salePrice - product.cost) / product.salePrice * 100) : 0;
    const stock = Number(product.stock);
    return `<tr data-id="${escapeHTML(product.id)}"><td><strong>${escapeHTML(product.name)}</strong></td><td>${escapeHTML(product.brand || '-')}</td><td>${escapeHTML(product.category || '-')}</td><td>${formatMoney(product.cost)}</td><td>${formatMoney(product.salePrice)}</td><td>${margin.toFixed(1)}%</td><td>${Number.isFinite(stock) && stock >= 0 ? stock : '-'}</td></tr>`;
  }).join('')}</tbody></table></div>` : '<div class="empty-state"><i data-lucide="package"></i><div>Nenhum produto encontrado</div></div>';
  createIcons();
  target.querySelectorAll('tbody tr').forEach((tr) => tr.addEventListener('click', async () => productForm(draw, await database.get('products', tr.dataset.id))));
}

export function productForm(onSaved, product = {}) {
  const categories = ['Perfumes','Maquiagens','Hidratantes','Cremes','Sabonetes','Cuidados pessoais','Cabelos','Lingerie','Acessórios','Outros'];
  openModal(product.id ? 'Editar produto' : 'Novo produto', `
    <form id="product-form" class="form-grid">
      <div class="field full"><label>Nome *</label><input class="input" name="name" value="${escapeHTML(product.name||'')}" required></div>
      <div class="field"><label>Marca</label><input class="input" name="brand" value="${escapeHTML(product.brand||'')}"></div>
      <div class="field"><label>Categoria</label><select class="select" name="category">${categories.map((item)=>`<option ${product.category===item?'selected':''}>${item}</option>`).join('')}</select></div>
      <div class="field"><label>Custo</label><input class="input" name="cost" inputmode="decimal" value="${escapeHTML(Number.isFinite(Number(product.cost)) ? product.cost : '')}"></div>
      <div class="field"><label>Preço de venda</label><input class="input" name="salePrice" inputmode="decimal" value="${escapeHTML(Number.isFinite(Number(product.salePrice)) ? product.salePrice : '')}"></div>
      <div class="field"><label>Código de referência</label><input class="input" name="reference" value="${escapeHTML(product.reference||'')}"></div>
      <div class="field"><label>Quantidade disponível</label><input class="input" type="number" name="stock" min="0" value="${escapeHTML(Number.isFinite(Number(product.stock)) && Number(product.stock) >= 0 ? product.stock : 0)}"></div>
      <div class="field full"><label>Descrição</label><textarea class="textarea" name="description">${escapeHTML(product.description||'')}</textarea></div>
    </form>
    <div class="modal-footer">${product.id ? '<button class="btn btn-danger" id="delete-product">Excluir</button>' : ''}<button class="btn btn-ghost" id="cancel-product">Cancelar</button><button class="btn btn-primary" id="save-product">Salvar</button></div>`);
  document.querySelector('#cancel-product').addEventListener('click', closeModal);
  document.querySelector('#save-product').addEventListener('click', async () => {
    const form = document.querySelector('#product-form');
    if (!form.reportValidity()) return;
    const data = Object.fromEntries(new FormData(form));
    data.cost = parseMoney(data.cost); data.salePrice = parseMoney(data.salePrice); data.stock = Number(data.stock);
    if (![data.cost, data.salePrice, data.stock].every(Number.isFinite) || data.cost < 0 || data.salePrice < 0 || data.stock < 0) {
      toast('Informe valores válidos para custo, venda e estoque.');
      return;
    }
    if (product.id) data.id = product.id;
    await database.put('products', data);
    closeModal(); toast('Produto salvo'); location.reload();
  });
  document.querySelector('#delete-product')?.addEventListener('click', async () => {
    await database.delete('products', product.id); closeModal(); toast('Produto excluído'); location.reload();
  });
}
