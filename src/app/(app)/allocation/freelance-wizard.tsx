"use client";
import { useActionState } from "react";
import { formatMoney } from "@/domain";
import { freelanceTransferAction, recordFreelanceAction } from "@/server/actions/allocation";
import type { ActionState } from "@/server/validation";
import { ActionForm, Field, FormError, SubmitButton } from "../form-ui";
import { card, glass, input } from "../ui";
import { AskIncluded } from "./ask-included";

export interface FreelancePocket {
  id: string;
  label: string;
  name: string;
}
export interface FreelanceOptions {
  business: FreelancePocket[]; // tujuan pemasukan freelance
  reserves: FreelancePocket[]; // usaha dengan monthly_limit (cadangan, mis. SaaS)
  selves: FreelancePocket[]; // personal daily (bayar diri sendiri)
  emergencies: FreelancePocket[]; // personal (dana darurat, opsional)
  defaults: { freelance: string; reserve: string; self: string; emergency: string };
}

type Suggestion = { key: "reserve" | "self" | "emergency"; fromId: string; toId: string; amount: number };
type Result = { suggestions: Suggestion[]; emergencyTooLarge: boolean; reserveTargetMonths: number; income: number };

function SuggestionRow({ s, name, note }: { s: Suggestion; name: string; note: string }) {
  const [state, action] = useActionState<ActionState, FormData>(freelanceTransferAction, {});
  const saved = state.data?.saved === true;
  const asking = !!state.fieldErrors?.alreadyIncluded;
  return (
    <li className={`flex flex-col gap-2.5 rounded-[22px] border p-4 ${saved ? "border-[#0A5FC2] bg-white" : "border-[#E7E9EE] bg-white"}`} data-saved={saved}>
      <div className="flex items-center gap-3">
        <span aria-hidden="true" className={`flex size-6 shrink-0 items-center justify-center rounded-md border-2 text-sm font-bold ${saved ? "border-[#0A5FC2] bg-[#0A5FC2] text-white" : "border-[#64748B] text-transparent"}`}>
          ✓
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="text-sm font-bold">{name}</span>
          <span className="text-xs text-[#4F5866]">{note}</span>
        </span>
        <span className="whitespace-nowrap text-sm font-extrabold">{formatMoney(s.amount)}</span>
      </div>
      {saved ? (
        <p role="status" className="text-xs font-semibold text-[#0B6A5D]">
          Recorded. Your real money does not move.
        </p>
      ) : (
        <ActionForm action={action} className="flex flex-col gap-2.5">
          <input type="hidden" name="from" value={s.fromId} />
          <input type="hidden" name="to" value={s.toId} />
          <input type="hidden" name="amount" value={String(s.amount)} />
          <input type="hidden" name="note" value="Freelance" />
          <FormError message={state.error} />
          {asking && <AskIncluded error={state.fieldErrors?.alreadyIncluded} what="this transfer" />}
          <SubmitButton variant="danger" pendingText="Saving…">
            <span className="text-[#0A5FC2]">{asking ? "Confirm and tick" : "Tick: I transferred it"}</span>
          </SubmitButton>
        </ActionForm>
      )}
    </li>
  );
}

