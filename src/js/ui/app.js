/* ==================================================================
   UI — غلاف التطبيق
   التنقل بين الصفحات، حماية الوصول حسب الدور، نافذة المنتج،
   تنبيهات Toast، وتنسيق تحديث كل العروض.
   ================================================================== */
const UI = {
  state: {
    currentView: 'dashboard',
    searchQuery: '',
    editingProductId: null,
  },

  els: {},

  VIEW_TITLES: {
    dashboard: ['لوحة التحكم', 'نظرة عامة على حالة المخزون'],
    products: ['المنتجات', 'إدارة كاملة — إضافة وتعديل وحذف وطباعة باركود'],
    stockIn: ['إضافة مخزون', 'تسجيل دخول بضاعة جديدة مع ربط المورد'],
    stockOut: ['صرف مخزون', 'تسجيل خروج بضاعة مع ربط العميل'],
    suppliers: ['الموردون', 'إدارة قائمة الموردين وربطهم بالإضافات'],
    customers: ['العملاء', 'إدارة قائمة العملاء وربطهم بعمليات الصرف'],
    reports: ['التقارير', 'حركة المخزون والأرباح مع تصدير PDF / Excel'],
    log: ['سجل العمليات', 'سجل كامل لكل حركات الإضافة والصرف'],
    lowStock: ['تنبيهات النقص', 'منتجات وصلت للحد الأدنى أو أقل'],
    users: ['المستخدمون', 'إدارة المستخدمين والصلاحيات — المدير فقط'],
  },

  /* ------------------------------------------------------------
     نقطة الانطلاق
     ------------------------------------------------------------ */
  async init() {
    await UserService.seedUsers();
    const user = await UserService.restoreSession();
    if (user) {
      Auth.hideLogin();
      this.initShell(user);
    } else {
      Auth.showLogin();
      document.getElementById('loginUsername').focus();
    }
  },

  initShell(user) {
    document.getElementById('appMain').style.display = 'flex';

    document.getElementById('userAvatar').textContent = (user.fullName || user.username).charAt(0);
    document.getElementById('userName').textContent = user.fullName || user.username;
    document.getElementById('userRoleName').textContent = ROLES[user.role] || user.role;
    document.getElementById('storageInfo').innerHTML =
      `البيانات محفوظة محليًا (${DataStore.provider === 'indexeddb' ? 'IndexedDB' : 'ذاكرة مؤقتة'}).<br>` +
      `القارئ الخارجي: يكتب الكود ثم Enter داخل حقل المسح.`;

    // إخفاء صفحات غير المصرّح بها لهذا الدور
    document.querySelectorAll('.nav-item').forEach(item => {
      const view = item.dataset.view;
      item.style.display = UserService.canAccessView(user.role, view) ? '' : 'none';
    });

    document.getElementById('stockInDate').value = todayISO();
    document.getElementById('stockOutDate').value = todayISO();

    if (!this._bound) {
      this._bound = true;
      this.cacheEls();
      this.bindNav();
      this.bindGlobalSearch();
      this.bindProductModal();
      Views.products.bind();
      Views.stock.bind();
      Views.parties.bind();
      Views.lowStock.bind();
      Views.reports.init();
      Views.reports.bind();
      Views.users.bind();
      BarcodeUI.initScannerInput();
    }

    this.state.currentView = 'dashboard';
    this.navigate('dashboard');

    if (user.mustChangePassword) {
      setTimeout(() => {
        Auth.openPasswordModal();
        this.showToast('يرجى تغيير كلمة المرور الافتراضية أولاً', 'warning');
      }, 500);
    }
  },

  teardownShell() {
    document.getElementById('appMain').style.display = 'none';
    document.getElementById('userChip').classList.remove('open');
    this.state.searchQuery = '';
    const search = document.getElementById('globalSearch');
    if (search) search.value = '';
    const wrap = document.getElementById('globalSearchWrap');
    if (wrap) wrap.style.display = 'none';
  },

  /* ------------------------------------------------------------
     التنقل
     ------------------------------------------------------------ */
  cacheEls() {
    this.els.navItems = document.querySelectorAll('.nav-item');
    this.els.views = document.querySelectorAll('.view');
    this.els.pageTitle = document.getElementById('pageTitle');
    this.els.pageSub = document.getElementById('pageSub');
  },

  bindNav() {
    this.els.navItems.forEach(item => {
      item.addEventListener('click', () => this.navigate(item.dataset.view));
    });
  },

  navigate(view) {
    const session = UserService.currentSession();
    if (!session) return;
    if (!UserService.canAccessView(session.role, view)) {
      this.showToast('لا تملك صلاحية الوصول إلى هذه الصفحة', 'danger');
      view = 'dashboard';
    }

    this.state.currentView = view;
    this.els.navItems.forEach(n => n.classList.toggle('active', n.dataset.view === view));
    this.els.views.forEach(v => v.classList.toggle('active', v.id === `view-${view}`));

    const t = this.VIEW_TITLES[view] || ['', ''];
    this.els.pageTitle.textContent = t[0];
    this.els.pageSub.textContent = t[1];
    document.getElementById('globalSearchWrap').style.display = view === 'products' ? 'flex' : 'none';

    if (view === 'suppliers') Views.parties.kind = 'suppliers';
    if (view === 'customers') Views.parties.kind = 'customers';

    this.refreshAll();
  },

  bindGlobalSearch() {
    document.getElementById('globalSearch').addEventListener('input', () => {
      this.state.searchQuery = document.getElementById('globalSearch').value;
      Views.products.render(this.state.searchQuery);
    });
  },

  /* ------------------------------------------------------------
     نافذة المنتج
     ------------------------------------------------------------ */
  bindProductModal() {
    const overlay = document.getElementById('productModalOverlay');
    document.getElementById('btnAddProduct').addEventListener('click', () => this.openProductModal(null));
    document.getElementById('productModalClose').addEventListener('click', () => this.closeProductModal());
    document.getElementById('btnCancelProduct').addEventListener('click', () => this.closeProductModal());
    overlay.addEventListener('click', (e) => { if (e.target === overlay) this.closeProductModal(); });
    document.getElementById('btnSaveProduct').addEventListener('click', () => this.handleSaveProduct());
  },

  openProductModal(product) {
    this.state.editingProductId = product ? product.id : null;
    document.getElementById('productModalTitle').textContent = product ? 'تعديل المنتج' : 'منتج جديد';
    document.getElementById('productId').value = product ? product.id : '';
    document.getElementById('productName').value = product ? product.name : '';
    document.getElementById('productSku').value = product ? product.sku : '';
    document.getElementById('productCategory').value = product ? product.category : '';
    document.getElementById('productPurchasePrice').value = product ? product.purchasePrice : '';
    document.getElementById('productSellingPrice').value = product ? product.sellingPrice : '';
    document.getElementById('productQuantity').value = product ? product.quantity : '';
    document.getElementById('productMinStock').value = product ? product.minStock : '';
    ['productName', 'productSku'].forEach(id => {
      const errEl = document.getElementById(`err-${id}`);
      if (errEl) errEl.textContent = '';
    });
    overlayShow('productModalOverlay');
    document.getElementById('productName').focus();
  },

  closeProductModal() {
    overlayHide('productModalOverlay');
  },

  async handleSaveProduct() {
    const data = {
      name: document.getElementById('productName').value,
      sku: document.getElementById('productSku').value,
      category: document.getElementById('productCategory').value,
      purchasePrice: document.getElementById('productPurchasePrice').value || 0,
      sellingPrice: document.getElementById('productSellingPrice').value || 0,
      quantity: document.getElementById('productQuantity').value || 0,
      minStock: document.getElementById('productMinStock').value || 0,
    };

    const result = await ProductService.createOrUpdate(data, this.state.editingProductId);
    if (!result.success) {
      Object.entries(result.errors).forEach(([field, message]) => {
        const map = { name: 'productName', sku: 'productSku' };
        const errEl = document.getElementById(`err-${map[field] || field}`);
        if (errEl) errEl.textContent = message;
      });
      return;
    }

    const wasEditing = !!this.state.editingProductId;
    this.closeProductModal();
    this.showToast(wasEditing ? 'تم تحديث المنتج بنجاح' : 'تمت إضافة المنتج بنجاح', 'success');
    await this.refreshAll();
  },

  /* ------------------------------------------------------------
     تنبيهات Toast
     ------------------------------------------------------------ */
  showToast(message, type = 'success') {
    const stack = document.getElementById('toastStack');
    const toast = document.createElement('div');
    toast.className = `toast ${type === 'success' ? '' : type}`;
    toast.textContent = message;
    stack.appendChild(toast);
    setTimeout(() => toast.remove(), 3500);
  },

  /* ------------------------------------------------------------
     التحديث الشامل
     ------------------------------------------------------------ */
  async refreshAll() {
    await Promise.all([
      Views.dashboard.render(),
      Views.products.render(this.state.searchQuery),
      Views.stock.populate(),
      Views.log.render(),
      Views.lowStock.render(),
    ]);
    await this.updateSidebarBadge();

    const view = this.state.currentView;
    if (view === 'suppliers' || view === 'customers') await Views.parties.render();
    else if (view === 'users') await Views.users.render();
    else if (view === 'reports') await Views.reports.render();
  },

  async updateSidebarBadge() {
    const lowStock = await ProductService.getLowStockList();
    const badge = document.getElementById('lowStockCount');
    if (lowStock.length > 0) {
      badge.style.display = 'inline-flex';
      badge.textContent = lowStock.length;
    } else {
      badge.style.display = 'none';
    }
  },

  emptyStateHTML(icon, title, desc) {
    return `<div class="empty-state"><div class="ic">${icon}</div><div class="t">${title}</div><div class="d">${desc}</div></div>`;
  },
};

function overlayShow(id) { document.getElementById(id).classList.add('active'); }
function overlayHide(id) { document.getElementById(id).classList.remove('active'); }

document.addEventListener('DOMContentLoaded', () => {
  Auth.bind();
  UI.init();
});
