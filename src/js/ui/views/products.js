/* ==================================================================
   UI — المنتجات (قائمة + باركود + تعديل/حذف)
   ================================================================== */
Views.products = {
  editingId: null,

  bind() {
    document.getElementById('btnPrintAllBarcodes').addEventListener('click', () => BarcodeUI.printAll());

    const tbody = document.getElementById('productsTableBody');
    tbody.addEventListener('click', async (e) => {
      const btn = e.target.closest('button[data-act]');
      if (!btn) return;
      const id = btn.dataset.id;
      const product = await ProductRepository.getById(id);
      if (!product) return;
      if (btn.dataset.act === 'edit') {
        UI.openProductModal(product);
      } else if (btn.dataset.act === 'barcode') {
        BarcodeUI.openBarcodeModal(product);
      } else if (btn.dataset.act === 'delete') {
        if (confirm(`هل أنت متأكد من حذف المنتج "${product.name}"؟`)) {
          await ProductService.remove(id);
          UI.showToast('تم حذف المنتج', 'warning');
          UI.refreshAll();
        }
      }
    });
  },

  async render(searchQuery) {
    const products = await ProductService.search(searchQuery || UI.state.searchQuery);
    const tbody = document.getElementById('productsTableBody');
    document.getElementById('productsCountHint').textContent = `${formatNumber(products.length)} منتج`;

    tbody.innerHTML = products.length ? products.map(p => {
      const low = ProductService.isLowStock(p);
      return `
      <tr class="${low ? 'low-stock' : ''}">
        <td><strong>${p.name}</strong></td>
        <td class="num">${p.sku}</td>
        <td>${p.category ? `<span class="badge cat">${p.category}</span>` : '—'}</td>
        <td class="num">${formatNumber(p.purchasePrice)}</td>
        <td class="num">${formatNumber(p.sellingPrice)}</td>
        <td class="num">${formatNumber(p.quantity)}</td>
        <td>${low ? '<span class="badge low">⚠ ناقص</span>' : '<span class="badge ok">✔ متوفر</span>'}</td>
        <td>
          <div class="row-actions">
            <button class="btn btn-ghost btn-sm" data-act="edit" data-id="${p.id}" title="تعديل">تعديل</button>
            <button class="btn btn-ghost btn-sm" data-act="barcode" data-id="${p.id}" title="عرض/طباعة الباركود">🏷️</button>
            <button class="btn btn-danger btn-sm" data-act="delete" data-id="${p.id}">حذف</button>
          </div>
        </td>
      </tr>`;
    }).join('') : `<tr><td colspan="8">${UI.emptyStateHTML('🗂️', 'لا توجد منتجات', 'ابدأ بإضافة أول منتج في المخزون')}</td></tr>`;
  },
};
