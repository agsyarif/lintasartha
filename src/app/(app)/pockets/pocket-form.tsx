"use client";
import Link from "next/link";
import { useActionState, useState } from "react";
import { createPocketAction, updatePocketAction } from "@/server/actions/pockets";
import type { ActionState } from "@/server/validation";
import { ActionForm, Field, FormError, SubmitButton } from "../form-ui";
import { input } from "../ui";

export interface GoalOption {
  id: string;
  name: string;
}

type Props =
  | { mode: "new"; goals: GoalOption[]; platforms: string[] }
  | {
      mode: "edit";
      goals: GoalOption[];
      platforms: string[];
      pocket: { id: string; platform: string; name: string; goalId: string; monthlyLimit: number | null };
    };

export function PocketForm(props: Props) {
  const isNew = props.mode === "new";
  const [state, action] = useActionState<ActionState, FormData>(isNew ? createPocketAction : updatePocketAction, {});
  const v = state.values ?? {};
  const e = state.fieldErrors ?? {};
  const pocket = props.mode === "edit" ? props.pocket : null;

  const [goalId, setGoalId] = useState(v.goalId ?? pocket?.goalId ?? (props.goals[0]?.id ?? "new"));
  const [kind, setKind] = useState(v.kind ?? "daily");
  const [group, setGroup] = useState(v.group ?? "personal");
  // Sama dengan aturan DB: hanya kind "cash" boleh di grup business.
  const effectiveGroup = kind === "cash" ? group : "personal";

  return (
    <ActionForm action={action} className="flex flex-col gap-4" noValidate>
      {pocket && <input type="hidden" name="id" value={pocket.id} />}
      <FormError message={state.error ?? e.form} />

      <Field label="Account (bank or app)" error={e.platform}>
        <input name="platform" list="platforms" required maxLength={40} defaultValue={v.platform ?? pocket?.platform ?? ""} className={input} placeholder="e.g. Bank Jago" autoComplete="off" />
        <datalist id="platforms">
          {props.platforms.map((p) => (
            <option key={p} value={p} />
          ))}
        </datalist>
      </Field>

      <Field label="Pocket name" error={e.name}>
        <input name="name" required maxLength={40} defaultValue={v.name ?? pocket?.name ?? ""} className={input} placeholder="e.g. Saving" autoComplete="off" />
      </Field>

      <Field label="Goal" error={e.goalId}>
        <select name="goalId" value={goalId} onChange={(ev) => setGoalId(ev.target.value)} className={input}>
          {props.goals.map((g) => (
            <option key={g.id} value={g.id}>
              {g.name}
            </option>
          ))}
          {isNew && <option value="new">New goal…</option>}
        </select>
      </Field>

      {isNew && goalId === "new" && (
        <Field label="New goal name" error={e.newGoalName} help="You can set a target later in Goals.">
          <input name="newGoalName" maxLength={40} defaultValue={v.newGoalName ?? ""} className={input} placeholder="e.g. Emergency fund" autoComplete="off" />
        </Field>
      )}
      {!isNew && (
        <Link href={`/goals?edit=${goalId}`} className="flex min-h-11 items-center text-sm font-bold text-[#0A5FC2]">
          Edit goal target and due date
        </Link>
      )}

      {isNew ? (
        <>
          <Field label="Type" error={e.kind} help="Daily: spent on daily needs. Cash: savings. Investment: value goes up and down.">
            <select name="kind" value={kind} onChange={(ev) => setKind(ev.target.value)} className={input}>
              <option value="daily">Daily</option>
              <option value="cash">Cash</option>
              <option value="investment">Investment</option>
            </select>
          </Field>
          <Field label="Group" error={e.group} help={kind === "cash" ? "Cannot be changed later." : "Daily and investment pockets are personal only."}>
            <select name="group" value={effectiveGroup} onChange={(ev) => setGroup(ev.target.value)} disabled={kind !== "cash"} className={input}>
              <option value="personal">Personal</option>
              <option value="business">Business</option>
            </select>
            {/* select yang disabled tidak ikut terkirim */}
            {kind !== "cash" && <input type="hidden" name="group" value="personal" />}
          </Field>
        </>
      ) : null}

      <Field label="Monthly limit in Rp (optional)" error={e.monthlyLimit} help="For example the monthly cost of a business pocket.">
        <input name="monthlyLimit" inputMode="numeric" defaultValue={v.monthlyLimit ?? pocket?.monthlyLimit ?? ""} className={input} placeholder="500000" />
      </Field>

      {isNew && (
        <Field label="Current balance in Rp" error={e.openingBalance} help="Saved as the first check-in for this pocket.">
          <input name="openingBalance" inputMode="numeric" required defaultValue={v.openingBalance ?? ""} className={input} placeholder="0" />
        </Field>
      )}

      <SubmitButton>{isNew ? "Add pocket" : "Save changes"}</SubmitButton>
    </ActionForm>
  );
}
