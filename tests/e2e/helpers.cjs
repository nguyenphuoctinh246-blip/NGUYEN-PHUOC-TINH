// Điều hướng dùng chung cho kiểm thử: máy tính dùng thanh bên, điện thoại dùng thanh tab dưới màn hình
// (4 mục chính; các mục còn lại nằm trong bảng "Khác").
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BAR = 'nav[data-tabbar]';
const SHEET = '[role=dialog][aria-label="Các mục khác"]';

async function navTo(p, label, wait = 350) {
  if (p.viewportSize().width >= 1024) await p.click(`aside button:has-text("${label}")`);
  else if (await p.locator(`${BAR} button:not([aria-haspopup]):has-text("${label}")`).count()) await p.click(`${BAR} button:not([aria-haspopup]):has-text("${label}")`);
  else { await p.click(`${BAR} button[aria-haspopup=dialog]`); await p.click(`${SHEET} button:has-text("${label}")`); }
  await sleep(wait);
}

async function navLabelsOf(p) {
  if (p.viewportSize().width >= 1024) return (await p.locator('aside nav button').allInnerTexts()).map((x) => x.trim());
  const main = (await p.locator(`${BAR} button:not([aria-haspopup])`).allInnerTexts()).map((x) => x.trim());
  if (!(await p.locator(`${BAR} button[aria-haspopup=dialog]`).count())) return main;
  await p.click(`${BAR} button[aria-haspopup=dialog]`);
  const more = (await p.locator(`${SHEET} li button`).allInnerTexts()).map((x) => x.trim());
  await p.click(`${SHEET} button[aria-label="Đóng"]`); await sleep(150);
  return [...main, ...more];
}
module.exports = { navTo, navLabelsOf };
