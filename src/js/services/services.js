/* ==================================================================
   طبقة الخدمات (Services) — منطق العمل والتحقق من الصحة
   ----------------------------------------------------------------
   ProductService / MovementService: نفس السلوك السابق تمامًا، مع
   إضافة اختيارية (غير مكسورة) لربط المورد/العميل بالحركة ولقطة
   أسعار لحظة التسجيل لضمان دقة التقارير لاحقًا.
   الجديد: UserService (مستخدمون + صلاحيات) + PartyService (موردون/عملاء).
================================================================== */

/* ---------------------------------------------------------------
   أدوات مساعدة عامة
   --------------------------------------------------------------- */
function generateId(prefix) {
  return `${prefix}_${Date.now()}_${Math.floor(Math.random() * 10000)}`;
}

function todayISO() {
  return new Date().toISOString().slice(0, 10);
}

function formatNumber(value) {
  return new Intl.NumberFormat('ar-EG').format(Number(value) || 0);
}

function formatDate(isoDate) {
  if (!isoDate) return '—';
  const d = new Date(isoDate);
  return d.toLocaleDateString('ar-EG', { year: 'numeric', month: 'short', day: 'numeric' });
}

/* ---------------------------------------------------------------
   ProductService — منطق عمل المنتجات (كما كان)
   --------------------------------------------------------------- */
const ProductService = {
  async list() {
    return ProductRepository.getAll();
  },

  async search(query) {
    const all = await this.list();
    const q = (query || '').trim().toLowerCase();
    if (!q) return all;
    return all.filter(p =>
      p.name.toLowerCase().includes(q) ||
      p.sku.toLowerCase().includes(q) ||
      (p.category || '').toLowerCase().includes(q)
    );
  },

  validate(productData, existingProducts, editingId) {
    const errors = {};
    if (!productData.name || !productData.name.trim()) {
      errors.name = 'اسم المنتج مطلوب';
    }
    if (!productData.sku || !productData.sku.trim()) {
      errors.sku = 'كود المنتج مطلوب';
    } else {
      const duplicate = existingProducts.find(
        p => p.sku.toLowerCase() === productData.sku.trim().toLowerCase() && p.id !== editingId
      );
      if (duplicate) errors.sku = 'هذا الكود مستخدم من قبل';
    }
    if (productData.purchasePrice < 0) errors.purchasePrice = 'قيمة غير صحيحة';
    if (productData.sellingPrice < 0) errors.sellingPrice = 'قيمة غير صحيحة';
    if (productData.quantity < 0) errors.quantity = 'قيمة غير صحيحة';
    if (productData.minStock < 0) errors.minStock = 'قيمة غير صحيحة';
    return errors;
  },

  async createOrUpdate(productData, editingId) {
    const all = await ProductRepository.getAll();
    const errors = this.validate(productData, all, editingId);
    if (Object.keys(errors).length > 0) {
      return { success: false, errors };
    }

    const now = new Date().toISOString();
    const product = {
      id: editingId || generateId('prod'),
      name: productData.name.trim(),
      sku: productData.sku.trim(),
      category: (productData.category || '').trim(),
      purchasePrice: Number(productData.purchasePrice),
      sellingPrice: Number(productData.sellingPrice),
      quantity: Number(productData.quantity),
      minStock: Number(productData.minStock),
      createdAt: editingId ? (await ProductRepository.getById(editingId))?.createdAt || now : now,
      updatedAt: now,
    };

    await ProductRepository.save(product);
    return { success: true, product };
  },

  async remove(id) {
    await ProductRepository.remove(id);
  },

  isLowStock(product) {
    return Number(product.quantity) <= Number(product.minStock);
  },

  async getLowStockList() {
    const all = await this.list();
    return all.filter(p => this.isLowStock(p));
  },

  async getStats() {
    const all = await this.list();
    const totalProducts = all.length;
    const totalQuantity = all.reduce((sum, p) => sum + Number(p.quantity), 0);
    const stockValue = all.reduce((sum, p) => sum + Number(p.quantity) * Number(p.purchasePrice), 0);
    const lowStockCount = all.filter(p => this.isLowStock(p)).length;
    return { totalProducts, totalQuantity, stockValue, lowStockCount };
  },

  /** إيجاد منتج بالكود (SKU) — يستخدم عند قراءة الباركود */
  async findBySku(sku) {
    const all = await this.list();
    const q = (sku || '').trim().toLowerCase();
    return all.find(p => p.sku.toLowerCase() === q) || null;
  },
};

