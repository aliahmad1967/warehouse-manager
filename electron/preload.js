/* ==================================================================
   Electron — Preload (جسر آمن بين الصفحة والعملية الرئيسية)
   يفضح الحد الأدنى فقط من المعلومات.
   ================================================================== */
const { contextBridge } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  isElectron: true,
  versions: {
    electron: process.versions.electron,
    chrome: process.versions.chrome,
    node: process.versions.node,
  },
  platform: process.platform,
});
