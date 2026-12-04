// Kiểm thử trình duyệt thật: hoạch định ngân sách thu/chi từng khoản mục, riêng từng tháng,
// và báo cáo so thực hiện với ngân sách tháng, ngân sách năm. Chạy ở chế độ cục bộ (không cần đăng nhập).
const { chromium } = require('playwright');

const APP = (process.env.APP_URL || 'http://localhost:3106') + '/ung-dung';
let fails = 0;
const ok = (c, m) => { if (c) console.log('  ✓', m); else { fails++; console.log('  ✗ FAIL:', m); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const vn = (n) => n.toLocaleString('vi-VN');

(async () => {
  const b = await chromium.launch();
  const errors = [];
  const ctx = await b.newContext({ viewport: { width: 1280, height: 1000 } });
  const now = new Date(); const Y = now.getFullYear(); const M = now.getMonth() + 1;
  const ym = `${Y}-${String(M).padStart(2, '0')}`;
  // Kho sạch: không dữ liệu mẫu, không kế hoạch nào; 2 giao dịch trong tháng hiện tại
  await ctx.addInitScript(([key, ymv]) => {
    if (localStorage.getItem(key)) return;
    localStorage.setItem(key, JSON.stringify({ tx: [
      { id: 't1', type: 'expense', amount: 7000000, category: 'an_uong', date: ymv + '-05', note: '', account: '', payee: '', tags: [] },
      { id: 't2', type: 'income', amount: 15000000, category: 'luong', date: ymv + '-01', note: '', account: '', payee: '', tags: [] },
    ], accounts: [], budgets: {}, goals: [], categories: [] }));
  }, ['vn_expense_v3', ym]);
  const p = await ctx.newPage();
  p.on('pageerror', (x) => errors.push(x.message));
  p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|WebSocket|ERR_CONNECTION|40\d/i.test(m.text())) errors.push(m.text()); });
  const body = async () => (await p.locator('body').innerText()).replace(/\s+/g, ' ');
  const setMoney = async (label, v) => { const el = p.locator(`input[aria-label="${label}"]`); await el.fill(String(v)); await el.press('Enter'); await sleep(250); };

  console.log('1. Màn hình Hoạch định: đặt kế hoạch chi và thu mặc định mỗi tháng');
  await p.goto(APP + '#ngan-sach'); await sleep(1000);
  ok((await body()).includes('Hoạch định ngân sách'), 'có mục Hoạch định ngân sách');
  ok((await body()).includes('Chưa có kế hoạch nào'), 'chưa đặt thì báo chưa có kế hoạch');
  await setMoney('Kế hoạch chi mỗi tháng cho Ăn uống', 5000000);
  await setMoney('Kế hoạch chi mỗi tháng cho Đi lại', 1000000);
  await p.click('[role=tab]:has-text("Thu nhập")'); await sleep(200);
  await setMoney('Kế hoạch thu mỗi tháng cho Lương', 20000000);
  let t = await body();
  ok(t.includes(`Thu nhập dự kiến ${vn(20000000)}đ`) || t.includes(vn(20000000) + 'đ'), 'ô tổng hiện thu nhập dự kiến tháng 20.000.000đ');
  ok(t.includes(vn(6000000) + 'đ'), 'ô tổng hiện chi tiêu dự kiến tháng 6.000.000đ (5 triệu + 1 triệu)');
  ok(t.toLowerCase().includes('tiết kiệm dự kiến +' + vn(14000000) + 'đ'), 'tiết kiệm dự kiến = 20 triệu − 6 triệu = 14.000.000đ');
  ok(t.includes('Đã thu') && /Chưa đạt/.test(t), 'thu 15 triệu / 20 triệu: trạng thái Chưa đạt');

  console.log('2. Bảng 12 tháng: chỉnh riêng một tháng và cho một tháng bằng 0');
  const other = M === 12 ? 11 : M + 1; // tháng khác tháng hiện tại
  const zero = other === 1 ? 2 : (other === 12 ? 11 : other + 1) === M ? 1 : (other === 12 ? 11 : other + 1);
  await p.click('[role=tab]:has-text("Chi tiêu")'); await sleep(200);
  await setMoney(`Ăn uống tháng ${M}`, 6000000);
  await setMoney(`Ăn uống tháng ${zero}`, 0);
  t = await body();
  const yearSum = 5000000 * 10 + 6000000 + 0; // 12 tháng: 10 tháng mặc định + tháng M riêng + 1 tháng bằng 0
  const rowText = (await p.locator('table[aria-label="Bảng kế hoạch chi 12 tháng"] tr:has-text("Ăn uống")').innerText()).replace(/\s+/g, ' ');
  ok(rowText.includes(vn(yearSum) + 'đ'), `cả năm của Ăn uống = ${vn(yearSum)}đ (10×5tr + tháng ${M} 6tr + tháng ${zero} bằng 0)`);
  ok(await p.locator(`input[aria-label="Ăn uống tháng ${zero}"]`).inputValue() === '', `ô tháng ${zero} (bằng 0) hiển thị trống`);
  ok(t.includes('Tháng này chỉnh riêng'), `tháng hiện tại có đánh dấu "chỉnh riêng"`);
  ok(t.includes(vn(7000000 - 6000000)) && t.includes('Vượt'), 'chi 7 triệu so với kế hoạch tháng 6 triệu: báo Vượt 1.000.000đ');
  await p.click(`button[aria-label="Về mức mặc định cho Ăn uống"]`); await sleep(300);
  rowText.length && ok((await p.locator('table[aria-label="Bảng kế hoạch chi 12 tháng"] tr:has-text("Ăn uống")').innerText()).replace(/\s+/g, ' ').includes(vn(60000000) + 'đ'), 'bấm Đặt lại: cả năm về 12 × 5.000.000 = 60.000.000đ');
  await setMoney(`Ăn uống tháng ${M}`, 6000000); await setMoney(`Ăn uống tháng ${zero}`, 0);

  console.log('3. Kế hoạch lưu qua lần tải lại trang');
  await p.reload(); await sleep(1000);
  ok((await p.locator('input[aria-label="Kế hoạch chi mỗi tháng cho Ăn uống"]').inputValue()) === vn(5000000), 'mức mặc định Ăn uống còn nguyên sau khi tải lại');
  ok((await p.locator(`input[aria-label="Ăn uống tháng ${M}"]`).inputValue()) === vn(6000000), `mức riêng tháng ${M} còn nguyên`);

  console.log('4. Báo cáo: thực hiện so với ngân sách tháng và ngân sách năm');
  await p.goto(APP + '#bao-cao'); await sleep(1200);
  t = await body();
  ok(t.includes(`So với ngân sách tháng ${M}/${Y}`) && t.includes(`So với ngân sách năm ${Y}`), 'báo cáo có hai khối: ngân sách tháng và ngân sách năm');
  const bodyAfter = t;
  const mi = bodyAfter.indexOf(`So với ngân sách tháng ${M}/${Y}`);
  const yi = bodyAfter.indexOf(`So với ngân sách năm ${Y}`);
  const monthPart = bodyAfter.slice(mi, yi);
  const yearPart = bodyAfter.slice(yi, yi + 700);
  ok(monthPart.includes('Kế hoạch ' + vn(20000000) + 'đ') && monthPart.includes('Thực hiện ' + vn(15000000) + 'đ'), 'khối tháng: Thu kế hoạch 20.000.000đ, thực hiện 15.000.000đ');
  ok(monthPart.includes('Kế hoạch ' + vn(7000000) + 'đ') && monthPart.includes('Thực hiện ' + vn(7000000) + 'đ'), 'khối tháng: Chi kế hoạch 7.000.000đ (6 triệu riêng + 1 triệu), thực hiện 7.000.000đ');
  const planYearExp = 5000000 * 10 + 6000000 + 0 + 1000000 * 12;
  ok(yearPart.includes('Kế hoạch ' + vn(20000000 * 12) + 'đ'), 'khối năm: Thu kế hoạch cả năm 240.000.000đ');
  ok(yearPart.includes('Kế hoạch ' + vn(planYearExp) + 'đ'), `khối năm: Chi kế hoạch cả năm ${vn(planYearExp)}đ (tổng 12 tháng, kể cả tháng chỉnh riêng và tháng bằng 0)`);
  ok(yearPart.includes('Thực hiện ' + vn(7000000) + 'đ') || yearPart.includes('Thực hiện ' + vn(15000000) + 'đ'), 'khối năm: thực hiện cộng dồn cả năm');
  await p.locator('button:has-text("Xem chi tiết theo khoản mục")').first().click(); await sleep(300);
  const det = (await p.locator('table[aria-label="Chi tiết chi theo khoản mục"]').first().innerText()).replace(/\s+/g, ' ');
  ok(/Ăn uống 6\.000\.000 7\.000\.000 \+1\.000\.000/.test(det), 'chi tiết khoản mục: Ăn uống kế hoạch 6 triệu, thực hiện 7 triệu, chênh +1.000.000');
  ok((await p.locator('svg[aria-label^="Biểu đồ thực hiện so với kế hoạch chi"]').count()) === 1, 'có biểu đồ thực hiện so với kế hoạch từng tháng');
  await p.click('[role=tab]:has-text("Thu")'); await sleep(200);
  ok((await p.locator('svg[aria-label^="Biểu đồ thực hiện so với kế hoạch thu"]').count()) === 1, 'chuyển biểu đồ sang kế hoạch thu');

  console.log('5. Danh mục có kế hoạch được đánh dấu');
  await p.goto(APP + '#danh-muc'); await sleep(900);
  ok((await body()).includes('có kế hoạch'), 'danh mục có kế hoạch được đánh dấu');

  console.log('\nLỗi console/trang:', errors.length ? errors : 'không có');
  ok(errors.length === 0, 'không có lỗi JavaScript');
  await b.close();
  console.log(fails ? `\n${fails} kiểm thử THẤT BẠI` : '\nTất cả kiểm thử hoạch định ngân sách đạt');
  process.exit(fails ? 1 : 0);
})();
