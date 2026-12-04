"use client";

import { useState } from "react";
import { budgetRows, planFor, planTotal, statusTone, ymKey, type BudgetStatus } from "@/lib/budget";
import { catInfo, catList, tint, catColor } from "@/lib/categories";
import { fmt } from "@/lib/format";
import { periodLabel, periodProgress, totals } from "@/lib/period";
import type { TxType } from "@/lib/types";
import { useApp } from "../app/AppContext";
import { Button, Card, Pill, Progress } from "../ui";

const MONTHS = Array.from({ length: 12 }, (_, i) => i + 1);
const parseMoney = (t: string) => parseInt(t.replace(/\D/g, "") || "0", 10);

/** Ô nhập tiền tự định dạng 1.234.567, lưu khi rời ô hoặc nhấn Enter */
function MoneyInput({ label, value, placeholder = "Chưa đặt", onSave, compact, highlight }: { label: string; value: number; placeholder?: string; onSave: (n: number) => void; compact?: boolean; highlight?: boolean }) {
  const [text, setText] = useState(value ? fmt(value) : "");
  const [prev, setPrev] = useState(value);
  if (value !== prev) { setPrev(value); setText(value ? fmt(value) : ""); }
  return (
    <div className={`relative ${compact ? "w-[92px]" : "w-full sm:w-[160px]"}`}>
      <input aria-label={label} inputMode="numeric" placeholder={placeholder} value={text}
        onChange={(e) => { const d = e.target.value.replace(/\D/g, "").slice(0, 11); setText(d ? fmt(parseInt(d, 10)) : ""); }}
        onBlur={() => { const n = parseMoney(text); if (n !== value) onSave(n); else setText(value ? fmt(value) : ""); }}
        onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
        className={`input-field text-right font-mono ${compact ? "!px-1.5 !py-1 text-[12px]" : "!py-1.5 pr-7 text-[13px]"} ${highlight ? "!border-accent !bg-accent-soft" : ""}`} />
      {!compact && <span className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-xs text-muted">đ</span>}
    </div>
  );
}

const EXP_STATUS: Record<BudgetStatus, { label: string; tone: "income" | "warn" | "expense" | "muted" }> = {
  ok: { label: "Trong mức", tone: "income" }, warn: { label: "Sắp hết", tone: "warn" }, over: { label: "Vượt mức", tone: "expense" },
  hit: { label: "Trong mức", tone: "income" }, near: { label: "Sắp hết", tone: "warn" }, low: { label: "Trong mức", tone: "income" }, none: { label: "Chưa đặt", tone: "muted" },
};
const INC_STATUS: Record<BudgetStatus, { label: string; tone: "income" | "warn" | "expense" | "muted" }> = {
  hit: { label: "Đạt kế hoạch", tone: "income" }, near: { label: "Gần đạt", tone: "warn" }, low: { label: "Chưa đạt", tone: "muted" }, none: { label: "Chưa đặt", tone: "muted" },
  ok: { label: "Đạt kế hoạch", tone: "income" }, warn: { label: "Gần đạt", tone: "warn" }, over: { label: "Chưa đạt", tone: "muted" },
};

function Tile({ label, plan, actual, tone, type, marker }: { label: string; plan: number; actual: number; tone: string; type: TxType; marker?: number | null }) {
  const pct = plan > 0 ? (actual / plan) * 100 : 0;
  const bar = type === "expense" ? (pct > 100 ? "expense" : pct >= 80 ? "warn" : "income") : pct >= 100 ? "income" : pct >= 80 ? "warn" : "accent";
  return (
    <div className="rounded-xl border border-line-light bg-surface px-4 py-3.5">
      <div className="text-[11px] font-semibold tracking-[0.06em] text-muted uppercase">{label}</div>
      <div className={`mt-1 font-mono text-xl font-bold ${tone}`}>{fmt(plan)}đ</div>
      <div className="mt-1 text-xs text-muted">Thực hiện <b className="font-mono font-semibold text-fg">{fmt(actual)}đ</b>{plan > 0 && <> · {pct.toFixed(0)}%</>}</div>
      {plan > 0 && <div className="mt-2"><Progress pct={pct} tone={bar as "expense"} marker={marker} /></div>}
    </div>
  );
}

export default function Budgets() {
  const { s, period, inView } = useApp();
  const [tab, setTab] = useState<TxType>("expense");
  const year = period.year;
  const incIds = catList("income").map((c) => c.id);
  const expIds = catList("expense").map((c) => c.id);
  const ids = tab === "expense" ? expIds : incIds;
  const cats = catList(tab);
  const tot = totals(inView);

  const planInc = planTotal(s.budgets, incIds, period);
  const planExp = planTotal(s.budgets, expIds, period);
  const rows = budgetRows(s.budgets, inView, period, tab, ids);
  const byCat = new Map(rows.map((r) => [r.cat, r]));
  const statusMap = tab === "expense" ? EXP_STATUS : INC_STATUS;
  const noun = tab === "expense" ? "chi" : "thu";
  const hasAnyPlan = planInc > 0 || planExp > 0;
  const pace = periodProgress(period);

  return (
    <div className="flex flex-col gap-4">
      <Card title={`Hoạch định ngân sách · ${periodLabel(period)}`} icon="pie" color={4}>
        <p className="mt-0 mb-3.5 text-[13px] leading-relaxed text-muted">Đặt <b>thu nhập dự kiến</b> và <b>mức chi</b> mỗi tháng cho từng khoản mục. Có thể điều chỉnh riêng từng tháng ở bảng 12 tháng bên dưới. Báo cáo sẽ so sánh thực hiện với ngân sách tháng và ngân sách năm.</p>
        {!hasAnyPlan && <p className="mb-3 rounded-lg bg-warn-soft px-3 py-2 text-[13px] text-warn">Chưa có kế hoạch nào. Nhập số tiền cho từng khoản mục ở khung bên dưới.</p>}
        <div className="grid gap-3 sm:grid-cols-3">
          <Tile label={`Thu nhập dự kiến${period.month ? "" : " cả năm"}`} plan={planInc} actual={tot.inc} tone="text-income" type="income" marker={pace} />
          <Tile label={`Chi tiêu dự kiến${period.month ? "" : " cả năm"}`} plan={planExp} actual={tot.exp} tone="text-expense" type="expense" marker={pace} />
          <div className="rounded-xl border border-line-light bg-surface px-4 py-3.5">
            <div className="text-[11px] font-semibold tracking-[0.06em] text-muted uppercase">Tiết kiệm dự kiến</div>
            <div className={`mt-1 font-mono text-xl font-bold ${planInc - planExp >= 0 ? "text-income" : "text-expense"}`}>{planInc - planExp >= 0 ? "+" : "-"}{fmt(Math.abs(planInc - planExp))}đ</div>
            <div className="mt-1 text-xs text-muted">Thực tế <b className={`font-mono font-semibold ${tot.bal >= 0 ? "text-income" : "text-expense"}`}>{tot.bal >= 0 ? "+" : "-"}{fmt(Math.abs(tot.bal))}đ</b></div>
          </div>
        </div>
      </Card>

      <div role="tablist" aria-label="Loại kế hoạch" className="inline-flex w-fit gap-1 rounded-xl border border-line-light bg-surface-alt p-1">
        {([["expense", "Chi tiêu"], ["income", "Thu nhập"]] as const).map(([k, l]) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
            className={`cursor-pointer rounded-lg border-none px-4 py-1.5 text-[13px] font-semibold ${tab === k ? "bg-surface text-fg shadow-sm" : "bg-transparent text-muted"}`}>{l}</button>
        ))}
      </div>

      <Card title={tab === "expense" ? "Ngân sách chi theo khoản mục" : "Thu nhập dự kiến theo khoản mục"} icon="tag" color={tab === "expense" ? 2 : 3}>
        <p className="mb-3 text-[13px] text-muted">Nhập mức {noun} <b>mặc định mỗi tháng</b> (áp dụng cho mọi tháng, trừ tháng bạn chỉnh riêng ở bảng 12 tháng). Bỏ trống hoặc nhập 0 để không đặt cho khoản mục đó.</p>
        <ul className="flex flex-col divide-y divide-line-light">
          {cats.map((c) => {
            const r = byCat.get(c.id) ?? { cat: c.id, limit: 0, spent: 0, pct: 0, status: "none" as const };
            const st = statusMap[r.status];
            const monthPlan = period.month ? planFor(s.budgets, c.id, year, period.month) : 0;
            const custom = period.month > 0 && monthPlan !== (s.budgets[c.id] ?? 0);
            const diff = r.spent - r.limit;
            return (
              <li key={c.id} className="grid grid-cols-1 gap-x-4 gap-y-2 py-3.5 first:pt-0 last:pb-0 sm:grid-cols-[minmax(0,1fr)_160px]">
                <div className="min-w-0">
                  <div className="mb-1.5 flex flex-wrap items-center gap-2">
                    <span className="flex items-center gap-2 text-[14px] font-semibold"><span className="flex size-7 items-center justify-center rounded-lg text-sm" style={{ background: tint(catColor(c.id)) }}>{c.icon}</span>{c.label}</span>
                    <Pill tone={st.tone}>{st.label}</Pill>
                    {custom && <Pill tone="warn">Tháng này chỉnh riêng</Pill>}
                  </div>
                  {r.limit > 0 && <Progress pct={r.pct} tone={statusTone(r.status) as "expense"} marker={pace} />}
                  <div className="mt-1.5 flex flex-wrap justify-between gap-x-3 text-xs text-muted">
                    <span>{tab === "expense" ? "Đã chi" : "Đã thu"} <b className="font-mono font-semibold text-fg">{fmt(r.spent)}đ</b>{r.limit > 0 && <> / kế hoạch <b className="font-mono font-semibold text-fg">{fmt(r.limit)}đ</b></>}</span>
                    {r.limit > 0 && (tab === "expense"
                      ? <span>{diff <= 0 ? "Còn " : "Vượt "}<b className={`font-mono font-semibold ${diff <= 0 ? "text-income" : "text-expense"}`}>{fmt(Math.abs(diff))}đ</b></span>
                      : <span>{diff >= 0 ? "Vượt kế hoạch " : "Còn thiếu "}<b className={`font-mono font-semibold ${diff >= 0 ? "text-income" : "text-warn"}`}>{fmt(Math.abs(diff))}đ</b></span>)}
                  </div>
                </div>
                <MoneyInput label={`Kế hoạch ${noun} mỗi tháng cho ${catInfo(c.id).label}`} value={s.budgets[c.id] ?? 0} onSave={(n) => s.setBudget(c.id, n)} />
              </li>
            );
          })}
        </ul>
      </Card>

      <Card title={`Bảng kế hoạch 12 tháng năm ${year}`} icon="chart" color={5}
        action={<Pill tone="muted">{tab === "expense" ? "Chi tiêu" : "Thu nhập"}</Pill>}>
        <p className="mb-3 text-[13px] text-muted">Mỗi ô là kế hoạch {noun} của một tháng. Ô để mức mặc định hiển thị mờ; ô đã chỉnh riêng được tô màu. Nhập 0 nếu tháng đó không dự kiến. Chọn năm ở thanh phía trên để lập cho năm khác.</p>
        <div className="overflow-x-auto">
          <table aria-label={`Bảng kế hoạch ${noun} 12 tháng`} className="w-max min-w-full border-collapse text-[13px]">
            <thead>
              <tr className="text-left text-xs text-muted">
                <th className="sticky left-0 z-10 bg-surface py-1.5 pr-3 font-semibold">Khoản mục</th>
                {MONTHS.map((m) => <th key={m} className="px-1 py-1.5 text-right font-semibold">T{m}</th>)}
                <th className="pl-3 py-1.5 text-right font-semibold">Cả năm</th>
                <th className="py-1.5 pl-2" />
              </tr>
            </thead>
            <tbody>
              {cats.map((c) => {
                const yearSum = MONTHS.reduce((a, m) => a + planFor(s.budgets, c.id, year, m), 0);
                const hasCustom = MONTHS.some((m) => `${c.id}@${ymKey(year, m)}` in s.budgets);
                return (
                  <tr key={c.id} className="border-t border-line-light">
                    <td className="sticky left-0 z-10 bg-surface py-1.5 pr-3 whitespace-nowrap"><span className="mr-1.5">{c.icon}</span>{c.label}</td>
                    {MONTHS.map((m) => {
                      const k = `${c.id}@${ymKey(year, m)}`;
                      return (
                        <td key={m} className="px-1 py-1">
                          <MoneyInput compact label={`${c.label} tháng ${m}`} placeholder="–" value={planFor(s.budgets, c.id, year, m)} highlight={k in s.budgets} onSave={(n) => s.setMonthPlan(c.id, year, m, n)} />
                        </td>
                      );
                    })}
                    <td className="py-1.5 pl-3 text-right font-mono font-semibold whitespace-nowrap">{fmt(yearSum)}đ</td>
                    <td className="py-1.5 pl-2">{hasCustom && <Button variant="ghost" className="!px-2 !py-1 text-xs" onClick={() => s.clearYearPlan(c.id, year)} aria-label={`Về mức mặc định cho ${c.label}`}>Đặt lại</Button>}</td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-line text-[12px] font-bold">
                <td className="sticky left-0 z-10 bg-surface py-2 pr-3">Tổng</td>
                {MONTHS.map((m) => <td key={m} className="px-1 py-2 text-right font-mono">{(() => { const v = ids.reduce((a, id) => a + planFor(s.budgets, id, year, m), 0); return v ? fmt(v) : "–"; })()}</td>)}
                <td className="py-2 pl-3 text-right font-mono">{fmt(planTotal(s.budgets, ids, { year, month: 0 }))}đ</td>
                <td />
              </tr>
            </tfoot>
          </table>
        </div>
      </Card>

      <Card title="Gợi ý phân bổ thu nhập: quy tắc 50/30/20" icon="zap" color={7}>
        {(planInc || tot.inc) === 0 ? <p className="text-[13px] text-muted">Chưa có thu nhập dự kiến hoặc thực tế trong kỳ này để tính gợi ý.</p> : (
          <>
            <p className="mt-0 mb-3 text-[12px] text-muted">Tính trên {planInc > 0 ? "thu nhập dự kiến" : "thu nhập thực tế"} của kỳ đang xem.</p>
            <div className="grid gap-3 sm:grid-cols-3">
              {[["Nhu cầu thiết yếu", 0.5, "nhà ở, ăn uống, hóa đơn, đi lại"], ["Mong muốn", 0.3, "giải trí, mua sắm, du lịch"], ["Tiết kiệm & đầu tư", 0.2, "quỹ khẩn cấp, mục tiêu, đầu tư"]].map(([name, r, hint]) => (
                <div key={name as string} className="rounded-xl border border-line-light bg-surface-alt px-4 py-3">
                  <div className="text-xs font-semibold text-muted">{name as string} · {Math.round((r as number) * 100)}%</div>
                  <div className="mt-1 font-mono text-lg font-bold">{fmt(Math.round((planInc || tot.inc) * (r as number)))}đ</div>
                  <div className="text-[11px] text-muted">{hint as string}</div>
                </div>
              ))}
            </div>
          </>
        )}
      </Card>
    </div>
  );
}
