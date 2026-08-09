/* ==================================================================
   UI — الموردون والعملاء (عرض مشترك بنفس النمط)
   ================================================================== */
Views.parties = {
  kind: 'suppliers', // 'suppliers' | 'customers'
  editingId: null,

  service() {
    return this.kind === 'suppliers' ? SupplierService : CustomerService;
  },

  get tableId() { return this.kind === 'suppliers' ? 'suppliersTableBody' : 'customersTableBody'; },
  get countId() { return this.kind === 'suppliers' ? 'suppliersCountHint' : 'customersCountHint'; },
  get icon() { return this.kind === 'suppliers' ? '🏭' : '👥'; },

  bind() {
    document.getElementById('btnAddSupplier').addEventListener('click', () => this.openModal(null, 'suppliers'));
    document.getElementById('btnAddCustomer').addEventListener('click', () => this.openModal(null, 'customers'));

    const close = document.getElementById('partyModalClose');
    close.addEventListener('click', () => this.closeModal());
    document.getElementById('btnCancelParty').addEventListener('click', () => this.closeModal());
    document.getElementById('partyModalOverlay').addEventListener('click', (e) => {
      if (e.target === document.getElementById('partyModalOverlay')) this.closeModal();
    });
    document.getElementById('btnSaveParty').addEventListener('click', () => this.save());

    // تفويض أحداث الجدولين معًا (كل جدول بحسابه)
    const bindTable = (tableId, kind) => {
      document.getElementById(tableId).addEventListener('click', async (e) => {
        const btn = e.target.closest('button[data-act]');
        if (!btn) return;
        const service = kind === 'suppliers' ? SupplierService : CustomerService;
        const party = await service.repository.getById(btn.dataset.id);
        if (!party) return;
        if (btn.dataset.act === 'edit') {
          this.openModal(party, kind);
        } else if (btn.dataset.act === 'delete') {
          if (confirm(`هل أنت متأكد من حذف ${kind === 'suppliers' ? 'المورد' : 'العميل'} "${party.name}"؟`)) {
            await service.remove(btn.dataset.id);
            UI.showToast('تم الحذف', 'warning');
            UI.refreshAll();
          }
        }
      });
    };
    bindTable('suppliersTableBody', 'suppliers');
    bindTable('customersTableBody', 'customers');
  },

  openModal(party, kind) {
    this.kind = kind || this.kind;
    this.editingId = party ? party.id : null;
    document.getElementById('partyModalTitle').textContent =
      `${this.kind === 'suppliers' ? 'مورد' : 'عميل'} ${party ? 'تعديل' : 'جديد'}`;
    document.getElementById('partyId').value = party ? party.id : '';
    document.getElementById('partyName').value = party ? party.name : '';
    document.getElementById('partyPhone').value = party ? party.phone : '';
    document.getElementById('partyEmail').value = party ? party.email : '';
    document.getElementById('partyTaxNo').value = party ? party.taxNo : '';
    document.getElementById('partyAddress').value = party ? party.address : '';
    document.getElementById('partyNotes').value = party ? party.notes : '';
    document.getElementById('err-partyName').textContent = '';
    document.getElementById('partyModalOverlay').classList.add('active');
    document.getElementById('partyName').focus();
  },

  closeModal() {
    document.getElementById('partyModalOverlay').classList.remove('active');
  },

  async save() {
    const data = {
      name: document.getElementById('partyName').value,
      phone: document.getElementById('partyPhone').value,
      email: document.getElementById('partyEmail').value,
      taxNo: document.getElementById('partyTaxNo').value,
      address: document.getElementById('partyAddress').value,
      notes: document.getElementById('partyNotes').value,
    };
    const result = await this.service().createOrUpdate(data, this.editingId);
    if (!result.success) {
      document.getElementById('err-partyName').textContent = result.errors.name || '';
      return;
    }
    this.closeModal();
    UI.showToast(this.editingId ? 'تم التحديث بنجاح' : 'تمت الإضافة بنجاح', 'success');
    UI.refreshAll();
  },

  async render() {
    const parties = await this.service().list();
    document.getElementById(this.countId).textContent = `${formatNumber(parties.length)} ${this.kind === 'suppliers' ? 'مورد' : 'عميل'}`;
    const tbody = document.getElementById(this.tableId);

    if (!parties.length) {
      tbody.innerHTML = `<tr><td colspan="6">${UI.emptyStateHTML(this.icon, `لا توجد ${this.kind === 'suppliers' ? 'موردون' : 'عملاء'} بعد`, `أضف أول ${this.kind === 'suppliers' ? 'مورد' : 'عميل'} لربطه بعمليات المخزون`)}</td></tr>`;
      return;
    }

    const isSup = this.kind === 'suppliers';
    tbody.innerHTML = parties.map(p => {
      const badge = `<span class="party-badge ${isSup ? 'sup' : 'cus'}">${isSup ? '🏭' : '👤'}</span>`;
      const col1 = isSup ? (p.taxNo || '—') : (p.address || '—');
      return `
      <tr>
        <td><div class="party-name">${badge}<div><strong>${p.name}</strong><small>${p.phone || p.email || 'لا يوجد تواصل'}</small></div></div></td>
        <td class="num">${p.phone || '—'}</td>
        <td>${p.email || '—'}</td>
        <td>${col1}</td>
        <td style="max-width:180px;">${p.notes || '—'}</td>
        <td>
          <div class="row-actions">
            <button class="btn btn-ghost btn-sm" data-act="edit" data-id="${p.id}">تعديل</button>
            <button class="btn btn-danger btn-sm" data-act="delete" data-id="${p.id}">حذف</button>
          </div>
        </td>
      </tr>`;
    }).join('');
  },
};