/* ---------------------------------------------------------------
   MovementService — حركات المخزون
   --------------------------------------------------------------- */
const MovementService = {
  async list() {
    return MovementRepository.getAll();
  },

  async recent(limit = 8) {
    const all = await this.list();
    return all.slice(0, limit);
  },

  /** الحركات الواقعة بين تاريخين (ضمنًا) */
  async getInRange(fromISO, toISO) {
    const all = await this.list();
    if (!fromISO && !toISO) return all;
    const from = fromISO ? new Date(fromISO + 'T00:00:00') : null;
    const to = toISO ? new Date(toISO + 'T23:59:59.999') : null;
    return all.filter(m => {
      const d = new Date(m.date + 'T00:00:00');
      if (from && d < from) return false;
      if (to && d > to) return false;
      return true;
    });
  },

  /**
   * يسجل حركة مخزون (إضافة أو صرف) ويحدّث كمية المنتج تبعًا لذلك.
   * type: 'in' | 'out'
   * اختياري: supplierId (للإضافة) / customerId (للصرف) — يرتبط بالحركة
   * ويُحفظ اسمه معها، مع لقطة أسعار لحظة التسجيل.
   */
  async record({ productId, type, quantity, note, date, supplierId, customerId }) {
    const product = await ProductRepository.getById(productId);
    if (!product) return { success: false, error: 'المنتج غير موجود' };

    const qty = Number(quantity);
    if (!qty || qty <= 0) return { success: false, error: 'الكمية يجب أن تكون أكبر من صفر' };

    if (type === 'out' && qty > product.quantity) {
      return { success: false, error: `الكمية المتوفرة فقط ${product.quantity}` };
    }

    const newQuantity = type === 'in' ? product.quantity + qty : product.quantity - qty;
    product.quantity = newQuantity;
    product.updatedAt = new Date().toISOString();
    await ProductRepository.save(product);

    let supplier = null, customer = null;
    if (supplierId) supplier = await SupplierRepository.getById(supplierId);
    if (customerId) customer = await CustomerRepository.getById(customerId);

    const movement = {
      id: generateId('mov'),
      productId,
      productName: product.name,
      productSku: product.sku,
      type,
      quantity: qty,
      resultingQuantity: newQuantity,
      unitCost: Number(product.purchasePrice) || 0,
      unitPrice: Number(product.sellingPrice) || 0,
      note: (note || '').trim(),
      date: date || todayISO(),
      createdAt: new Date().toISOString(),
      supplierId: supplier ? supplier.id : null,
      supplierName: supplier ? supplier.name : null,
      customerId: customer ? customer.id : null,
      customerName: customer ? customer.name : null,
      userId: UserService.currentSession() ? UserService.currentSession().userId : null,
    };
    await MovementRepository.add(movement);

    return { success: true, movement, product, wasLowStockTriggered: type === 'out' && ProductService.isLowStock(product) };
  },
};

/* ---------------------------------------------------------------
   UserService — مستخدمون وصلاحيات وجلسات
   --------------------------------------------------------------- */
const ROLES = {
  admin: 'مدير',
  employee: 'موظف مخزن',
};

const ROLE_ORDER = ['admin', 'employee'];

// صفحات التطبيق والأدوار المصرّح لها
const VIEW_PERMISSIONS = {
  dashboard: ['admin', 'employee'],
  products: ['admin', 'employee'],
  stockIn: ['admin', 'employee'],
  stockOut: ['admin', 'employee'],
  suppliers: ['admin', 'employee'],
  customers: ['admin', 'employee'],
  log: ['admin', 'employee'],
  lowStock: ['admin', 'employee'],
  reports: ['admin'],
  users: ['admin'],
};

async function hashPassword(password, salt) {
  const input = salt + ':' + password;
  if (globalThis.crypto && globalThis.crypto.subtle) {
    try {
      const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
      return 's256:' + Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
    } catch (e) { /* نكمل بالاحتياط */ }
  }
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return 'js:' + (h2 >>> 0).toString(16) + (h1 >>> 0).toString(16);
}

