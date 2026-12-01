"use server";

import { redirect } from "next/navigation";
import { loadItem } from "../queries/allocation";
import { tickItem } from "../services/allocation";
import { ServiceError } from "../services/errors";
import { saveQuickUpdate, recordMovement, saveSettings } from "../services/movements";
import { checkinSchema, movementSchema, settingsSchema, type ActionState } from "../validation";
import { runAction } from "./run";

export async function recordMovementAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  // Tanpa waktu dari app: recordMovement memakai jam database (satu jam dengan taken_at check-in).
  const res = await runAction(formData, movementSchema, async (tx, input) => {
    if (!input.allocationItemId) return recordMovement(tx, input);
    // "Yes, tick the item": centang item alokasi dengan nominal transfer ini (aturan 5 dan 6 dicek di tickItem).
    const item = await loadItem(tx, input.allocationItemId);
    if (!item || item.fromId !== input.from || item.toId !== input.to) {
      throw new ServiceError("INVALID", "That plan item does not match this transfer. Please reload.");
    }
    return tickItem(tx, item.id, { amount: input.amount, alreadyIncluded: input.alreadyIncluded });
  });
  if (!res.ok) return res.state;
  redirect(`/transfer?saved=${res.result.kind}`);
}

export async function saveQuickUpdateAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const res = await runAction(formData, checkinSchema, (tx, input) => saveQuickUpdate(tx, input.balances));
  if (!res.ok) return res.state;
  redirect("/");
}

export async function saveSettingsAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const res = await runAction(formData, settingsSchema, (tx, input) => saveSettings(tx, input));
  if (!res.ok) return res.state;
  redirect("/settings?saved=1");
}
