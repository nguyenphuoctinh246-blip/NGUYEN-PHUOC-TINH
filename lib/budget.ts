import type { Period } from "./period";
import type { Transaction, TxType } from "./types";
import { groupSum } from "./stats";

/**
 * Kế hoạch (ngân sách) được lưu trong một bảng phẳng `budgets: Record<string, number>`:
 *  - "<danh_muc>"            → mức kế hoạch MẶC ĐỊNH mỗi tháng (chi: hạn mức, thu: thu nhập dự kiến)
 *  - "<danh_muc>@YYYY-MM"    → mức riêng cho đúng tháng đó (có thể bằng 0 = tháng đó không dự kiến)
 * Cách lưu này giữ nguyên định dạng cũ (chỉ có khóa danh mục) nên dữ liệu và đồng bộ cũ vẫn dùng được.
 */
export type BudgetStatus = "ok" | "warn" | "over" | "hit" | "near" | "low" | "none";
export interface BudgetRow { cat: string; limit: number; spent: number; pct: number; status: BudgetStatus }

const pad = (n: number) => String(n).padStart(2, "0");
export const ymKey = (year: number, month: number) => `${year}-${pad(month)}`;
export const overrideKey = (cat: string, year: number, month: number) => `${cat}@${ymKey(year, month)}`;
/** Khóa ghi đè theo tháng? */
export const isOverrideKey = (k: string) => /@\d{4}-\d{2}$/.test(k);
export const baseCatOf = (k: string) => k.replace(/@\d{4}-\d{2}$/, "");
/** Danh mục này có kế hoạch nào không (mặc định hoặc riêng từng tháng)? */
export const hasPlan = (b: Record<string, number>, cat: string) => Object.keys(b).some((k) => baseCatOf(k) === cat && b[k] > 0);

/** Kế hoạch hiệu lực của một danh mục trong một tháng cụ thể */
export function planFor(b: Record<string, number>, cat: string, year: number, month: number): number {
  const k = overrideKey(cat, year, month);
  return k in b ? b[k] : b[cat] ?? 0;
}

/** Kế hoạch của danh mục trong kỳ: một tháng, hoặc tổng 12 tháng khi xem cả năm */
export function periodPlan(b: Record<string, number>, cat: string, p: Period): number {
  if (p.month) return planFor(b, cat, p.year, p.month);
  let sum = 0;
  for (let m = 1; m <= 12; m++) sum += planFor(b, cat, p.year, m);
  return sum;
}

/** Mọi danh mục có xuất hiện trong bảng kế hoạch */
export const plannedCats = (b: Record<string, number>) => [...new Set(Object.keys(b).map(baseCatOf))];

/** Tổng kế hoạch theo loại (thu hoặc chi) trong kỳ; `ids` là các danh mục thuộc loại đó */
export function planTotal(b: Record<string, number>, ids: string[], p: Period): number {
  return ids.reduce((a, id) => a + periodPlan(b, id, p), 0);
}

function statusOf(type: TxType, limit: number, pct: number): BudgetStatus {
  if (limit <= 0) return "none";
  if (type === "expense") return pct > 100 ? "over" : pct >= 80 ? "warn" : "ok";
  return pct >= 100 ? "hit" : pct >= 80 ? "near" : "low";
}

/**
 * So sánh thực hiện với kế hoạch theo từng danh mục trong kỳ.
 * `tx` là các giao dịch của kỳ đang xem; `catsOfType` là danh mục thuộc loại đang xét.
 */
export function budgetRows(budgets: Record<string, number>, tx: Transaction[], period: Period, type: TxType = "expense", catsOfType?: string[]): BudgetRow[] {
  const actual = new Map(groupSum(tx.filter((t) => t.type === type), (t) => t.category).map((g) => [g.key, g.amount]));
  const cats = new Set([...plannedCats(budgets).filter((c) => !catsOfType || catsOfType.includes(c)), ...actual.keys()]);
  const rows = [...cats].map<BudgetRow>((cat) => {
    const limit = periodPlan(budgets, cat, period);
    const spent = actual.get(cat) ?? 0;
    const pct = limit > 0 ? (spent / limit) * 100 : 0;
    return { cat, limit, spent, pct, status: statusOf(type, limit, pct) };
  });
  return rows.sort((a, b) => (a.status === "none" ? 1 : 0) - (b.status === "none" ? 1 : 0) || b.pct - a.pct || b.spent - a.spent);
}

/** Chênh lệch và % hoàn thành của một cặp kế hoạch/thực hiện */
export function compare(plan: number, actual: number) {
  return { plan, actual, diff: actual - plan, pct: plan > 0 ? (actual / plan) * 100 : null };
}

/** Kế hoạch và thực hiện của 12 tháng trong năm (index 0 = tháng 1) cho một loại */
export function monthlyPlanVsActual(budgets: Record<string, number>, tx: Transaction[], year: number, type: TxType, catIds: string[]) {
  const out = Array.from({ length: 12 }, (_, i) => ({ month: i + 1, plan: catIds.reduce((a, id) => a + planFor(budgets, id, year, i + 1), 0), actual: 0 }));
  for (const t of tx) {
    if (t.type !== type || !t.date.startsWith(`${year}-`)) continue;
    const m = parseInt(t.date.slice(5, 7), 10) - 1;
    if (m >= 0 && m < 12) out[m].actual += t.amount;
  }
  return out;
}

export const statusTone = (s: BudgetStatus) => (s === "over" ? "expense" : s === "warn" || s === "near" ? "warn" : s === "ok" || s === "hit" ? "income" : "accent") as "expense" | "warn" | "income" | "accent";
