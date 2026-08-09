/* ==================================================================
   UI — إدارة المستخدمين والصلاحيات (المدير فقط)
   ================================================================== */
Views.users = {
  editingId: null,

  bind() {
    document.getElementById('btnAddUser').addEventListener('click', () => this.openModal(null));
    document.getElementById('userModalClose').addEventListener('click', () => this.closeModal());
    document.getElementById('btnCancelUser').addEventListener('click', () => this.closeModal());
    document.getElementById('userModalOverlay').addEventListener('click', (e) => {
      if (e.target === document.getElementById('userModalOverlay')) this.closeModal();
    });
    document.getElementById('btnSaveUser').addEventListener('click', () => this.save());

    document.getElementById('usersTableBody').addEventListener('click', async (e) => {
      const btn = e.target.closest('button[data-act]');
      if (!btn) return;
      const id = btn.dataset.id;
      const user = await UserRepository.getById(id);
      if (!user) return;
      if (btn.dataset.act === 'edit') {
        this.openModal(user);
      } else if (btn.dataset.act === 'resetpw') {
        const newPassword = prompt(`كلمة مرور جديدة للمستخدم "${user.username}":`, '');
        if (newPassword && newPassword.trim()) {
          const result = await UserService.changePassword(id, '', newPassword.trim());
          if (result.success) UI.showToast('تمت إعادة تعيين كلمة المرور', 'success');
          else UI.showToast(result.error, 'danger');
        }
      } else if (btn.dataset.act === 'delete') {
        const session = UserService.currentSession();
        if (session && session.userId === id) { UI.showToast('لا يمكن حذف الحساب المستخدم حاليًا', 'warning'); return; }
        if (confirm(`هل أنت متأكد من حذف المستخدم "${user.username}"؟`)) {
          const result = await UserService.removeUser(id, await UserService.currentUser());
          if (result.success) { UI.showToast('تم حذف المستخدم', 'warning'); this.render(); }
          else UI.showToast(result.error, 'danger');
        }
      }
    });
  },

  openModal(user) {
    this.editingId = user ? user.id : null;
    document.getElementById('userModalTitle').textContent = user ? `تعديل المستخدم — ${user.username}` : 'مستخدم جديد';
    document.getElementById('userId').value = user ? user.id : '';
    document.getElementById('userUsername').value = user ? user.username : '';
    document.getElementById('userUsername').disabled = !!user;
    document.getElementById('userFullName').value = user ? user.fullName : '';
    document.getElementById('userRole').value = user ? user.role : 'employee';
    document.getElementById('userPassword').value = '';
    document.getElementById('userPassword').required = !user;
    document.getElementById('userPassword').placeholder = user ? 'اتركه فارغًا للإبقاء على الحالية' : '';
    document.getElementById('userActive').checked = user ? user.active !== false : true;
    ['err-userUsername', 'err-userPassword'].forEach(id => document.getElementById(id).textContent = '');
    document.getElementById('userModalOverlay').classList.add('active');
  },

  closeModal() {
    document.getElementById('userModalOverlay').classList.remove('active');
  },

  async save() {
    const currentUser = await UserService.currentUser();
    const editing = !!this.editingId;
    const data = {
      username: document.getElementById('userUsername').value,
      fullName: document.getElementById('userFullName').value,
      role: document.getElementById('userRole').value,
      password: document.getElementById('userPassword').value,
      active: document.getElementById('userActive').checked,
    };
    let result;
    if (editing) {
      result = await UserService.updateUser(this.editingId, data, currentUser);
    } else {
      result = await UserService.createUser(data, currentUser);
    }
    if (!result.success) {
      document.getElementById('err-userUsername').textContent = result.errors.username || '';
      document.getElementById('err-userPassword').textContent = result.errors.password || '';
      UI.showToast(result.errors._global || 'تعذّر الحفظ', 'danger');
      return;
    }
    this.closeModal();
    UI.showToast(editing ? 'تم تحديث المستخدم' : 'تمت إضافة المستخدم', 'success');
    this.render();
  },

  async render() {
    const users = await UserService.listUsers();
    const session = UserService.currentSession();
    const tbody = document.getElementById('usersTableBody');
    document.getElementById('usersCountHint').textContent = `${formatNumber(users.length)} مستخدم`;

    tbody.innerHTML = users.map(u => {
      const isSelf = session && session.userId === u.id;
      return `
      <tr>
        <td><strong>${u.username}</strong>${isSelf ? ' <span class="badge cat">أنت</span>' : ''}</td>
        <td>${u.fullName || '—'}</td>
        <td><span class="badge role-${u.role}">${ROLES[u.role] || u.role}</span></td>
        <td>${u.active === false ? '<span class="badge low">معطّل</span>' : '<span class="badge ok">نشط</span>'}</td>
        <td class="num">${u.lastLoginAt ? formatDate(u.lastLoginAt) : '—'}</td>
        <td>
          <div class="row-actions">
            <button class="btn btn-ghost btn-sm" data-act="edit" data-id="${u.id}">تعديل</button>
            <button class="btn btn-ghost btn-sm" data-act="resetpw" data-id="${u.id}" title="إعادة تعيين كلمة المرور">🔑</button>
            <button class="btn btn-danger btn-sm" data-act="delete" data-id="${u.id}" ${isSelf ? 'disabled' : ''}>حذف</button>
          </div>
        </td>
      </tr>`;
    }).join('');
  },
};
