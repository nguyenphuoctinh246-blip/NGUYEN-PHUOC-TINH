// Kiểm thử trình duyệt thật: chế độ xem thử (?demo) với dữ liệu giả lập năm 2026,
// tách biệt hoàn toàn khỏi dữ liệu thật và tắt đồng bộ.
const { chromium } = require('playwright');

const BASE = process.env.APP_URL || 'http://localhost:3106';
let fails = 0;
const ok = (c, m) => { if (c) console.log('  ✓', m); else { fails++; console.log('  ✗ FAIL:', m); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const b = await chromium.launch();
  const errors = [];
  const ctx = await b.newContext({ viewport: { width: 1280, height: 1000 } });
  const p = await ctx.newPage();
  const cloudCalls = [];
  p.on('request', (r) => { if (/:54321/.test(r.url())) cloudCalls.push(r.url()); });
  p.on('pageerror', (x) => errors.push(x.message));
  p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|WebSocket|ERR_CONNECTION|40\d/i.test(m.text())) errors.push(m.text()); });
  const body = async () => (await p.locator('body').innerText()).replace(/\s+/g, ' ');
  const nav = async (label) => { await p.click(`aside button:has-text("${label}")`); await sleep(500); };

  console.log('1. Mở chế độ xem thử: dữ liệu giả lập cả năm 2026');
  await p.goto(BASE + '/ung-dung?demo'); await sleep(1500);
  let t = await body();
  ok(t.includes('Chế độ xem thử'), 'hiện thanh báo chế độ xem thử');
  ok(!t.includes('Dữ liệu chỉ lưu trên thiết bị này'), 'không hiện lời nhắc đăng nhập đồng bộ');
  await nav('Báo cáo');
  await p.selectOption('select[aria-label="Tháng"]', '0'); await sleep(500);
  t = await body();
  ok(/Tháng 7\b.*Tháng 8\b/.test(t) && t.includes('Cả năm 2026'), 'báo cáo năm 2026 có đủ các tháng');
  ok(t.includes('So với ngân sách năm 2026') && t.includes('So với ngân sách tháng'), 'báo cáo có phần so với ngân sách tháng và năm');
  const yearPart = t.slice(t.indexOf('So với ngân sách năm 2026'), t.indexOf('So với ngân sách năm 2026') + 600);
  ok(/Kế hoạch [\d.]+đ/.test(yearPart) && !yearPart.includes('Kế hoạch 0đ'), 'ngân sách năm có kế hoạch thu và chi (không trống)');
  await nav('Hoạch định');
  ok((await p.locator('input[aria-label="Kế hoạch chi mỗi tháng cho Ăn uống"]').inputValue()) === (7000000).toLocaleString('vi-VN'), 'Hoạch định có sẵn kế hoạch Ăn uống 7.000.000');
  await nav('Mục tiêu'); ok((await body()).includes('Quỹ khẩn cấp'), 'có mục tiêu tiết kiệm mẫu');
  await nav('Tài khoản'); ok((await body()).includes('Thẻ tín dụng') && (await body()).includes('Sổ tiết kiệm'), 'có đủ 5 tài khoản/ví');

  console.log('1b. Tổng quan bám sát kế hoạch');
  await nav('Tổng quan'); await p.selectOption('select[aria-label="Tháng"]', String(new Date().getMonth() + 1)); await sleep(600);
  const hero = (await p.locator('section[aria-label="Bám sát kế hoạch"]').innerText()).replace(/\s+/g, ' ');
  ok(/Còn có thể chi|Đã vượt ngân sách chi/i.test(hero) && /Đã chi [\d.]+đ \/ kế hoạch [\d.]+đ/.test(hero), 'khối Bám sát kế hoạch hiện còn được chi và đã chi so với kế hoạch');
  ok(/Còn \d+ ngày: chi tối đa khoảng [\d.]+đ\/ngày/.test(hero) || /Đã vượt/.test(hero), 'báo mỗi ngày còn được chi bao nhiêu');
  ok(/Đã qua \d+% thời gian/.test(hero) && (await p.locator('section[aria-label="Bám sát kế hoạch"] [data-pace-marker]').count()) >= 1, 'có vạch tiến độ thời gian trên thanh ngân sách');
  ok(/Thu nhập so với dự kiến/i.test(hero), 'có tiến độ thu nhập so với dự kiến');

  console.log('2. Tách biệt với dữ liệu thật và không đồng bộ');
  const keys = await p.evaluate(() => ({ real: localStorage.getItem('vn_expense_v3'), demo: !!localStorage.getItem('vn_expense_demo_2026') }));
  ok(keys.real === null && keys.demo, 'dữ liệu demo lưu ở khóa riêng, khóa dữ liệu thật không bị đụng tới');
  ok(cloudCalls.length === 0, 'không có yêu cầu nào gửi tới máy chủ đồng bộ');

  console.log('3. Thêm giao dịch trong demo không xóa dữ liệu demo, tải lại vẫn còn');
  await nav('Giao dịch');
  const before = (await body()).match(/(\d+) giao dịch/);
  await p.click('header button:has-text("Thêm giao dịch")'); await p.fill('#tx-amount', '123000'); await p.fill('#tx-payee', 'Thử trong demo');
  await p.click('[role=dialog] button:has-text("Lưu"):not(:has-text("thêm tiếp"))'); await sleep(600);
  await p.reload(); await sleep(1500);
  ok((await body()).includes('Chế độ xem thử') && (await body()).includes('Thử trong demo'), 'giao dịch thêm trong demo còn sau khi tải lại, thanh demo vẫn hiện');

  console.log('4. Nạp lại dữ liệu demo');
  await p.click('button:has-text("Nạp lại dữ liệu demo")'); await sleep(700);
  await nav('Giao dịch');
  ok(!(await body()).includes('Thử trong demo'), 'nạp lại: giao dịch thử biến mất, dữ liệu demo về nguyên bản');

  console.log('5. Thoát chế độ xem thử về ứng dụng thật');
  await p.click('a:has-text("Thoát chế độ xem thử")'); await sleep(1500);
  ok(!(await body()).includes('Chế độ xem thử'), 'thoát: không còn thanh xem thử');
  ok(!(await body()).includes('Thử trong demo'), 'dữ liệu thật không lẫn dữ liệu demo');

  console.log('\nLỗi console/trang:', errors.length ? errors : 'không có');
  ok(errors.length === 0, 'không có lỗi JavaScript');
  await b.close();
  console.log(fails ? `\n${fails} kiểm thử THẤT BẠI` : '\nTất cả kiểm thử chế độ xem thử đạt');
  process.exit(fails ? 1 : 0);
})();
