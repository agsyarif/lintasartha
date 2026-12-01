"use client";
import { useActionState } from "react";
import { createFromTemplateAction } from "@/server/actions/allocation";
import type { ActionState } from "@/server/validation";
import { ActionForm, FormError, SubmitButton } from "../form-ui";

export function TemplateButton() {
  const [state, action] = useActionState<ActionState, FormData>(createFromTemplateAction, {});
  return (
    <ActionForm action={action} className="flex flex-col gap-2">
      <FormError message={state.error} />
      <SubmitButton pendingText="Creating…">Create from template</SubmitButton>
    </ActionForm>
  );
}
