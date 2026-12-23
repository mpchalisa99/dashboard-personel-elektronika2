/**
 * Helper untuk memastikan kolom input/select/textarea otomatis menggulir (auto-scroll)
 * ke tengah area pandang yang terlihat agar tidak tertutup keyboard virtual di HP maupun tablet.
 */
export function scrollInputIntoView(element: HTMLElement | null) {
  if (!element || typeof window === "undefined") return;

  // Tunda singkat agar animasi kemunculan keyboard virtual mobile selesai terlebih dahulu
  window.setTimeout(() => {
    try {
      element.scrollIntoView({
        behavior: "smooth",
        block: "center",
        inline: "nearest",
      });
    } catch {
      // Fallback untuk browser lama
      const rect = element.getBoundingClientRect();
      const targetY = window.scrollY + rect.top - window.innerHeight * 0.35;
      window.scrollTo({ top: Math.max(0, targetY), behavior: "smooth" });
    }
  }, 220);
}
