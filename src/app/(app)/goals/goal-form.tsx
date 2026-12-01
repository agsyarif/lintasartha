"use client";
import { useActionState, useState } from "react";
import { createGoalAction, updateGoalAction } from "@/server/actions/pockets";
import type { ActionState } from "@/server/validation";
import { ActionForm, Field, FormError, SubmitButton } from "../form-ui";
import { input } from "../ui";

export interface GoalDefaults {
  id?: string;
  name: string;
  color: string;
  targetAmount: number | null;
  targetMonths: number | null;
  dueDate: string | null;
  isCommitted: boolean;
}

export function GoalForm({ goal }: { goal: GoalDefaults }) {
  const isNew = !goal.id;
  const [state, action] = useActionState<ActionState, FormData>(isNew ? createGoalAction : updateGoalAction, {});
  const v = state.values ?? {};
  const e = state.fieldErrors ?? {};
  const initialType = goal.targetAmount !== null ? "amount" : goal.targetMonths !== null ? "months" : "none";
  const [type, setType] = useState(v.targetType ?? initialType);

  return (
    <ActionForm action={action} className="flex flex-col gap-4" noValidate>
      {goal.id && <input type="hidden" name="id" value={goal.id} />}
      <FormError message={state.error ?? e.form} />
      <Field label="Goal name" error={e.name}>
        <input name="name" required maxLength={40} defaultValue={v.name ?? goal.name} className={input} autoComplete="off" />
      </Field>
      <Field label="Color" error={e.color}>
        <input name="color" type="color" defaultValue={v.color ?? goal.color} className={`${input} p-2`} />
      </Field>
      <Field label="Target" error={e.targetType}>
        <select name="targetType" value={type} onChange={(ev) => setType(ev.target.value)} className={input}>
          <option value="none">No target</option>
          <option value="amount">Target amount</option>
          <option value="months">Months of runway</option>
        </select>
      </Field>
      {type === "amount" && (
        <Field label="Target amount in Rp" error={e.targetAmount}>
          <input name="targetAmount" inputMode="numeric" defaultValue={v.targetAmount ?? goal.targetAmount ?? ""} className={input} placeholder="12000000" />
        </Field>
      )}
      {type === "months" && (
        <Field label="Months to cover" error={e.targetMonths} help="Runway = business money / monthly limits.">
          <input name="targetMonths" inputMode="numeric" defaultValue={v.targetMonths ?? goal.targetMonths ?? ""} className={input} placeholder="3" />
        </Field>
      )}
      <Field label="Due date (optional)" error={e.dueDate} help="Used to work out how much to set aside per month.">
        <input name="dueDate" type="date" defaultValue={v.dueDate ?? goal.dueDate ?? ""} className={input} />
      </Field>
      <label className="flex min-h-11 items-center gap-3 text-sm font-bold">
        <input name="isCommitted" type="checkbox" defaultChecked={v.isCommitted ? v.isCommitted === "on" : goal.isCommitted} className="size-5" />
        Committed money (shown in its own column on Home)
      </label>
      <SubmitButton>{isNew ? "Add goal" : "Save changes"}</SubmitButton>
    </ActionForm>
  );
}
