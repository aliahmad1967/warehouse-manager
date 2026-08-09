/* ==================================================================
   اختبار تدخين (Smoke Test) — يعمل عبر Electron بدون نافذة مرئية
   يتحقق من: تحميل الصفحة، DataStore/IndexedDB، تسجيل الدخول،
   إنشاء منتج، تسجيل حركة، والتقارير. ثم يخرج.
   التشغيل:  node_modules\.bin\electron scripts/smoke-test.js
   ================================================================== */
const { app, BrowserWindow } = require('electron');
const path = require('path');
const os = require('os');
const fs = require('fs');

const root = process.argv[process.argv.length - 1];
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wm-smoke-'));
app.setPath('userData', tmp);

app.whenReady().then(async () => {
  const win = new BrowserWindow({
    show: false,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  const errors = [];
  win.webContents.on('console-message', (e, level, message) => {
    const lvl = (e && typeof e === 'object' && 'level' in e) ? e.level : level;
    const msg = (e && typeof e === 'object' && 'message' in e) ? e.message : message;
    if (Number(lvl) >= 2) errors.push(String(msg));
  });

  try {
    await win.loadFile(path.join(root, 'src', 'index.html'));
    await new Promise(r => setTimeout(r, 3500));

    const result = await win.webContents.executeJavaScript(`(async () => {
      const out = { title: document.title, provider: null, loginShown: null, seededUsers: null };
      if (typeof DataStore !== 'undefined') out.provider = DataStore.provider;
      out.loginShown = !!document.getElementById('loginOverlay') && !document.getElementById('loginOverlay').classList.contains('hidden');

      const login = await UserService.login('admin', 'admin');
      out.loginOk = login.success;
      out.loginRole = login.success ? login.user.role : null;

      const userCount = (await UserRepository.getAll()).length;
      out.seededUsers = userCount;

      // إنشاء منتج تجريبي
      const created = await ProductService.createOrUpdate({
        name: 'منتج تجريبي', sku: 'TEST-100', category: 'فحص',
        purchasePrice: 10, sellingPrice: 15, quantity: 5, minStock: 2,
      });
      out.productCreated = created.success;

      // إضافة مخزون (داخل) ثم صرف (خارج)
      const product = created.product;
      const inMove = await MovementService.record({ productId: product.id, type: 'in', quantity: 10, note: 'فحص' });
      const outMove = await MovementService.record({ productId: product.id, type: 'out', quantity: 4, note: 'فحص' });
      out.inMoveOk = inMove.success;
      out.outMoveOk = outMove.success;
      out.finalQty = outMove.success ? outMove.product.quantity : null;

      // التقارير
      const summary = await ReportService.getSummary('', '');
      out.summaryMovements = summary.movementCount;
      out.summaryProfit = summary.profit;
      const best = await ReportService.getBestSellers('', '', 5);
      out.bestSellers = best.length;
      out.topSellerQty = best.length ? best[0].qty : 0;

      // مستخدم جديد (صلاحيات)
      const newUser = await UserService.createUser({ username: 'test', password: '1234', role: 'employee', fullName: 'فحص' }, login.user);
      out.newUserOk = newUser.success;
      out.canEmployeeSeeReports = UserService.canAccessView('employee', 'reports');
      out.canAdminSeeReports = UserService.canAccessView('admin', 'reports');

      // مورد/عميل
      const supplier = await SupplierService.createOrUpdate({ name: 'مورد تجريبي', phone: '123' });
      const customer = await CustomerService.createOrUpdate({ name: 'عميل تجريبي', phone: '456' });
      out.partiesOk = supplier.success && customer.success;

      // جاهزية الباركود والتصدير
      out.hasJsBarcode = typeof JsBarcode === 'function';
      out.hasXLSX = typeof XLSX !== 'undefined';
      const svg = BarcodeUI.makeSvg('TEST-100');
      out.barcodeGenerated = !!svg.querySelector('rect, path');

      return out;
    })()`);

    console.log('SMOKE_RESULT ' + JSON.stringify(result, null, 2));

    // فحص طبقة الواجهة: تشغيل الغلاف ثم التحقق من العروض
    const uiCheck = await win.webContents.executeJavaScript(`(async () => {
      const user = await UserService.currentUser();
      UI.initShell(user);
      await new Promise(r => setTimeout(r, 800));
      const out = {};

      // الشريط الجانبي حسب الدور
      const reportsNav = document.querySelector('.nav-item[data-view="reports"]');
      const usersNav = document.querySelector('.nav-item[data-view="users"]');
      out.adminSeesReportsNav = reportsNav.style.display !== 'none';
      out.adminSeesUsersNav = usersNav.style.display !== 'none';

      // جدول المنتجات يُرسم
      out.productRows = document.querySelectorAll('#productsTableBody tr').length;
      out.dashboardKpis = document.querySelectorAll('#view-dashboard .kpi-value').length;

      // الانتقال للتقارير واختبار الرسم
      UI.navigate('reports');
      await new Promise(r => setTimeout(r, 500));
      out.reportKpis = document.querySelectorAll('#repKpis .kpi-card').length;
      out.bestSellersRows = document.querySelectorAll('#repBestSellers tr').length;
      out.movementsRows = document.querySelectorAll('#repMovements tr').length;

      // التقارير محمية من موظف المخزن
      const empLogin = await UserService.login('employee', 'employee');
      out.empLoginOk = empLogin.success;
      UI.initShell(empLogin.user);
      UI.navigate('reports');
      out.employeeBlockedFromReports = !document.getElementById('view-reports').classList.contains('active');
      out.employeeActiveView = UI.state.currentView;
      out.employeeSeesReportsNav = reportsNav.style.display !== 'none';
      out.employeeSeesStockNav = document.querySelector('.nav-item[data-view="stockIn"]').style.display !== 'none';

      return out;
    })()`);
    console.log('UI_RESULT ' + JSON.stringify(uiCheck));

    // إعادة تحميل الصفحة للتأكد من بقاء الجلسة والبيانات في IndexedDB
    await win.webContents.executeJavaScript('location.reload(); true');
    await new Promise(r => setTimeout(r, 3000));
    const persist = await win.webContents.executeJavaScript(`(async () => {
      const user = await UserService.restoreSession();
      const products = await ProductRepository.getAll();
      return {
        sessionRestored: !!user,
        sessionUser: user ? user.username : null,
        productsPersisted: products.length,
      };
    })()`);
    console.log('PERSIST_RESULT ' + JSON.stringify(persist));
  } catch (err) {
    console.error('SMOKE_ERROR ' + err.message);
  }

  console.log('CONSOLE_ERRORS ' + JSON.stringify(errors));
  app.exit(0);
});
