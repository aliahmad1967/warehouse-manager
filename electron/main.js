/* ==================================================================
   Electron — العملية الرئيسية
   نافذة التطبيق، حفظ محلي دائم (IndexedDB في userData)،
   أذونات الكاميرا لمسح الباركود.
   ================================================================== */
const { app, BrowserWindow, Menu, shell } = require('electron');
const path = require('path');

let mainWindow = null;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 960,
    minHeight: 620,
    title: 'إدارة المخازن',
    icon: path.join(__dirname, '..', 'assets', 'icon.png'),
    backgroundColor: '#0b1f2e',
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      spellcheck: false,
    },
  });

  // إظهار النافذة بعد أن تصبح جاهزة (تجنّب وميض أبيض)
  mainWindow.once('ready-to-show', () => mainWindow.show());

  mainWindow.loadFile(path.join(__dirname, '..', 'src', 'index.html'));

  // السماح بالكاميرا (مسح الباركود) — يُرفض أي طلب آخر افتراضيًا
  mainWindow.webContents.session.setPermissionRequestHandler((webContents, permission, callback) => {
    const allowed = ['media', 'camera', 'microphone'];
    callback(allowed.includes(permission));
  });

  // فتح الروابط الخارجية في المتصفح النظامي
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http:') || url.startsWith('https:')) {
      shell.openExternal(url);
      return { action: 'deny' };
    }
    return { action: 'allow' };
  });

  mainWindow.on('closed', () => { mainWindow = null; });
}

app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
