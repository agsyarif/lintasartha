"use client";
import { useActionState } from "react";
import { saveSettingsAction } from "@/server/actions/movements";
import type { ActionState } from "@/server/validation";
import { ActionForm, Field, FormError, SubmitButton } from "../form-ui";
import { input } from "../ui";

const ZONES = [
  { value: "Asia/Jakarta", label: "Asia/Jakarta (WIB)" },
  { value: "Asia/Makassar", label: "Asia/Makassar (WITA)" },
  { value: "Asia/Jayapura", label: "Asia/Jayapura (WIT)" },
];

export function SettingsForm({ paydayDay, timezone }: { paydayDay: number; timezone: string }) {
  const [state, action] = useActionState<ActionState, FormData>(saveSettingsAction, {});
  const v = state.values ?? {};
  const e = state.fieldErrors ?? {};
  const zones = ZONES.some((z) => z.value === timezone) ? ZONES : [...ZONES, { value: timezone, label: timezone }];

  return (
    <ActionForm action={action} className="flex flex-col gap-4" noValidate>
      <FormError message={state.error ?? e.form} />
      <Field label="Payday (day of the month, 1 to 28)" error={e.paydayDay} help="Your allocation month starts on this day.">
        <input name="paydayDay" inputMode="numeric" defaultValue={v.paydayDay ?? paydayDay} className={input} />
      </Field>
      <Field label="Time zone" error={e.timezone}>
        <select name="timezone" defaultValue={v.timezone ?? timezone} className={input}>
          {zones.map((z) => (
            <option key={z.value} value={z.value}>
              {z.label}
            </option>
          ))}
        </select>
      </Field>
      <SubmitButton>Save settings</SubmitButton>
    </ActionForm>
  );
}
