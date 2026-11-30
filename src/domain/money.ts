const MINUS = "−"; // "−", sesuai SPEC

/**
 * Mengubah nilai dari tepi (pg mengembalikan bigint dan sum() sebagai string) menjadi
 * rupiah utuh. Menolak desimal dan angka di luar rentang aman, bukan membulatkan diam-diam.
 */
export function toRupiah(value: string | number | bigint | null | undefined): number {
  if (value === null || value === undefined || value === "") throw new Error("Nilai uang kosong");
  const n = typeof value === "bigint" ? Number(value) : Number(value);
  if (!Number.isSafeInteger(n)) throw new Error(`Nilai uang bukan rupiah utuh yang aman: ${String(value)}`);
  return n;
}

function groupThousands(n: number): string {
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

// Pecahan dari bilangan bulat (hindari float: 1.005 tidak boleh jadi 1.00).
function withDecimals(scaled: number, decimals: number): string {
  const base = 10 ** decimals;
  const whole = Math.floor(scaled / base);
  const frac = String(scaled % base).padStart(decimals, "0").replace(/0+$/, "");
  return frac ? `${whole}.${frac}` : String(whole);
}

/** `Rp16,820,000`; negatif `− Rp30,000`. */
export function formatMoney(amount: number): string {
  const n = toRupiah(amount);
  const body = `Rp${groupThousands(Math.abs(n))}`;
  return n < 0 ? `${MINUS} ${body}` : body;
}

/**
 * Ringkas: >= 1,000,000 maksimal 2 desimal + M (`16.02M`, `1.1M`);
 * >= 1,000 maksimal 1 desimal + K (`70.7K`, `300K`); di bawah itu angka biasa.
 * Negatif memakai `−` tanpa spasi (SPEC tidak mengatur; mis. `−30K`).
 */
export function formatMoneyShort(amount: number): string {
  const n = toRupiah(amount);
  const abs = Math.abs(n);
  let text: string;
  const hundredthsOfM = Math.round(abs / 10_000);
  const tenthsOfK = Math.round(abs / 100);
  if (abs >= 1_000_000 || tenthsOfK >= 10_000) {
    text = `${withDecimals(hundredthsOfM, 2)}M`;
  } else if (abs >= 1_000) {
    text = `${withDecimals(tenthsOfK, 1)}K`;
  } else {
    text = String(abs);
  }
  return n < 0 ? `${MINUS}${text}` : text;
}

/** Persen bulat terdekat. whole <= 0 menghasilkan 0. */
export function percent(part: number, whole: number): number {
  if (whole <= 0) return 0;
  return Math.round((part / whole) * 100);
}

export function formatPercent(part: number, whole: number): string {
  return `${percent(part, whole)}%`;
}
