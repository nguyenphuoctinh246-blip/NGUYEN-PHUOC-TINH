"use client";

import { useRef, useState } from "react";
import type { Account, Store, Transaction } from "@/lib/types";
import { downloadFile } from "@/lib/download";
import { parseBundle, parseCsv, parseJson, toBundleJson, toCsv, type Bundle } from "@/lib/exchange";
import { isoDate } from "@/lib/format";

type Msg = { kind: "ok" | "err"; text: string } | null;

export default function DataTools({
  transactions,
  accounts,
  hasSamples,
  synced = false,
  store,
  onImportBundle,
  onImport,
  onClear,
}: {
  transactions: Transaction[];
  accounts: Account[];
  hasSamples: boolean;
  /** đang đăng nhập đồng bộ: thay đổi áp dụng cho mọi thiết bị */
  synced?: boolean;
  /** toàn bộ dữ liệu, dùng cho sao lưu toàn bộ */
  store: Store;
  onImportBundle: (b: Bundle) => { tx: number; accounts: number; categories: number; goals: number; budgets: number };
  onImport: (items: Transaction[]) => void;
  onClear: () => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [msg, setMsg] = useState<Msg>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const real = transactions.filter((t) => !t.isSample);
  const stamp = isoDate(new Date());

  function exportCsv() {
    downloadFile(`chi-tieu-${stamp}.csv`, toCsv(real, accounts), "text/csv;charset=utf-8");
    setMsg({ kind: "ok", text: `Đã xuất ${real.length} giao dịch ra file Excel (CSV).` });
  }

  function exportJson() {
    downloadFile(`chi-tieu-sao-luu-${stamp}.json`, toBundleJson(store), "application/json");
    setMsg({ kind: "ok", text: `Đã tạo bản sao lưu toàn bộ: ${real.length} giao dịch, ${store.accounts.length} tài khoản, ${store.categories.length} danh mục, ${store.goals.filter((g) => !g.isSample).length} mục tiêu và ngân sách.` });
  }

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const text = await file.text();
      const isJson = file.name.toLowerCase().endsWith(".json");
      const bundle = isJson ? parseBundle(text) : null;
      if (bundle) {
        const a = onImportBundle(bundle);
        setMsg({ kind: "ok", text: `Đã nhập bản sao lưu toàn bộ: thêm ${a.tx} giao dịch, ${a.accounts} tài khoản, ${a.categories} danh mục, ${a.goals} mục tiêu, ${a.budgets} hạn mức ngân sách. Mục đã có sẵn được giữ nguyên.` });
        return;
      }
      const { items, skipped } = isJson ? parseJson(text, accounts) : parseCsv(text, accounts);
      if (items.length === 0) {
        setMsg({ kind: "err", text: "Không có dòng hợp lệ nào trong file. Hãy dùng đúng mẫu: Ngày; Loại; Danh mục; Số tiền; Ghi chú." });
        return;
      }
      onImport(items);
      setMsg({ kind: "ok", text: `Đã nhập ${items.length} giao dịch${skipped ? `, bỏ qua ${skipped} dòng không hợp lệ` : ""}.` });
    } catch {
      setMsg({ kind: "err", text: "Không đọc được file. Hãy chọn file .csv hoặc .json đã xuất từ ứng dụng." });
    }
  }

  function downloadTemplate() {
    const acc = accounts[0]?.id ?? "tien_mat";
    const sample: Transaction[] = [
      { id: "m1", type: "expense", amount: 45000, category: "an_uong", date: stamp, note: "Cà phê sáng", account: acc, payee: "Quán cafe", tags: ["hằng ngày"] },
      { id: "m2", type: "income", amount: 15000000, category: "luong", date: stamp, note: "Lương tháng", account: acc, payee: "Công ty ABC", tags: [] },
    ];
    downloadFile("mau-nhap-chi-tieu.csv", toCsv(sample, accounts), "text/csv;charset=utf-8");
  }

  const btn = "cursor-pointer rounded-lg border border-line bg-surface px-3.5 py-2 text-[13px] font-medium text-fg transition-colors hover:bg-surface-alt disabled:cursor-not-allowed disabled:opacity-50";

  return (
    <section className="card px-4 py-[18px]" aria-labelledby="data-tools-title">
      <h2 id="data-tools-title" className="card-title mb-1">Quản lý dữ liệu</h2>
      <p className="mb-3.5 text-[13px] text-muted">
        Dữ liệu lưu trên trình duyệt này. Hãy xuất file định kỳ để sao lưu hoặc chuyển sang máy khác.
      </p>

      <div className="flex flex-wrap gap-2">
        <button type="button" className={btn} onClick={exportCsv} disabled={real.length === 0}>Xuất Excel (.csv)</button>
        <button type="button" className={btn} onClick={exportJson} disabled={real.length === 0 && store.goals.length === 0}>Sao lưu toàn bộ (.json)</button>
        <button type="button" className={btn} onClick={() => fileRef.current?.click()}>Nhập từ file</button>
        <button type="button" className={btn} onClick={downloadTemplate}>Tải file mẫu</button>
        <input ref={fileRef} type="file" accept=".csv,.json,text/csv,application/json" onChange={onFile} className="hidden" aria-label="Chọn file để nhập" />

        <span className="grow" />
        {confirmClear ? (
          <>
            <button type="button" className="cursor-pointer rounded-lg border-none bg-expense px-3.5 py-2 text-[13px] font-semibold text-white"
              onClick={() => { onClear(); setConfirmClear(false); setMsg({ kind: "ok", text: "Đã xóa toàn bộ dữ liệu." }); }}>
              Xác nhận xóa tất cả
            </button>
            <button type="button" className={btn} onClick={() => setConfirmClear(false)}>Hủy</button>
          </>
        ) : (
          <button type="button" className={`${btn} text-expense`} onClick={() => setConfirmClear(true)} disabled={transactions.length === 0}>
            Xóa tất cả
          </button>
        )}
      </div>

      {hasSamples && <p className="mt-3 text-xs text-muted">Dữ liệu mẫu không được đưa vào file xuất.</p>}
      {synced && confirmClear && <p role="alert" className="mt-3 rounded-lg bg-expense-soft px-3 py-2 text-[13px] font-medium text-expense">Bạn đang đăng nhập đồng bộ: dữ liệu trên mọi thiết bị dùng tài khoản này cũng sẽ bị xóa.</p>}
      {msg && (
        <p role="status" className={`mt-3 rounded-lg px-3 py-2 text-[13px] font-medium ${msg.kind === "ok" ? "bg-income-soft text-income" : "bg-expense-soft text-expense"}`}>
          {msg.text}
        </p>
      )}
      <p className="mt-3 text-xs text-muted">
        File nhập .csv gồm các cột cách nhau bằng dấu chấm phẩy: Ngày (2026-11-08 hoặc 08/11/2026); Loại (Thu nhập hoặc Chi tiêu); Danh mục; Số tiền; Ghi chú; Tài khoản; Nơi chi/Nguồn thu; Nhãn. Ba cột cuối có thể để trống.
      </p>
    </section>
  );
}
