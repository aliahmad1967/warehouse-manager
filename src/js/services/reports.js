/* ==================================================================
   ReportService — طبقة خدمات التقارير
   ----------------------------------------------------------------
   يعتمد على MovementService + ProductService فقط (لا يمس Repositories).
   يقدّم:
     - حركة المخزون خلال فترة زمنية
     - أكثر المنتجات صرفًا / إضافةً
     - تقييم الأرباح (سعر البيع - سعر الشراء) مع لقطة الأسعار لحظة التسجيل
================================================================== */

const ReportService = {
  /** نطاقات جاهزة */
  ranges() {
    const now = new Date();
    const pad = n => String(n).padStart(2, '0');
    const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    const firstOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const startOfWeek = new Date(now); startOfWeek.setDate(now.getDate() - now.getDay() + 1); // الاثنين
    return {
      today: { from: iso(now), to: iso(now), label: 'اليوم' },
      week: { from: iso(startOfWeek), to: iso(now), label: 'هذا الأسبوع' },
      month: { from: iso(firstOfMonth), to: iso(now), label: 'هذا الشهر' },
      all: { from: '', to: '', label: 'كل الفترة' },
    };
  },

  /** الحركات خلال فترة (المصفوفة كاملة مع كل حقولها) */
  async getMovements(fromISO, toISO) {
    return MovementService.getInRange(fromISO, toISO);
  },

  /**
   * ملخص الفترة:
   * - إجمالي كميات وقيم الإضافة (المشتريات)
   * - إجمالي كميات وقيم الصرف (المبيعات/الاستهلاك)
   * - الربح = (سعر البيع - سعر الشراء) × الكمية  [لحركات الصرف]
   * - قيمة المخزون الحالية
   */
  async getSummary(fromISO, toISO) {
    const movements = await this.getMovements(fromISO, toISO);
    const summary = {
      movementCount: movements.length,
      inQty: 0, inCost: 0,
      outQty: 0, outRevenue: 0, outCost: 0,
      profit: 0, profitUnits: 0,
      inTransactions: 0, outTransactions: 0,
    };
    for (const m of movements) {
      const qty = Number(m.quantity) || 0;
      const cost = Number(m.unitCost) || 0;
      const price = Number(m.unitPrice) || 0;
      if (m.type === 'in') {
        summary.inQty += qty;
        summary.inCost += qty * cost;
        summary.inTransactions++;
      } else if (m.type === 'out') {
        summary.outQty += qty;
        summary.outRevenue += qty * price;
        summary.outCost += qty * cost;
        summary.profit += qty * (price - cost);
        summary.profitUnits += qty;
        summary.outTransactions++;
      }
    }
    summary.profit = summary.profit; // الربح الصافي للفترة
    return summary;
  },

  /** إجمالي قيمة المخزون الحالي (بسعر الشراء والبيع) */
  async getCurrentStockValue() {
    const products = await ProductService.list();
    return {
      costValue: products.reduce((s, p) => s + Number(p.quantity) * Number(p.purchasePrice), 0),
      retailValue: products.reduce((s, p) => s + Number(p.quantity) * Number(p.sellingPrice), 0),
      units: products.reduce((s, p) => s + Number(p.quantity), 0),
    };
  },

  /**
   * أكثر المنتجات صرفًا خلال الفترة
   * returns: [{ productId, name, sku, qty, revenue, cost, profit, transactions }]
   */
  async getBestSellers(fromISO, toISO, limit = 10) {
    const movements = await this.getMovements(fromISO, toISO);
    const agg = new Map();
    for (const m of movements) {
      if (m.type !== 'out') continue;
      const key = m.productId || m.productSku;
      if (!agg.has(key)) {
        agg.set(key, {
          productId: m.productId || null,
          name: m.productName,
          sku: m.productSku,
          qty: 0, revenue: 0, cost: 0, profit: 0, transactions: 0,
        });
      }
      const e = agg.get(key);
      const qty = Number(m.quantity) || 0;
      e.qty += qty;
      e.revenue += qty * (Number(m.unitPrice) || 0);
      e.cost += qty * (Number(m.unitCost) || 0);
      e.profit += qty * ((Number(m.unitPrice) || 0) - (Number(m.unitCost) || 0));
      e.transactions++;
    }
    return Array.from(agg.values()).sort((a, b) => b.qty - a.qty).slice(0, limit);
  },

  /** أكثر المنتجات إضافةً (توريدًا) خلال الفترة */
  async getTopAdditions(fromISO, toISO, limit = 10) {
    const movements = await this.getMovements(fromISO, toISO);
    const agg = new Map();
    for (const m of movements) {
      if (m.type !== 'in') continue;
      const key = m.productId || m.productSku;
      if (!agg.has(key)) {
        agg.set(key, { productId: m.productId || null, name: m.productName, sku: m.productSku, qty: 0, cost: 0, transactions: 0 });
      }
      const e = agg.get(key);
      const qty = Number(m.quantity) || 0;
      e.qty += qty;
      e.cost += qty * (Number(m.unitCost) || 0);
      e.transactions++;
    }
    return Array.from(agg.values()).sort((a, b) => b.qty - a.qty).slice(0, limit);
  },

  /** الحركات مجمعة حسب الطرف (مورد أو عميل) */
  async getByParty(fromISO, toISO, kind, limit = 10) {
    const movements = await this.getMovements(fromISO, toISO);
    const fieldName = kind === 'supplier' ? 'supplierName' : 'customerName';
    const agg = new Map();
    for (const m of movements) {
      const expectedType = kind === 'supplier' ? 'in' : 'out';
      if (m.type !== expectedType) continue;
      const name = m[fieldName];
      if (!name) continue;
      if (!agg.has(name)) {
        agg.set(name, { name, qty: 0, value: 0, transactions: 0 });
      }
      const e = agg.get(name);
      e.qty += Number(m.quantity) || 0;
      e.value += (Number(m.quantity) || 0) * (kind === 'supplier' ? (Number(m.unitCost) || 0) : (Number(m.unitPrice) || 0));
      e.transactions++;
    }
    return Array.from(agg.values()).sort((a, b) => b.qty - a.qty).slice(0, limit);
  },
};
