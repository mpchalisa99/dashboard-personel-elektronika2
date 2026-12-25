import { useEffect, useRef } from "react";

export const DEFAULT_IDLE_TIMEOUT_MS = 10 * 60 * 1000; // 10 menit (600.000 ms)

/**
 * Memantau aktivitas pengguna (click, touchstart, keydown, scroll, mousemove)
 * serta perpindahan background/foreground (visibilitychange).
 * Jika idle >= timeoutMs, memanggil onLock() otomatis.
 */
export function useIdleAutoLock(
  enabled: boolean,
  onLock: () => void,
  timeoutMs: number = DEFAULT_IDLE_TIMEOUT_MS
): void {
  const lastActivityRef = useRef<number>(Date.now());
  const onLockRef = useRef(onLock);
  const lockedRef = useRef(false);

  useEffect(() => {
    onLockRef.current = onLock;
  }, [onLock]);

  useEffect(() => {
    if (!enabled) {
      lockedRef.current = false;
      return;
    }

    lastActivityRef.current = Date.now();
    lockedRef.current = false;

    const triggerLockIfExpired = () => {
      if (lockedRef.current) return;
      const elapsed = Date.now() - lastActivityRef.current;
      if (elapsed >= timeoutMs) {
        lockedRef.current = true;
        onLockRef.current();
      }
    };

    let lastRecordedAt = Date.now();
    const recordActivity = () => {
      const now = Date.now();
      // Cek dulu bila ternyata sudah lewat batas timeout sebelum reset timer
      if (now - lastActivityRef.current >= timeoutMs) {
        triggerLockIfExpired();
        return;
      }
      // Throttle pencatatan aktivitas agar ringan di HP
      if (now - lastRecordedAt >= 1000) {
        lastActivityRef.current = now;
        lastRecordedAt = now;
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        triggerLockIfExpired();
      }
    };

    const events: (keyof WindowEventMap)[] = [
      "click",
      "touchstart",
      "keydown",
      "scroll",
      "mousemove",
    ];

    events.forEach((evt) => {
      window.addEventListener(evt, recordActivity, { passive: true, capture: true });
    });
    document.addEventListener("visibilitychange", handleVisibilityChange);

    // Pengecekan berkala tiap 15 detik
    const intervalId = window.setInterval(triggerLockIfExpired, 15_000);

    return () => {
      events.forEach((evt) => {
        window.removeEventListener(evt, recordActivity, { capture: true });
      });
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.clearInterval(intervalId);
    };
  }, [enabled, timeoutMs]);
}
