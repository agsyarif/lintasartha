import { z } from "zod";

// Rupiah utuh. Titik/koma pemisah ribuan dibuang hanya untuk koma dan spasi; titik ditolak
// (di UI berformat Inggris titik = desimal, dan "1.5" tidak boleh diam-diam jadi 15).
export const MAX_RUPIAH = 9_000_000_000_000;

const emptyToUndefined = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);

const rupiahString = z
  .string()
  .transform((s) => s.replace(/[,\s]/g, ""))
  .pipe(z.string().regex(/^\d+$/, "Use whole rupiah, for example 1500000"))
  .transform(Number)
  .pipe(z.number().int().max(MAX_RUPIAH, "That amount is too large"));

export const rupiah = rupiahString.refine((n) => n >= 0);
export const positiveRupiah = rupiahString.refine((n) => n > 0, "Must be more than 0");
export const optionalPositiveRupiah = z.preprocess(emptyToUndefined, positiveRupiah.optional());

const text = (label: string, max = 40) =>
  z.string().trim().min(1, `${label} is required`).max(max, `${label} is too long`);

const hexColor = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Use a color like #0A5FC2");
const checkbox = z.preprocess((v) => v === "on" || v === "true" || v === true, z.boolean());

export const pocketGroupSchema = z.enum(["personal", "business"]);
export const pocketKindSchema = z.enum(["daily", "cash", "investment"]);

const NEW_GOAL = "new";

export const createPocketSchema = z
  .object({
    platform: text("Account"),
    name: text("Pocket name"),
    goalId: z.union([z.uuid(), z.literal(NEW_GOAL)]),
    newGoalName: z.preprocess(emptyToUndefined, text("Goal name").optional()),
    group: pocketGroupSchema,
    kind: pocketKindSchema,
    monthlyLimit: optionalPositiveRupiah,
    openingBalance: rupiah,
  })
  .superRefine((v, ctx) => {
    if (v.goalId === NEW_GOAL && !v.newGoalName) {
      ctx.addIssue({ code: "custom", path: ["newGoalName"], message: "Name the new goal" });
    }
    // Sama dengan check di DB: hanya kind cash boleh di grup business.
    if (v.kind !== "cash" && v.group !== "personal") {
      ctx.addIssue({ code: "custom", path: ["group"], message: "Daily and investment pockets are personal only" });
    }
  });
export type CreatePocketInput = z.infer<typeof createPocketSchema>;

export const updatePocketSchema = z.object({
  id: z.uuid(),
  platform: text("Account"),
  name: text("Pocket name"),
  goalId: z.uuid(),
  monthlyLimit: optionalPositiveRupiah,
});
export type UpdatePocketInput = z.infer<typeof updatePocketSchema>;

/**
 * Form check-in: field `balance.<pocketId>` berisi saldo; `id` (opsional) untuk edit.
 * Setiap saldo wajib diisi dan berupa rupiah utuh >= 0. Kunci lain diabaikan.
 */
export const checkinSchema = z.record(z.string(), z.string()).transform((values, ctx) => {
  const balances: Record<string, number> = {};
  for (const [key, raw] of Object.entries(values)) {
    if (!key.startsWith("balance.")) continue;
    const pocketId = key.slice("balance.".length);
    const parsed = rupiah.safeParse(raw);
    if (!z.uuid().safeParse(pocketId).success) {
      ctx.addIssue({ code: "custom", path: [key], message: "Unknown pocket" });
    } else if (!parsed.success) {
      ctx.addIssue({
        code: "custom",
        path: [key],
        message: raw.trim() === "" ? "Enter a balance" : (parsed.error.issues[0]?.message ?? "Invalid amount"),
      });
    } else {
      balances[pocketId] = parsed.data;
    }
  }
  if (Object.keys(balances).length === 0 && ctx.issues.length === 0) {
    ctx.addIssue({ code: "custom", path: ["form"], message: "There are no balances to save" });
  }
  return { id: values.id as string | undefined, balances };
});
export type CheckinInput = z.output<typeof checkinSchema>;

