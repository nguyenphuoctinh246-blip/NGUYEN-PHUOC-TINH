import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { getCloudConfig } from "./config";

let client: SupabaseClient | null = null;
let clientFor = "";

/**
 * Máy khách tạm: KHÔNG lưu phiên đăng nhập và không đụng tới phiên của người đang dùng.
 * Dùng để chủ tài khoản đăng ký tài khoản cho thành viên mà vẫn giữ nguyên phiên của mình.
 */
export function createEphemeralCloud(): SupabaseClient | null {
  if (typeof window === "undefined") return null;
  const cfg = getCloudConfig();
  if (!cfg) return null;
  return createClient(cfg.url, cfg.key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: "sb-tmp-" + Math.random().toString(36).slice(2) } });
}

/** Trả về null khi chưa cấu hình (ứng dụng chạy ở chế độ lưu trên máy). */
export function getCloud(): SupabaseClient | null {
  if (typeof window === "undefined") return null;
  const cfg = getCloudConfig();
  if (!cfg) return null;
  const id = cfg.url + "|" + cfg.key;
  if (!client || clientFor !== id) {
    client = createClient(cfg.url, cfg.key, { auth: { persistSession: true, autoRefreshToken: true } });
    clientFor = id;
  }
  return client;
}
