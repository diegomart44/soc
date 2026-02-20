import { useEffect, useRef, useState } from "react";
import { apiLogout } from "@/lib/djangoApi";
import { useAuth } from "@/hooks/useAuth";

/**
 * Idle logout with 1-minute warning.
 * - warns at (idleMs - warnMs)
 * - logs out at idleMs
 */
export function useIdleLogout(idleMs = 15 * 60 * 1000, warnMs = 60 * 1000) {
  const { user, signOut } = useAuth();
  const [warnOpen, setWarnOpen] = useState(false);
  const timerRef = useRef<number | null>(null);
  const warnRef = useRef<number | null>(null);

  useEffect(() => {
    if (!user) return;

    const clearTimers = () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
      if (warnRef.current) window.clearTimeout(warnRef.current);
      timerRef.current = null;
      warnRef.current = null;
    };

    const start = () => {
      clearTimers();
      setWarnOpen(false);

      warnRef.current = window.setTimeout(() => setWarnOpen(true), Math.max(0, idleMs - warnMs));
      timerRef.current = window.setTimeout(async () => {
        try {
          await apiLogout();
        } catch {}
        await signOut();
      }, idleMs);
    };

    const onActivity = () => start();

    const events = ["mousemove", "mousedown", "keydown", "scroll", "touchstart"];
    events.forEach((ev) => window.addEventListener(ev, onActivity, { passive: true }));

    start();

    return () => {
      clearTimers();
      events.forEach((ev) => window.removeEventListener(ev, onActivity));
    };
  }, [user, idleMs, warnMs, signOut]);

  return { warnOpen, setWarnOpen };
}
