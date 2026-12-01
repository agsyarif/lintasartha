"use client";
import { useActionState, useState } from "react";
import { formatMoney } from "@/domain";
import { saveCheckinAction, updateCheckinAction } from "@/server/actions/checkins";
import type { ActionState } from "@/server/validation";
import { ActionForm, FormError, SubmitButton } from "../form-ui";
import { glass, input } from "../ui";

export interface CheckinRowData {
  id: string;
  label: string; // "Bank Jago · Saving"
  baseline: number; // estimate (check-in baru) atau saldo tersimpan (edit)
}

const parse = (s: string): number => {
  const clean = s.replace(/[,\s]/g, "");
  return /^\d+$/.test(clean) ? Number(clean) : 0;
};

export function CheckinForm({ rows, editId }: { rows: CheckinRowData[]; editId?: string }) {
  const [state, action] = useActionState<ActionState, FormData>(editId ? updateCheckinAction : saveCheckinAction, {});
  const [vals, setVals] = useState<Record<string, string>>(() =>
    Object.fromEntries(rows.map((r) => [r.id, state.values?.[`balance.${r.id}`] ?? String(r.baseline)])),
  );
  const errors = state.fieldErrors ?? {};
  const total = rows.reduce((s, r) => s + parse(vals[r.id] ?? ""), 0);
  const same = rows.filter((r) => parse(vals[r.id] ?? "") === r.baseline && /^[\d,\s]+$/.test(vals[r.id] ?? "")).length;
  const baselineLabel = editId ? "Saved" : "Estimate";

  return (
    <ActionForm action={action} className="flex flex-col gap-4" noValidate>
      {editId && <input type="hidden" name="id" value={editId} />}
      <FormError message={state.error ?? errors.form} />

      <section className={`${glass} flex flex-col gap-2.5 p-5`}>
        <div className="text-[13px] font-semibold text-[#4F5866]">Total after check-in</div>
        <div aria-live="polite" className="text-4xl font-extrabold tracking-tight">
          {formatMoney(total)}
        </div>
        <div className="h-3 rounded-full bg-[#E3EFFD]">
          <div
            className="h-3 rounded-full bg-gradient-to-r from-[#0A4FA8] to-[#2BBEF0] transition-[width] duration-700"
            style={{ width: `${rows.length ? (same / rows.length) * 100 : 0}%` }}
          />
        </div>
        <div className="text-xs text-[#4F5866]">
          {same} of {rows.length} balances match the {baselineLabel.toLowerCase()}
        </div>
      </section>

      {rows.map((r) => {
        const isSame = parse(vals[r.id] ?? "") === r.baseline && /^[\d,\s]+$/.test(vals[r.id] ?? "");
        const err = errors[`balance.${r.id}`];
        return (
          <label
            key={r.id}
            className={`flex flex-col gap-2 rounded-[22px] border p-4 ${isSame ? "border-[#E7E9EE] bg-white" : "border-[#F2D9A6] bg-[#FFF1D6]"}`}
          >
            <span className="flex items-baseline justify-between gap-2 text-sm font-bold">
              <span>{r.label}</span>
              <span className={`text-xs font-bold ${isSame ? "text-[#0A5FC2]" : "text-[#7A4A00]"}`}>
                {isSame ? "Matches" : "Changed"}
              </span>
            </span>
            <span className="text-xs text-[#4F5866]">
              {baselineLabel} {formatMoney(r.baseline)}
            </span>
            <input
              name={`balance.${r.id}`}
              inputMode="numeric"
              value={vals[r.id] ?? ""}
              onChange={(ev) => setVals((v) => ({ ...v, [r.id]: ev.target.value }))}
              aria-label={`${r.label} balance in Rp`}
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

      <SubmitButton>{editId ? "Save changes" : "Save check-in"}</SubmitButton>
    </ActionForm>
  );
}
