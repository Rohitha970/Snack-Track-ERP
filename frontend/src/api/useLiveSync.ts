import { useEffect, useRef } from "react";
import { apiFetch } from "../api/client";

/**
 * Polls `/api/sync/state` every `intervalMs` and invokes `onChange` whenever
 * the database state version changes across any connected client/role.
 */
export function useLiveSync(onChange: () => void, enabled = true, intervalMs = 5000) {
  const versionRef = useRef<string | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    if (!enabled) return;
    let active = true;
    let inFlight = false;

    const check = async () => {
      if (!active || inFlight || document.hidden || !navigator.onLine) return;
      inFlight = true;
      try {
        const res = await apiFetch<{ version: string }>("/sync/state");
        if (!active) return;
        if (versionRef.current === null) {
          versionRef.current = res.version;
        } else if (res.version !== versionRef.current) {
          versionRef.current = res.version;
          onChangeRef.current();
        }
      } catch {
        // Ignore transient offline/network errors during background poll
      } finally {
        inFlight = false;
      }
    };

    check();
    const timer = window.setInterval(check, intervalMs);
    const onFocus = () => check();
    const onOnline = () => check();
    window.addEventListener("focus", onFocus);
    window.addEventListener("online", onOnline);
    document.addEventListener("visibilitychange", onFocus);

    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("online", onOnline);
      document.removeEventListener("visibilitychange", onFocus);
    };
  }, [enabled, intervalMs]);
}