function generateSalt() {
  return 's' + Math.random().toString(36).slice(2, 12) + Date.now().toString(36);
}

const UserService = {
  ROLES,
  ROLE_ORDER,
  VIEW_PERMISSIONS,

  /** تهيئة: إنشاء المستخدمين الافتراضيين عند أول تشغيل */
  async seedUsers() {
    const existing = await UserRepository.getAll();
    if (existing.length > 0) return;
    const salt1 = generateSalt();
    const salt2 = generateSalt();
    const now = new Date().toISOString();
    await UserRepository.save({
      id: 'user_admin',
      username: 'admin',
      password: { salt: salt1, hash: await hashPassword('admin', salt1) },
      role: 'admin',
      fullName: 'مدير النظام',
      active: true,
      mustChangePassword: true,
      createdAt: now,
    });
    await UserRepository.save({
      id: 'user_employee',
      username: 'employee',
      password: { salt: salt2, hash: await hashPassword('employee', salt2) },
      role: 'employee',
      fullName: 'موظف المخزن',
      active: true,
      mustChangePassword: true,
      createdAt: now,
    });
  },

  canAccessView(role, view) {
    const allowed = VIEW_PERMISSIONS[view];
    if (!allowed) return false;
    return allowed.includes(role);
  },

  currentSession() {
    return AppSession._session || null;
  },

  async currentUser() {
    const session = AppSession._session;
    if (!session) return null;
    return UserRepository.getById(session.userId);
  },

  async restoreSession() {
    const session = await SessionRepository.get();
    if (!session) return null;
    const user = await UserRepository.getById(session.userId);
    if (!user || user.active === false) {
      await SessionRepository.clear();
      return null;
    }
    AppSession._session = session;
    return user;
  },

  async login(username, password) {
    const user = await UserRepository.getByUsername(username);
    if (!user || user.active === false) {
      return { success: false, error: 'اسم المستخدم أو كلمة المرور غير صحيحة' };
    }
    const hash = await hashPassword(password || '', user.password.salt);
    if (hash !== user.password.hash) {
      return { success: false, error: 'اسم المستخدم أو كلمة المرور غير صحيحة' };
    }
    const session = {
      id: 'current',
      userId: user.id,
      username: user.username,
      role: user.role,
      fullName: user.fullName,
      loginAt: new Date().toISOString(),
    };
    await SessionRepository.set(session);
    AppSession._session = session;
    user.lastLoginAt = session.loginAt;
    user.updatedAt = session.loginAt;
    await UserRepository.save(user);
    return { success: true, user, session };
  },

  async logout() {
    await SessionRepository.clear();
    AppSession._session = null;
  },

  async changePassword(userId, oldPassword, newPassword) {
    if (!newPassword || newPassword.length < 4) {
      return { success: false, error: 'كلمة المرور الجديدة يجب أن تكون 4 أحرف على الأقل' };
    }
    const user = await UserRepository.getById(userId);
    if (!user) return { success: false, error: 'المستخدم غير موجود' };
    if (oldPassword) {
      const oldHash = await hashPassword(oldPassword, user.password.salt);
      if (oldHash !== user.password.hash) {
        return { success: false, error: 'كلمة المرور الحالية غير صحيحة' };
      }
    }
    const salt = generateSalt();
    user.password = { salt, hash: await hashPassword(newPassword, salt) };
    user.mustChangePassword = false;
    user.updatedAt = new Date().toISOString();
    await UserRepository.save(user);
    return { success: true };
  },

  async createUser(data, currentUser) {
    if (!currentUser || currentUser.role !== 'admin') {
      return { success: false, errors: { _global: 'غير مصرح — هذه العملية للمدير فقط' } };
    }
    const errors = {};
    const username = (data.username || '').trim();
    if (!username) errors.username = 'اسم المستخدم مطلوب';
    else if (await UserRepository.getByUsername(username)) errors.username = 'اسم المستخدم مستخدم من قبل';
    if (!data.password || data.password.length < 4) errors.password = '4 أحرف على الأقل';
    if (!ROLES[data.role]) errors.role = 'دور غير صحيح';
    if (Object.keys(errors).length) return { success: false, errors };

    const salt = generateSalt();
    const user = {
      id: generateId('user'),
      username,
      fullName: (data.fullName || '').trim(),
      role: data.role,
      password: { salt, hash: await hashPassword(data.password, salt) },
      active: data.active !== false,
      mustChangePassword: false,
      createdAt: new Date().toISOString(),
    };
    await UserRepository.save(user);
    return { success: true, user };
  },

  async updateUser(id, data, currentUser) {
    if (!currentUser || currentUser.role !== 'admin') {
      return { success: false, errors: { _global: 'غير مصرح — هذه العملية للمدير فقط' } };
    }
    const user = await UserRepository.getById(id);
    if (!user) return { success: false, errors: { _global: 'المستخدم غير موجود' } };
    if (id === 'user_admin' && data.role !== 'admin') {
      return { success: false, errors: { _global: 'لا يمكن تغيير دور المدير الرئيسي' } };
    }
    if (data.role === 'admin' && user.role !== 'admin') {
      // التأكد من أن آخر مدير لن يُزال صلاحيته
      const admins = (await UserRepository.getAll()).filter(u => u.role === 'admin');
      if (admins.length <= 1) {
        return { success: false, errors: { _global: 'يجب أن يبقى مدير واحد على الأقل' } };
      }
    }
    user.fullName = (data.fullName || '').trim();
    user.role = data.role;
    if (data.active !== undefined) user.active = data.active;
    user.updatedAt = new Date().toISOString();
    await UserRepository.save(user);
    return { success: true, user };
  },

  async removeUser(id, currentUser) {
    if (!currentUser || currentUser.role !== 'admin') return { success: false, error: 'غير مصرح' };
    if (id === currentUser.id) return { success: false, error: 'لا يمكن حذف الحساب المستخدم حاليًا' };
    const user = await UserRepository.getById(id);
    if (!user) return { success: false, error: 'المستخدم غير موجود' };
    if (user.role === 'admin') {
      const admins = (await UserRepository.getAll()).filter(u => u.role === 'admin');
      if (admins.length <= 1) return { success: false, error: 'يجب أن يبقى مدير واحد على الأقل' };
    }
    await UserRepository.remove(id);
    return { success: true };
  },

  async listUsers() {
    const all = await UserRepository.getAll();
    return all.slice().sort((a, b) => ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role) || a.username.localeCompare(b.username));
  },
};

