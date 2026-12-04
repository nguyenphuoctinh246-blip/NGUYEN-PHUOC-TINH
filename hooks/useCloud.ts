"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { createEphemeralCloud, getCloud } from "@/lib/cloud/client";
import { clearConnectHash, getCloudConfig, parseConnectHash, saveCloudConfig, shareLink, type CloudConfig } from "@/lib/cloud/config";
import {
  approveDevice, createRecoveryCodes, denyDevice, deviceIdentity, forgetDevice, listDevices, myDevice,
  registerDevice, revokeDevice, useRecoveryCode, type DeviceInfo,
} from "@/lib/cloud/device";
import { SyncEngine, type ProbeStep, type Snapshot, type SyncInfo, type VerifyRow } from "@/lib/cloud/engine";
import { toLoginEmail } from "@/lib/cloud/username";
import {
  createInvite, joinWorkspace, listInvites, myWorkspace, removeMember, resetMemberPassword, revokeInvite, updateMember, workspacePeople,
  type Invite, type Person, type Workspace,
} from "@/lib/cloud/workspace";
import type { StoreApi } from "./useStore";

const LINK_KEY = "vn_cloud_uid";
const SNAP_KEY = "vn_cloud_snap_";
const IDLE: SyncInfo = { status: "idle", pending: 0, lastSync: null, message: "", realtime: false };

const readLink = () => { try { return localStorage.getItem(LINK_KEY); } catch { return null; } };
const writeLink = (v: string | null) => { try { if (v) localStorage.setItem(LINK_KEY, v); else localStorage.removeItem(LINK_KEY); } catch { /* bỏ qua */ } };
const errMsg = (e: unknown) => (e instanceof Error ? e.message : (e as { message?: string })?.message ?? "Lỗi không xác định");

export function viAuthError(msg: string): string {
  const m = msg.toLowerCase();
  if (m.includes("invalid login")) return "Sai tên đăng nhập (hoặc email) hoặc mật khẩu.";
  if (m.includes("already registered") || m.includes("already been registered")) return "Tên đăng nhập (hoặc email) này đã có người dùng. Hãy chọn tên khác, hoặc chuyển sang tab Đăng nhập nếu đó là của bạn.";
  if (m.includes("at least") && m.includes("password")) return "Mật khẩu cần tối thiểu 6 ký tự.";
  if (m.includes("not confirmed")) return "Email chưa được xác nhận. Hãy mở email xác nhận rồi đăng nhập lại.";
  if (m.includes("invalid") && m.includes("email")) return "Email không hợp lệ.";
  const wait = msg.match(/after (\d+) seconds?/i);
  if (wait) return `Vừa thử xong, vui lòng chờ ${wait[1]} giây rồi thử lại.`;
  if (m.includes("email") && (m.includes("rate limit") || m.includes("over_email"))) return "Supabase đang giới hạn số email xác nhận gửi đi (gói miễn phí chỉ vài email mỗi giờ). Cách nhanh nhất: trong Supabase mở Authentication → Users → Add user → Create new user, nhập email và mật khẩu, tick \"Auto Confirm User\", rồi quay lại đây dùng tab Đăng nhập. Hoặc mở email xác nhận đã nhận trước đó (kiểm tra cả thư rác), hoặc chờ khoảng 1 giờ.";
  if (m.includes("rate limit") || m.includes("too many")) return "Thao tác quá nhanh. Vui lòng thử lại sau ít phút.";
  if (m.includes("not valid json") || m.includes("unexpected token") || m.includes("<!doctype")) return "Địa chỉ Supabase đã nhập không đúng (máy chủ trả về một trang web thay vì dữ liệu). Hãy bấm Kiểm tra kết nối bên dưới, rồi nhập lại Project URL.";
  if (m.includes("fetch") || m.includes("network") || m.includes("failed to")) return "Không kết nối được máy chủ. Kiểm tra mạng rồi thử lại.";
  return msg;
}

export interface PendingChoice { localTx: number; remoteTx: number }
/** checking: đang kiểm tra · approved: được phép · pending: chờ xác nhận bằng mã · denied: bị từ chối · error: lỗi */
export interface DeviceState { status: "checking" | "approved" | "pending" | "denied" | "error"; code?: string; message?: string; legacy?: boolean }

