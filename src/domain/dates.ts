// Tanggal kalender memakai string "YYYY-MM-DD" (hari menurut zona waktu user).
// `today` selalu parameter; folder ini tidak membaca jam sistem.

const DAY_MS = 86_400_000;

function parse(date: string): { y: number; m: number; d: number } {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!match) throw new Error(`Tanggal tidak valid: ${date}`);
  return { y: Number(match[1]), m: Number(match[2]), d: Number(match[3]) };
}

const utcDay = (date: string): number => {
  const { y, m, d } = parse(date);
  return Date.UTC(y, m - 1, d);
};

const pad = (n: number, w = 2) => String(n).padStart(w, "0");

/** Selisih hari kalender (b - a). */
export function daysBetween(a: string, b: string): number {
  return Math.round((utcDay(b) - utcDay(a)) / DAY_MS);
}

/** Tanggal kalender sebuah instan menurut zona waktu (IANA), mis. "Asia/Jakarta". */
export function localDate(instant: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(instant);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

function checkPayday(paydayDay: number): void {
  if (!Number.isInteger(paydayDay) || paydayDay < 1 || paydayDay > 28) {
    throw new Error(`Tanggal gajian harus 1-28: ${paydayDay}`);
  }
}

/** Periode alokasi = bulan ("YYYY-MM") dari tanggal gajian terakhir <= today. */
export function allocationPeriod(today: string, paydayDay: number): string {
  checkPayday(paydayDay);
  let { y, m } = parse(today);
  const { d } = parse(today);
  if (d < paydayDay) {
    m -= 1;
    if (m === 0) {
      m = 12;
      y -= 1;
    }
  }
  return `${pad(y, 4)}-${pad(m)}`;
}

/** Gajian berikutnya = tanggal gajian pertama yang > today ("YYYY-MM-DD"). */
export function nextPayday(today: string, paydayDay: number): string {
  checkPayday(paydayDay);
  let { y, m } = parse(today);
  const { d } = parse(today);
  if (d >= paydayDay) {
    m += 1;
    if (m === 13) {
      m = 1;
      y += 1;
    }
  }
  return `${pad(y, 4)}-${pad(m)}-${pad(paydayDay)}`;
}

/** Selisih bulan kalender dari today ke dueDate, minimal 1. */
export function monthsUntil(today: string, dueDate: string): number {
  const t = parse(today);
  const d = parse(dueDate);
  return Math.max(1, (d.y - t.y) * 12 + (d.m - t.m));
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2026-11-26" -> "26 Nov 2026". */
export function formatDateLabel(date: string): string {
  const { y, m, d } = parse(date);
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

/** "2026-10-26" -> "26 Oct". */
export function formatDayMonth(date: string): string {
  const { m, d } = parse(date);
  return `${d} ${MONTHS[m - 1]}`;
}

/** "2026-10" -> "Oct". */
export function formatMonthShort(month: string): string {
  const m = Number(/^\d{4}-(\d{2})$/.exec(month)?.[1]);
  if (!m || m < 1 || m > 12) throw new Error(`Bulan tidak valid: ${month}`);
  return MONTHS[m - 1];
}

/**
 * Jendela periode alokasi: dari tanggal gajian bulan `period` ("YYYY-MM") sampai SEBELUM
 * tanggal gajian bulan berikutnya. Mis. ("2026-11", 25) -> 2026-11-25 s/d 2026-12-25 (tidak termasuk).
 */
export function periodWindow(period: string, paydayDay: number): { start: string; end: string } {
  checkPayday(paydayDay);
  const m = /^(\d{4})-(\d{2})$/.exec(period);
  if (!m) throw new Error(`Periode tidak valid: ${period}`);
  let y = Number(m[1]);
  let mo = Number(m[2]);
  if (mo < 1 || mo > 12) throw new Error(`Periode tidak valid: ${period}`);
  const start = `${pad(y, 4)}-${pad(mo)}-${pad(paydayDay)}`;
  mo += 1;
  if (mo === 13) {
    mo = 1;
    y += 1;
  }
  return { start, end: `${pad(y, 4)}-${pad(mo)}-${pad(paydayDay)}` };
}
