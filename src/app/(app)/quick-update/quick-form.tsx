"use client";
import { useActionState, useState } from "react";
import { formatMoney, quickUpdateBudget } from "@/domain";
import { saveQuickUpdateAction } from "@/server/actions/movements";
import type { ActionState } from "@/server/validation";
import { ActionForm, FormError, SubmitButton } from "../form-ui";
import { card, glass, input } from "../ui";

export interface QuickRow {
  id: string;
  label: string;
  estimate: number;
}

const parse = (s: string): number => {
  const clean = s.replace(/[,\s]/g, "");
  return /^\d+$/.test(clean) ? Number(clean) : 0;
};
const signed = (n: number) => (n < 0 ? `− ${formatMoney(Math.abs(n))}` : formatMoney(n));

export function QuickForm({
  rows,
  pendingAllocation,
  today,
  paydayDay,
}: {
  rows: QuickRow[];
  pendingAllocation: number;
  today: string;
  paydayDay: number;
}) {
  const [state, action] = useActionState<ActionState, FormData>(saveQuickUpdateAction, {});
  const [vals, setVals] = useState<Record<string, string>>(() =>
    Object.fromEntries(rows.map((r) => [r.id, state.values?.[`balance.${r.id}`] ?? String(r.estimate)])),
  );
  const errors = state.fieldErrors ?? {};
  const total = rows.reduce((s, r) => s + parse(vals[r.id] ?? ""), 0);
  const b = quickUpdateBudget({ dailyTotal: total, pendingAllocation, today, paydayDay });
  const pendShare = total > 0 ? Math.min(100, Math.round((pendingAllocation / total) * 100)) : pendingAllocation > 0 ? 100 : 0;

  return (
    <ActionForm action={action} className="flex flex-col gap-4" noValidate>
      <FormError message={state.error ?? errors.form} />

      <section className={`${glass} flex flex-col gap-2.5 p-5`}>
        <div className="text-[13px] font-semibold text-[#4F5866]">You can spend per day</div>
        <div aria-live="polite" className="text-[40px] font-extrabold tracking-tight">
          {formatMoney(b.perDay)}
        </div>
        <div role="img" aria-label="Money available compared with money not yet moved" className="flex h-3.5 gap-[3px] overflow-hidden rounded-full bg-[#E9EDF3]">
          <div className="bg-gradient-to-r from-[#0A4FA8] to-[#2BBEF0] transition-[width] duration-700" style={{ width: `${100 - pendShare}%` }} />
          <div className="bg-[#B6BFCE] transition-[width] duration-700" style={{ width: `${pendShare}%` }} />
        </div>
        <div className="flex justify-between text-xs text-[#4F5866]">
          <span>Blue: available</span>
          <span>Gray: not moved yet</span>
        </div>
      </section>

      {rows.map((r) => {
        const err = errors[`balance.${r.id}`];
        return (
          <label key={r.id} className="flex flex-col gap-2 text-[13px] font-bold">
            {r.label} balance (Rp)
            <input
              name={`balance.${r.id}`}
              inputMode="numeric"
              value={vals[r.id] ?? ""}
              onChange={(ev) => setVals((v) => ({ ...v, [r.id]: ev.target.value }))}
              aria-invalid={err ? true : undefined}
              className={input}
            />
            {err && (
              <span role="alert" className="text-xs font-semibold text-[#991B1B]">
                {err}
              </span>
            )}
          </label>
        );
      })}

      <section className={`${card} flex flex-col gap-2.5 px-[18px] py-4 text-sm`}>
        <div className="flex justify-between">
          <span>Daily pockets total</span>
          <b>{formatMoney(total)}</b>
        </div>
        <div className="flex justify-between">
          <span>Planned, not moved yet</span>
          <b>{signed(-pendingAllocation)}</b>
        </div>
        <div className="flex justify-between border-t border-[#EEF0F3] pt-2.5">
          <span>Available ÷ {b.days} days</span>
          <b>{signed(b.available)}</b>
        </div>
      </section>

      {b.short && (
        <div role="alert" className="rounded-[18px] bg-[#FEE2E2] px-4 py-3.5 text-[13px] text-[#7F1D1D]">
          Not enough money for the remaining plan. Check again before you transfer.
        </div>
      )}

      <SubmitButton>Save balances</SubmitButton>
    </ActionForm>
  );
}