const INCOME_SOURCES = ["salary", "freelance", "arisan", "other"] as const;
export type IncomeSource = (typeof INCOME_SOURCES)[number];

const OUTSIDE = "outside";
const pocketRef = z.union([z.uuid(), z.literal(OUTSIDE)], { error: "Choose a pocket or Outside" });

/** Form transfer: `from`/`to` = id kantong atau "outside" (pemasukan/uang keluar). */
export const movementSchema = z
  .object({
    amount: positiveRupiah,
    from: pocketRef,
    to: pocketRef,
    incomeSource: z.preprocess(emptyToUndefined, z.enum(INCOME_SOURCES).optional()),
    alreadyIncluded: z.preprocess(emptyToUndefined, z.enum(["yes", "no"]).optional()),
    note: z.preprocess(emptyToUndefined, z.string().trim().max(200, "Note is too long").optional()),
    /** Dari pencocokan item alokasi di /transfer ("Yes, tick the item"). Dicek ulang di server. */
    allocationItemId: z.preprocess(emptyToUndefined, z.uuid().optional()),
  })
  .superRefine((v, ctx) => {
    if (v.from === OUTSIDE && v.to === OUTSIDE) {
      ctx.addIssue({ code: "custom", path: ["to"], message: "Choose a pocket for at least one side" });
    }
    if (v.from !== OUTSIDE && v.from === v.to) {
      ctx.addIssue({ code: "custom", path: ["to"], message: "From and To cannot be the same" });
    }
  })
  .transform((v) => ({
    amount: v.amount,
    from: v.from === OUTSIDE ? null : v.from,
    to: v.to === OUTSIDE ? null : v.to,
    incomeSource: v.incomeSource,
    alreadyIncluded: v.alreadyIncluded === undefined ? undefined : v.alreadyIncluded === "yes",
    note: v.note,
    allocationItemId: v.allocationItemId,
    /** Tanggal pilihan sendiri belum ada di UI (dipakai M9: "Add a missing transfer"). */
    occurredAt: undefined as Date | undefined,
  }));
export type MovementInput = z.output<typeof movementSchema>;

