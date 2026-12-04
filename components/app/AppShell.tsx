"use client";

import { useEffect, useState } from "react";
import { isDemoMode } from "@/lib/demo";
import AppLink from "../AppLink";
import Icon from "../Icon";
import ThemeToggle from "../ThemeToggle";
import { Logo } from "../Navbar";
import { Button } from "../ui";
import { AppProvider, useApp, VIEWS } from "./AppContext";
import PeriodBar from "./PeriodBar";
import TxModal from "./TxModal";
import Overview from "../views/Overview";
import Categories from "../views/Categories";
import SyncView from "../views/SyncView";
import MembersView from "../views/MembersView";
import SyncPill from "./SyncPill";
import DeviceGate from "./DeviceGate";
import RecoveryModal from "./RecoveryModal";
import { Modal } from "../ui";
import Transactions from "../views/Transactions";
import Budgets from "../views/Budgets";
import Goals from "../views/Goals";
import Accounts from "../views/Accounts";
import Reports from "../views/Reports";
import DataView from "../views/DataView";

function Shell() {
  const { view, go, s, openTx, txModal, cloud } = useApp();
  const [demo, setDemo] = useState(false);
  useEffect(() => setDemo(isDemoMode()), []);
  const isMember = cloud.workspace?.role === "member";
  const MEMBER_VIEWS = ["tong-quan", "giao-dich", "dong-bo"];
  /** Tài khoản con chỉ thấy: Tổng quan, Giao dịch, Đồng bộ. Mục Thành viên chỉ hiện khi chủ đã đăng nhập đồng bộ. */
  const navViews = VIEWS.filter((v) => (isMember ? MEMBER_VIEWS.includes(v.id) : v.id !== "thanh-vien" || !!cloud.user));
  const shown = navViews.some((v) => v.id === view) ? view : "tong-quan";
  const current = VIEWS.find((v) => v.id === shown)!;
  /** Điện thoại: thanh điều hướng dưới màn hình với các mục chính; mục còn lại nằm trong "Khác" */
  const TAB_MAIN = ["tong-quan", "giao-dich", "ngan-sach", "bao-cao"];
  const tabViews = navViews.filter((v) => TAB_MAIN.includes(v.id));
  const moreViews = navViews.filter((v) => !TAB_MAIN.includes(v.id));
  const [moreOpen, setMoreOpen] = useState(false);
  const moreActive = moreViews.some((v) => v.id === shown);
  const gated = !!cloud.user && cloud.device.status !== "approved";
  const showPeriod = !gated && view !== "thanh-vien" && view !== "tai-khoan" && view !== "du-lieu" && view !== "muc-tieu" && view !== "danh-muc" && view !== "dong-bo";

  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[240px_minmax(0,1fr)]">
      <aside className="sticky top-0 hidden h-screen flex-col bg-side-bg px-3 py-5 text-side-fg lg:flex">
        <div className="px-2 pb-6"><AppLink href="/" aria-label="Trang giới thiệu"><Logo light /></AppLink></div>
        <nav aria-label="Chức năng" className="flex flex-1 flex-col gap-0.5 overflow-y-auto">
          {navViews.map((v) => {
            const active = v.id === shown;
            const c = `color-mix(in srgb, var(--cat-${v.color}) 62%, white)`;
            return (
              <button key={v.id} type="button" onClick={() => go(v.id)} aria-current={active ? "page" : undefined}
                className={`flex cursor-pointer items-center gap-3 rounded-lg border-none px-2.5 py-2 text-left text-[14px] font-medium transition-colors ${active ? "bg-white/12 font-semibold text-white" : "bg-transparent text-side-fg hover:bg-white/7 hover:text-white"}`}>
                <span className="flex size-7 items-center justify-center rounded-lg" style={{ background: `color-mix(in srgb, var(--cat-${v.color}) ${active ? 38 : 22}%, transparent)`, color: c }}>
                  <Icon name={v.icon} className="size-4" />
                </span>
                {v.label}
              </button>
            );
          })}
        </nav>
        <div className="flex items-center justify-between gap-2 border-t border-side-line px-1 pt-4">
          <AppLink href="/" className="text-[13px] font-medium text-side-fg hover:text-white">← Trang giới thiệu</AppLink>
          <ThemeToggle onDark />
        </div>
      </aside>

      <div className="min-w-0">
        <header className="sticky top-0 z-30 border-b border-line-light bg-bg/90 backdrop-blur-md">
          <div className="mx-auto flex max-w-[1100px] flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 sm:px-6">
            <div className="flex w-full items-center justify-between gap-2 lg:hidden">
              <AppLink href="/" aria-label="Trang giới thiệu"><Logo /></AppLink>
              <ThemeToggle />
            </div>
            <h1 className="hidden text-lg font-extrabold tracking-[-0.02em] lg:block">{current.label}</h1>
            <div className="flex flex-wrap items-center gap-2 lg:ml-auto">
              <SyncPill />
              {showPeriod && <PeriodBar />}
              {!gated && <Button variant="primary" onClick={() => openTx(null)} className="max-lg:hidden !h-9 !border-0 !bg-gradient-to-r !from-brand-from !to-brand-to"><Icon name="plus" className="size-4" />Thêm giao dịch</Button>}
            </div>
          </div>
        </header>

        <main className="mx-auto max-w-[1100px] px-4 py-6 pb-32 sm:px-6 lg:pb-6">
          {!s.ready ? <Skeleton /> : gated ? <DeviceGate /> : (
            <>
              {cloud.notice && (
                <div role="alert" className="mb-5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line-light bg-warn-soft px-3.5 py-2.5 text-[13px] font-medium text-warn">
                  <span>⚠️ {cloud.notice}</span>
                  <Button onClick={cloud.dismissNotice} className="!py-1 text-xs">Đã hiểu</Button>
                </div>
              )}
              {cloud.pendingDevices.length > 0 && view !== "dong-bo" && (
                <button type="button" onClick={() => go("dong-bo")} className="mb-5 flex w-full cursor-pointer flex-wrap items-center justify-between gap-2 rounded-lg border border-line-light bg-warn-soft px-3.5 py-2.5 text-left text-[13px] font-medium text-warn">
                  <span>🔐 Có {cloud.pendingDevices.length} thiết bị đang xin vào: {cloud.pendingDevices.map((d) => d.name || "Thiết bị lạ").join(", ")}. Nhập mã để cho phép.</span>
                  <span className="font-semibold underline">Xem và duyệt</span>
                </button>
              )}
              {!demo && view !== "dong-bo" && !cloud.user && cloud.authReady && (
                <button type="button" onClick={() => go("dong-bo")} className="mb-5 flex w-full cursor-pointer flex-wrap items-center justify-between gap-2 rounded-lg border border-line-light bg-surface px-3.5 py-2.5 text-left text-[13px] text-fg-2">
                  <span>📵 <b>Dữ liệu chỉ lưu trên thiết bị này.</b> Điện thoại và máy tính khác sẽ không thấy dữ liệu bạn nhập ở đây{cloud.configured ? ". Đăng nhập để đồng bộ." : ". Cần bật đồng bộ (xem hướng dẫn)."}</span>
                  <span className="font-semibold text-accent">{cloud.configured ? "Đăng nhập" : "Cách bật đồng bộ"}</span>
                </button>
              )}
              {demo && (
                <div role="status" className="mb-5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-warn/40 bg-warn-soft px-3 py-2 text-[12px] font-medium text-fg-2 sm:px-3.5 sm:py-2.5 sm:text-[13px]">
                  <span>🧪 <b>Chế độ xem thử</b><span className="hidden sm:inline">: dữ liệu giả lập thu chi cả năm 2026, lưu riêng trên trình duyệt này, không đồng bộ và không ảnh hưởng dữ liệu thật của bạn.</span><span className="sm:hidden"> · dữ liệu giả lập 2026, không đồng bộ</span></span>
                  <span className="flex gap-2">
                    {process.env.NEXT_PUBLIC_STATIC_PREVIEW !== "1" && <a href="/ung-dung" className="rounded-lg border border-line bg-surface px-3 py-1 text-xs font-semibold text-fg no-underline">Thoát chế độ xem thử</a>}
                    <Button onClick={s.restoreSamples} className="!py-1 text-xs">Nạp lại dữ liệu demo</Button>
                  </span>
                </div>
              )}
              {!demo && s.hasSamples && view !== "du-lieu" && !cloud.user && (
                <div className="mb-5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line-light bg-accent-soft px-3.5 py-2.5 text-[13px] font-medium text-fg-2">
                  <span>📌 Đang hiển thị dữ liệu mẫu. Thêm giao dịch đầu tiên của bạn, dữ liệu mẫu sẽ tự biến mất.</span>
                  <Button onClick={s.clearSamples} className="!py-1 text-xs">Xóa dữ liệu mẫu</Button>
                </div>
              )}
              {shown === "tong-quan" && <Overview />}
              {shown === "giao-dich" && <Transactions />}
              {shown === "ngan-sach" && <Budgets />}
              {shown === "muc-tieu" && <Goals />}
              {shown === "tai-khoan" && <Accounts />}
              {shown === "bao-cao" && <Reports />}
              {shown === "danh-muc" && <Categories />}
              {shown === "thanh-vien" && <MembersView />}
              {shown === "dong-bo" && <SyncView />}
              {shown === "du-lieu" && <DataView />}
            </>
          )}
        </main>
      </div>
      <nav data-tabbar aria-label="Chức năng" className="fixed inset-x-0 bottom-0 z-40 border-t border-line-light bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md lg:hidden">
        <div className="mx-auto flex max-w-[560px] items-stretch justify-around px-1">
          {tabViews.map((v) => {
            const active = v.id === shown;
            return (
              <button key={v.id} type="button" onClick={() => { setMoreOpen(false); go(v.id); }} aria-current={active ? "page" : undefined}
                className={`flex min-h-[58px] flex-1 cursor-pointer flex-col items-center justify-center gap-0.5 border-none bg-transparent px-1 text-[11px] font-semibold ${active ? "text-accent" : "text-muted"}`}>
                <span className="flex h-6 w-11 items-center justify-center rounded-full" style={active ? { background: `color-mix(in srgb, var(--cat-${v.color}) 18%, transparent)`, color: `var(--cat-${v.color})` } : undefined}><Icon name={v.icon} className="size-[18px]" /></span>
                {v.label}
              </button>
            );
          })}
          {moreViews.length > 0 && (
            <button type="button" onClick={() => setMoreOpen(true)} aria-haspopup="dialog" aria-current={moreActive ? "page" : undefined}
              className={`flex min-h-[58px] flex-1 cursor-pointer flex-col items-center justify-center gap-0.5 border-none bg-transparent px-1 text-[11px] font-semibold ${moreActive ? "text-accent" : "text-muted"}`}>
              <span className="flex h-6 w-11 items-center justify-center rounded-full text-[18px] leading-none">{moreActive ? <Icon name={current.icon} className="size-[18px]" /> : "☰"}</span>
              {moreActive ? current.label : "Khác"}
            </button>
          )}
        </div>
      </nav>
      {moreOpen && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Các mục khác">
          <button type="button" aria-label="Đóng" onClick={() => setMoreOpen(false)} className="absolute inset-0 cursor-default border-none bg-black/40" />
          <div className="absolute inset-x-0 bottom-0 rounded-t-2xl border-t border-line-light bg-surface px-4 pt-3 pb-[max(20px,env(safe-area-inset-bottom))] shadow-pop">
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-line" aria-hidden="true" />
            <div className="mb-2 flex items-center justify-between"><span className="text-[13px] font-bold">Các mục khác</span><ThemeToggle /></div>
            <ul className="m-0 grid list-none grid-cols-3 gap-2 p-0">
              {moreViews.map((v) => (
                <li key={v.id}>
                  <button type="button" onClick={() => { setMoreOpen(false); go(v.id); }} aria-current={v.id === shown ? "page" : undefined}
                    className={`flex w-full cursor-pointer flex-col items-center gap-1.5 rounded-xl border px-1 py-3 text-[12px] font-semibold ${v.id === shown ? "border-accent bg-accent-soft text-accent" : "border-line-light bg-surface-alt text-fg-2"}`}>
                    <span style={{ color: `var(--cat-${v.color})` }}><Icon name={v.icon} className="size-5" /></span>{v.label}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
      {!gated && <button type="button" onClick={() => openTx(null)} aria-label="Thêm giao dịch"
        className="fixed right-4 bottom-[calc(72px+env(safe-area-inset-bottom))] z-40 flex size-14 cursor-pointer items-center justify-center rounded-full border-none bg-gradient-to-r from-brand-from to-brand-to p-0 text-white shadow-pop lg:hidden">
        <Icon name="plus" className="size-6" />
      </button>}
      {txModal.open && !gated && <TxModal />}
      {cloud.recovery && <RecoveryModal codes={cloud.recovery} />}
      {cloud.pendingConnect && (
        <Modal title="Kết nối ứng dụng tới cơ sở dữ liệu này?" onClose={cloud.declineConnect}>
          <div className="flex flex-col gap-4">
            <p className="m-0 text-[14px] leading-relaxed">Link bạn vừa mở muốn kết nối ứng dụng tới máy chủ:</p>
            <div className="rounded-lg bg-surface-alt px-3 py-2.5 text-center font-mono text-[15px] font-semibold break-all">{(() => { try { return new URL(cloud.pendingConnect.url).host; } catch { return cloud.pendingConnect.url; } })()}</div>
            <p className="m-0 rounded-lg bg-warn-soft px-3 py-2 text-xs leading-relaxed text-warn">Chỉ đồng ý nếu đây là dự án Supabase của chính bạn và link do bạn tạo (quét từ mã QR trên máy của bạn). Nếu link do người khác gửi, hãy chọn Hủy: email và mật khẩu bạn nhập sau đó sẽ được gửi tới máy chủ này.</p>
            <div className="flex justify-end gap-2 border-t border-line-light pt-3.5"><Button onClick={cloud.declineConnect}>Hủy</Button><Button variant="primary" onClick={() => void cloud.acceptConnect()}>Đúng, kết nối</Button></div>
          </div>
        </Modal>
      )}
      {cloud.choice && (
        <Modal title="Gộp dữ liệu trên máy này?" onClose={() => {}}>
          <div className="flex flex-col gap-4">
            <p className="m-0 text-[14px] leading-relaxed">Máy này đang có <b>{cloud.choice.localTx}</b> giao dịch chưa đồng bộ, còn tài khoản của bạn đã có <b>{cloud.choice.remoteTx}</b> giao dịch.</p>
            <Button variant="primary" onClick={() => void cloud.resolveChoice("merge")}>Gộp cả hai (khuyên dùng)</Button>
            <Button onClick={() => void cloud.resolveChoice("account")}>Chỉ dùng dữ liệu của tài khoản</Button>
            <p className="m-0 text-xs text-muted">Chọn "Chỉ dùng dữ liệu của tài khoản" sẽ bỏ {cloud.choice.localTx} giao dịch đang có trên máy này.</p>
          </div>
        </Modal>
      )}
    </div>
  );
}

function Skeleton() {
  return (
    <div className="animate-pulse space-y-4" aria-busy="true" aria-label="Đang tải">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{[0, 1, 2, 3].map((i) => (<div key={i} className="card h-[108px]" />))}</div>
      <div className="card h-[300px]" />
    </div>
  );
}

export default function AppShell() {
  return (
    <AppProvider>
      <Shell />
    </AppProvider>
  );
}
