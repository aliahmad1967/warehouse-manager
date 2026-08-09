/* ==================================================================
   UI — إضافة / صرف المخزون
   يشمل: ربط المورد/العميل + مسح الباركود (قارئ خارجي أو كاميرا)
   ================================================================== */
Views.stock = {

  bind() {
    document.getElementById('formStockIn').addEventListener('submit', async (e) => {
      e.preventDefault();
      const result = await MovementService.record({
        productId: document.getElementById('stockInProduct').value,
        type: 'in',
        quantity: document.getElementById('stockInQty').value,
        note: document.getElementById('stockInNote').value,
        date: document.getElementById('stockInDate').value,
        supplierId: document.getElementById('stockInSupplier').value || null,
      });
      this.handleResult(result, 'in');
    });

    document.getElementById('formStockOut').addEventListener('submit', async (e) => {
      e.preventDefault();
      const result = await MovementService.record({
        productId: document.getElementById('stockOutProduct').value,
        type: 'out',
        quantity: document.getElementById('stockOutQty').value,
        note: document.getElementById('stockOutNote').value,
        date: document.getElementById('stockOutDate').value,
        customerId: document.getElementById('stockOutCustomer').value || null,
      });
      this.handleResult(result, 'out');
    });

    document.getElementById('stockOutProduct').addEventListener('change', () => this.updateAvailability());
    document.getElementById('stockOutQty').addEventListener('input', () => this.updateAvailability());

    // مسح الباركود يدويًا بالكتابة ثم Enter
    ['stockInScan', 'stockOutScan'].forEach(id => {
      document.getElementById(id).addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          const code = e.target.value.trim();
          if (code) { this.handleCode(code); e.target.value = ''; }
        }
      });
    });

    // زر الكاميرا
    document.getElementById('stockInScanCam').addEventListener('click', () => {
      BarcodeUI.openScanner((product) => {
        document.getElementById('stockInProduct').value = product.id;
        document.getElementById('stockInQty').focus();
      });
    });
    document.getElementById('stockOutScanCam').addEventListener('click', () => {
      BarcodeUI.openScanner((product) => {
        document.getElementById('stockOutProduct').value = product.id;
        document.getElementById('stockOutQty').focus();
      });
    });

    // استقبال الكود من القارئ الخارجي (يُرسل من BarcodeUI)
    BarcodeUI.onCode = (code) => this.handleCode(code);
  },

  async handleResult(result, type) {
    if (!result.success) { UI.showToast(result.error, 'danger'); return; }
    const isIn = type === 'in';
    UI.showToast(isIn ? 'تم تسجيل عملية الإضافة بنجاح' : 'تم تسجيل عملية الصرف بنجاح', 'success');
    if (result.wasLowStockTriggered) {
      UI.showToast(`تنبيه: كمية "${result.product.name}" وصلت للحد الأدنى`, 'danger');
    }
    document.getElementById(isIn ? 'formStockIn' : 'formStockOut').reset();
    document.getElementById(isIn ? 'stockInDate' : 'stockOutDate').value = todayISO();
    UI.refreshAll();
  },

  /** معالجة كود باركود مقروء (قارئ خارجي أو كاميرا أو كتابة) */
  async handleCode(code) {
    if (!code) return;
    ['stockInScan', 'stockOutScan'].forEach(id => {
      const el = document.getElementById(id);
      if (el && el.value.trim()) el.value = '';
    });
    const product = await ProductService.findBySku(code);
    if (!product) {
      UI.showToast(`لم يُعثر على منتج بالكود: ${code}`, 'danger');
      return;
    }
    const inActive = document.getElementById('view-stockIn').classList.contains('active');
    const outActive = document.getElementById('view-stockOut').classList.contains('active');
    const selectId = inActive ? 'stockInProduct' : (outActive ? 'stockOutProduct' : null);
    const qtyId = inActive ? 'stockInQty' : (outActive ? 'stockOutQty' : null);

    if (selectId) {
      document.getElementById(selectId).value = product.id;
      document.getElementById(qtyId).focus();
      UI.showToast(`تم اختيار: ${product.name}`);
    } else {
      // في غير صفحة المخزون: انتقل إليها واختر المنتج
      const target = product.quantity <= 0 ? 'stockIn' : 'stockOut';
      UI.navigate(target);
      document.getElementById(target === 'stockIn' ? 'stockInProduct' : 'stockOutProduct').value = product.id;
      document.getElementById(target === 'stockIn' ? 'stockInQty' : 'stockOutQty').focus();
      UI.showToast(`تم اختيار: ${product.name}`);
    }
  },

  async populate() {
    const products = await ProductService.list();
    const options = products.map(p => `<option value="${p.id}">${p.name} — ${p.sku}</option>`).join('');
    const placeholder = '<option value="" disabled selected>اختر منتجًا...</option>';

    const inSelect = document.getElementById('stockInProduct');
    const outSelect = document.getElementById('stockOutProduct');
    const prevIn = inSelect.value, prevOut = outSelect.value;

    inSelect.innerHTML = placeholder + options;
    outSelect.innerHTML = placeholder + options;
    if (prevIn) inSelect.value = prevIn;
    if (prevOut) outSelect.value = prevOut;

    // الموردون / العملاء
    const suppliers = await SupplierService.list();
    const customers = await CustomerService.list();
    const supOpts = '<option value="">بدون مورد</option>' + suppliers.map(s => `<option value="${s.id}">${s.name}</option>`).join('');
    const cusOpts = '<option value="">بدون عميل</option>' + customers.map(c => `<option value="${c.id}">${c.name}</option>`).join('');

    const supSel = document.getElementById('stockInSupplier');
    const cusSel = document.getElementById('stockOutCustomer');
    const prevSup = supSel.value, prevCus = cusSel.value;
    supSel.innerHTML = supOpts;
    cusSel.innerHTML = cusOpts;
    if (prevSup) supSel.value = prevSup;
    if (prevCus) cusSel.value = prevCus;

    this.updateAvailability();
  },

  async updateAvailability() {
    const select = document.getElementById('stockOutProduct');
    const product = await ProductRepository.getById(select.value);
    const el = document.getElementById('stockOutAvailability');
    if (!product) { el.textContent = ''; return; }
    const low = ProductService.isLowStock(product);
    el.textContent = `الكمية المتوفرة حاليًا: ${formatNumber(product.quantity)}${low ? ' — المنتج عند الحد الأدنى!' : ''}`;
    el.style.color = low ? 'var(--warning)' : 'var(--text-muted)';
  },
};