// جلسة التطبيق الحالية في الذاكرة (تقرأها الواجهة مباشرة)
const AppSession = { _session: null };

/* ---------------------------------------------------------------
   PartyService — الموردون والعملاء (بنفس نمط ProductService)
   --------------------------------------------------------------- */
function createPartyService(repository, { idPrefix, title }) {
  return {
    repository,
    title,
    async list() {
      return repository.getAll();
    },
    async search(query) {
      const all = await this.list();
      const q = (query || '').trim().toLowerCase();
      if (!q) return all;
      return all.filter(p =>
        [p.name, p.phone, p.email, p.taxNo, p.city, p.address, p.notes]
          .some(v => (v || '').toLowerCase().includes(q))
      );
    },
    validate(data, existing, editingId) {
      const errors = {};
      if (!data.name || !data.name.trim()) errors.name = 'الاسم مطلوب';
      return errors;
    },
    async createOrUpdate(data, editingId) {
      const all = await repository.getAll();
      const errors = this.validate(data, all, editingId);
      if (Object.keys(errors).length > 0) return { success: false, errors };
      const now = new Date().toISOString();
      const party = {
        id: editingId || generateId(idPrefix),
        name: data.name.trim(),
        phone: (data.phone || '').trim(),
        email: (data.email || '').trim(),
        taxNo: (data.taxNo || '').trim(),
        address: (data.address || '').trim(),
        notes: (data.notes || '').trim(),
        createdAt: editingId ? (await repository.getById(editingId))?.createdAt || now : now,
        updatedAt: now,
      };
      await repository.save(party);
      return { success: true, party };
    },
    async remove(id) {
      await repository.remove(id);
    },
  };
}

const SupplierService = createPartyService(SupplierRepository, { idPrefix: 'sup', title: 'المورد' });
const CustomerService = createPartyService(CustomerRepository, { idPrefix: 'cus', title: 'العميل' });