/** Đăng nhập + duyệt thiết bị bằng mã + đồng bộ dữ liệu giữa các thiết bị (Supabase). */
export function useCloud(s: StoreApi) {
  const [cfg, setCfg] = useState<CloudConfig | null>(null);
  const [cfgReady, setCfgReady] = useState(false);
  const [pendingConnect, setPendingConnect] = useState<{ url: string; key: string } | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [sessionChecked, setSessionChecked] = useState(false);
  const [info, setInfo] = useState<SyncInfo>(IDLE);
  const [choice, setChoice] = useState<PendingChoice | null>(null);
  const [device, setDevice] = useState<DeviceState>({ status: "checking" });
  const [devices, setDevices] = useState<DeviceInfo[]>([]);
  const [recovery, setRecovery] = useState<string[] | null>(null);
  const [nonce, setNonce] = useState(0);
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [people, setPeople] = useState<Person[]>([]);
  const [invites, setInvites] = useState<Invite[]>([]);
  /** Thông báo cần giữ lại sau khi form đăng nhập biến mất (ví dụ tạo tài khoản được nhưng mã mời sai) */
  const [notice, setNotice] = useState("");
  /** Đang tạo tài khoản bằng mã mời: chờ tham gia kho xong rồi mới bắt đầu đồng bộ */
  const joinGate = useRef<Promise<void>>(Promise.resolve());
  const engine = useRef<SyncEngine | null>(null);
  const sRef = useRef(s);
  sRef.current = s;
  const infoRef = useRef<SyncInfo>(IDLE);
  infoRef.current = info;

  // Đọc cấu hình kết nối (biến môi trường, hoặc cấu hình đã nhập/nhận qua link #ket-noi=...)
  useEffect(() => {
    setPendingConnect(parseConnectHash());
    setCfg(getCloudConfig());
    setCfgReady(true);
    // Dán link kết nối vào thanh địa chỉ khi ứng dụng đang mở cũng phải hỏi xác nhận
    const onHash = () => { const p = parseConnectHash(); if (p) setPendingConnect(p); };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  useEffect(() => {
    const db = cfgReady ? getCloud() : null;
    if (!db) return;
    let alive = true;
    void db.auth.getSession().then(({ data }) => { if (alive) { setSession(data.session); setSessionChecked(true); } });
    const { data } = db.auth.onAuthStateChange((_e, sess) => setSession(sess));
    return () => { alive = false; data.subscription.unsubscribe(); };
  }, [cfgReady]);

  const configured = !!cfg;
  const authReady = cfgReady && (!configured || sessionChecked);
  const uid = session?.user.id ?? null;

  const refreshDevices = useCallback(async () => {
    const db = getCloud();
    if (!db) return;
    try { setDevices(await listDevices(db)); } catch { /* chưa được duyệt hoặc mạng lỗi */ }
  }, []);

  // 1) Khai báo thiết bị; 2) khi được duyệt thì bắt đầu đồng bộ
  useEffect(() => {
    const db = getCloud();
    if (!db || !uid || !s.ready) { setDevice({ status: "checking" }); return; }
    let cancelled = false;
    let pollTimer: ReturnType<typeof setInterval> | null = null;
    const cleanups: (() => void)[] = [];

    const startSync = async () => {
      let ws: Workspace;
      try { ws = await myWorkspace(db, uid); } catch (e) { if (!cancelled) setInfo({ ...IDLE, status: "error", message: errMsg(e) }); return; }
      if (cancelled) return;
      setWorkspace(ws);
      const isMember = ws.role === "member";
      const linkKey = ws.workspaceId === uid ? uid : `${uid}:${ws.workspaceId}`;
      const eng = new SyncEngine(db, ws.workspaceId, {
        getStore: () => sRef.current.getStore(),
        replaceStore: (st) => sRef.current.replaceAll(st),
        applyRemote: (c) => sRef.current.applyRemote(c),
        onInfo: setInfo,
      }, 500, {
        load: () => { try { const r = localStorage.getItem(SNAP_KEY + uid); return r ? (JSON.parse(r) as Snapshot) : null; } catch { return null; } },
        save: (snap) => { try { localStorage.setItem(SNAP_KEY + uid, JSON.stringify(snap)); } catch { /* bỏ qua */ } },
      }, isMember ? ["transactions"] : undefined);
      engine.current = eng;
      cleanups.push(() => { eng.stop(); engine.current = null; });
      try {
        const localTx = sRef.current.getStore().tx.filter((t) => !t.isSample).length;
        if (readLink() === linkKey) await eng.start("resume");
        else if (isMember) await eng.start("account"); // tài khoản con luôn lấy dữ liệu từ kho của chủ
        else if (localTx > 0) {
          const { tx: remoteTx } = await eng.remoteCounts();
          if (cancelled) return;
          if (remoteTx > 0) { setChoice({ localTx, remoteTx }); return; }
          await eng.start("merge");
        } else await eng.start("account");
        writeLink(linkKey);
      } catch (e) {
        if (!cancelled) setInfo({ ...IDLE, status: "error", message: errMsg(e) });
        return;
      }
      if (cancelled) return;
      // Kéo thay đổi mới định kỳ và mỗi khi quay lại ứng dụng (dự phòng khi Realtime không chạy)
      // Trước mỗi lần kéo dữ liệu, xác nhận thiết bị này vẫn còn được phép (có thể đã bị thu hồi)
      const pull = async () => {
        if (document.visibilityState !== "visible") return;
        try {
          const m = await myDevice(db);
          // Bị gỡ khỏi kho dữ liệu của chủ (hoặc đổi kho): xóa dữ liệu trên máy và bắt đầu lại
          const w = m.status === "approved" ? await myWorkspace(db, uid).catch(() => ws) : ws;
          if (m.status === "approved" && (w.workspaceId !== ws.workspaceId || w.role !== ws.role) && !cancelled) {
            writeLink(null);
            try { localStorage.removeItem(SNAP_KEY + uid); } catch { /* bỏ qua */ }
            sRef.current.resetLocal();
            setNonce((n) => n + 1);
            return;
          }
          if (m.status !== "approved" && !cancelled) {
            writeLink(null);
            try { localStorage.removeItem(SNAP_KEY + uid); } catch { /* bỏ qua */ }
            sRef.current.resetLocal(); // thiết bị bị thu hồi: xóa dữ liệu đã lưu trên máy
            setNonce((n) => n + 1);
            return;
          }
        } catch { /* lỗi mạng: bỏ qua, thử lại lần sau */ }
        void eng.pull();
      };
      const flush = () => void eng.flush();
      const iv = setInterval(pull, 6000);
      document.addEventListener("visibilitychange", pull);
      window.addEventListener("focus", pull);
      window.addEventListener("online", flush);
      cleanups.push(() => { clearInterval(iv); document.removeEventListener("visibilitychange", pull); window.removeEventListener("focus", pull); window.removeEventListener("online", flush); });
    };

    (async () => {
      try {
        deviceIdentity();
        await joinGate.current;
        if (cancelled) return;
        const r = await registerDevice(db);
        if (cancelled) return;
        if (r.kind === "legacy") { setDevice({ status: "approved", legacy: true }); await startSync(); return; }
        if (r.status === "approved") {
          setDevice({ status: "approved" });
          if (r.first && !r.hasRecovery) { try { const codes = await createRecoveryCodes(db); if (!cancelled) setRecovery(codes); } catch { /* tạo sau trong mục Đồng bộ */ } }
          await startSync();
          return;
        }
        setDevice({ status: r.status, code: r.code });
        if (r.status === "pending") {
          // Chờ thiết bị tin cậy nhập mã: hỏi trạng thái mỗi 3 giây
          pollTimer = setInterval(async () => {
            try {
              const m = await myDevice(db);
              if (cancelled) return;
              if (m.status === "approved") { if (pollTimer) clearInterval(pollTimer); pollTimer = null; setDevice({ status: "approved" }); await startSync(); }
              else if (m.status === "denied") { if (pollTimer) clearInterval(pollTimer); pollTimer = null; setDevice({ status: "denied" }); }
              else if (m.status === "pending") setDevice((d) => (d.status === "pending" ? { ...d, code: m.code ?? d.code } : d));
            } catch { /* thử lại ở lần sau */ }
          }, 3000);
        }
      } catch (e) {
        if (!cancelled) setDevice({ status: "error", message: errMsg(e) });
      }
    })();

    return () => { cancelled = true; if (pollTimer) clearInterval(pollTimer); cleanups.forEach((f) => f()); setInfo(IDLE); setDevices([]); setWorkspace(null); setPeople([]); setInvites([]); setDevice({ status: "checking" }); };
  }, [uid, s.ready, nonce]);

  // Thiết bị đã duyệt: định kỳ xem có yêu cầu mới không
  const approved = device.status === "approved" && !device.legacy;
  const isOwner = workspace?.role === "owner";
  const refreshPeople = useCallback(async () => {
    const db = getCloud();
    if (!db) return;
    try { setPeople(await workspacePeople(db)); } catch { /* chưa có tính năng hoặc mạng lỗi */ }
    if (isOwner) { try { setInvites(await listInvites(db)); } catch { /* bỏ qua */ } }
  }, [isOwner]);
  useEffect(() => {
    if (!approved) return;
    void refreshDevices();
    const iv = setInterval(() => { if (document.visibilityState === "visible") { void refreshDevices(); void refreshPeople(); } }, 8000);
    return () => clearInterval(iv);
  }, [approved, refreshDevices, refreshPeople]);
  useEffect(() => { if (approved && workspace) void refreshPeople(); }, [approved, workspace, refreshPeople]);

  // Thay đổi dữ liệu trên máy: báo cho engine
  useEffect(() => { engine.current?.notify(); }, [s.tx, s.accounts, s.budgets, s.goals, s.categories]);

  const resolveChoice = useCallback(async (mode: "account" | "merge") => {
    setChoice(null);
    if (!engine.current || !uid) return;
    try { await engine.current.start(mode); writeLink(uid); } catch (e) { setInfo({ ...IDLE, status: "error", message: errMsg(e) }); }
  }, [uid]);

  const signIn = useCallback(async (login: string, password: string) => {
    const db = getCloud(); if (!db) return "Chưa cấu hình đồng bộ.";
    const { error } = await db.auth.signInWithPassword({ email: toLoginEmail(login), password });
    return error ? viAuthError(error.message) : null;
  }, []);

  const signUp = useCallback(async (login: string, password: string) => {
    const db = getCloud(); if (!db) return { error: "Chưa cấu hình đồng bộ." };
    const { data, error } = await db.auth.signUp({ email: toLoginEmail(login), password });
    if (error) return { error: viAuthError(error.message) };
    return { needsConfirm: !data.session };
  }, []);

  /** Tạo tài khoản con: đăng ký tên đăng nhập rồi nhập mã mời để vào kho dữ liệu của chủ */
  const signUpWithInvite = useCallback(async (login: string, password: string, code: string) => {
    const db = getCloud(); if (!db) return { error: "Chưa cấu hình đồng bộ." };
    let release: () => void = () => {};
    joinGate.current = new Promise<void>((r) => { release = r; });
    try {
      const { data, error } = await db.auth.signUp({ email: toLoginEmail(login), password });
      if (error) return { error: viAuthError(error.message) };
      if (!data.session) return { error: "Dự án Supabase đang yêu cầu xác nhận email nên không dùng được tên đăng nhập. Hãy tắt Confirm email (Authentication → Sign In / Providers → Email)." };
      try { await joinWorkspace(db, code); }
      catch (e) { const m = `Đã tạo tài khoản nhưng chưa tham gia được: ${errMsg(e)} Bạn có thể nhập lại mã mời ở mục Thành viên.`; setNotice(m); return { error: m, createdOnly: true }; }
      writeLink(null);
      return { joined: true };
    } finally { release(); joinGate.current = Promise.resolve(); }
  }, []);

  /** forget = true: quên thiết bị này, lần sau đăng nhập phải được duyệt lại */
  const signOut = useCallback(async (forget = false) => {
    const db = getCloud(); if (!db) return;
    try { await engine.current?.flush(); } catch { /* bỏ qua */ }
    if (forget) { try { await revokeDevice(db, deviceIdentity().id); } catch { /* thiết bị cuối cùng thì giữ lại */ } }
    const id = session?.user.id;
    await db.auth.signOut();
    writeLink(null);
    if (forget) forgetDevice();
    try { if (id) localStorage.removeItem(SNAP_KEY + id); } catch { /* bỏ qua */ }
    sRef.current.resetLocal(); // không để lại dữ liệu cá nhân trên thiết bị dùng chung
  }, [session]);

  const syncNow = useCallback(async () => { await engine.current?.pull(); await engine.current?.flush(); }, []);
  const verify = useCallback(async (): Promise<VerifyRow[]> => (engine.current ? engine.current.verify() : []), []);
  const reload = useCallback(async () => { if (engine.current) await engine.current.start("account"); }, []);

  // ----- Thao tác với thiết bị -----
  const approve = useCallback(async (id: string, code: string) => {
    const db = getCloud(); if (!db) throw new Error("Chưa cấu hình đồng bộ.");
    const r = await approveDevice(db, id, code);
    await refreshDevices();
    return r;
  }, [refreshDevices]);
  const deny = useCallback(async (id: string) => { const db = getCloud(); if (!db) return; await denyDevice(db, id); await refreshDevices(); }, [refreshDevices]);
  const revoke = useCallback(async (id: string) => { const db = getCloud(); if (!db) return; await revokeDevice(db, id); await refreshDevices(); }, [refreshDevices]);
  const newRecoveryCodes = useCallback(async () => { const db = getCloud(); if (!db) return; setRecovery(await createRecoveryCodes(db)); }, []);
  const submitRecovery = useCallback(async (code: string) => {
    const db = getCloud(); if (!db) throw new Error("Chưa cấu hình đồng bộ.");
    const r = await useRecoveryCode(db, code);
    if (r.status === "denied") setDevice({ status: "denied" });
    return r;
  }, []);
  const dismissRecovery = useCallback(() => setRecovery(null), []);
  /** Chạy thử đồng bộ từng bước và trả về kết quả dễ đọc */
  const selfTest = useCallback(async (): Promise<ProbeStep[]> => {
    const db = getCloud();
    const steps: ProbeStep[] = [];
    if (!db || !uid) return [{ label: "Đăng nhập", ok: false, detail: "Thiết bị này chưa đăng nhập đồng bộ nên dữ liệu chỉ nằm trên máy này." }];
    steps.push({ label: "Đã đăng nhập", ok: true, detail: `mã tài khoản ${uid.slice(0, 6)}` });
    try {
      const m = await myDevice(db);
      steps.push({ label: "Thiết bị đã được duyệt", ok: m.status === "approved", detail: m.status === "approved" ? undefined : `trạng thái: ${m.status}. Cần nhập mã 6 số trên thiết bị đã duyệt.` });
      const w = await myWorkspace(db, uid);
      steps.push({ label: "Kho dữ liệu", ok: true, detail: w.role === "owner" ? "Bạn là chủ tài khoản" : `Tài khoản con "${w.name}" (${w.canViewAll ? "xem tất cả" : "chỉ xem phần mình nhập"})${w.workspaceId === uid ? "" : ", kho của chủ " + w.workspaceId.slice(0, 6)}` });
    } catch (e) { steps.push({ label: "Kiểm tra thiết bị và kho dữ liệu", ok: false, detail: errMsg(e) }); }
    if (engine.current) steps.push(...(await engine.current.probe()));
    else steps.push({ label: "Bộ đồng bộ", ok: false, detail: "Chưa khởi động (thiết bị chưa được duyệt hoặc đang tải)." });
    const i = infoRef.current;
    steps.push({ label: "Thay đổi chờ gửi", ok: i.pending === 0, detail: i.pending ? `${i.pending} thay đổi chưa gửi${i.message ? ": " + i.message : ""}` : "Không có" });
    return steps;
  }, [uid]);
  /** Kiểm tra lại xem cơ sở dữ liệu đã có tính năng tài khoản con chưa; nếu có thì cập nhật trạng thái */
  const checkSchema = useCallback(async () => {
    const db = getCloud(); if (!db || !uid) return false;
    try {
      const w = await myWorkspace(db, uid);
      if (w.legacy) return false;
      setWorkspace(w);
      await refreshPeople();
      return true;
    } catch { return false; }
  }, [uid, refreshPeople]);

  // ----- Tài khoản con (thành viên) -----
  const makeInvite = useCallback(async (name: string, viewAll: boolean) => {
    const db = getCloud(); if (!db) throw new Error("Chưa cấu hình đồng bộ.");
    const r = await createInvite(db, name, viewAll);
    await refreshPeople();
    return r;
  }, [refreshPeople]);
  const dropInvite = useCallback(async (id: string) => { const db = getCloud(); if (!db) return; await revokeInvite(db, id); await refreshPeople(); }, [refreshPeople]);
  const editMember = useCallback(async (id: string, viewAll: boolean | null, name: string | null) => { const db = getCloud(); if (!db) return; await updateMember(db, id, viewAll, name); await refreshPeople(); }, [refreshPeople]);
  const dropMember = useCallback(async (id: string) => { const db = getCloud(); if (!db) return; await removeMember(db, id); await refreshPeople(); }, [refreshPeople]);
  /**
   * Chủ tạo tài khoản thành viên ngay trong ứng dụng (tên đăng nhập + mật khẩu), không cần gửi mã mời.
   * Cách làm: tạo mã mời, đăng ký tài khoản bằng một máy khách tạm (không đụng phiên của chủ),
   * rồi dùng mã để đưa tài khoản đó vào nhóm. Lỗi giữa chừng thì thu hồi mã mời.
   */
  const createMemberAccount = useCallback(async (displayName: string, login: string, password: string, viewAll: boolean) => {
    const db = getCloud(); const tmp = createEphemeralCloud();
    if (!db || !tmp) return { error: "Chưa cấu hình đồng bộ." } as const;
    let inviteId: string | null = null;
    try {
      const inv = await createInvite(db, displayName, viewAll);
      inviteId = (await listInvites(db)).find((i) => i.name === displayName)?.id ?? null;
      const { data, error } = await tmp.auth.signUp({ email: toLoginEmail(login), password });
      if (error) throw new Error(viAuthError(error.message));
      if (!data.session) throw new Error("Dự án Supabase đang yêu cầu xác nhận email nên chưa tạo được tài khoản bằng tên đăng nhập. Hãy tắt Confirm email (Authentication → Sign In / Providers → Email).");
      try { await joinWorkspace(tmp, inv.code); }
      catch (e) { throw new Error(`Đã tạo tài khoản "${login}" nhưng chưa đưa vào nhóm được: ${errMsg(e)} Tên này đã bị chiếm, hãy chọn tên đăng nhập khác.`); }
      inviteId = null; // mã mời đã dùng xong
      await refreshPeople();
      return { ok: true } as const;
    } catch (e) {
      if (inviteId) { try { await revokeInvite(db, inviteId); } catch { /* bỏ qua */ } }
      await refreshPeople();
      return { error: errMsg(e) } as const;
    } finally { try { await tmp.auth.signOut(); } catch { /* bỏ qua */ } }
  }, [refreshPeople]);
  /** Chủ đặt lại mật khẩu cho thành viên (đăng xuất họ khỏi mọi thiết bị) */
  const resetPassword = useCallback(async (memberId: string, password: string) => {
    const db = getCloud(); if (!db) throw new Error("Chưa cấu hình đồng bộ.");
    await resetMemberPassword(db, memberId, password);
  }, []);
  /** Người đang đăng nhập tự đổi mật khẩu của mình */
  const changePassword = useCallback(async (password: string) => {
    const db = getCloud(); if (!db) throw new Error("Chưa cấu hình đồng bộ.");
    if (password.length < 6) throw new Error("Mật khẩu cần tối thiểu 6 ký tự.");
    const { error } = await db.auth.updateUser({ password });
    if (error) throw new Error(viAuthError(error.message));
  }, []);
  /** Nhập mã mời khi đã có tài khoản (chưa có dữ liệu riêng): chuyển sang làm tài khoản con của kho đó */
  const joinWithCode = useCallback(async (code: string) => {
    const db = getCloud(); if (!db) throw new Error("Chưa cấu hình đồng bộ.");
    await joinWorkspace(db, code);
    writeLink(null);
    try { if (uid) localStorage.removeItem(SNAP_KEY + uid); } catch { /* bỏ qua */ }
    sRef.current.resetLocal();
    setNonce((n) => n + 1);
  }, [uid]);
  /** Tên người nhập một giao dịch ("Bạn", tên tài khoản con, hoặc "Chủ tài khoản") */
  const authorName = useCallback((createdBy?: string) => {
    if (!createdBy || createdBy === uid) return "Bạn";
    return people.find((p) => p.id === createdBy)?.name ?? "Thành viên";
  }, [people, uid]);
  const acceptConnect = useCallback(async () => {
    if (!pendingConnect) return;
    try { await getCloud()?.auth.signOut(); } catch { /* bỏ qua */ }
    saveCloudConfig(pendingConnect.url, pendingConnect.key);
    clearConnectHash();
    window.location.reload();
  }, [pendingConnect]);
  const declineConnect = useCallback(() => { clearConnectHash(); setPendingConnect(null); }, []);

  return {
    configured, configSource: cfg?.source ?? null, authReady, makeShareLink: () => (cfg ? shareLink(cfg) : ""), user: session?.user ?? null, info, choice, resolveChoice,
    signIn, signUp, signUpWithInvite, signOut, syncNow, verify, reload,
    device, devices, pendingDevices: devices.filter((d) => d.status === "pending"), refreshDevices,
    pendingConnect, acceptConnect, declineConnect,
    selfTest, checkSchema, notice, dismissNotice: () => setNotice(""), createMemberAccount, resetPassword, changePassword, workspace, people, invites, authorName, makeInvite, dropInvite, editMember, dropMember, joinWithCode, refreshPeople,
    approve, deny, revoke, recovery, newRecoveryCodes, dismissRecovery, submitRecovery,
  };
}

export type CloudApi = ReturnType<typeof useCloud>;
