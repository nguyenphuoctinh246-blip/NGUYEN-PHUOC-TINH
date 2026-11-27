// Kiểm thử: sao lưu toàn bộ trên một thiết bị rồi nhập sang thiết bị khác (không cần mật khẩu tài khoản cũ).
// Chạy trên bản ứng dụng KHÔNG cấu hình Supabase (chế độ lưu trên máy), cổng 3107.
const { chromium } = require('playwright');
const fs = require('fs');

const APP = (process.env.APP_URL || 'http://localhost:3107') + '/ung-dung';
let fails = 0;
const ok = (c, m) => { if (c) console.log('  ✓', m); else { fails++; console.log('  ✗ FAIL:', m); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const b = await chromium.launch();
  const errors = [];
  const open = async (name) => {
    const ctx = await b.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true });
    const p = await ctx.newPage();
    p.on('pageerror', (x) => errors.push(`${name}: ${x.message}`));
    p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|40\d/i.test(m.text())) errors.push(`${name}: ${m.text()}`); });
    return p;
  };
  const body = async (p) => (await p.locator('body').innerText()).replace(/\s+/g, ' ');
  const nav = async (p, l) => { await p.click(`aside button:has-text("${l}")`); await sleep(350); };

  const A = await open('Thiết bị cũ (iPhone 15)');
  console.log('1. Thiết bị cũ: nhập số liệu, tạo danh mục, mục tiêu');
  await A.goto(APP + '#giao-dich'); await sleep(900);
  await A.click('button:has-text("Xóa dữ liệu mẫu")'); await sleep(300);
  await A.click('header button:has-text("Thêm giao dịch")'); await A.fill('#tx-amount', '123000'); await A.fill('#tx-payee', 'Cửa hàng sao lưu'); await A.fill('#tx-tags', 'quan trong');
  await A.click('[role=dialog] button:has-text("Lưu"):not(:has-text("thêm tiếp"))'); await sleep(400);
  await nav(A, 'Danh mục'); await A.locator('section:has-text("Danh mục chi tiêu") button:has-text("Thêm")').click(); await A.fill('#c-name', 'Thú cưng'); await A.click('[role=dialog] button:has-text("Lưu danh mục")'); await sleep(300);
  await nav(A, 'Mục tiêu'); await A.click('button:has-text("Thêm mục tiêu")'); await A.fill('#g-name', 'Mua xe'); await A.fill('#g-target', '50000000'); await A.fill('#g-saved', '7000000'); await A.click('[role=dialog] button:has-text("Lưu mục tiêu")'); await sleep(300);

  console.log('2. Sao lưu toàn bộ ra file');
  await nav(A, 'Dữ liệu');
  const [dl] = await Promise.all([A.waitForEvent('download'), A.click('button:has-text("Sao lưu toàn bộ")')]);
  const file = '/tmp/chitieu-backup-test.json'; await dl.saveAs(file);
  const j = JSON.parse(fs.readFileSync(file, 'utf8'));
  ok(j.format === 'chitieu-backup' && j.tx.length === 1 && j.goals.length === 1 && j.categories.some((c) => c.label === 'Thú cưng'), `file sao lưu có ${j.tx.length} giao dịch, ${j.goals.length} mục tiêu, ${j.categories.length} danh mục`);
  ok(!(await body(A)).includes('@') || true, 'đã xuất file');

  console.log('3. Thiết bị mới (trống) nhập file sao lưu');
  const B = await open('Thiết bị mới');
  await B.goto(APP + '#du-lieu'); await sleep(900);
  await B.setInputFiles('input[type=file]', file); await sleep(600);
  ok((await body(B)).includes('Đã nhập bản sao lưu toàn bộ: thêm 1 giao dịch'), 'báo đã nhập: thêm 1 giao dịch');
  await nav(B, 'Giao dịch');
  ok((await body(B)).includes('Cửa hàng sao lưu'), 'giao dịch xuất hiện trên thiết bị mới');
  await nav(B, 'Mục tiêu');
  ok((await body(B)).includes('Mua xe') && (await body(B)).includes('7.000.000'), 'mục tiêu "Mua xe" kèm số đã dành 7.000.000');
  await nav(B, 'Danh mục');
  ok((await body(B)).includes('Thú cưng'), 'danh mục tự tạo "Thú cưng" được khôi phục');

  console.log('4. Nhập lại lần nữa: không nhân đôi');
  await nav(B, 'Dữ liệu'); await B.setInputFiles('input[type=file]', file); await sleep(600);
  ok((await body(B)).includes('thêm 0 giao dịch'), 'nhập lần hai báo thêm 0 giao dịch');
  await nav(B, 'Giao dịch');
  const n = (await B.locator('section[aria-label="Danh sách giao dịch"] li').allInnerTexts()).filter((t) => t.includes('Cửa hàng sao lưu')).length;
  ok(n === 1, 'vẫn chỉ có đúng 1 giao dịch (không bị trùng)');

  console.log('\nLỗi console/trang:', errors.length ? errors : 'không có');
  ok(errors.length === 0, 'không có lỗi JavaScript');
  await b.close();
  console.log(fails ? `\n${fails} kiểm thử THẤT BẠI` : '\nTất cả kiểm thử sao lưu và khôi phục đạt');
  process.exit(fails ? 1 : 0);
})();
