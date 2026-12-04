import type { Account, Goal, Store, Transaction, TxType } from "./types";
import { DEFAULT_CATEGORIES } from "./categories";
import { isoDate } from "./format";

/**
 * Chế độ xem thử: mở /ung-dung?demo, dữ liệu giả lập cả năm 2026 được lưu RIÊNG trong trình duyệt
 * (khóa khác với dữ liệu thật) và tắt toàn bộ đồng bộ, nên không bao giờ lẫn vào tài khoản thật.
 * Bản xem trước một file (không có máy chủ) luôn ở chế độ này.
 */
export const DEMO_STORAGE_KEY = "vn_expense_demo_2026";

export function isDemoMode(): boolean {
  if (process.env.NEXT_PUBLIC_STATIC_PREVIEW === "1") return true;
  if (typeof window === "undefined") return false;
  try { return new URLSearchParams(window.location.search).has("demo"); } catch { return false; }
}

/** Bộ sinh số ngẫu nhiên có hạt giống: mỗi lần nạp ra cùng một bộ dữ liệu */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const DEMO_ACCOUNTS: Account[] = [
  { id: "tien_mat", name: "Tiền mặt", kind: "cash", opening: 3_000_000 },
  { id: "ngan_hang", name: "Tài khoản ngân hàng", kind: "bank", opening: 48_000_000 },
  { id: "vi_dien_tu", name: "Ví điện tử", kind: "ewallet", opening: 1_500_000 },
  { id: "the_tin_dung", name: "Thẻ tín dụng", kind: "credit", opening: 0 },
  { id: "tiet_kiem", name: "Sổ tiết kiệm", kind: "saving", opening: 52_000_000 },
];

/** Kế hoạch ngân sách: mức mặc định mỗi tháng và các tháng chỉnh riêng (Tết, du lịch hè, học phí…) */
export function demoBudgets(): Record<string, number> {
  const b: Record<string, number> = {
    an_uong: 7_000_000, di_lai: 1_500_000, nha_cua: 6_500_000, hoa_don: 2_000_000, giai_tri: 1_200_000, suc_khoe: 800_000,
    giao_duc: 1_000_000, mua_sam: 1_500_000, gia_dinh: 3_500_000, du_lich: 1_000_000, chi_khac: 300_000,
    luong: 22_000_000, phu_thu: 2_000_000, kinh_doanh: 3_000_000,
  };
  const set = (cat: string, months: number[], v: number) => months.forEach((m) => { b[`${cat}@2026-${String(m).padStart(2, "0")}`] = v; });
  set("an_uong", [1, 2], 9_000_000);
  set("mua_sam", [1], 5_000_000); set("mua_sam", [2], 3_000_000); set("mua_sam", [11], 4_000_000);
  set("du_lich", [2], 6_000_000); set("du_lich", [7], 15_000_000); set("du_lich", [11], 3_500_000);
  set("giao_duc", [1], 5_500_000); set("giao_duc", [9], 6_000_000);
  set("suc_khoe", [3], 3_000_000);
  set("bao_hiem", [1, 4, 7, 10], 3_600_000); set("bao_hiem", [6], 1_200_000);
  set("luong", [7, 8, 9, 10, 11, 12], 24_500_000);
  set("thuong", [1], 22_000_000); set("thuong", [3, 6, 9, 12], 4_000_000);
  set("dau_tu", [3, 9], 1_200_000); set("dau_tu", [6], 3_600_000);
  return b;
}

const DEMO_GOALS: Goal[] = [
  { id: "demo-g1", name: "Quỹ khẩn cấp (6 tháng chi tiêu)", target: 90_000_000, saved: 52_000_000, deadline: "2027-06-01" },
  { id: "demo-g2", name: "Du lịch Đà Lạt cuối năm", target: 20_000_000, saved: 14_200_000, deadline: "2027-03-01" },
  { id: "demo-g3", name: "Quỹ học phí cho con", target: 30_000_000, saved: 21_000_000, deadline: "2027-08-15" },
  { id: "demo-g4", name: "Mua xe máy mới", target: 45_000_000, saved: 9_000_000, deadline: "2027-12-31" },
];

