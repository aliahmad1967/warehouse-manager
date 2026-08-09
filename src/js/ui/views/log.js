/* ==================================================================
   UI — سجل العمليات
   ================================================================== */
Views.log = {
  async render() {
    const movements = await MovementService.list();
    const tbody = document.getElementById('logTableBody');
    document.getElementById('logCountHint').textContent = `${formatNumber(movements.length)} عملية`;
    tbody.innerHTML = movements.length ? movements.map(m => `
      <tr>
        <td>${formatDate(m.date)}</td>
        <td>${m.productName} <span style="color:var(--text-muted); font-size:11.5px;">(${m.productSku})</span></td>
        <td><span class="badge ${m.type}">${m.type === 'in' ? 'إضافة' : 'صرف'}</span></td>
        <td class="num">${formatNumber(m.quantity)}</td>
        <td>${Views.dashboard.partyCell(m)}</td>
        <td class="num">${formatNumber(m.resultingQuantity)}</td>
        <td>${m.note || '—'}</td>
      </tr>
    `).join('') : `<tr><td colspan="7">${UI.emptyStateHTML('📜', 'لا يوجد سجل بعد', 'ستظهر هنا كل عمليات الإضافة والصرف')}</td></tr>`;
  },
};