export function FreelanceWizard({ options }: { options: FreelanceOptions }) {
  const [state, action] = useActionState<ActionState, FormData>(recordFreelanceAction, {});
  const e = state.fieldErrors ?? {};
  const v = state.values ?? {};
  const result = state.data as Result | undefined;
  const all = [...options.business, ...options.reserves, ...options.selves, ...options.emergencies];
  const nameOf = (id: string) => all.find((p) => p.id === id)?.label ?? "pocket";

  if (result) {
    const reserve = result.suggestions.find((s) => s.key === "reserve")?.amount ?? 0;
    const pctReserve = result.income ? Math.round((reserve / result.income) * 100) : 0;
    return (
      <div className="flex flex-col gap-3">
        <section className={`${glass} flex flex-col gap-3 p-5`}>
          <div className="text-[13px] font-semibold text-[#4F5866]">Freelance income recorded</div>
          <div className="text-[32px] font-extrabold tracking-tight">{formatMoney(result.income)}</div>
          <div role="img" aria-label={`Freelance income: ${pctReserve} percent to the reserve`} className="flex h-3.5 gap-[3px] overflow-hidden rounded-full bg-[#E9EDF3]">
            <div className="bg-[#E8981A]" style={{ width: `${pctReserve}%` }} />
            <div className="bg-[#0A5FC2]" style={{ width: `${100 - pctReserve}%` }} />
          </div>
          <div className="flex justify-between text-xs text-[#4F5866]">
            <span>Amber: to the reserve</span>
            <span>Blue: for you</span>
          </div>
          {result.reserveTargetMonths === 0 && (
            <p className="text-xs text-[#7A4A00]">The reserve goal has no target in months, so nothing is suggested for the reserve. Set it in Goals.</p>
          )}
        </section>
        {result.emergencyTooLarge && (
          <p role="alert" className="rounded-[18px] bg-[#FFF1D6] px-4 py-3 text-[13px] text-[#6B4100]">
            The emergency fund amount is more than what is left for you, so it is not suggested.
          </p>
        )}
        <ul className="flex flex-col gap-3">
          {result.suggestions.map((s) => (
            <SuggestionRow
              key={s.key}
              s={s}
              name={s.key === "reserve" ? `Freelance to ${nameOf(s.toId)}` : s.key === "self" ? `Freelance to ${nameOf(s.toId)}` : `${nameOf(s.fromId)} to ${nameOf(s.toId)}`}
              note={s.key === "reserve" ? "Fill the reserve first" : s.key === "self" ? "Pay yourself" : "Optional, through your own pocket"}
            />
          ))}
        </ul>
        <p className="text-[13px] leading-relaxed text-[#4F5866]">Tick after you transfer. Business money goes to investments only through a personal pocket.</p>
        <a href="/allocation?tab=freelance" className="flex min-h-11 items-center justify-center text-sm font-bold text-[#0A5FC2]">
          Record another income
        </a>
      </div>
    );
  }

  const sel = (name: string, list: FreelancePocket[], def: string, errKey: string, withNone = false) => (
    <Field label={name} error={e[errKey]}>
      <select name={errKey} defaultValue={v[errKey] ?? def} className={input}>
        {withNone && <option value="">None</option>}
        {list.map((p) => (
          <option key={p.id} value={p.id}>
            {p.label}
          </option>
        ))}
      </select>
    </Field>
  );

  return (
    <ActionForm action={action} className="flex flex-col gap-3.5" noValidate>
      <FormError message={state.error ?? e.form} />
      <section className={`${glass} flex flex-col gap-3.5 p-5`}>
        <Field label="Income to the freelance pocket (Rp)" error={e.amount}>
          <input name="amount" inputMode="numeric" defaultValue={v.amount ?? ""} className={`${input} text-2xl font-extrabold`} placeholder="2000000" />
        </Field>
        {sel("Freelance pocket", options.business, options.defaults.freelance, "freelanceId")}
      </section>
      <section className={`${card} flex flex-col gap-3.5 p-[18px]`}>
        <h2 className="text-[15px] font-extrabold">Where it should go</h2>
        {sel("Reserve (fill first)", options.reserves, options.defaults.reserve, "reserveId")}
        {sel("Pay yourself into", options.selves, options.defaults.self, "selfId")}
        {sel("Emergency fund (optional)", options.emergencies, options.defaults.emergency, "emergencyId", true)}
        <Field label="Emergency fund amount in Rp (optional)" error={e.emergencyAmount} help="Moved from your own pocket, not from the business.">
          <input name="emergencyAmount" inputMode="numeric" defaultValue={v.emergencyAmount ?? ""} className={input} />
        </Field>
      </section>
      {e.alreadyIncluded && <AskIncluded error={e.alreadyIncluded} what="this income" />}
      <SubmitButton pendingText="Recording…">Record income and see suggestions</SubmitButton>
    </ActionForm>
  );
}