/** Dữ liệu giả lập thu chi cả năm 2026 (đến hết hôm nay, không có giao dịch ở tương lai) */
export function demoStore2026(today: Date = new Date()): Store {
  const rand = rng(2026);
  const pick = <T,>(a: T[]): T => a[Math.floor(rand() * a.length)];
  const between = (lo: number, hi: number, step = 10_000) => Math.round((lo + rand() * (hi - lo)) / step) * step;
  const tx: Transaction[] = [];
  const todayIso = isoDate(today);
  let n = 0;
  const add = (m: number, d: number, type: TxType, amount: number, category: string, account: string, payee: string, note: string, tags: string[] = []) => {
    const dim = new Date(2026, m, 0).getDate();
    const date = `2026-${String(m).padStart(2, "0")}-${String(Math.min(d, dim)).padStart(2, "0")}`;
    if (date > todayIso || amount <= 0) return;
    tx.push({ id: `demo-${String(++n).padStart(4, "0")}`, type, amount, category, account, payee, note, tags, date });
  };
  const payAcc = () => pick(["tien_mat", "vi_dien_tu", "ngan_hang", "the_tin_dung"]);

  for (let m = 1; m <= 12; m++) {
    const tet = m === 1 || m === 2;
    // ----- Thu nhập -----
    add(m, 1, "income", m >= 7 ? 24_500_000 : 22_000_000, "luong", "ngan_hang", "Công ty ABC", `Lương tháng ${m}`, ["cố định"]);
    if (m === 1) add(m, 20, "income", 22_000_000, "thuong", "ngan_hang", "Công ty ABC", "Thưởng Tết (tháng 13)");
    if ([3, 6, 9, 12].includes(m)) add(m, 20, "income", between(3_600_000, 4_800_000, 100_000), "thuong", "ngan_hang", "Công ty ABC", `Thưởng KPI quý ${m / 3}`);
    add(m, between(10, 24, 1), "income", between(1_200_000, 3_200_000, 100_000), "phu_thu", "vi_dien_tu", "Chợ nông sản", "Bán dưa lưới và nông sản", []);
    if (rand() < 0.6) add(m, between(12, 27, 1), "income", between(2_000_000, 5_500_000, 100_000), "kinh_doanh", "ngan_hang", "Khách hàng online", "Bán hàng online", []);
    if ([3, 9].includes(m)) add(m, 28, "income", 1_200_000, "dau_tu", "tiet_kiem", "Ngân hàng", "Lãi tiết kiệm");
    if (m === 6) add(m, 28, "income", 3_600_000, "dau_tu", "tiet_kiem", "Ngân hàng", "Lãi tiết kiệm và cổ tức");
    if (m === 11) add(m, 14, "income", 640_000, "thu_khac", "vi_dien_tu", "Sàn thương mại", "Hoàn tiền 11/11");

    // ----- Chi cố định -----
    add(m, 1, "expense", 6_000_000, "nha_cua", "ngan_hang", "Chủ nhà", "Tiền thuê nhà", ["cố định"]);
    add(m, 5, "expense", between(m >= 5 && m <= 9 ? 1_000_000 : 550_000, m >= 5 && m <= 9 ? 1_500_000 : 850_000, 10_000), "hoa_don", "ngan_hang", "Điện lực", "Tiền điện", ["cố định"]);
    add(m, 6, "expense", between(150_000, 230_000), "hoa_don", "ngan_hang", "Cấp nước", "Tiền nước", ["cố định"]);
    add(m, 7, "expense", 250_000, "hoa_don", "ngan_hang", "Nhà mạng", "Internet", ["cố định"]);
    add(m, 8, "expense", 300_000, "hoa_don", "vi_dien_tu", "Nhà mạng", "Điện thoại", ["cố định"]);
    add(m, 12, "expense", 260_000, "giai_tri", "the_tin_dung", "Netflix", "Gói xem phim", ["cố định"]);
    add(m, 15, "expense", 2_000_000, "gia_dinh", "ngan_hang", "Bố mẹ", "Biếu bố mẹ hằng tháng", ["gia đình", "cố định"]);
    add(m, 28, "expense", 55_000, "chi_khac", "ngan_hang", "Ngân hàng", "Phí duy trì tài khoản", ["cố định"]);
    if ([1, 4, 7, 10].includes(m)) add(m, 15, "expense", 3_600_000, "bao_hiem", "ngan_hang", "Bảo Việt", "Bảo hiểm nhân thọ (quý)", ["cố định"]);
    if (m === 6) add(m, 18, "expense", 1_200_000, "bao_hiem", "ngan_hang", "Bảo hiểm xe", "Bảo hiểm xe máy", []);

    // ----- Ăn uống -----
    const food = tet ? 18 : 14;
    for (let i = 0; i < food; i++) {
      const day = Math.min(28, 1 + Math.floor((i / food) * 28) + Math.floor(rand() * 2));
      const kind = rand();
      if (kind < 0.45) add(m, day, "expense", between(tet ? 600_000 : 350_000, tet ? 1_300_000 : 900_000), "an_uong", payAcc(), pick(["WinMart", "Bách Hóa Xanh", "Chợ", "Co.opmart"]), "Đi chợ, siêu thị", ["gia đình"]);
      else if (kind < 0.8) add(m, day, "expense", between(250_000, 850_000), "an_uong", payAcc(), pick(["Nhà hàng", "Quán phở", "Lẩu nướng", "Cơm tấm"]), "Ăn ngoài", []);
      else add(m, day, "expense", between(50_000, 140_000, 5_000), "an_uong", pick(["tien_mat", "vi_dien_tu"]), pick(["Highlands", "Cafe", "Trà sữa"]), "Cà phê, trà sữa", []);
    }

    // ----- Đi lại -----
    add(m, 9, "expense", between(180_000, 320_000), "di_lai", "tien_mat", "Trạm xăng", "Xăng xe", []);
    add(m, 22, "expense", between(180_000, 320_000), "di_lai", "tien_mat", "Trạm xăng", "Xăng xe", []);
    add(m, 3, "expense", 150_000, "di_lai", "tien_mat", "Bãi xe", "Gửi xe tháng", ["cố định"]);
    for (let i = 0; i < 3; i++) add(m, between(2, 28, 1), "expense", between(40_000, 130_000, 5_000), "di_lai", "vi_dien_tu", pick(["Grab", "Be", "Xanh SM"]), "Gọi xe", []);
    if ([2, 6, 10].includes(m)) add(m, 17, "expense", between(450_000, 950_000, 50_000), "di_lai", "tien_mat", "Tiệm sửa xe", "Bảo dưỡng xe máy", []);

    // ----- Giải trí, sức khỏe, giáo dục, mua sắm, gia đình, khác -----
    for (let i = 0; i < 1 + Math.floor(rand() * 2); i++) add(m, between(6, 27, 1), "expense", between(150_000, 650_000, 10_000), "giai_tri", payAcc(), pick(["Rạp phim", "Karaoke", "Khu vui chơi", "Quán nhậu"]), "Giải trí cuối tuần", []);
    if (m === 3) add(m, 12, "expense", 2_700_000, "suc_khoe", "ngan_hang", "Bệnh viện", "Khám sức khỏe tổng quát", []);
    else if (rand() < 0.65) add(m, between(3, 26, 1), "expense", between(150_000, 900_000, 10_000), "suc_khoe", pick(["tien_mat", "vi_dien_tu"]), pick(["Nhà thuốc", "Phòng khám"]), "Thuốc, khám bệnh", []);
    if (m === 1) add(m, 10, "expense", 5_000_000, "giao_duc", "ngan_hang", "Trường", "Học phí học kỳ 2 của con", ["gia đình"]);
    if (m === 9) add(m, 5, "expense", 5_800_000, "giao_duc", "ngan_hang", "Trường", "Học phí học kỳ 1 và đồng phục", ["gia đình"]);
    if (rand() < 0.7) add(m, between(4, 25, 1), "expense", between(150_000, 600_000, 10_000), "giao_duc", "vi_dien_tu", pick(["Nhà sách", "Udemy", "Tiki"]), "Sách và khóa học", []);
    const shop = tet ? 4_000_000 : m === 11 ? 3_200_000 : 0;
    if (shop) add(m, m === 11 ? 11 : 8, "expense", shop + between(0, 600_000), "mua_sam", "the_tin_dung", m === 11 ? "Sàn thương mại" : "Trung tâm thương mại", m === 11 ? "Săn sale 11/11" : "Sắm Tết", m === 11 ? [] : ["Tết"]);
    for (let i = 0; i < 1 + Math.floor(rand() * 2); i++) add(m, between(3, 27, 1), "expense", between(200_000, 1_100_000, 10_000), "mua_sam", payAcc(), pick(["Cửa hàng", "Shopee", "Uniqlo", "Điện máy"]), pick(["Quần áo", "Đồ gia dụng", "Mua sắm online"]), []);
    if (rand() < 0.8) add(m, between(5, 24, 1), "expense", between(300_000, 1_200_000, 10_000), "gia_dinh", payAcc(), pick(["Siêu thị mẹ và bé", "Cửa hàng đồ chơi", "Nhà sách"]), "Đồ dùng cho con", ["gia đình"]);
    if (rand() < 0.5) add(m, between(5, 26, 1), "expense", between(100_000, 500_000, 10_000), "chi_khac", "tien_mat", pick(["Từ thiện", "Mừng cưới", "Quà tặng"]), "Chi khác", []);
    if (m === 1 || m === 2) add(m, 9, "expense", 1_000_000, "gia_dinh", "tien_mat", "Gia đình", "Lì xì Tết", ["Tết"]);
  }

  // ----- Du lịch (các chuyến lớn trong năm) -----
  add(2, 14, "expense", 4_300_000, "du_lich", "the_tin_dung", "Khách sạn Vũng Tàu", "Nghỉ Tết", ["Tết", "gia đình"]);
  add(2, 15, "expense", 1_400_000, "du_lich", "tien_mat", "Vũng Tàu", "Ăn uống, đi lại dịp Tết", ["Tết"]);
  add(7, 12, "expense", 7_200_000, "du_lich", "the_tin_dung", "Vietnam Airlines", "Vé máy bay Đà Nẵng cả nhà", ["gia đình"]);
  add(7, 13, "expense", 5_400_000, "du_lich", "ngan_hang", "Khách sạn Đà Nẵng", "Khách sạn 4 đêm", ["gia đình"]);
  add(7, 16, "expense", 2_600_000, "du_lich", "tien_mat", "Đà Nẵng", "Ăn uống, tham quan", ["gia đình"]);
  add(11, 22, "expense", 3_700_000, "du_lich", "the_tin_dung", "Homestay Đà Lạt", "Cuối tuần Đà Lạt", ["gia đình"]);

  tx.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.id < b.id ? -1 : 1));
  return { tx, accounts: DEMO_ACCOUNTS, budgets: demoBudgets(), goals: DEMO_GOALS, categories: DEFAULT_CATEGORIES };
}
