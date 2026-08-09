/* فحص صحة صياغة كل ملفات JavaScript الخاصة بالتطبيق */
const { execSync } = require('child_process');
const path = require('path');

const root = path.join(__dirname, '..');
const files = [
  'src/js/data/datastore.js',
  'src/js/data/repositories.js',
  'src/js/services/services.js',
  'src/js/services/reports.js',
  'src/js/ui/views/dashboard.js',
  'src/js/ui/views/products.js',
  'src/js/ui/views/stock.js',
  'src/js/ui/views/parties.js',
  'src/js/ui/views/log.js',
  'src/js/ui/views/lowstock.js',
  'src/js/ui/views/reports.js',
  'src/js/ui/views/users.js',
  'src/js/ui/barcode.js',
  'src/js/ui/auth.js',
  'src/js/ui/app.js',
  'electron/main.js',
  'electron/preload.js',
];

let failed = 0;
for (const f of files) {
  const abs = path.join(root, f);
  if (!require('fs').existsSync(abs)) {
    console.error('MISSING', f);
    failed++;
    continue;
  }
  try {
    execSync(`node --check "${abs}"`, { stdio: 'pipe', encoding: 'utf8' });
    console.log('OK   ', f);
  } catch (e) {
    failed++;
    console.error('FAIL ', f);
    const msg = (e.stdout && e.stdout.toString()) || (e.stderr && e.stderr.toString()) || e.message;
    console.error(String(msg).trim());
  }
}

if (failed) {
  console.error(`\n${failed} file(s) failed syntax check.`);
  process.exit(1);
}
console.log('\nAll JavaScript files passed syntax check.');