const validTimezone = (tz: string) => {
  try {
    new Intl.DateTimeFormat("en", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
};

export const settingsSchema = z.object({
  paydayDay: z.coerce.number({ error: "Enter a day from 1 to 28" }).int("Enter a whole day").min(1, "Enter a day from 1 to 28").max(28, "Enter a day from 1 to 28"),
  timezone: z.string().trim().min(1, "Choose a time zone").refine(validTimezone, "Unknown time zone"),
});
export type SettingsInput = z.output<typeof settingsSchema>;

const yesNo = z.preprocess(emptyToUndefined, z.enum(["yes", "no"]).optional());
const toBool = (v: "yes" | "no" | undefined) => (v === undefined ? undefined : v === "yes");

export const confirmSalarySchema = z
  .object({ amount: positiveRupiah, toId: z.uuid({ error: "Choose a daily pocket" }), alreadyIncluded: yesNo })
  .transform((v) => ({ amount: v.amount, toId: v.toId, alreadyIncluded: toBool(v.alreadyIncluded) }));

export const addItemSchema = z
  .object({
    step: z.enum(["1", "2"], { error: "Choose step 1 or 2" }),
    from: z.uuid({ error: "Choose a pocket" }),
    to: z.uuid({ error: "Choose a pocket" }),
    amount: optionalPositiveRupiah,
    topup: checkbox,
    scope: z.enum(["month", "template"]).default("month"),
  })
  .superRefine((v, ctx) => {
    if (v.from === v.to) ctx.addIssue({ code: "custom", path: ["to"], message: "From and To cannot be the same" });
    if (!v.topup && v.amount === undefined) ctx.addIssue({ code: "custom", path: ["amount"], message: "Enter an amount or fill up to the monthly limit" });
  })
  .transform((v) => ({
    step: Number(v.step) as 1 | 2,
    fromId: v.from,
    toId: v.to,
    amount: v.topup ? undefined : v.amount,
    topup: v.topup,
    scope: v.scope,
  }));
export type AddItemInput = z.output<typeof addItemSchema>;

export const updateItemSchema = z.object({
  id: z.uuid(),
  amount: positiveRupiah,
  scope: z.enum(["month", "template"]).default("month"),
});
export const deleteItemSchema = z.object({ id: z.uuid(), scope: z.enum(["month", "template"]).default("month") });

export const tickItemSchema = z
  .object({ id: z.uuid(), amount: optionalPositiveRupiah, alreadyIncluded: yesNo })
  .transform((v) => ({ id: v.id, amount: v.amount, alreadyIncluded: toBool(v.alreadyIncluded) }));

export const freelanceSchema = z
  .object({
    amount: positiveRupiah,
    freelanceId: z.uuid({ error: "Choose the freelance pocket" }),
    reserveId: z.uuid({ error: "Choose the reserve pocket" }),
    selfId: z.uuid({ error: "Choose the pocket to pay yourself" }),
    emergencyId: z.preprocess(emptyToUndefined, z.uuid().optional()),
    emergencyAmount: optionalPositiveRupiah,
    alreadyIncluded: yesNo,
  })
  .superRefine((v, ctx) => {
    const ids = [v.freelanceId, v.reserveId, v.selfId];
    if (new Set(ids).size !== ids.length) ctx.addIssue({ code: "custom", path: ["reserveId"], message: "Choose three different pockets" });
  })
  .transform((v) => ({ ...v, alreadyIncluded: toBool(v.alreadyIncluded) }));
export type FreelanceInput = z.output<typeof freelanceSchema>;

/** Satu transfer saran (freelance): dari, ke, jumlah. Bukan item alokasi. */
export const inlineTransferSchema = z
  .object({
    amount: positiveRupiah,
    from: z.uuid(),
    to: z.uuid(),
    note: z.preprocess(emptyToUndefined, z.string().trim().max(200).optional()),
    alreadyIncluded: yesNo,
  })
  .transform((v) => ({ amount: v.amount, from: v.from, to: v.to, note: v.note, alreadyIncluded: toBool(v.alreadyIncluded) }));

export const idSchema = z.object({ id: z.uuid() });

export const goalSchema = z
  .object({
    name: text("Goal name"),
    color: hexColor.default("#0A5FC2"),
    targetType: z.enum(["none", "amount", "months"]),
    targetAmount: optionalPositiveRupiah,
    targetMonths: z.preprocess(
      emptyToUndefined,
      z.coerce.number().int().min(1).max(120).optional(),
    ),
    dueDate: z.preprocess(emptyToUndefined, z.iso.date().optional()),
    isCommitted: checkbox,
  })
  .superRefine((v, ctx) => {
    if (v.targetType === "amount" && v.targetAmount === undefined) {
      ctx.addIssue({ code: "custom", path: ["targetAmount"], message: "Enter the target amount" });
    }
    if (v.targetType === "months" && v.targetMonths === undefined) {
      ctx.addIssue({ code: "custom", path: ["targetMonths"], message: "Enter the number of months" });
    }
  })
  .transform((v) => ({
    name: v.name,
    color: v.color,
    targetAmount: v.targetType === "amount" ? (v.targetAmount ?? null) : null,
    targetMonths: v.targetType === "months" ? (v.targetMonths ?? null) : null,
    dueDate: v.dueDate ?? null,
    isCommitted: v.isCommitted,
  }));
export type GoalInput = z.output<typeof goalSchema>;

export type ActionState = {
  error?: string;
  fieldErrors?: Record<string, string>;
  values?: Record<string, string>;
  /** Hasil non-redirect (mis. saran transfer freelance). */
  data?: Record<string, unknown>;
};

/** Mengubah hasil zod yang gagal menjadi state yang bisa dirender form. */
export function toFieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".") || "form";
    out[key] ??= issue.message;
  }
  return out;
}

export function formValues(formData: FormData): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of formData.entries()) if (typeof v === "string") out[k] = v;
  return out;
}
