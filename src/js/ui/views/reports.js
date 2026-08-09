/* ==================================================================
   UI — التقارير
   حركة المخزون خلال فترة + الأكثر صرفًا/إضافةً + تقييم الأرباح
   + تصدير Excel مباشر + تصدير PDF عبر نافذة طباعة (حفظ كـ PDF)
   ================================================================== */
Views.reports = {
  from: '',
  to: '',

  init() {
    const r = ReportService.ranges();
    this.from = r.month.from;
    this.to = r.month.to;
  },

  bind() {
    document.querySelectorAll('#repRanges button').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('#repRanges button').forEach(b => b.classList.remove('on'));
        btn.classList.add('on');
        const r = ReportService.ranges()[btn.dataset.range];
        this.from = r.from;
        this.to = r.to;
        document.getElementById('repFrom').value = r.from;
        document.getElementById('repTo').value = r.to;
        this.render();
      });
    });

    document.getElementById('repFrom').addEventListener('change', e => { this.from = e.target.value; this.render(); });
    document.getElementById('repTo').addEventListener('change', e => { this.to = e.target.value; this.render(); });

    document.getElementById('btnRepExcel').addEventListener('click', () => this.exportExcel());
    document.getElementById('btnRepPdf').addEventListener('click', () => this.exportPDF());
  },

  get rangeLabel() {
    if (this.from && this.to) return `من ${formatDate(this.from)} إلى ${formatDate(this.to)}`;
    if (this.from) return `من ${formatDate(this.from)}`;
    if (this.to) return `حتى ${formatDate(this.to)}`;
    return 'كل الفترة';
  },

  async render() {
    const summary = await ReportService.getSummary(this.from, this.to);
    const stock = await ReportService.getCurrentStockValue();

    const profitCls = summary.profit >= 0 ? 'positive' : 'negative';
    const cards = [
      { icon: '📦', cls: 'teal', label: 'عدد العمليات', value: formatNumber(summary.movementCount) },
      { icon: '⬇️', cls: 'success', label: 'كميات الإضافة', value: formatNumber(summary.inQty) },
      { icon: '💵', cls: 'gold', label: 'قيمة المشتريات', value: formatNumber(summary.inCost) },
      { icon: '⬆️', cls: 'danger', label: 'كميات الصرف', value: formatNumber(summary.outQty) },
      { icon: '🛒', cls: 'teal', label: 'الإيرادات (سعر البيع)', value: formatNumber(summary.outRevenue) },
      { icon: '📈', cls: 'gold', label: `صافي الربح`, value: `<span class="num ${profitCls}">${formatNumber(summary.profit)}</span>` },
      { icon: '🏦', cls: 'success', label: 'قيمة المخزون الحالية', value: formatNumber(stock.costValue) },
    ];

    document.getElementById('repKpis').innerHTML = cards.map(c => `
      <div class="kpi-card ${c.cls}">
        <div class="kpi-icon">${c.icon}</div>
        <div class="kpi-label">${c.label}</div>
        <div class="kpi-value">${c.value}</div>
      </div>`).join('');

    const bestSellers = await ReportService.getBestSellers(this.from, this.to, 10);
    const bestBody = document.getElementById('repBestSellers');
    const maxQty = bestSellers.length ? bestSellers[0].qty : 1;
    bestBody.innerHTML = bestSellers.length ? bestSellers.map((b, i) => `
      <tr>
        <td><strong>${i + 1}. ${b.name}</strong> <span style="color:var(--text-muted); font-size:11.5px;">(${b.sku})</span></td>
        <td class="num">${formatNumber(b.qty)}</td>
        <td class="num">${formatNumber(b.revenue)}</td>
        <td class="num" style="color:${b.profit >= 0 ? 'var(--success)' : 'var(--danger)'};">${formatNumber(b.profit)}</td>
      </tr>`).join('')
      : `<tr><td colspan="4" style="text-align:center;color:var(--text-muted);padding:22px;">لا توجد عمليات صرف خلال هذه الفترة</td></tr>`;

    const topIn = await ReportService.getTopAdditions(this.from, this.to, 10);
    const topBody = document.getElementById('repTopIn');
    topBody.innerHTML = topIn.length ? topIn.map((t, i) => `
      <tr>
        <td><strong>${i + 1}. ${t.name}</strong></td>
        <td class="num">${formatNumber(t.qty)}</td>
        <td class="num">${formatNumber(t.cost)}</td>
        <td class="num">${formatNumber(t.transactions)}</td>
      </tr>`).join('')
      : `<tr><td colspan="4" style="text-align:center;color:var(--text-muted);padding:22px;">لا توجد عمليات إضافة خلال هذه الفترة</td></tr>`;

    const movements = await ReportService.getMovements(this.from, this.to);
    const movBody = document.getElementById('repMovements');
    document.getElementById('repMovementCount').textContent = `${formatNumber(movements.length)} حركة`;
    movBody.innerHTML = movements.length ? movements.map(m => `
      <tr>
        <td>${formatDate(m.date)}</td>
        <td>${m.productName} <span style="color:var(--text-muted); font-size:11.5px;">(${m.productSku})</span></td>
        <td><span class="badge ${m.type}">${m.type === 'in' ? 'إضافة' : 'صرف'}</span></td>
        <td class="num">${formatNumber(m.quantity)}</td>
        <td>${Views.dashboard.partyCell(m)}</td>
        <td class="num">${formatNumber(m.unitCost)}</td>
        <td class="num">${formatNumber(m.unitPrice)}</td>
        <td>${m.note || '—'}</td>
      </tr>`).join('')
      : `<tr><td colspan="8" style="text-align:center;color:var(--text-muted);padding:22px;">لا توجد حركات ضمن هذه الفترة</td></tr>`;
  },

  /* --------------------------------------------------------------
     تصدير Excel — عربي كامل داخل الخلايا
     -------------------------------------------------------------- */
  async exportExcel() {
    const summary = await ReportService.getSummary(this.from, this.to);
    const stock = await ReportService.getCurrentStockValue();
    const bestSellers = await ReportService.getBestSellers(this.from, this.to);
    const topIn = await ReportService.getTopAdditions(this.from, this.to);
    const movements = await ReportService.getMovements(this.from, this.to);

    const wb = XLSX.utils.book_new();
    const num = v => Number(v).toLocaleString('en-US', { maximumFractionDigits: 2 });

    const summaryRows = [
      { 'البند': 'الفترة', 'القيمة': this.rangeLabel },
      { 'البند': 'عدد العمليات', 'القيمة': summary.movementCount },
      { 'البند': 'كميات الإضافة', 'القيمة': summary.inQty },
      { 'البند': 'قيمة المشتريات', 'القيمة': summary.inCost },
      { 'البند': 'كميات الصرف', 'القيمة': summary.outQty },
      { 'البند': 'الإيرادات (سعر البيع)', 'القيمة': summary.outRevenue },
      { 'البند': 'التكلفة (سعر الشراء)', 'القيمة': summary.outCost },
      { 'البند': 'صافي الربح', 'القيمة': summary.profit },
      { 'البند': 'قيمة المخزون الحالية (شراء)', 'القيمة': stock.costValue },
      { 'البند': 'إجمالي وحدات المخزون', 'القيمة': stock.units },
    ];
    let ws = XLSX.utils.json_to_sheet(summaryRows);
    ws['!cols'] = [{ wch: 30 }, { wch: 24 }];
    XLSX.utils.book_append_sheet(wb, ws, 'ملخص');

    ws = XLSX.utils.json_to_sheet(bestSellers.map(b => ({
      'المنتج': b.name, 'الكود': b.sku, 'الكمية المصروفة': b.qty,
      'الإيراد': num(b.revenue), 'التكلفة': num(b.cost), 'الربح': num(b.profit), 'عدد المرات': b.transactions,
    })));
    ws['!cols'] = [{ wch: 28 }, { wch: 14 }, { wch: 14 }, { wch: 14 }, { wch: 14 }, { wch: 14 }, { wch: 12 }];
    XLSX.utils.book_append_sheet(wb, ws, 'الأكثر صرفًا');

    ws = XLSX.utils.json_to_sheet(topIn.map(t => ({
      'المنتج': t.name, 'الكود': t.sku, 'الكمية المضافة': t.qty, 'قيمة التوريد': num(t.cost), 'عدد المرات': t.transactions,
    })));
    ws['!cols'] = [{ wch: 28 }, { wch: 14 }, { wch: 14 }, { wch: 14 }, { wch: 12 }];
    XLSX.utils.book_append_sheet(wb, ws, 'الأكثر إضافةً');

    ws = XLSX.utils.json_to_sheet(movements.map(m => ({
      'التاريخ': m.date,
      'المنتج': m.productName,
      'الكود': m.productSku,
      'النوع': m.type === 'in' ? 'إضافة' : 'صرف',
      'الكمية': m.quantity,
      'الطرف': (m.type === 'in' ? m.supplierName : m.customerName) || '—',
      'الرصيد بعد العملية': m.resultingQuantity,
      'سعر الشراء': m.unitCost,
      'سعر البيع': m.unitPrice,
      'الملاحظة': m.note || '',
    })));
    ws['!cols'] = [{ wch: 12 }, { wch: 28 }, { wch: 14 }, { wch: 10 }, { wch: 10 }, { wch: 20 }, { wch: 14 }, { wch: 12 }, { wch: 12 }, { wch: 24 }];
    XLSX.utils.book_append_sheet(wb, ws, 'حركة المخزون');

    const stamp = (this.from || this.to) ? `-${this.from || 'بداية'}-${this.to || 'الآن'}` : '';
    XLSX.writeFile(wb, `تقرير-المخزون${stamp}.xlsx`);
    UI.showToast('تم تصدير ملف Excel بنجاح');
  },

  /* --------------------------------------------------------------
     تصدير PDF — عبر نافذة طباعة عربية كاملة (اختر: حفظ كـ PDF)
     -------------------------------------------------------------- */
  async exportPDF() {
    const summary = await ReportService.getSummary(this.from, this.to);
    const stock = await ReportService.getCurrentStockValue();
    const bestSellers = await ReportService.getBestSellers(this.from, this.to);
    const topIn = await ReportService.getTopAdditions(this.from, this.to);
    const movements = await ReportService.getMovements(this.from, this.to);

    const partyName = m => (m.type === 'in' ? m.supplierName : m.customerName) || '—';
    const rowsHTML = rows => rows.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('');

    const html = `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
<meta charset="UTF-8">
<title>تقرير المخزون</title>
<style>
  *{ box-sizing:border-box; }
  body{ font-family:"Segoe UI", Tahoma, Arial, sans-serif; background:#fff; color:#1b2a38; padding:28px; }
  h1{ font-size:20px; margin:0 0 4px; }
  .meta{ color:#5a6b7a; font-size:12px; margin-bottom:18px; }
  .kpis{ display:grid; grid-template-columns:repeat(4,1fr); gap:10px; margin-bottom:22px; }
  .kpi{ border:1px solid #dbe4ec; border-radius:8px; padding:12px 14px; background:#f7fafc; }
  .kpi .l{ font-size:11px; color:#6d8298; }
  .kpi .v{ font-size:17px; font-weight:700; margin-top:4px; }
  h2{ font-size:14px; margin:18px 0 8px; color:#0f5f5a; }
  table{ width:100%; border-collapse:collapse; font-size:12px; margin-bottom:8px; }
  th, td{ border:1px solid #dbe4ec; padding:7px 9px; text-align:right; }
  th{ background:#eef4f8; color:#3d5568; font-weight:700; }
  .tot{ font-weight:700; background:#fff8e8; }
  .print-hint{ margin-top:16px; color:#5a6b7a; font-size:11.5px; text-align:center; }
  @media print { .no-print{ display:none; } }
</style>
</head>
<body>
  <div class="no-print" style="text-align:left; margin-bottom:10px;">
    <button onclick="window.print()" style="padding:8px 16px; font-size:13px; border:1px solid #1f9188; background:#1f9188; color:#fff; border-radius:6px; cursor:pointer;">🖨️ طباعة / حفظ كـ PDF</button>
  </div>
  <h1>تقرير حركة المخزون</h1>
  <div class="meta">الفترة: ${this.rangeLabel} — نظام إدارة المخازن</div>
  <div class="kpis">
    <div class="kpi"><div class="l">عدد العمليات</div><div class="v">${formatNumber(summary.movementCount)}</div></div>
    <div class="kpi"><div class="l">كميات الإضافة</div><div class="v">${formatNumber(summary.inQty)}</div></div>
    <div class="kpi"><div class="l">قيمة المشتريات</div><div class="v">${formatNumber(summary.inCost)}</div></div>
    <div class="kpi"><div class="l">كميات الصرف</div><div class="v">${formatNumber(summary.outQty)}</div></div>
    <div class="kpi"><div class="l">الإيرادات</div><div class="v">${formatNumber(summary.outRevenue)}</div></div>
    <div class="kpi"><div class="l">التكلفة</div><div class="v">${formatNumber(summary.outCost)}</div></div>
    <div class="kpi"><div class="l">صافي الربح</div><div class="v">${formatNumber(summary.profit)}</div></div>
    <div class="kpi"><div class="l">قيمة المخزون الحالية</div><div class="v">${formatNumber(stock.costValue)}</div></div>
  </div>

  <h2>الأكثر صرفًا</h2>
  <table><thead><tr><th>#</th><th>المنتج</th><th>الكود</th><th>الكمية</th><th>الإيراد</th><th>الربح</th></tr></thead>
    <tbody>${rowsHTML(bestSellers.map((b, i) => [i + 1, b.name, b.sku, b.qty, formatNumber(b.revenue), formatNumber(b.profit)]))}</tbody>
  </table>

  <h2>الأكثر إضافةً</h2>
  <table><thead><tr><th>#</th><th>المنتج</th><th>الكود</th><th>الكمية</th><th>قيمة التوريد</th></tr></thead>
    <tbody>${rowsHTML(topIn.map((t, i) => [i + 1, t.name, t.sku, t.qty, formatNumber(t.cost)]))}</tbody>
  </table>

  <h2>حركة المخزون (${movements.length} حركة)</h2>
  <table><thead><tr><th>التاريخ</th><th>المنتج</th><th>النوع</th><th>الكمية</th><th>الطرف</th><th>الملاحظة</th></tr></thead>
    <tbody>${rowsHTML(movements.map(m => [formatDate(m.date), m.productName, m.type === 'in' ? 'إضافة' : 'صرف', formatNumber(m.quantity), partyName(m), m.note || '—']))}</tbody>
  </table>

  <div class="print-hint">صُنع بواسطة نظام إدارة المخازن — عند الطباعة اختر "حفظ كـ PDF" من قائمة الطابعات.</div>
</body>
</html>`;

    const w = window.open('', '_blank', 'width=920,height=700');
    if (!w) { UI.showToast('يرجى السماح بالنوافذ المنبثقة لتصدير PDF', 'warning'); return; }
    w.document.open();
    w.document.write(html);
    w.document.close();
    setTimeout(() => { try { w.focus(); } catch (e) {} }, 200);
    UI.showToast('نافذة التقرير جاهزة — اختر الطباعة/حفظ كـ PDF');
  },
};
