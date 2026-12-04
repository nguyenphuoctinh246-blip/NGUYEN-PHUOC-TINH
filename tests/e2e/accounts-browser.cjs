// Kiểm thử trình duyệt thật: chủ tạo tài khoản thành viên (tên đăng nhập + mật khẩu) ngay trong ứng dụng,
// thành viên đăng nhập máy khác, số liệu gom về máy chủ, tổng hợp theo người, đặt lại và đổi mật khẩu.
const { chromium, devices } = require('playwright');

const APP = (process.env.APP_URL || 'http://localhost:3106') + '/ung-dung';
let fails = 0;
const ok = (c, m) => { if (c) console.log('  ✓', m); else { fails++; console.log('  ✗ FAIL:', m); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms = 25000, step = 500) { const t = Date.now(); while (Date.now() - t < ms) { try { if (await fn()) return true; } catch { /* thử lại */ } await sleep(step); } return false; }

(async () => {
  const b = await chromium.launch();
  const errors = [];
  const open = async (name, opts) => {
    const ctx = await b.newContext(opts);
    const p = await ctx.newPage();
    p.on('pageerror', (x) => errors.push(`${name}: ${x.message}`));
    p.on('console', (m) => { if (m.type() === 'error' && !/WebSocket|realtime|ERR_CONNECTION|Failed to load resource|40\d|42\d/i.test(m.text())) errors.push(`${name}: ${m.text()}`); });
    return p;
  };
  const O = await open('Chủ', { viewport: { width: 1280, height: 900 } });
  const M = await open('Thành viên', { ...devices['iPhone 13'] });
  const M2 = await open('Thành viên (máy khác)', { ...devices['iPhone 15'] });
  const body = async (p) => (await p.locator('body').innerText()).replace(/\s+/g, ' ');
  const nav = async (p, label) => { const vp = p.viewportSize().width; await p.click(vp >= 1024 ? `aside button:has-text("${label}")` : `header nav button:has-text("${label}")`); await sleep(350); };
  const navLabels = async (p) => (await p.locator(p.viewportSize().width >= 1024 ? 'aside nav button' : 'header nav button').allInnerTexts()).map((x) => x.trim());
  const add = async (p, amount, payee) => {
    await p.click(p.viewportSize().width >= 1024 ? 'header button:has-text("Thêm giao dịch")' : 'button[aria-label="Thêm giao dịch"]');
    await p.fill('#tx-amount', String(amount)); await p.fill('#tx-payee', payee);
    await p.click('[role=dialog] button:has-text("Lưu"):not(:has-text("thêm tiếp"))'); await sleep(500);
  };
  const login = async (p, user, pw) => { await p.goto(APP + '#dong-bo'); await sleep(900); await p.fill('#auth-email', user); await p.fill('#auth-pw', pw); await p.click('form button[type=submit]'); };
  const finishRecovery = async (p) => { if (await until(async () => (await p.locator('[role=dialog]:has-text("Lưu mã khôi phục")').count()) > 0, 15000)) { await p.check('[role=dialog] input[type=checkbox]'); await p.click('[role=dialog] button:has-text("Hoàn tất")'); await sleep(400); } };

  console.log('1. Chủ tạo tài khoản và vào mục Thành viên');
  await O.goto(APP + '#dong-bo'); await sleep(900);
  await O.click('[role=tab]:has-text("Tạo tài khoản")');
  await O.fill('#auth-email', 'chu.nha'); await O.fill('#auth-pw', 'matkhau123'); await O.click('form button[type=submit]');
  await finishRecovery(O);
  await nav(O, 'Giao dịch'); await add(O, 100000, 'Của chủ'); await sleep(1200);
  await nav(O, 'Thành viên'); await sleep(500);

  console.log('2. Chủ tạo tài khoản thành viên bằng tên đăng nhập + mật khẩu (không mã mời)');
  await O.fill('#acc-name', 'Bé Bi'); await O.fill('#acc-login', 'Bé Bi'); await sleep(200);
  ok((await body(O)).includes('Tên đăng nhập sẽ là: be.bi'), 'tên đăng nhập có dấu được chuẩn hóa thành be.bi');
  await O.fill('#acc-pw', '123'); await O.click('button:has-text("Tạo tài khoản")'); await sleep(400);
  ok((await body(O)).includes('Mật khẩu cần tối thiểu 6 ký tự'), 'mật khẩu quá ngắn bị nhắc');
  await O.fill('#acc-pw', 'matkhau1'); await O.click('button:has-text("Tạo tài khoản")');
  ok(await until(async () => (await O.locator('[role=status][aria-label="Tài khoản vừa tạo"]').count()) > 0, 20000), 'tạo xong, hiện thông tin để gửi cho thành viên');
  ok((await O.locator('[aria-label="Tên đăng nhập vừa tạo"]').innerText()).trim() === 'be.bi' && (await O.locator('[aria-label="Mật khẩu vừa tạo"]').innerText()).trim() === 'matkhau1', 'hiện đúng tên đăng nhập be.bi và mật khẩu');
  ok(await until(async () => (await body(O)).includes('Tên đăng nhập: be.bi'), 10000), 'danh sách thành viên hiện tên đăng nhập be.bi');
  ok((await navLabels(O)).some((x) => x.includes('Danh mục')) && !(await body(O)).includes('Bạn đang là tài khoản con'), 'phiên của chủ vẫn nguyên (không bị đăng nhập nhầm sang thành viên)');
  await O.fill('#acc-name', 'Bé Bi'); await O.fill('#acc-login', 'be.bi'); await O.fill('#acc-pw', 'khac12345'); await O.click('button:has-text("Tạo tài khoản")');
  ok(await until(async () => /đã (có người dùng|được dùng|tồn tại)|đã đăng ký|Tên đăng nhập này/i.test(await body(O)), 15000), 'tên đăng nhập trùng bị từ chối rõ ràng');
  ok(!(await body(O)).includes('Mã mời đang chờ'), 'lần tạo lỗi không để lại mã mời treo');

  console.log('3. Thành viên đăng nhập trên máy của họ và nhập số liệu');
  await login(M, 'be.bi', 'matkhau1'); await finishRecovery(M); await sleep(800);
  ok(await until(async () => (await navLabels(M)).length === 3, 20000), 'đăng nhập bằng be.bi/matkhau1: là tài khoản thành viên, menu còn 3 mục');
  await nav(M, 'Giao dịch'); await add(M, 45000, 'Của bé Bi'); await sleep(1500);
  await nav(O, 'Giao dịch');
  ok(await until(async () => (await body(O)).includes('Của bé Bi') && (await body(O)).includes('👤 Bé Bi'), 25000), 'dữ liệu máy con về máy chủ, chủ thấy kèm tên Bé Bi');

  console.log('4. Chủ xem tổng hợp theo thành viên');
  await nav(O, 'Thành viên'); await sleep(500);
  const tbl = (await O.locator('table[aria-label="Tổng hợp theo thành viên"]').innerText()).replace(/\s+/g, ' ');
  ok(/Bạn \(chủ\) 1/.test(tbl) && /Bé Bi 1/.test(tbl), `bảng tổng hợp đúng số giao dịch (${tbl.slice(0, 120)})`);
  ok(/45[.,\s]?000/.test(tbl), 'bảng hiện đúng tổng chi của Bé Bi');
  ok((await O.locator('ul[aria-label="Hoạt động gần đây"]').innerText()).includes('Bé Bi nhập khoản chi'), 'hoạt động gần đây ghi Bé Bi nhập khoản chi');

  console.log('5. Chủ đặt lại mật khẩu cho thành viên');
  await O.click('li:has-text("Bé Bi") button:has-text("Đặt lại mật khẩu")');
  await O.fill('input[aria-label="Mật khẩu mới cho Bé Bi"]', 'matkhau2');
  await O.click('button:has-text("Đặt mật khẩu mới")');
  ok(await until(async () => (await O.locator('[aria-label="Mật khẩu mới đã đặt"]').count()) > 0, 10000), 'báo đã đặt mật khẩu mới');
  await login(M2, 'be.bi', 'matkhau1'); await sleep(1500);
  ok((await body(M2)).includes('Sai tên đăng nhập'), 'mật khẩu cũ không còn đăng nhập được');
  await M2.fill('#auth-pw', 'matkhau2'); await M2.click('form button[type=submit]');
  ok(await until(async () => (await M2.locator('h2:has-text("Thiết bị này cần được xác nhận")').count()) > 0, 15000), 'mật khẩu mới đăng nhập được (máy lạ vẫn phải chờ duyệt bằng mã)');

  console.log('6. Thành viên tự đổi mật khẩu');
  await nav(M, 'Đồng bộ'); await sleep(500);
  await M.fill('#pw-new', 'abc'); await M.fill('#pw-new2', 'abc'); await M.click('button:has-text("Đổi mật khẩu")'); await sleep(300);
  ok((await body(M)).includes('tối thiểu 6 ký tự'), 'mật khẩu ngắn bị nhắc');
  await M.fill('#pw-new', 'matkhau3'); await M.fill('#pw-new2', 'matkhau4'); await M.click('button:has-text("Đổi mật khẩu")'); await sleep(300);
  ok((await body(M)).includes('chưa giống nhau'), 'hai lần nhập khác nhau bị nhắc');
  await M.fill('#pw-new', 'matkhau3'); await M.fill('#pw-new2', 'matkhau3'); await M.click('button:has-text("Đổi mật khẩu")');
  ok(await until(async () => (await body(M)).includes('Đã đổi mật khẩu'), 10000), 'đổi mật khẩu thành công');

  console.log('\nLỗi console/trang:', errors.length ? errors : 'không có');
  ok(errors.length === 0, 'không có lỗi JavaScript');
  await b.close();
  console.log(fails ? `\n${fails} kiểm thử THẤT BẠI` : '\nTất cả kiểm thử quản lý tài khoản thành viên đạt');
  process.exit(fails ? 1 : 0);
})();
