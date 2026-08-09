/* ==================================================================
   UI — الباركود
   - توليد باركود CODE128 لكل منتج (SKU) عبر JsBarcode
   - طباعة ملصق واحد أو ورقة كاملة
   - قراءة عبر قارئ خارجي (يعمل كلوحة مفاتيح) أو كاميرا الجهاز
   ================================================================== */
const BarcodeUI = {
  /** يركّز عليه عرض المخزون لمعالجة الكود المقروء */
  onCode: null,

  _currentProduct: null,
  _scanStream: null,
  _scanDetector: null,
  _scanLoop: null,
  _scanResolve: null,

  /* ------------------------------------------------------------
     توليد SVG
     ------------------------------------------------------------ */
  makeSvg(code, options = {}) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    try {
      JsBarcode(svg, code, Object.assign({
        format: 'CODE128',
        lineColor: '#111',
        width: 2,
        height: 70,
        displayValue: true,
        fontSize: 15,
        margin: 10,
      }, options));
    } catch (e) {
      svg.setAttribute('width', '200');
      svg.setAttribute('height', '60');
      svg.innerHTML = `<text x="50%" y="50%" text-anchor="middle" font-size="12" fill="#111">${code}</text>`;
    }
    return svg;
  },

  /* ------------------------------------------------------------
     نافذة عرض الباركود لملصق واحد
     ------------------------------------------------------------ */
  openBarcodeModal(product) {
    this._currentProduct = product;
    document.getElementById('barcodeModalTitle').textContent = product.name;
    const holder = document.getElementById('barcodeSvgHolder');
    holder.innerHTML = '';
    const svg = this.makeSvg(product.sku);
    holder.appendChild(svg);
    document.getElementById('barcodeMeta').innerHTML =
      `<strong>${product.name}</strong><br>SKU: ${product.sku} &nbsp;|&nbsp; السعر: ${formatNumber(product.sellingPrice)}`;
    document.getElementById('barcodeModalOverlay').classList.add('active');
  },

  closeBarcodeModal() {
    document.getElementById('barcodeModalOverlay').classList.remove('active');
  },

  /* ------------------------------------------------------------
     طباعة الملصقات
     ------------------------------------------------------------ */
  printLabelHTML(product) {
    const holder = document.createElement('div');
    const svg = this.makeSvg(product.sku, { width: 1.6, height: 40, fontSize: 11, margin: 2 });
    holder.appendChild(svg);
    return `
      <div class="label">
        ${holder.innerHTML}
        <div class="label-name">${product.name}</div>
        <div class="label-meta">${product.sku} — ${formatNumber(product.sellingPrice)}</div>
      </div>`;
  },

  printOne(product) {
    const html = this.labelSheetHTML([this.printLabelHTML(product)], 'ملصق منتج — ' + product.name);
    this.openPrintWindow(html, `barcode-${product.sku}`);
  },

  async printAll() {
    const products = await ProductService.list();
    if (!products.length) { UI.showToast('لا توجد منتجات لطباعة ملصقاتها', 'warning'); return; }
    const labels = products.map(p => this.printLabelHTML(p));
    const html = this.labelSheetHTML(labels, 'ملصقات المنتجات — إدارة المخازن');
    this.openPrintWindow(html, 'barcodes-all');
  },

  labelSheetHTML(labelsHTML, title) {
    return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
<meta charset="UTF-8">
<title>${title}</title>
<style>
  *{ box-sizing:border-box; }
  body{ margin:0; padding:10mm; font-family:"Segoe UI", Tahoma, Arial, sans-serif; }
  .sheet{ display:flex; flex-wrap:wrap; gap:4mm; }
  .label{
    width:58mm; height:32mm; border:1px solid #bbb; border-radius:2mm;
    display:flex; flex-direction:column; align-items:center; justify-content:center;
    padding:2mm; background:#fff; text-align:center; overflow:hidden;
  }
  .label svg{ max-width:100%; height:auto; }
  .label-name{ font-size:11px; font-weight:700; color:#111; margin-top:1mm; }
  .label-meta{ font-size:9px; color:#555; }
  @media print{
    .no-print{ display:none; }
    .label{ break-inside:avoid; border-color:#aaa; }
  }
</style>
</head>
<body>
  <div class="no-print" style="text-align:left; margin-bottom:8px;">
    <button onclick="window.print()" style="padding:8px 16px; font-size:13px; border:1px solid #1f9188; background:#1f9188; color:#fff; border-radius:6px; cursor:pointer;">🖨️ طباعة الملصقات</button>
  </div>
  <div class="sheet">${labelsHTML.join('')}</div>
</body>
</html>`;
  },

  openPrintWindow(html, name) {
    const w = window.open('', '_blank', 'width=800,height=600');
    if (!w) { UI.showToast('يرجى السماح بالنوافذ المنبثقة للطباعة', 'warning'); return; }
    w.document.open();
    w.document.write(html);
    w.document.close();
    setTimeout(() => { try { w.focus(); } catch (e) {} }, 150);
  },

  /* ------------------------------------------------------------
     قراءة عبر الكاميرا
     ------------------------------------------------------------ */
  async openScanner(onProduct) {
    const overlay = document.getElementById('scannerModalOverlay');
    const resultEl = document.getElementById('scannerResult');
    const hintEl = document.getElementById('scannerHint');
    resultEl.style.display = 'none';
    hintEl.textContent = 'وجّه الكاميرا نحو الباركود وثبّت اللقطة...';

    const supported = 'BarcodeDetector' in window;
    if (!supported) {
      hintEl.textContent = 'مسح الكاميرا غير مدعوم في هذا المتصفح — استخدم قارئًا خارجيًا (يعمل كلوحة مفاتيح) أو اكتب الكود يدويًا.';
      resultEl.textContent = 'الكاميرا غير مدعومة هنا';
      resultEl.className = 'scanner-result error';
      resultEl.style.display = 'block';
      overlay.classList.add('active');
      return;
    }

    overlay.classList.add('active');
    const video = document.getElementById('scannerVideo');
    this._scanResolve = onProduct;

    try {
      this._scanStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment', width: { ideal: 1280 } },
        audio: false,
      });
      video.srcObject = this._scanStream;
      await video.play();
      this._scanDetector = new BarcodeDetector({ formats: ['code_128', 'ean_13', 'ean_8', 'code_39', 'upc_a', 'upc_e'] });
      this._scanLoop = setInterval(() => this._scanTick(), 180);
    } catch (err) {
      hintEl.textContent = 'تعذّر تشغيل الكاميرا. تأكد من منح الإذن أو استخدم قارئًا خارجيًا.';
      resultEl.textContent = 'تعذّر تشغيل الكاميرا';
      resultEl.className = 'scanner-result error';
      resultEl.style.display = 'block';
    }
  },

  async _scanTick() {
    if (!this._scanDetector || this._scanStream === null) return;
    try {
      const codes = await this._scanDetector.detect(document.getElementById('scannerVideo'));
      if (!codes || !codes.length) return;
      const code = codes[0].rawValue;
      const product = await ProductService.findBySku(code);
      const resultEl = document.getElementById('scannerResult');
      resultEl.style.display = 'block';
      if (product) {
        resultEl.className = 'scanner-result';
        resultEl.textContent = `✅ ${product.name} — الكمية المتوفرة: ${formatNumber(product.quantity)}`;
        this.closeScanner();
        if (this._scanResolve) this._scanResolve(product);
        UI.showToast(`تم التعرف على: ${product.name}`, 'success');
      } else {
        resultEl.className = 'scanner-result error';
        resultEl.textContent = `❌ لم يُعثر على منتج بالكود: ${code}`;
      }
    } catch (e) {
      /* تجاهل أخطاء الدورات العابرة */
    }
  },

  closeScanner() {
    const overlay = document.getElementById('scannerModalOverlay');
    overlay.classList.remove('active');
    if (this._scanLoop) { clearInterval(this._scanLoop); this._scanLoop = null; }
    if (this._scanStream) {
      this._scanStream.getTracks().forEach(t => t.stop());
      this._scanStream = null;
    }
    this._scanDetector = null;
    document.getElementById('scannerVideo').srcObject = null;
  },

  /* ------------------------------------------------------------
     قراءة عبر قارئ خارجي (Keyboard Wedge)
     ------------------------------------------------------------ */
  initScannerInput() {
    if (this._scannerInputBound) return;
    this._scannerInputBound = true;
    let buf = '';
    let lastTime = 0;
    document.addEventListener('keydown', (e) => {
      const now = Date.now();
      const dt = now - lastTime;
      lastTime = now;

      if (e.key === 'Enter') {
        const isScan = dt < 100 && buf.length >= 1;
        const active = document.activeElement;
        if (isScan && active && active.matches('input')) {
          e.preventDefault();
          const code = buf;
          buf = '';
          if (this.onCode) this.onCode(code);
          return;
        }
        buf = '';
        return;
      }

      if (e.key.length === 1) {
        buf = (dt < 80) ? buf + e.key : e.key;
      } else {
        buf = '';
      }
    });
  },
};

/* ربط أزرار الإغلاق الخاصة بالباركود والكاميرا */
document.addEventListener('DOMContentLoaded', () => {
  document.getElementById('barcodeModalClose').addEventListener('click', () => BarcodeUI.closeBarcodeModal());
  document.getElementById('btnCloseBarcode').addEventListener('click', () => BarcodeUI.closeBarcodeModal());
  document.getElementById('barcodeModalOverlay').addEventListener('click', (e) => {
    if (e.target === document.getElementById('barcodeModalOverlay')) BarcodeUI.closeBarcodeModal();
  });
  document.getElementById('btnPrintBarcode').addEventListener('click', () => {
    if (BarcodeUI._currentProduct) BarcodeUI.printOne(BarcodeUI._currentProduct);
  });

  document.getElementById('scannerClose').addEventListener('click', () => BarcodeUI.closeScanner());
  document.getElementById('btnCloseScanner').addEventListener('click', () => BarcodeUI.closeScanner());
  document.getElementById('scannerModalOverlay').addEventListener('click', (e) => {
    if (e.target === document.getElementById('scannerModalOverlay')) BarcodeUI.closeScanner();
  });
});
