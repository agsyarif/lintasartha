"use client";
import { useActionState, useState } from "react";
import { RECENT_BALANCE_MS, classifyTransfer, formatMoney, type TransferPocket } from "@/domain";
import { recordMovementAction } from "@/server/actions/movements";
import type { ActionState } from "@/server/validation";
import { Field, FormError, SubmitButton } from "../form-ui";
import { card, input } from "../ui";

export interface TransferPocketOption extends TransferPocket {
  label: string;
  /** Kapan saldo terakhir diketik (ISO), untuk pertanyaan "sudah termasuk di saldo?". */
  latestBalanceAt: string | null;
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

export function TransferForm({ pockets, nowIso, defaultFrom }: { pockets: TransferPocketOption[]; nowIso: string; defaultFrom?: string }) {
  const [state, action] = useActionState<ActionState, FormData>(recordMovementAction, {});
  const v = state.values ?? {};
  const e = state.fieldErrors ?? {};

  const [amount, setAmount] = useState(v.amount ?? "");
  const [from, setFrom] = useState(v.from ?? defaultFrom ?? pockets[0]?.id ?? OUTSIDE);
  const [to, setTo] = useState(v.to ?? "");
  const [source, setSource] = useState(v.incomeSource ?? "");
  const [included, setIncluded] = useState(v.alreadyIncluded ?? "");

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
  const needsSource = from === OUTSIDE;
  const ready = verdict?.valid === true && amountOk && (!needsSource || source !== "") && (!needsAnswer || included !== "");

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
    <form action={action} className="flex flex-col gap-4" noValidate>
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
          <select name="from" value={from} onChange={(ev) => { setFrom(ev.target.value); setIncluded(""); }} className={input}>
            {options("Outside (income)")}
          </select>
        </Field>
        <Field label="To" error={e.to}>
          <select name="to" value={to} onChange={(ev) => { setTo(ev.target.value); setIncluded(""); }} className={input}>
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
      <SubmitButton disabled={!ready}>Save transfer</SubmitButton>
    </form>
  );
}
