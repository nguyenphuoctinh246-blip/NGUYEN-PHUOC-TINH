"use client";

import { useMemo, useState } from "react";
import { budgetRows, compare, monthlyPlanVsActual, planTotal } from "@/lib/budget";
import { catInfo, catList } from "@/lib/categories";
import { fmt, fmtK } from "@/lib/format";
import { inPeriod, periodProgress, totals, type Period } from "@/lib/period";
import type { Transaction, TxType } from "@/lib/types";
import { Card, Progress } from "./ui";

type Budgets = Record<string, number>;
const sign = (n: number) => (n > 0 ? "+" : n < 0 ? "-" : "");

/** Màu và nhận xét theo loại: chi vượt kế hoạch là xấu, thu vượt kế hoạch là tốt */
function verdict(type: TxType, plan: number, actual: number) {
  if (plan <= 0) return { tone: "text-muted", bar: "accent" as const, text: "Chưa đặt kế hoạch" };
  const pct = (actual / plan) * 100;
  if (type === "expense") return pct > 100 ? { tone: "text-expense", bar: "expense" as const, text: `Vượt ${fmt(actual - plan)}đ` } : { tone: "text-income", bar: (pct >= 80 ? "warn" : "income") as "warn" | "income", text: `Còn ${fmt(plan - actual)}đ` };
  return pct >= 100 ? { tone: "text-income", bar: "income" as const, text: `Vượt kế hoạch ${fmt(actual - plan)}đ` } : { tone: "text-warn", bar: (pct >= 80 ? "warn" : "accent") as "warn" | "accent", text: `Còn thiếu ${fmt(plan - actual)}đ` };
}

function Line({ label, type, plan, actual, marker }: { label: string; type: TxType; plan: number; actual: number; marker?: number | null }) {
  const c = compare(plan, actual);
  const v = verdict(type, plan, actual);
  return (
    <div className="py-3 first:pt-0 last:pb-0">
      <div className="mb-1 flex flex-wrap items-baseline justify-between gap-x-3 text-[13px]">
        <span className="font-semibold">{label}</span>
        <span className={`font-mono text-xs font-semibold ${v.tone}`}>{c.pct === null ? "–" : `${c.pct.toFixed(0)}%`} · {v.text}</span>
      </div>
      <div className="mb-1.5 grid grid-cols-2 gap-2 text-xs text-muted">
        <span>Kế hoạch <b className="font-mono font-semibold text-fg">{fmt(plan)}đ</b></span>
        <span className="text-right">Thực hiện <b className="font-mono font-semibold text-fg">{fmt(actual)}đ</b></span>
      </div>
      {plan > 0 && <Progress pct={c.pct ?? 0} tone={v.bar} marker={marker} />}
    </div>
  );
}

