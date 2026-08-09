/* ==================================================================
   طبقة التخزين (DataStore)
   ----------------------------------------------------------------
   تمت إعادة كتابتها للاعتماد على IndexedDB (خطوة وسيطة قبل RealmDB)
   دون أي تغيير في واجهة الاستخدام نفسها:
     DataStore.KEYS.*
     DataStore.readCollection(key)
     DataStore.writeCollection(key, data)
   الطبقات الأعلى (Repositories / Services) لا تتأثر بأي شكل.
   ----------------------------------------------------------------
   - كل دالة Async بالتصميم (نفس العقد القديم) حتى يكون استبدال
     الخلفية بـ RealmDB / API لاحقًا مجرد تبادل ملف.
   - يوجد احتياط تلقائي للذاكرة + LocalStorage إن لم يتوفر IndexedDB.
   - ترحيل تلقائي لمرة واحدة لأي بيانات قديمة كانت محفوظة في
     LocalStorage من الإصدارات السابقة.
================================================================== */
const DataStore = (() => {
  const DB_NAME = 'wm_db';
  const DB_VERSION = 1;

  // أسماء المجموعات — نفس المفاتيح القديمة حتى لا تتغير الـ Repositories
  const KEYS = {
    products: 'wm_products',
    movements: 'wm_movements',
    users: 'wm_users',
    suppliers: 'wm_suppliers',
    customers: 'wm_customers',
    session: 'wm_session',
    settings: 'wm_settings',
  };

  const LEGACY_LOCALSTORAGE_KEYS = ['wm_products', 'wm_movements'];

  /* ---------------------------------------------------------------
     فتح قاعدة البيانات (مع كاش)
     --------------------------------------------------------------- */
  let _dbPromise = null;

  function openDB() {
    if (_dbPromise) return _dbPromise;
    _dbPromise = new Promise((resolve, reject) => {
      if (typeof indexedDB === 'undefined') {
        reject(new Error('IndexedDB غير مدعوم'));
        return;
      }
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        Object.values(KEYS).forEach(key => {
          if (!db.objectStoreNames.contains(key)) {
            db.createObjectStore(key, { keyPath: 'id' });
          }
        });
      };
      request.onsuccess = async () => {
        const db = request.result;
        db.onversionchange = () => { db.close(); };
        try { await migrateFromLegacy(db); } catch (e) { /* تجاهل أخطاء الترحيل */ }
        resolve(db);
      };
      request.onerror = () => {
        _dbPromise = null;
        reject(request.error || new Error('فشل فتح IndexedDB'));
      };
    });
    return _dbPromise;
  }

  /* ---------------------------------------------------------------
     ترحيل بيانات إصدار LocalStorage القديم مرة واحدة
     --------------------------------------------------------------- */
  async function migrateFromLegacy(db) {
    if (typeof localStorage === 'undefined') return;
    for (const key of LEGACY_LOCALSTORAGE_KEYS) {
      const raw = localStorage.getItem(key);
      if (!raw) continue;
      const tx = db.transaction(key, 'readonly');
      const req = tx.objectStore(key).count();
      const count = await new Promise(resolve => {
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(-1);
      });
      if (count > 0) continue; // القاعدة ممتلئة بالفعل
      let records = [];
      try { records = JSON.parse(raw); } catch (e) { continue; }
      if (!Array.isArray(records) || records.length === 0) continue;
      await writeCollectionRaw(db, key, records);
      localStorage.removeItem(key);
    }
  }

  /* ---------------------------------------------------------------
     عمليات قراءة/كتابة مباشرة عبر IndexedDB
     --------------------------------------------------------------- */
  function txComplete(transaction) {
    return new Promise((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error || new Error('abort'));
    });
  }

  async function readCollectionRaw(db, key) {
    const tx = db.transaction(key, 'readonly');
    const req = tx.objectStore(key).getAll();
    const records = await new Promise((resolve, reject) => {
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
    return records;
  }

  async function writeCollectionRaw(db, key, data) {
    const tx = db.transaction(key, 'readwrite');
    const store = tx.objectStore(key);
    store.clear();
    (data || []).forEach(rec => store.put(rec));
    await txComplete(tx);
    return data;
  }

  /* ---------------------------------------------------------------
     الاحتياط: تخزين في الذاكرة + LocalStorage إن لم يتوفر IndexedDB
     --------------------------------------------------------------- */
  const memoryStore = (() => {
    const cache = new Map();
    function loadAll() {
      if (typeof localStorage === 'undefined') return;
      Object.values(KEYS).forEach(key => {
        try {
          const raw = localStorage.getItem('mem_' + key);
          cache.set(key, raw ? JSON.parse(raw) : []);
        } catch (e) { cache.set(key, []); }
      });
    }
    function persist(key) {
      if (typeof localStorage === 'undefined') return;
      try { localStorage.setItem('mem_' + key, JSON.stringify(cache.get(key) || [])); } catch (e) {}
    }
    loadAll();
    return {
      provider: 'memory',
      async read(key) { return (cache.get(key) || []).slice(); },
      async write(key, data) {
        cache.set(key, (data || []).slice());
        persist(key);
        return data;
      },
    };
  })();

  /* ---------------------------------------------------------------
     الواجهة العامة (نفس العقد القديم تمامًا)
     --------------------------------------------------------------- */
  return {
    KEYS,
    provider: 'indexeddb', // يُحدَّث تلقائيًا حسب المتاح

    async readCollection(key) {
      try {
        const db = await openDB();
        const records = await readCollectionRaw(db, key);
        this.provider = 'indexeddb';
        return records;
      } catch (e) {
        this.provider = 'memory';
        return memoryStore.read(key);
      }
    },

    async writeCollection(key, data) {
      try {
        const db = await openDB();
        const result = await writeCollectionRaw(db, key, data);
        this.provider = 'indexeddb';
        return result;
      } catch (e) {
        this.provider = 'memory';
        return memoryStore.write(key, data);
      }
    },

    /** إعادة فتح القاعدة (تُستخدم عند الحاجة فقط) */
    reset() {
      _dbPromise = null;
    },
  };
})();
