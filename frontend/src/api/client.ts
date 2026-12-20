import { OfflineQueuedOrder } from "../types";

const API_BASE = import.meta.env.VITE_API_URL || "/api";
const TOKEN_KEY = "snacktrack_jwt_token";
const OFFLINE_ORDERS_KEY = "snacktrack_offline_orders";
const DEMO_WORKSPACE_KEY = "snacktrack_demo_workspace";
const DEMO_EXPIRY_AT_KEY = "snacktrack_demo_expires_at";
export const DEMO_EXPIRED_EVENT = "snacktrack:demo-expired";
const offlineOrdersStorageKey = () => getDemoWorkspace() ? `${OFFLINE_ORDERS_KEY}_${getDemoWorkspace()}` : OFFLINE_ORDERS_KEY;

export function getDemoWorkspace(): string | null { return localStorage.getItem(DEMO_WORKSPACE_KEY); }
export function setDemoWorkspace(value: string | null) {
  if (value) localStorage.setItem(DEMO_WORKSPACE_KEY, value);
  else localStorage.removeItem(DEMO_WORKSPACE_KEY);
}

function parseJwtClaims(token: string | null): Record<string, any> | null {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length < 2) return null;
  try {
    const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
    return JSON.parse(atob(padded));
  } catch {
    return null;
  }
}

export function getTokenDemoInfo(): { workspace: string; expMs: number | null } | null {
  const claims = parseJwtClaims(getStoredToken());
  const workspace = claims?.demo_workspace;
  if (typeof workspace !== "string" || !workspace) return null;
  const expMs = typeof claims?.exp === "number" ? claims.exp * 1000 : null;
  return { workspace, expMs };
}

/** True only when the current authenticated JWT belongs to an interactive demo workspace. */
export function isDemoSession(): boolean {
  const tokenDemo = getTokenDemoInfo();
  if (!tokenDemo) return false;
  const storedWorkspace = getDemoWorkspace();
  return !storedWorkspace || storedWorkspace === tokenDemo.workspace;
}

/** Persist the demo workspace expiry timestamp (epoch ms) when the workspace starts. */
export function setDemoExpiryAt(expiresInSeconds: number | null) {
  if (expiresInSeconds == null) {
    localStorage.removeItem(DEMO_EXPIRY_AT_KEY);
    return;
  }
  const expiresAt = Date.now() + expiresInSeconds * 1000;
  localStorage.setItem(DEMO_EXPIRY_AT_KEY, String(expiresAt));
}

/** Read the persisted demo expiry timestamp (epoch ms), falling back to JWT exp for active demo sessions. */
export function getDemoExpiryAt(): number | null {
  const raw = localStorage.getItem(DEMO_EXPIRY_AT_KEY);
  if (raw) {
    const expiresAt = Number(raw);
    if (Number.isFinite(expiresAt) && expiresAt > 0) return expiresAt;
  }
  return getTokenDemoInfo()?.expMs ?? null;
}

/** Clear persisted demo expiry. */
export function clearDemoExpiryAt() {
  localStorage.removeItem(DEMO_EXPIRY_AT_KEY);
}

/** Mark the active demo workspace expired immediately (e.g. on server 410 response). */
export function markDemoExpiredNow() {
  localStorage.setItem(DEMO_EXPIRY_AT_KEY, String(Date.now()));
  window.dispatchEvent(new Event(DEMO_EXPIRED_EVENT));
}

/** Remaining demo seconds (client-side estimate, not server-authoritative). */
export function getDemoRemainingSeconds(): number {
  const expiresAt = getDemoExpiryAt();
  if (!expiresAt) return 0;
  return Math.max(0, Math.ceil((expiresAt - Date.now()) / 1000));
}

/** True while a demo workspace is active and not yet expired. */
export function isDemoActive(): boolean {
  return getDemoWorkspace() !== null && getDemoRemainingSeconds() > 0;
}

/** Format remaining demo seconds as hours and minutes (shows at least 0h 1m while > 0s remain). */
export function formatDemoHoursMinutes(totalSeconds: number): { hours: number; minutes: number } {
  if (totalSeconds <= 0) return { hours: 0, minutes: 0 };
  const totalMinutes = Math.ceil(totalSeconds / 60);
  return {
    hours: Math.floor(totalMinutes / 60),
    minutes: totalMinutes % 60,
  };
}

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setStoredToken(token: string | null) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

export class ApiError extends Error {
  status: number;
  data: any;
  constructor(message: string, status: number, data?: any) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

export async function apiFetch<T = any>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const isDemoStart = path === "/demo/start";
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(options.headers as Record<string, string>),
  };
  if (token && !isDemoStart) {
    headers["Authorization"] = `Bearer ${token}`;
  }
  const demoWorkspace = getDemoWorkspace();
  if (demoWorkspace && !isDemoStart && (path !== "/auth/login" || getDemoRemainingSeconds() > 0)) {
    headers["X-Demo-Workspace"] = demoWorkspace;
  }

  const res = await fetch(`${API_BASE}${path}`, { ...options, headers });
  const text = await res.text();
  let data: any = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { error: text };
  }

  if (res.status === 410 && isDemoSession()) {
    markDemoExpiredNow();
  }

  if (!res.ok) {
    throw new ApiError(data?.error || `Request failed (${res.status})`, res.status, data);
  }
  return data as T;
}

export async function downloadFile(path: string, filename: string) {
  const token = getStoredToken();
  const res = await fetch(`${API_BASE}${path}`, {
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(getDemoWorkspace() ? { "X-Demo-Workspace": getDemoWorkspace()! } : {}) },
  });
  if (res.status === 410 && isDemoSession()) {
    markDemoExpiredNow();
  }
  if (!res.ok) {
    throw new Error(`Download failed (${res.status})`);
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function getOfflineOrders(): OfflineQueuedOrder[] {
  try {
    return JSON.parse(localStorage.getItem(offlineOrdersStorageKey()) || "[]");
  } catch {
    return [];
  }
}

export function saveOfflineOrder(order: OfflineQueuedOrder) {
  const list = getOfflineOrders();
  list.push(order);
  localStorage.setItem(offlineOrdersStorageKey(), JSON.stringify(list));
}

export function clearOfflineOrders(syncedIds: string[]) {
  const list = getOfflineOrders().filter((o) => !syncedIds.includes(o.client_offline_id));
  localStorage.setItem(offlineOrdersStorageKey(), JSON.stringify(list));
}

export function formatINR(val: number | null | undefined, decimals = 2): string {
  if (val === null || val === undefined || Number.isNaN(val)) return "—";
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(val);
}