function Block({ title, subtitle, period, tx, budgets }: { title: string; subtitle?: string; period: Period; tx: Transaction[]; budgets: Budgets }) {
  const inP = tx.filter((t) => inPeriod(t, period));
  const t = totals(inP);
  const incIds = catList("income").map((c) => c.id);
  const expIds = catList("expense").map((c) => c.id);
  const planInc = planTotal(budgets, incIds, period);
  const planExp = planTotal(budgets, expIds, period);
  const planBal = planInc - planExp;
  const [detail, setDetail] = useState(false);
  const none = planInc === 0 && planExp === 0;
  const balCmp = planBal !== 0 || t.bal !== 0;

  return (
    <Card title={title} icon="pie" color={4}>
      {subtitle && <p className="mt-0 mb-2.5 text-xs text-muted">{subtitle}</p>}
      {none && <p className="mb-3 rounded-lg bg-warn-soft px-3 py-2 text-[12px] text-warn">Chưa có kế hoạch cho kỳ này. Vào mục Hoạch định để đặt thu nhập dự kiến và ngân sách chi.</p>}
      <div className="flex flex-col divide-y divide-line-light">
        <Line label="Thu nhập" type="income" plan={planInc} actual={t.inc} marker={periodProgress(period)} />
        <Line label="Chi tiêu" type="expense" plan={planExp} actual={t.exp} marker={periodProgress(period)} />
        {balCmp && (
          <div className="py-3 last:pb-0">
            <div className="mb-1 text-[13px] font-semibold">Tiết kiệm (thu − chi)</div>
            <div className="grid grid-cols-2 gap-2 text-xs text-muted">
              <span>Kế hoạch <b className={`font-mono font-semibold ${planBal >= 0 ? "text-income" : "text-expense"}`}>{sign(planBal)}{fmt(Math.abs(planBal))}đ</b></span>
              <span className="text-right">Thực hiện <b className={`font-mono font-semibold ${t.bal >= 0 ? "text-income" : "text-expense"}`}>{sign(t.bal)}{fmt(Math.abs(t.bal))}đ</b></span>
            </div>
          </div>
        )}
      </div>
      <button type="button" aria-expanded={detail} onClick={() => setDetail(!detail)} className="mt-3 cursor-pointer border-none bg-transparent p-0 text-xs font-semibold text-accent">{detail ? "Ẩn chi tiết theo khoản mục" : "Xem chi tiết theo khoản mục"}</button>
      {detail && (["income", "expense"] as const).map((type) => {
        const rows = budgetRows(budgets, inP, period, type, (type === "income" ? incIds : expIds)).filter((r) => r.limit > 0 || r.spent > 0);
        return (
          <div key={type} className="mt-3 overflow-x-auto">
            <table aria-label={type === "income" ? "Chi tiết thu theo khoản mục" : "Chi tiết chi theo khoản mục"} className="w-full border-collapse text-[12px]">
              <thead><tr className="text-left text-muted"><th className="py-1 pr-2 font-semibold">{type === "income" ? "Khoản thu" : "Khoản chi"}</th><th className="py-1 pr-2 text-right font-semibold">Kế hoạch</th><th className="py-1 pr-2 text-right font-semibold">Thực hiện</th><th className="py-1 text-right font-semibold">Chênh lệch</th></tr></thead>
              <tbody>
                {rows.length === 0 && <tr><td colSpan={4} className="py-2 text-center text-muted">Chưa có dữ liệu.</td></tr>}
                {rows.map((r) => {
                  const d = r.spent - r.limit;
                  const good = type === "expense" ? d <= 0 : d >= 0;
                  return (
                    <tr key={r.cat} className="border-t border-line-light">
                      <td className="py-1.5 pr-2">{catInfo(r.cat).icon} {catInfo(r.cat).label}</td>
                      <td className="py-1.5 pr-2 text-right font-mono">{r.limit ? fmt(r.limit) : "–"}</td>
                      <td className="py-1.5 pr-2 text-right font-mono">{fmt(r.spent)}</td>
                      <td className={`py-1.5 text-right font-mono font-semibold ${r.limit ? (good ? "text-income" : "text-expense") : "text-muted"}`}>{r.limit ? `${sign(d)}${fmt(Math.abs(d))}` : "–"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        );
      })}
    </Card>
  );
}

const W = 720, H = 240, PAD = { t: 10, r: 12, b: 30, l: 50 };

function PlanChart({ tx, budgets, year }: { tx: Transaction[]; budgets: Budgets; year: number }) {
  const [type, setType] = useState<TxType>("expense");
  const ids = catList(type).map((c) => c.id);
  const data = useMemo(() => monthlyPlanVsActual(budgets, tx, year, type, ids), [budgets, tx, year, type, ids.join(",")]); // eslint-disable-line react-hooks/exhaustive-deps
  const maxVal = Math.max(...data.map((d) => Math.max(d.plan, d.actual)), 1);
  const mag = Math.pow(10, Math.floor(Math.log10(maxVal)));
  const niceMax = Math.ceil(maxVal / mag) * mag;
  const plotW = W - PAD.l - PAD.r, plotH = H - PAD.t - PAD.b, gw = plotW / 12, bw = Math.min(22, gw * 0.5);
  const y = (v: number) => PAD.t + plotH - (v / niceMax) * plotH;
  const barColor = (d: { plan: number; actual: number }) => (d.plan <= 0 ? "var(--accent)" : type === "expense" ? (d.actual > d.plan ? "var(--expense)" : "var(--income)") : d.actual >= d.plan ? "var(--income)" : "var(--warn)");
  const hasPlan = data.some((d) => d.plan > 0);
  return (
    <section className="card min-w-0 px-4 py-[18px]">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h3 className="m-0 text-[15px] font-bold">Thực hiện so với kế hoạch từng tháng, năm {year}</h3>
        <div role="tablist" aria-label="Loại biểu đồ kế hoạch" className="inline-flex gap-1 rounded-lg border border-line-light bg-surface-alt p-0.5">
          {([["expense", "Chi"], ["income", "Thu"]] as const).map(([k, l]) => (
            <button key={k} role="tab" aria-selected={type === k} onClick={() => setType(k)} className={`cursor-pointer rounded-md border-none px-3 py-1 text-xs font-semibold ${type === k ? "bg-surface text-fg shadow-sm" : "bg-transparent text-muted"}`}>{l}</button>
          ))}
        </div>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full" role="img" aria-label={`Biểu đồ thực hiện so với kế hoạch ${type === "expense" ? "chi" : "thu"} 12 tháng năm ${year}`}>
        {[0, 0.25, 0.5, 0.75, 1].map((f, i) => (
          <g key={i}><line x1={PAD.l} x2={W - PAD.r} y1={y(niceMax * f)} y2={y(niceMax * f)} stroke="var(--line-light)" /><text x={PAD.l - 6} y={y(niceMax * f) + 3.5} textAnchor="end" fontSize="10" fill="var(--muted)">{fmtK(niceMax * f)}</text></g>
        ))}
        {data.map((d, i) => {
          const cx = PAD.l + gw * i + gw / 2;
          return (
            <g key={d.month}>
              <title>{`Tháng ${d.month}: kế hoạch ${fmt(d.plan)}đ, thực hiện ${fmt(d.actual)}đ`}</title>
              <rect x={cx - bw / 2} y={y(d.actual)} width={bw} height={Math.max(PAD.t + plotH - y(d.actual), d.actual > 0 ? 1 : 0)} rx="3" fill={barColor(d)} opacity="0.88" />
              {d.plan > 0 && <line x1={cx - bw / 2 - 4} x2={cx + bw / 2 + 4} y1={y(d.plan)} y2={y(d.plan)} stroke="var(--fg)" strokeWidth="2.2" strokeLinecap="round" />}
              <text x={cx} y={H - 10} textAnchor="middle" fontSize="10.5" fill="var(--muted)">T{d.month}</text>
            </g>
          );
        })}
      </svg>
      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-muted">
        <span className="flex items-center gap-1"><span className="inline-block h-2 w-3 rounded-sm" style={{ background: "var(--income)" }} />{type === "expense" ? "Chi trong mức" : "Thu đạt kế hoạch"}</span>
        <span className="flex items-center gap-1"><span className="inline-block h-2 w-3 rounded-sm" style={{ background: type === "expense" ? "var(--expense)" : "var(--warn)" }} />{type === "expense" ? "Chi vượt kế hoạch" : "Thu chưa đạt"}</span>
        <span className="flex items-center gap-1"><span className="inline-block h-0.5 w-3.5 rounded-sm" style={{ background: "var(--fg)" }} />Kế hoạch của tháng</span>
      </div>
      {!hasPlan && <p className="mt-2 mb-0 text-xs text-muted">Chưa có kế hoạch {type === "expense" ? "chi" : "thu"} cho năm này (mục Hoạch định).</p>}
    </section>
  );
}

/** Báo cáo tổng: thực hiện thu/chi so với ngân sách tháng và ngân sách năm */
export default function PlanVsActual({ tx, budgets, period }: { tx: Transaction[]; budgets: Budgets; period: Period }) {
  const now = new Date();
  const month = period.month || (period.year === now.getFullYear() ? now.getMonth() + 1 : 12);
  return (
    <>
      <div className="grid gap-4 md:grid-cols-2">
        <Block title={`So với ngân sách tháng ${month}/${period.year}`} subtitle={period.month ? undefined : "Đang xem cả năm nên hiển thị tháng gần nhất. Chọn tháng ở thanh phía trên để xem tháng khác."} period={{ year: period.year, month }} tx={tx} budgets={budgets} />
        <Block title={`So với ngân sách năm ${period.year}`} subtitle="Ngân sách năm = tổng kế hoạch 12 tháng." period={{ year: period.year, month: 0 }} tx={tx} budgets={budgets} />
      </div>
      <PlanChart tx={tx} budgets={budgets} year={period.year} />
    </>
  );
}
