import type { PocketInfo } from "./types";

/** Cukup field yang dibutuhkan klasifikasi (dipakai juga oleh form di klien). */
export type TransferPocket = Pick<PocketInfo, "id" | "group" | "kind" | "archived">;

export type TransferKind =
  | "income"
  | "spending"
  | "normal"
  | "to_investment"
  | "from_investment"
  | "between_investments"
  | "personal_to_business"
  | "business_to_personal";

export type TransferVerdict =
  | { valid: true; kind: TransferKind; label: string; explain: string }
  | { valid: false; label: string; explain: string };

const invalid = (label: string, explain: string): TransferVerdict => ({ valid: false, label, explain });
const ok = (kind: TransferKind, label: string, explain: string): TransferVerdict => ({ valid: true, kind, label, explain });

/**
 * Jenis movement ditentukan otomatis dari kantong asal dan tujuan (null = "Outside").
 * Aturannya sama dengan yang dijaga DB (investasi tidak boleh jadi pemasukan/uang keluar,
 * usaha <-> investasi ditolak), dengan pesan ramah untuk user.
 */
export function classifyTransfer(from: TransferPocket | null, to: TransferPocket | null): TransferVerdict {
  if (!from && !to) return invalid("Choose a pocket", "Choose where the money comes from or goes to.");
  if (from && to && from.id === to.id) return invalid("Choose another destination", "From and To cannot be the same.");
  if (from?.archived || to?.archived) return invalid("Archived pocket", "Archived pockets cannot be used.");

  if (!from && to) {
    if (to.kind === "investment") {
      return invalid("Not supported", "Money cannot come into an investment pocket from outside. Move it through a daily or cash pocket first.");
    }
    return ok("income", "Income", "Money coming in from outside. Your total money goes up.");
  }
  if (from && !to) {
    if (from.kind === "investment") {
      return invalid("Not supported", "Money cannot leave an investment pocket to outside. Move it to a daily or cash pocket first.");
    }
    return ok("spending", "Spending", "Money leaving to outside. Your total money goes down.");
  }

  // Dari sini keduanya ada.
  const f = from!;
  const t = to!;
  if ((f.group === "business" && t.kind === "investment") || (t.group === "business" && f.kind === "investment")) {
    return invalid("Not supported", "Move it through a Personal pocket first.");
  }
  if (f.group === "personal" && t.group === "business") {
    return ok("personal_to_business", "Personal to Business", "Business capital from personal money.");
  }
  if (f.group === "business" && t.group === "personal") {
    return ok("business_to_personal", "Business to Personal", "Paying yourself from the business.");
  }
  if (f.kind !== "investment" && t.kind === "investment") {
    return ok("to_investment", "Added to investments", "This is not spending. Total money stays the same.");
  }
  if (f.kind === "investment" && t.kind !== "investment") {
    return ok("from_investment", "Taken from investments", "This is not income. Total money stays the same.");
  }
  if (f.kind === "investment" && t.kind === "investment") {
    return ok("between_investments", "Between investments", "Only the two balances change.");
  }
  return ok("normal", "Normal transfer", "Same group. Only the two balances change.");
}

/** Label jenis transfer (juga dipakai untuk pesan "Saved as ..."). */
export const TRANSFER_LABELS: Record<TransferKind, string> = {
  income: "Income",
  spending: "Spending",
  normal: "Normal transfer",
  to_investment: "Added to investments",
  from_investment: "Taken from investments",
  between_investments: "Between investments",
  personal_to_business: "Personal to Business",
  business_to_personal: "Business to Personal",
};

export const RECENT_BALANCE_MS = 24 * 60 * 60 * 1000;

export interface InvolvedPocket {
  id: string;
  /** Kapan saldo terakhir kantong ini diketik (check-in terbaru yang memuatnya). */
  latestBalanceAt: Date | null;
  /** Saldo pertama kantong ini (opening). */
  openingAt: Date | null;
}

export type OccurredAtResult =
  | { ok: true; occurredAt: Date; includedInBalance: boolean }
  | { ok: false; code: "NEEDS_CONFIRMATION"; message: string; recentPocketIds: string[] }
  | { ok: false; code: "BEFORE_OPENING"; message: string };

/**
 * Kapan movement terjadi, supaya tidak dihitung dua kali (SPEC bagian 4, aturan 1 dan 2).
 *
 * Aturan 1: kalau salah satu kantong punya saldo berumur < 24 jam, user ditanya "Already included
 * in the balance you entered?". Ya -> occurredAt = takenAt paling awal di antara saldo baru itu
 * (estimate hanya menghitung arus dengan occurredAt > takenAt, jadi tidak terhitung lagi).
 * Tidak -> occurredAt = sekarang (terhitung). Kalau `requestedAt` diberikan, user sudah memilih
 * tanggalnya sendiri dan pertanyaan itu dilewati.
 * Aturan 2: occurredAt harus SESUDAH saldo opening setiap kantong yang terlibat.
 */
export function resolveOccurredAt(args: {
  now: Date;
  involved: readonly InvolvedPocket[];
  alreadyIncluded?: boolean;
  requestedAt?: Date;
}): OccurredAtResult {
  const { now, involved, alreadyIncluded, requestedAt } = args;
  let occurredAt = requestedAt ?? now;
  let includedInBalance = false;

  if (!requestedAt) {
    const recent = involved.filter(
      (p) => p.latestBalanceAt !== null && now.getTime() - p.latestBalanceAt.getTime() < RECENT_BALANCE_MS,
    );
    if (recent.length > 0) {
      if (alreadyIncluded === undefined) {
        return {
          ok: false,
          code: "NEEDS_CONFIRMATION",
          message: "Choose whether this is already included in the balance you entered.",
          recentPocketIds: recent.map((p) => p.id),
        };
      }
      if (alreadyIncluded) {
        occurredAt = new Date(Math.min(...recent.map((p) => p.latestBalanceAt!.getTime())));
        includedInBalance = true;
      }
    }
  }

  for (const p of involved) {
    if (p.openingAt && occurredAt.getTime() <= p.openingAt.getTime()) {
      return {
        ok: false,
        code: "BEFORE_OPENING",
        message: includedInBalance
          ? "That money is already part of the balance you entered when the pocket was added, so there is nothing to record."
          : "The date must be after the balance you entered when the pocket was added.",
      };
    }
  }
  return { ok: true, occurredAt, includedInBalance };
}
