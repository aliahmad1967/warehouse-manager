/* ==================================================================
   UI — لوحة التحكم
   ================================================================== */
const Views = {};

Views.dashboard = {
  async render() {
    const stats = await ProductService.getStats();
    document.getElementById('kpiProductCount').textContent = formatNumber(stats.totalProducts);
    document.getElementById('kpiStockValue').textContent = formatNumber(stats.stockValue);
    document.getElementById('kpiTotalQty').textContent = formatNumber(stats.totalQuantity);
    document.getElementById('kpiLowStock').textContent = formatNumber(stats.lowStockCount);

    const recent = await MovementService.recent(8);
    const tbody = document.getElementById('dashboardRecentMovements');
    tbody.innerHTML = recent.length ? recent.map(m => `
      <tr>
        <td>${formatDate(m.date)}</td>
        <td><strong>${m.productName}</strong></td>
        <td><span class="badge ${m.type}">${m.type === 'in' ? 'إضافة' : 'صرف'}</span></td>
        <td class="num">${formatNumber(m.quantity)}</td>
        <td>${Views.dashboard.partyCell(m)}</td>
        <td>${m.note || '—'}</td>
      </tr>
    `).join('') : this.emptyRow(6, 'لا توجد عمليات مسجّلة بعد');

    const lowStock = await ProductService.getLowStockList();
    const lowBody = document.getElementById('dashboardLowStock');
    lowBody.innerHTML = lowStock.length ? lowStock.slice(0, 6).map(p => `
      <tr>
        <td><strong>${p.name}</strong></td>
        <td class="num">${p.sku}</td>
        <td class="num">${formatNumber(p.quantity)}</td>
        <td class="num">${formatNumber(p.minStock)}</td>
      </tr>
    `).join('') : this.emptyRow(4, 'لا توجد منتجات ناقصة حاليًا');
  },

  /** خلية الطرف (مورد/عميل) في جداول الحركات */
  partyCell(m) {
    const name = m.type === 'in' ? m.supplierName : m.customerName;
    if (!name) return '<span style="color:var(--text-muted);">—</span>';
    const icon = m.type === 'in' ? '🏭' : '👥';
    return `<span class="badge cat">${icon} ${name}</span>`;
  },

  emptyRow(colspan, text) {
    return `<tr><td colspan="${colspan}" style="text-align:center; color:var(--text-muted); padding:26px;">${text}</td></tr>`;
  },
};
