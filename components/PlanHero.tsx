"use client";

import { budgetRows, planTotal } from "@/lib/budget";
import { catInfo, catList } from "@/lib/categories";
import { fmt, fmtK } from "@/lib/format";
import { daysLeftInMonth, periodLabel, periodProgress, totals, type Period } from "@/lib/period";
import type { Transaction } from "@/lib/types";
import { Button, Pill, Progress } from "./ui";

/**
 * Khối "Bám sát kế hoạch" ở đầu Tổng quan: còn được chi bao nhiêu, mỗi ngày chi được bao nhiêu,
 * đang chi nhanh hay chậm so với thời gian, và các khoản mục cần chú ý.
 */
export default function PlanHero({ budgets, tx, period, onPlan, onFocus }: { budgets: Record<string, number>; tx: Transaction[]; period: Period; onPlan: () => void; onFocus: () => void }) {
  const incIds = catList("income").map((c) => c.id);
  const expIds = catList("expense").map((c) => c.id);
  const planExp = planTotal(budgets, expIds, period);
  const planInc = planTotal(budgets, incIds, period);
  const t = totals(tx);
  const pace = periodProgress(period);
  const left = daysLeftInMonth(period);

  if (planExp === 0 && planInc === 0) {
    return (
      <section aria-label="Bám sát kế hoạch" className="card flex flex-wrap items-center justify-between gap-3 px-5 py-4">
        <div className="min-w-0">
          <h2 className="m-0 text-[15px] font-bold">Lập kế hoạch để bám sát chi tiêu</h2>
          <p className="mt-1 mb-0 text-[13px] text-muted">Đặt thu nhập dự kiến và mức chi mỗi tháng cho từng khoản mục, ứng dụng sẽ báo bạn còn được chi bao nhiêu mỗi ngày.</p>
        </div>
        <Button variant="primary" onClick={onPlan}>Lập kế hoạch</Button>
      </section>
    );
  }

  const remaining = planExp - t.exp;
  const pctExp = planExp > 0 ? (t.exp / planExp) * 100 : 0;
  const pctInc = planInc > 0 ? (t.inc / planInc) * 100 : 0;
  // So tiến độ với thời gian phải bỏ khoản cố định (tiền nhà, bảo hiểm… nhãn "cố định") đã trả một lần từ đầu tháng
  const fixedSpent = tx.reduce((a, x) => a + (x.type === "expense" && x.tags.includes("cố định") ? x.amount : 0), 0);
  const pctVar = planExp - fixedSpent > 0 ? ((t.exp - fixedSpent) / (planExp - fixedSpent)) * 100 : pctExp;
  const over = remaining < 0;
  const fast = pace !== null && planExp > 0 && pctVar > pace + 10;
  const slowInc = pace !== null && planInc > 0 && pctInc < pace - 15;
  const tone = over ? "expense" : fast ? "warn" : "income";
  const perDay = left && remaining > 0 ? Math.floor(remaining / left / 1000) * 1000 : null;
  const fixedBy = new Map<string, number>();
  for (const x of tx) if (x.type === "expense" && x.tags.includes("cố định")) fixedBy.set(x.category, (fixedBy.get(x.category) ?? 0) + x.amount);
  // Khoản mục gần hết chỉ vì đã trả khoản cố định (ví dụ tiền nhà) thì không cần chú ý, trừ khi đã vượt
  const watch = budgetRows(budgets, tx, period, "expense", expIds).filter((r) => r.limit > 0 && r.pct >= 80 && (r.status === "over" || (fixedBy.get(r.cat) ?? 0) < r.spent * 0.9)).slice(0, 4);

  return (
    <section aria-label="Bám sát kế hoạch" className="card px-5 py-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="m-0 text-[15px] font-bold">Bám sát kế hoạch · {periodLabel(period)}</h2>
        {planExp > 0 && (over ? <Pill tone="expense">Đã vượt ngân sách chi</Pill> : fast ? <Pill tone="warn">Đang chi nhanh hơn thời gian</Pill> : pace !== null ? <Pill tone="income">Đúng tiến độ</Pill> : null)}
      </div>

      <div className="grid gap-5 md:grid-cols-2">
        <div className="min-w-0">
          <div className="text-[11px] font-semibold tracking-[0.06em] text-muted uppercase">{over ? "Đã vượt ngân sách chi" : "Còn có thể chi"}</div>
          <div className={`mt-0.5 font-mono text-[26px] leading-tight font-bold ${over ? "text-expense" : "text-fg"}`}>{fmt(Math.abs(remaining))}đ</div>
          <div className="mt-2.5"><Progress pct={pctExp} tone={tone} marker={pace} markerLabel={pace !== null ? `Đã qua ${Math.round(pace)}% thời gian` : undefined} /></div>
          <div className="mt-1.5 flex flex-wrap justify-between gap-x-3 text-xs text-muted">
            <span>Đã chi <b className="font-mono font-semibold text-fg">{fmt(t.exp)}đ</b> / kế hoạch <b className="font-mono font-semibold text-fg">{fmt(planExp)}đ</b></span>
            {pace !== null && <span>Đã qua {Math.round(pace)}% thời gian</span>}
          </div>
          {perDay !== null && left !== null && <p className="mt-2 mb-0 text-[13px]">Còn <b>{left} ngày</b>: chi tối đa khoảng <b className="font-mono">{fmt(perDay)}đ/ngày</b> để không vượt kế hoạch.</p>}
        </div>

        <div className="min-w-0">
          <div className="text-[11px] font-semibold tracking-[0.06em] text-muted uppercase">Thu nhập so với dự kiến</div>
          <div className="mt-0.5 font-mono text-[26px] leading-tight font-bold text-income">{planInc > 0 ? `${Math.round(pctInc)}%` : "–"}</div>
          {planInc > 0 && <div className="mt-2.5"><Progress pct={pctInc} tone={pctInc >= 100 ? "income" : slowInc ? "warn" : "accent"} marker={pace} /></div>}
          <div className="mt-1.5 text-xs text-muted">Đã thu <b className="font-mono font-semibold text-fg">{fmt(t.inc)}đ</b>{planInc > 0 && <> / dự kiến <b className="font-mono font-semibold text-fg">{fmt(planInc)}đ</b></>}</div>
          {slowInc && <p className="mt-2 mb-0 text-[13px] text-warn">Thu nhập đang chậm hơn dự kiến so với thời gian đã qua.</p>}
        </div>
      </div>

      {watch.length > 0 && (
        <div className="mt-4 border-t border-line-light pt-3.5">
          <div className="mb-2 text-[12px] font-semibold text-muted">Cần chú ý</div>
          <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
            {watch.map((r) => (
              <li key={r.cat}>
                <button type="button" onClick={onFocus} aria-label={`${catInfo(r.cat).label} đã dùng ${Math.round(r.pct)}% kế hoạch`}
                  className={`flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1.5 text-[12px] font-semibold ${r.status === "over" ? "border-expense/40 bg-expense-soft text-expense" : "border-warn/40 bg-warn-soft text-warn"}`}>
                  <span>{catInfo(r.cat).icon}</span>{catInfo(r.cat).label}
                  <span className="font-mono">{Math.round(r.pct)}%</span>
                  <span className="font-normal opacity-80">{r.status === "over" ? `vượt ${fmtK(r.spent - r.limit)}` : `còn ${fmtK(r.limit - r.spent)}`}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
