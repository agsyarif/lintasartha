"use server";

import { redirect } from "next/navigation";
import { saveQuickUpdate, recordMovement, saveSettings } from "../services/movements";
import { checkinSchema, movementSchema, settingsSchema, type ActionState } from "../validation";
import { runAction } from "./run";

export async function recordMovementAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  // Tanpa waktu dari app: recordMovement memakai jam database (satu jam dengan taken_at check-in).
  const res = await runAction(formData, movementSchema, (tx, input) => recordMovement(tx, input));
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
