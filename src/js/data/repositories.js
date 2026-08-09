/* ==================================================================
   طبقة المستودعات (Repositories)
   ----------------------------------------------------------------
   وصول مباشر للبيانات الخام دون أي منطق عمل — كل عملية عبر DataStore.
   ProductRepository / MovementRepository لم يتغيرا عن الإصدار السابق
   (نفس الدوال ونفس المفاتيح) — الاستبدال تم في DataStore فقط.
   الجديد: UserRepository + موردون/عملاء عبر مُولّد PartyRepository
   + SessionRepository لحفظ جلسة تسجيل الدخول الحالية.
================================================================== */

const ProductRepository = {
  async getAll() {
    return DataStore.readCollection(DataStore.KEYS.products);
  },
  async getById(id) {
    const all = await this.getAll();
    return all.find(p => p.id === id) || null;
  },
  async save(product) {
    const all = await this.getAll();
    const index = all.findIndex(p => p.id === product.id);
    if (index >= 0) all[index] = product; else all.push(product);
    await DataStore.writeCollection(DataStore.KEYS.products, all);
    return product;
  },
  async remove(id) {
    const all = await this.getAll();
    const filtered = all.filter(p => p.id !== id);
    await DataStore.writeCollection(DataStore.KEYS.products, filtered);
  },
};

const MovementRepository = {
  async getAll() {
    return DataStore.readCollection(DataStore.KEYS.movements);
  },
  async add(movement) {
    const all = await this.getAll();
    all.unshift(movement); // الأحدث أولًا
    await DataStore.writeCollection(DataStore.KEYS.movements, all);
    return movement;
  },
};

const UserRepository = {
  async getAll() {
    return DataStore.readCollection(DataStore.KEYS.users);
  },
  async getById(id) {
    const all = await this.getAll();
    return all.find(u => u.id === id) || null;
  },
  async getByUsername(username) {
    const all = await this.getAll();
    const q = (username || '').trim().toLowerCase();
    return all.find(u => u.username.toLowerCase() === q) || null;
  },
  async save(user) {
    const all = await this.getAll();
    const index = all.findIndex(u => u.id === user.id);
    if (index >= 0) all[index] = user; else all.push(user);
    await DataStore.writeCollection(DataStore.KEYS.users, all);
    return user;
  },
  async remove(id) {
    const all = await this.getAll();
    const filtered = all.filter(u => u.id !== id);
    await DataStore.writeCollection(DataStore.KEYS.users, filtered);
  },
};

/* ---------------------------------------------------------------
   مُولّد مستودعات الطرف الثالث (الموردون / العملاء)
   بنفس نمط ProductRepository تمامًا — يُنشأ مستودع لكل كيان.
   --------------------------------------------------------------- */
function createPartyRepository(collectionKey) {
  return {
    collectionKey,
    async getAll() {
      return DataStore.readCollection(collectionKey);
    },
    async getById(id) {
      const all = await this.getAll();
      return all.find(p => p.id === id) || null;
    },
    async save(party) {
      const all = await this.getAll();
      const index = all.findIndex(p => p.id === party.id);
      if (index >= 0) all[index] = party; else all.push(party);
      await DataStore.writeCollection(collectionKey, all);
      return party;
    },
    async remove(id) {
      const all = await this.getAll();
      const filtered = all.filter(p => p.id !== id);
      await DataStore.writeCollection(collectionKey, filtered);
    },
  };
}

const SupplierRepository = createPartyRepository(DataStore.KEYS.suppliers);
const CustomerRepository = createPartyRepository(DataStore.KEYS.customers);

const SessionRepository = {
  async get() {
    const all = await DataStore.readCollection(DataStore.KEYS.session);
    return all.find(s => s.id === 'current') || null;
  },
  async set(session) {
    const record = Object.assign({ id: 'current' }, session);
    const all = [record];
    await DataStore.writeCollection(DataStore.KEYS.session, all);
    return record;
  },
  async clear() {
    await DataStore.writeCollection(DataStore.KEYS.session, []);
  },
};
