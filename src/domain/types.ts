// Tipe masukan untuk fungsi domain. Murni: tanpa DB, tanpa waktu sistem.
// Uang selalu `number` rupiah utuh (konversi dari bigint/string dilakukan di tepi, lihat toRupiah).

export type PocketGroup = "personal" | "business";
export type PocketKind = "daily" | "cash" | "investment";

export interface PocketInfo {
  id: string;
  platform: string;
  name: string;
  goalId: string;
  group: PocketGroup;
  kind: PocketKind;
  monthlyLimit: number | null;
  archived: boolean;
}

export interface GoalInfo {
  id: string;
  name: string;
  isCommitted: boolean;
  targetAmount: number | null;
  targetMonths: number | null;
}

/** Saldo satu kantong pada satu check-in. */
export interface BalanceSnapshot {
  pocketId: string;
  balance: number;
  takenAt: Date;
}

/** from = null: pemasukan. to = null: uang keluar. Keduanya terisi: transfer. */
export interface MovementInfo {
  from: string | null;
  to: string | null;
  amount: number;
  occurredAt: Date;
}
