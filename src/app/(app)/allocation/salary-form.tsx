"use client";
import { useActionState } from "react";
import { confirmSalaryAction } from "@/server/actions/allocation";
import type { ActionState } from "@/server/validation";
import { ActionForm, Field, FormError, SubmitButton } from "../form-ui";
import { glass, input } from "../ui";
import { AskIncluded } from "./ask-included";

export function SalaryForm({ pockets, edit }: { pockets: { id: string; label: string }[]; edit: boolean }) {
  const [state, action] = useActionState<ActionState, FormData>(confirmSalaryAction, {});
  const e = state.fieldErrors ?? {};
  const v = state.values ?? {};
  return (
    <ActionForm action={action} className={`${glass} flex flex-col gap-3.5 p-5`} noValidate>
      {edit && <input type="hidden" name="edit" value="1" />}
      <div>
        <h2 className="text-[15px] font-extrabold">Confirm your salary</h2>
        <p className="text-xs text-[#4F5866]">Record the salary you received this month. It is saved as income.</p>
      </div>
      <FormError message={state.error ?? e.form} />
      <Field label="Salary received (Rp)" error={e.amount}>
        <input name="amount" inputMode="numeric" defaultValue={v.amount ?? ""} className={`${input} text-2xl font-extrabold`} placeholder="5000000" />
      </Field>
      <Field label="Received in" error={e.toId}>
        <select name="toId" defaultValue={v.toId ?? pockets[0]?.id} className={input}>
          {pockets.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
        </select>
      </Field>
      {e.alreadyIncluded && <AskIncluded error={e.alreadyIncluded} what="this salary" />}
      <SubmitButton>Confirm salary</SubmitButton>
    </ActionForm>
  );
}
