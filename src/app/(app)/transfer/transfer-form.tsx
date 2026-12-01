"use client";
import { useActionState, useState } from "react";
import { RECENT_BALANCE_MS, classifyTransfer, formatMoney, type TransferPocket } from "@/domain";
import { recordMovementAction } from "@/server/actions/movements";
import type { ActionState } from "@/server/validation";
import { ActionForm, Field, FormError, SubmitButton } from "../form-ui";
import { card, input } from "../ui";

export interface TransferPocketOption extends TransferPocket {
  label: string;
  /** Kapan saldo terakhir diketik (ISO), untuk pertanyaan "sudah termasuk di saldo?". */
  latestBalanceAt: string | null;
}

/** Item rencana alokasi periode ini (untuk pencocokan "Is this a planned item this month?"). */
export interface PlanItem {
  id: string;
  fromId: string;
  toId: string;
  amount: number;
  ticked: boolean;
  /** Step 2 selama step 1 belum semuanya tercentang (aturan 6). */
  locked: boolean;
}

const OUTSIDE = "outside";
const SOURCES = [
  { value: "salary", label: "Salary" },
  { value: "freelance", label: "Freelance" },
  { value: "arisan", label: "Arisan" },
  { value: "other", label: "Other" },
];

const ago = (ms: number) => {
  const m = Math.max(1, Math.round(ms / 60_000));
  return m < 60 ? `${m} min ago` : `${Math.round(m / 60)} h ago`;
};

