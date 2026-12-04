import type { Account, Transaction, TxType } from "./types";
import { catInfo, catList, fallbackCategory } from "./categories";
import { newId } from "./id";

const HEAD = ["Ngày", "Loại", "Danh mục", "Số tiền", "Ghi chú", "Tài khoản", "Nơi chi/Nguồn thu", "Nhãn"];
const TYPE_LABEL: Record<TxType, string> = { income: "Thu nhập", expense: "Chi tiêu" };
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const esc = (s: string) => (/[",;\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
const labelOf = (t: Transaction) => catInfo(t.category).label;

/** CSV mở được trực tiếp bằng Excel (có BOM UTF-8, dấu phân cách ;) */
export function toCsv(tx: Transaction[], accounts: Account[] = []): string {
  const accName = (id: string) => accounts.find((a) => a.id === id)?.name ?? id;
  const rows = [...tx]
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((t) => [t.date, TYPE_LABEL[t.type], labelOf(t), String(t.amount), t.note, accName(t.account), t.payee, t.tags.join(", ")].map(esc).join(";"));
  return "﻿" + [HEAD.join(";"), ...rows].join("\r\n");
}

function splitRecords(text: string, delim: string): string[][] {
  const out: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') q = false;
      else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === delim) { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); cell = "";
      if (row.some((c) => c.trim())) out.push(row);
      row = [];
    } else cell += ch;
  }
  row.push(cell);
  if (row.some((c) => c.trim())) out.push(row);
  return out;
}

function parseDate(s: string): string | null {
  const v = s.trim();
  if (DATE_RE.test(v)) return v;
  const m = v.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  return null;
}

function findCategory(type: TxType, raw: string): string {
  const key = raw.trim().toLowerCase();
  const hit = catList(type).find((c) => c.label.toLowerCase() === key || c.id === key);
  return hit ? hit.id : fallbackCategory(type);
}

export interface ImportResult { items: Transaction[]; skipped: number }

