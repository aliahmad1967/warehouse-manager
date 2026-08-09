/* ==================================================================
   UI — تسجيل الدخول / الجلسة / تغيير كلمة المرور / تسجيل الخروج
   ================================================================== */
const Auth = {
  bind() {
    document.getElementById('formLogin').addEventListener('submit', async (e) => {
      e.preventDefault();
      const username = document.getElementById('loginUsername').value.trim();
      const password = document.getElementById('loginPassword').value;
      const btn = document.getElementById('loginSubmit');
      btn.disabled = true;
      const result = await UserService.login(username, password);
      btn.disabled = false;
      if (!result.success) {
        document.getElementById('loginError').textContent = result.error;
        document.getElementById('loginPassword').value = '';
        return;
      }
      this.hideLogin();
      UI.initShell(result.user);
      UI.showToast(`مرحبًا بك، ${result.user.fullName || result.user.username}`, 'success');
    });

    // قائمة المستخدم (تغيير كلمة المرور / خروج)
    document.getElementById('userChip').addEventListener('click', () => {
      document.getElementById('userChip').classList.toggle('open');
    });
    document.addEventListener('click', (e) => {
      if (!e.target.closest('#userChip')) document.getElementById('userChip').classList.remove('open');
    });
    document.getElementById('btnChangePassword').addEventListener('click', () => this.openPasswordModal());
    document.getElementById('btnLogout').addEventListener('click', () => this.logout());

    // نافذة تغيير كلمة المرور
    const overlay = document.getElementById('passwordModalOverlay');
    document.getElementById('passwordModalClose').addEventListener('click', () => this.closePasswordModal());
    document.getElementById('btnCancelPassword').addEventListener('click', () => this.closePasswordModal());
    overlay.addEventListener('click', (e) => { if (e.target === overlay) this.closePasswordModal(); });
    document.getElementById('btnSavePassword').addEventListener('click', async () => {
      const session = UserService.currentSession();
      if (!session) return;
      const result = await UserService.changePassword(
        session.userId,
        document.getElementById('oldPassword').value,
        document.getElementById('newPassword').value
      );
      if (!result.success) {
        document.getElementById('pwError').textContent = result.error;
        return;
      }
      this.closePasswordModal();
      UI.showToast('تم تغيير كلمة المرور بنجاح', 'success');
    });
  },

  showLogin() {
    document.getElementById('loginOverlay').classList.remove('hidden');
    document.getElementById('loginError').textContent = '';
  },

  hideLogin() {
    document.getElementById('loginOverlay').classList.add('hidden');
  },

  openPasswordModal() {
    document.getElementById('pwError').textContent = '';
    document.getElementById('oldPassword').value = '';
    document.getElementById('newPassword').value = '';
    document.getElementById('passwordModalOverlay').classList.add('active');
  },

  closePasswordModal() {
    document.getElementById('passwordModalOverlay').classList.remove('active');
  },

  async logout() {
    if (!confirm('هل أنت متأكد من تسجيل الخروج؟')) return;
    await UserService.logout();
    UI.teardownShell();
    this.showLogin();
    document.getElementById('loginUsername').focus();
  },
};
