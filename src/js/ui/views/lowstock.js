/* ==================================================================
   UI — تنبيهات النقص
   ================================================================== */
Views.lowStock = {
  bind() {
    document.getElementById('lowStockTableBody').addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-act="quick-in"]');
      if (!btn) return;
      UI.navigate('stockIn');
      document.getElementById('stockInProduct').value = btn.dataset.id;
      document.getElementById('stockInQty').focus();
    });
  },

  async render() {
    const lowStock = await ProductService.getLowStockList();
    const tbody = document.getElementById('lowStockTableBody');
    tbody.innerHTML = lowStock.length ? lowStock.map(p => `
      <tr class="low-stock">
        <td><strong>${p.name}</strong></td>
        <td class="num">${p.sku}</td>
        <td>${p.category || '—'}</td>
        <td class="num">${formatNumber(p.quantity)}</td>
        <td class="num">${formatNumber(p.minStock)}</td>
        <td><button class="btn btn-teal btn-sm" data-act="quick-in" data-id="${p.id}">إضافة مخزون</button></td>
      </tr>
    `).join('') : `<tr><td colspan="6">${UI.emptyStateHTML('✅', 'لا توجد تنبيهات', 'جميع المنتجات ضمن الحد الآمن للمخزون')}</td></tr>`;
  },
};