export function TransferForm({ pockets, nowIso, defaultFrom, plan = [] }: { pockets: TransferPocketOption[]; nowIso: string; defaultFrom?: string; plan?: PlanItem[] }) {
  const [state, action] = useActionState<ActionState, FormData>(recordMovementAction, {});
  const v = state.values ?? {};
  const e = state.fieldErrors ?? {};

  const [amount, setAmount] = useState(v.amount ?? "");
  const [from, setFrom] = useState(v.from ?? defaultFrom ?? pockets[0]?.id ?? OUTSIDE);
  const [to, setTo] = useState(v.to ?? "");
  const [source, setSource] = useState(v.incomeSource ?? "");
  const [included, setIncluded] = useState(v.alreadyIncluded ?? "");
  const [planChoice, setPlanChoice] = useState("");

  const byId = new Map(pockets.map((p) => [p.id, p]));
  const fromP = from === OUTSIDE ? null : (byId.get(from) ?? null);
  const toP = to === OUTSIDE ? null : (byId.get(to) ?? null);
  const picked = from !== "" && to !== "";
  const verdict = picked ? classifyTransfer(fromP, toP) : null;

  // Pertanyaan aturan 1: salah satu kantong punya saldo berumur < 24 jam. Server memeriksa ulang.
  const now = new Date(nowIso).getTime();
  const recent = [fromP, toP]
    .filter((p): p is TransferPocketOption => p !== null)
    .filter((p) => p.latestBalanceAt !== null && now - new Date(p.latestBalanceAt).getTime() < RECENT_BALANCE_MS);
  const needsAnswer = recent.length > 0;

  const amountOk = /^[\d,\s]+$/.test(amount) && Number(amount.replace(/[,\s]/g, "")) > 0;
  const amountNum = amountOk ? Number(amount.replace(/[,\s]/g, "")) : 0;

  // Pencocokan dengan rencana alokasi: hanya transfer antar dua kantong yang cocok persis.
  const matched = fromP && toP ? plan.find((i) => i.fromId === fromP.id && i.toId === toP.id) : undefined;
  const planOk = !matched || planChoice === "separate" || planChoice === "extra" || (planChoice === "tick" && !matched.locked);
  const needsSource = from === OUTSIDE;
  const ready = verdict?.valid === true && amountOk && (!needsSource || source !== "") && (!needsAnswer || included !== "") && planOk;

  const options = (outsideLabel: string) => (
    <>
      <option value={OUTSIDE}>{outsideLabel}</option>
      {pockets.map((p) => (
        <option key={p.id} value={p.id}>
          {p.label}
        </option>
      ))}
    </>
  );

  return (
    <ActionForm action={action} className="flex flex-col gap-4" noValidate>
      <FormError message={state.error ?? e.form} />

      <section className="flex flex-col gap-3.5 rounded-[30px] border border-white bg-white/65 p-5 shadow-[0_0_0_1px_rgba(17,24,39,.04),0_22px_48px_rgba(10,95,194,.12)] backdrop-blur-[26px]">
        <label className="flex flex-col items-center gap-1.5 text-[13px] font-semibold text-[#4F5866]">
          Amount (Rp)
          <input
            name="amount"
            inputMode="numeric"
            value={amount}
            onChange={(ev) => setAmount(ev.target.value)}
            aria-invalid={e.amount ? true : undefined}
            placeholder="0"
            className="min-h-[72px] w-full border-0 border-b-2 border-[#0A5FC2] bg-transparent text-center text-[40px] font-extrabold tracking-tight text-[#111827] outline-none"
          />
          {e.amount && (
            <span role="alert" className="text-xs font-semibold text-[#991B1B]">
              {e.amount}
            </span>
          )}
        </label>

        <Field label="From" error={e.from}>
          <select name="from" value={from} onChange={(ev) => { setFrom(ev.target.value); setIncluded(""); setPlanChoice(""); }} className={input}>
            {options("Outside (income)")}
          </select>
        </Field>
        <Field label="To" error={e.to}>
          <select name="to" value={to} onChange={(ev) => { setTo(ev.target.value); setIncluded(""); setPlanChoice(""); }} className={input}>
            <option value="" disabled>
              Choose…
            </option>
            {options("Outside (spending)")}
          </select>
        </Field>

        {needsSource && (
          <Field label="Where does the income come from?" error={e.incomeSource}>
            <select name="incomeSource" value={source} onChange={(ev) => setSource(ev.target.value)} className={input}>
              <option value="">Choose…</option>
              {SOURCES.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
          </Field>
        )}
      </section>

      {verdict && (
        <section aria-live="polite" className={`${card} flex flex-col gap-1 px-[18px] py-4`}>
          <span className="text-xs text-[#4F5866]">Saved automatically as</span>
          <span className={`text-[17px] font-extrabold ${verdict.valid ? "text-[#0A4A99]" : "text-[#991B1B]"}`}>{verdict.label}</span>
          <span className="text-[13px] leading-normal text-[#4F5866]">{verdict.explain}</span>
        </section>
      )}

      {verdict?.valid && matched && (
        <div role="group" aria-label={matched.ticked ? "This item is already ticked" : "Matches your allocation plan"} className="flex flex-col gap-2.5 rounded-3xl border border-[#E8981A] bg-[#FFF1D6] p-4 text-[#451A03]">
          <div className="text-[15px] font-extrabold">{matched.ticked ? "This item is already ticked" : "Is this a planned item this month?"}</div>
          <div className="text-[13px] leading-normal">
            {matched.ticked
              ? `${formatMoney(matched.amount)} is already recorded. Save again only if you transferred twice.`
              : amountNum === matched.amount || amountNum === 0
                ? `${toP?.label} ${formatMoney(matched.amount)} is not ticked yet.`
                : `The plan is ${formatMoney(matched.amount)}. If yes, this month changes to ${formatMoney(amountNum)}.`}
          </div>
          {(matched.ticked
            ? [
                { v: "cancel", t: "Cancel, already saved", off: false },
                { v: "extra", t: "Yes, an extra transfer", off: false },
              ]
            : [
                { v: "tick", t: "Yes, tick the item", off: matched.locked },
                { v: "separate", t: "No, save separately", off: false },
              ]
          ).map((o) => (
            <label key={o.v} className={`flex min-h-11 items-center gap-3 rounded-full border-2 border-[#78350F] px-4 text-sm font-bold ${o.off ? "opacity-50" : ""}`} style={{ background: planChoice === o.v ? "#78350F" : "transparent", color: planChoice === o.v ? "#FFF" : "#451A03" }}>
              <input type="radio" name="planChoice" value={o.v} checked={planChoice === o.v} disabled={o.off} onChange={() => setPlanChoice(o.v)} className="size-4 accent-[#451A03]" />
              {o.t}
            </label>
          ))}
          {!matched.ticked && matched.locked && <p className="text-xs font-bold text-[#7A4A00]">Tick step 1 first to tick this item.</p>}
          {planChoice === "tick" && !matched.locked && <input type="hidden" name="allocationItemId" value={matched.id} />}
        </div>
      )}

      {verdict?.valid && needsAnswer && (
        <div role="group" aria-label="Already included in the balance you entered?" className="flex flex-col gap-2.5 rounded-3xl border border-[#E8981A] bg-[#FFF1D6] p-4 text-[#451A03]">
          <div className="text-[15px] font-extrabold">Already included in the balance you entered?</div>
          <div className="text-[13px] leading-normal">
            {recent.map((p) => `${p.label} balance was entered ${ago(now - new Date(p.latestBalanceAt!).getTime())}`).join(". ")}. If you made this transfer
            before entering it, the balance already has it.
          </div>
          {[
            { v: "yes", t: "Yes, it is already included" },
            { v: "no", t: "No, it happened after" },
          ].map((o) => (
            <label key={o.v} className="flex min-h-11 items-center gap-3 rounded-full border-2 border-[#78350F] px-4 text-sm font-bold" style={{ background: included === o.v ? "#78350F" : "transparent", color: included === o.v ? "#FFF" : "#451A03" }}>
              <input type="radio" name="alreadyIncluded" value={o.v} checked={included === o.v} onChange={() => setIncluded(o.v)} className="size-4 accent-[#451A03]" />
              {o.t}
            </label>
          ))}
          {e.alreadyIncluded && (
            <span role="alert" className="text-xs font-semibold text-[#991B1B]">
              {e.alreadyIncluded}
            </span>
          )}
        </div>
      )}

      <Field label="Note (optional)" error={e.note}>
        <input name="note" maxLength={200} defaultValue={v.note ?? ""} className={input} autoComplete="off" />
      </Field>

      {amountOk && verdict?.valid && <p className="text-center text-xs text-[#4F5866]">Recording {formatMoney(Number(amount.replace(/[,\s]/g, "")))}. Your real money does not move.</p>}
      <SubmitButton disabled={!ready}>{matched && planChoice === "cancel" ? "Nothing to save" : "Save transfer"}</SubmitButton>
    </ActionForm>
  );
}