export function parseCsv(text: string, accounts: Account[] = []): ImportResult {
  const defaultAcc = accounts[0]?.id ?? "tien_mat";
  const clean = text.replace(/^﻿/, "");
  const first = clean.split(/\r?\n/, 1)[0] ?? "";
  const delim = first.includes(";") ? ";" : first.includes("\t") ? "\t" : ",";
  const records = splitRecords(clean, delim);
  const body = records[0]?.[0]?.trim().toLowerCase() === "ngày" ? records.slice(1) : records;
  const items: Transaction[] = [];
  let skipped = 0;
  for (const r of body) {
    const date = parseDate(r[0] ?? "");
    const typeRaw = (r[1] ?? "").trim().toLowerCase();
    const type: TxType | null = /^(thu|income)/.test(typeRaw) ? "income" : /^(chi|expense)/.test(typeRaw) ? "expense" : null;
    const amount = parseInt((r[3] ?? "").replace(/[^\d]/g, ""), 10);
    if (!date || !type || !amount || amount < 1) { skipped++; continue; }
    const accKey = (r[5] ?? "").trim().toLowerCase();
    const account = accounts.find((a) => a.name.toLowerCase() === accKey || a.id === accKey)?.id ?? defaultAcc;
    const tags = (r[7] ?? "").split(/[,#]/).map((x) => x.trim()).filter(Boolean);
    items.push({ id: newId(), type, amount, category: findCategory(type, r[2] ?? ""), date, note: (r[4] ?? "").trim(), account, payee: (r[6] ?? "").trim(), tags });
  }
  return { items, skipped };
}

export function parseJson(text: string, accounts: Account[] = []): ImportResult {
  const defaultAcc = accounts[0]?.id ?? "tien_mat";
  const data = JSON.parse(text) as unknown;
  if (!Array.isArray(data)) throw new Error("File không đúng định dạng");
  const items: Transaction[] = [];
  let skipped = 0;
  for (const r of data as Record<string, unknown>[]) {
    const type = r?.type;
    const amount = Number(r?.amount);
    const date = typeof r?.date === "string" ? r.date : "";
    if ((type !== "income" && type !== "expense") || !(amount >= 1) || !DATE_RE.test(date)) { skipped++; continue; }
    items.push({
      id: newId(),
      type,
      amount: Math.round(amount),
      category: typeof r.category === "string" && catList(type).some((c) => c.id === r.category) ? r.category : fallbackCategory(type),
      date,
      note: typeof r.note === "string" ? r.note : "",
      account: typeof r.account === "string" && accounts.some((a) => a.id === r.account) ? r.account : defaultAcc,
      payee: typeof r.payee === "string" ? r.payee : "",
      tags: Array.isArray(r.tags) ? r.tags.map(String) : [],
    });
  }
  return { items, skipped };
}

// ---------- Sao lưu toàn bộ (giao dịch + danh mục + tài khoản + ngân sách + mục tiêu) ----------
import type { Category, Goal, Store } from "./types";

export const BACKUP_FORMAT = "chitieu-backup";

export interface Bundle { tx: Transaction[]; accounts: Account[]; categories: Category[]; budgets: Record<string, number>; goals: Goal[] }

export function toBundleJson(s: Store): string {
  const bundle = {
    format: BACKUP_FORMAT,
    version: 2,
    exportedAt: new Date().toISOString(),
    tx: s.tx.filter((t) => !t.isSample).map((t) => ({ id: t.id, type: t.type, amount: t.amount, category: t.category, date: t.date, note: t.note, account: t.account, payee: t.payee, tags: t.tags })),
    accounts: s.accounts,
    categories: s.categories,
    budgets: s.budgets,
    goals: s.goals.filter((g) => !g.isSample),
  };
  return JSON.stringify(bundle, null, 2);
}

/** Trả về null nếu file không phải bản sao lưu toàn bộ (khi đó dùng cách nhập giao dịch cũ) */
export function parseBundle(text: string): Bundle | null {
  let d: unknown;
  try { d = JSON.parse(text); } catch { return null; }
  if (!d || typeof d !== "object" || (d as { format?: string }).format !== BACKUP_FORMAT) return null;
  const o = d as Record<string, unknown>;
  const arr = <T,>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);
  const tx = arr<Transaction>(o.tx).filter((t) => t && (t.type === "income" || t.type === "expense") && Number(t.amount) >= 1 && /^\d{4}-\d{2}-\d{2}$/.test(String(t.date)) && t.id)
    .map((t) => ({ id: String(t.id), type: t.type, amount: Math.round(Number(t.amount)), category: String(t.category ?? ""), date: String(t.date), note: String(t.note ?? ""), account: String(t.account ?? ""), payee: String(t.payee ?? ""), tags: Array.isArray(t.tags) ? t.tags.map(String) : [] }));
  const budgets: Record<string, number> = {};
  if (o.budgets && typeof o.budgets === "object") for (const [k, v] of Object.entries(o.budgets as Record<string, unknown>)) if (Number(v) > 0 || (/@\d{4}-\d{2}$/.test(k) && Number(v) === 0)) budgets[k] = Number(v);
  return {
    tx,
    accounts: arr<Account>(o.accounts).filter((a) => a && a.id && a.name),
    categories: arr<Category>(o.categories).filter((c) => c && c.id && c.label && (c.type === "income" || c.type === "expense")),
    budgets,
    goals: arr<Goal>(o.goals).filter((g) => g && g.id && g.name && Number(g.target) > 0),
  };
}

/**
 * Gộp bản sao lưu vào dữ liệu hiện có mà KHÔNG ghi đè và KHÔNG nhân đôi:
 * mục nào đã có (trùng mã) thì giữ nguyên bản hiện tại, chỉ thêm mục mới.
 */
export function mergeBundle(s: Store, b: Bundle): { store: Store; added: { tx: number; accounts: number; categories: number; goals: number; budgets: number } } {
  const base: Store = { ...s, tx: s.tx.filter((t) => !t.isSample), goals: s.goals.filter((g) => !g.isSample) };
  const addNew = <T extends { id: string }>(cur: T[], inc: T[]) => { const have = new Set(cur.map((x) => x.id)); const fresh = inc.filter((x) => !have.has(x.id)); return { list: [...cur, ...fresh], n: fresh.length }; };
  const tx = addNew(base.tx, b.tx);
  const acc = addNew(base.accounts, b.accounts);
  const cat = addNew(base.categories, b.categories);
  const goals = addNew(base.goals, b.goals);
  const budgets = { ...b.budgets, ...base.budgets }; // ngân sách đã đặt trên máy này được ưu tiên
  const newBudgets = Object.keys(budgets).filter((k) => !(k in base.budgets)).length;
  return { store: { tx: tx.list, accounts: acc.list, categories: cat.list, goals: goals.list, budgets }, added: { tx: tx.n, accounts: acc.n, categories: cat.n, goals: goals.n, budgets: newBudgets } };
}
