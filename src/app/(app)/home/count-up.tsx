"use client";
import { useEffect, useState } from "react";
import { formatMoney } from "@/domain";

// Menghitung naik dari `from` ke `to`. Render awal = nilai akhir (SSR dan reduced-motion aman).
export function CountUp({ from, to, className }: { from: number | null; to: number; className?: string }) {
  const [value, setValue] = useState(to);

  useEffect(() => {
    if (from === null || from === to || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    let raf = 0;
    let start: number | null = null;
    const dur = 1300;
    const step = (now: number) => {
      start ??= now;
      const t = Math.min(1, (now - start) / dur);
      const eased = 1 - Math.pow(1 - t, 3);
      setValue(t < 1 ? Math.round((from + (to - from) * eased) / 1000) * 1000 : to);
      if (t < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [from, to]);

  return (
    <div className={className} aria-label={`Total money ${formatMoney(to)}`}>
      {formatMoney(value)}
    </div>
  );
}
