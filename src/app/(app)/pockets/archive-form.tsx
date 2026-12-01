"use client";
import { useActionState } from "react";
import { archivePocketAction } from "@/server/actions/pockets";
import type { ActionState } from "@/server/validation";
import { ActionForm, FormError, SubmitButton } from "../form-ui";
import { hint } from "../ui";

export function ArchiveForm({ id }: { id: string }) {
  const [state, action] = useActionState<ActionState, FormData>(archivePocketAction, {});
  return (
    <ActionForm action={action} className="flex flex-col gap-2">
      <input type="hidden" name="id" value={id} />
      <FormError message={state.error} />
      <SubmitButton variant="danger" pendingText="Archiving…">
        Archive pocket
      </SubmitButton>
      <p className={hint}>Archiving hides the pocket from Accounts and check-ins. It only works when the balance is Rp0.</p>
    </ActionForm>
  );
}
